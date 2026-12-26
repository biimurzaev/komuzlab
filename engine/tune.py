"""Zero-token local parameter tuner using mir_eval against synthetic ground-truth audio."""
from __future__ import annotations

import json
import tempfile
import wave
from pathlib import Path

import librosa
import mir_eval
import numpy as np

from engine.pipeline import _to_monophonic_melody


def synthesize_benchmark(workdir: Path) -> tuple[Path, np.ndarray, np.ndarray]:
    """Create a realistic 12s test WAV (melody + harmony + percussive noise) and ground-truth intervals/pitches."""
    sr = 22050
    dur = 12.0
    t = np.linspace(0, dur, int(sr * dur), endpoint=False)
    rng = np.random.default_rng(42)

    # Known melody: A4, C5, D5, E5, D5, C5, A4, G4 (each 0.75s, repeated)
    mel_midis = [69, 72, 74, 76, 74, 72, 69, 67, 69, 72, 74, 76, 74, 72, 69, 67]
    step = 0.75
    signal = np.zeros_like(t)
    intervals = []
    pitches_hz = []

    for i, midi in enumerate(mel_midis):
        t0 = i * step + 0.05
        t1 = (i + 1) * step - 0.05
        mask = (t >= t0) & (t < t1)
        f0 = 440.0 * (2.0 ** ((midi - 69) / 12.0))
        env = np.sin(np.pi * (t[mask] - t0) / (t1 - t0)) ** 0.3
        # Fundamental + light 2nd/3rd harmonics
        signal[mask] += 0.45 * env * (
            np.sin(2 * np.pi * f0 * t[mask])
            + 0.25 * np.sin(2 * np.pi * 2 * f0 * t[mask])
            + 0.1 * np.sin(2 * np.pi * 3 * f0 * t[mask])
        )
        intervals.append([t0, t1])
        pitches_hz.append(f0)

    # Add quiet chord pad + percussive clicks (simulating accompaniment/reverb bleed)
    for beat_t in np.arange(0.0, dur, 0.75):
        m = (t >= beat_t) & (t < beat_t + 0.04)
        signal[m] += 0.12 * rng.standard_normal(np.sum(m))
    signal += 0.02 * rng.standard_normal(len(t))
    signal = np.clip(signal, -0.95, 0.95)

    wav_path = workdir / "bench.wav"
    pcm = (signal * 32767.0).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())

    return wav_path, np.array(intervals, dtype=np.float64), np.array(pitches_hz, dtype=np.float64)


def score_notes(
    notes: list[dict],
    ref_intervals: np.ndarray,
    ref_pitches: np.ndarray,
) -> float:
    """Return mir_eval F1 score (0..100) for note onset+pitch accuracy."""
    if not notes:
        return 0.0
    est_intervals = np.array([[n["t0"], max(n["t0"] + 0.05, n["t1"])] for n in notes], dtype=np.float64)
    est_pitches = np.array([440.0 * (2.0 ** ((n["midi"] - 69) / 12.0)) for n in notes], dtype=np.float64)
    _, _, f1, _ = mir_eval.transcription.precision_recall_f1_overlap(
        ref_intervals,
        ref_pitches,
        est_intervals,
        est_pitches,
        onset_tolerance=0.1,
        offset_ratio=None,
    )
    return round(float(f1) * 100.0, 2)


def run_sweep() -> dict:
    from basic_pitch.inference import predict

    with tempfile.TemporaryDirectory(prefix="komuz_tune_") as tmp:
        wav_path, ref_iv, ref_hz = synthesize_benchmark(Path(tmp))
        best = {"f1": -1.0, "params": {}}

        for onset in (0.45, 0.55, 0.65):
            for frame in (0.30, 0.40, 0.50):
                for min_ms in (80.0, 120.0):
                    _, _, raw = predict(
                        str(wav_path),
                        onset_threshold=onset,
                        frame_threshold=frame,
                        minimum_note_length=min_ms,
                        minimum_frequency=130.0,
                        maximum_frequency=1050.0,
                        melodia_trick=True,
                    )
                    notes = [
                        {"midi": int(round(p)), "t0": float(s), "t1": float(e), "vel": float(a)}
                        for s, e, p, a, _ in raw
                        if 48 <= int(round(p)) <= 84 and float(a) >= 0.25
                    ]
                    mono = _to_monophonic_melody(notes)
                    f1 = score_notes(mono, ref_iv, ref_hz)
                    print(f"onset={onset} frame={frame} min_ms={min_ms} -> notes={len(mono)} F1={f1}%")
                    if f1 > best["f1"]:
                        best = {
                            "f1": f1,
                            "params": {
                                "onset_threshold": onset,
                                "frame_threshold": frame,
                                "minimum_note_length": min_ms,
                                "min_vel": 0.25,
                            },
                        }

        # Also benchmark librosa.pyin for monophonic vocal/melody
        y, sr = librosa.load(str(wav_path), sr=22050, mono=True)
        f0, voiced, _ = librosa.pyin(y, fmin=130.0, fmax=1050.0, sr=sr)
        times = librosa.frames_to_time(np.arange(len(f0)), sr=sr)
        pyin_notes: list[dict] = []
        cur = None
        for ti, fi, v in zip(times, f0, voiced):
            if v and np.isfinite(fi):
                m = int(round(69 + 12 * np.log2(fi / 440.0)))
                if cur and cur["midi"] == m:
                    cur["t1"] = float(ti)
                else:
                    if cur and cur["t1"] - cur["t0"] >= 0.08:
                        pyin_notes.append(cur)
                    cur = {"midi": m, "t0": float(ti), "t1": float(ti) + 0.02, "vel": 0.8}
            else:
                if cur and cur["t1"] - cur["t0"] >= 0.08:
                    pyin_notes.append(cur)
                cur = None
        if cur and cur["t1"] - cur["t0"] >= 0.08:
            pyin_notes.append(cur)
        pyin_f1 = score_notes(pyin_notes, ref_iv, ref_hz)
        print(f"librosa.pyin -> notes={len(pyin_notes)} F1={pyin_f1}%")
        best["pyin_f1"] = pyin_f1

        out_path = Path(__file__).parent / "best_config.json"
        out_path.write_text(json.dumps(best, indent=2), encoding="utf-8")
        print("BEST:", best)
        return best


def load_ref_midi(midi_path: Path) -> tuple[np.ndarray, np.ndarray]:
    """Load ground-truth note intervals and Hz pitches from a reference .mid file."""
    import pretty_midi

    pm = pretty_midi.PrettyMIDI(str(midi_path))
    pairs = []
    for inst in pm.instruments:
        if inst.is_drum:
            continue
        for n in inst.notes:
            if n.end > n.start:
                pairs.append((n.start, n.end, 440.0 * (2.0 ** ((n.pitch - 69) / 12.0))))
    pairs.sort(key=lambda x: x[0])
    if not pairs:
        return np.zeros((0, 2)), np.zeros((0,))
    return np.array([[a, b] for a, b, _ in pairs]), np.array([f for _, _, f in pairs])


def tune_on_pair(audio_path: Path, ref_midi_path: Path, max_sec: int = 20) -> dict:
    """Tune transcription settings against a real recording + reference MIDI (0 token cost)."""
    from basic_pitch.inference import predict
    from engine.pipeline import normalize_to_wav, separate_stems, trim_wav

    ref_iv, ref_hz = load_ref_midi(ref_midi_path)
    if len(ref_iv) == 0:
        raise ValueError("Reference MIDI has no non-drum notes")

    with tempfile.TemporaryDirectory(prefix="komuz_real_tune_") as tmp:
        workdir = Path(tmp)
        wav = trim_wav(normalize_to_wav(audio_path, workdir), workdir, max_sec=max_sec)
        stems = separate_stems(wav, workdir)
        best = {"f1": -1.0, "params": {}}

        for stem_name in ("other", "vocals"):
            stem_wav = stems[stem_name]
            for onset in (0.45, 0.55, 0.65, 0.72):
                for frame in (0.30, 0.40, 0.50):
                    for min_ms in (80.0, 120.0):
                        _, _, raw = predict(
                            str(stem_wav),
                            onset_threshold=onset,
                            frame_threshold=frame,
                            minimum_note_length=min_ms,
                            minimum_frequency=130.0,
                            maximum_frequency=1050.0,
                            melodia_trick=True,
                        )
                        notes = [
                            {"midi": int(round(p)), "t0": float(s), "t1": float(e), "vel": float(a)}
                            for s, e, p, a, _ in raw
                            if 45 <= int(round(p)) <= 84 and float(a) >= 0.25
                        ]
                        mono = _to_monophonic_melody(notes)
                        f1 = score_notes(mono, ref_iv, ref_hz)
                        if f1 > best["f1"]:
                            best = {
                                "f1": f1,
                                "stem": stem_name,
                                "params": {
                                    "onset_threshold": onset,
                                    "frame_threshold": frame,
                                    "minimum_note_length": min_ms,
                                    "min_vel": 0.25,
                                },
                            }
        out_path = Path(__file__).parent / "best_config.json"
        out_path.write_text(json.dumps(best, indent=2), encoding="utf-8")
        print("REAL_BEST:", best)
        return best


if __name__ == "__main__":
    import sys

    if len(sys.argv) >= 3:
        tune_on_pair(Path(sys.argv[1]), Path(sys.argv[2]))
    else:
        run_sweep()
