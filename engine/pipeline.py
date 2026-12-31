"""Modular audio -> stems -> vocal/lead/chords/lyrics transcription pipeline."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np

from engine.chords import detect_chords_from_chroma
from engine.url_guard import MAX_DURATION_SEC, MAX_UPLOAD_BYTES, validate_media_url


def fetch_audio_from_url(url: str, workdir: Path) -> tuple[Path, str]:
    """Download audio from a public media URL using yt-dlp and convert to WAV."""
    clean_url = validate_media_url(url)
    out_tpl = str(workdir / "source.%(ext)s")

    # Fetch metadata first to enforce duration cap safely
    info_proc = subprocess.run(
        [
            "yt-dlp",
            "--no-playlist",
            "--js-runtimes", "node",
            "--remote-components", "ejs:github",
            "--dump-single-json",
            "--no-warnings",
            clean_url,
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=60,
        check=False,
    )
    if info_proc.returncode != 0:
        raise RuntimeError(f"Could not read link info: {info_proc.stderr.strip()[:200]}")

    info = json.loads(info_proc.stdout)
    duration = info.get("duration") or 0
    if duration > MAX_DURATION_SEC:
        raise ValueError(f"Track is too long ({int(duration)}s). Max supported is {MAX_DURATION_SEC}s.")
    title = str(info.get("title") or "Untitled song").strip()[:120]

    dl_proc = subprocess.run(
        [
            "yt-dlp",
            "--no-playlist",
            "--js-runtimes", "node",
            "--remote-components", "ejs:github",
            "--max-filesize", str(MAX_UPLOAD_BYTES),
            "-x",
            "--audio-format", "wav",
            "--audio-quality", "0",
            "-o", out_tpl,
            clean_url,
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=180,
        check=False,
    )
    if dl_proc.returncode != 0:
        raise RuntimeError(f"Download failed: {dl_proc.stderr.strip()[:200]}")

    wav_path = workdir / "source.wav"
    if not wav_path.exists():
        # yt-dlp might have written another name if remuxing happened
        wavs = list(workdir.glob("source*.wav"))
        if not wavs:
            raise RuntimeError("Audio download did not produce a WAV file")
        wav_path = wavs[0]

    return wav_path, title


def normalize_to_wav(input_path: Path, workdir: Path) -> Path:
    """Convert any uploaded audio file into a standard 44.1kHz stereo WAV for demucs."""
    out_wav = workdir / "input.wav"
    proc = subprocess.run(
        ["ffmpeg", "-y", "-i", str(input_path), "-ar", "44100", "-ac", "2", str(out_wav)],
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    if proc.returncode != 0 or not out_wav.exists():
        raise RuntimeError(f"ffmpeg could not decode audio: {proc.stderr.strip()[:200]}")
    return out_wav


def separate_stems(wav_path: Path, workdir: Path) -> dict[str, Path]:
    """Run Demucs (htdemucs 4-stem) on CPU to isolate vocals, other (lead), bass, and drums."""
    stems_root = workdir / "stems"
    proc = subprocess.run(
        [
            sys.executable, "-m", "demucs",
            "-n", "htdemucs",
            "-d", "cpu",
            "-o", str(stems_root),
            str(wav_path),
        ],
        capture_output=True,
        text=True,
        timeout=1200,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Stem separation failed: {proc.stderr.strip()[:300]}")

    stem_dir = stems_root / "htdemucs" / wav_path.stem
    vocals = stem_dir / "vocals.wav"
    other = stem_dir / "other.wav"
    bass = stem_dir / "bass.wav"
    if not vocals.exists() or not other.exists():
        raise RuntimeError("Demucs did not produce expected vocal/other stems")
    return {"vocals": vocals, "other": other, "bass": bass}


def detect_beats(wav_path: Path) -> tuple[float, np.ndarray, float]:
    """Return (bpm, beat_times_sec, duration_sec) using librosa, avoiding double-time."""
    import librosa

    y, sr = librosa.load(str(wav_path), sr=22050, mono=True)
    duration = float(len(y) / sr) if sr else 0.0
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, start_bpm=80.0)
    bpm = float(np.atleast_1d(tempo)[0]) if tempo is not None else 80.0
    if not np.isfinite(bpm) or bpm < 30 or bpm > 240:
        bpm = 80.0
    while bpm > 115.0:
        bpm /= 2.0
    while bpm < 55.0:
        bpm *= 2.0
    beat_times = librosa.frames_to_time(beat_frames, sr=sr)
    return round(bpm, 1), beat_times, round(duration, 2)


def detect_chords(wav_path: Path, beat_times: np.ndarray | None = None) -> list[dict]:
    """Extract chroma from accompaniment/mix and detect timestamped chords."""
    import librosa

    y, sr = librosa.load(str(wav_path), sr=22050, mono=True)
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    frame_times = librosa.frames_to_time(np.arange(chroma.shape[1]), sr=sr)
    return detect_chords_from_chroma(chroma, frame_times, beat_times=beat_times)


def _to_monophonic_melody(notes: list[dict], merge_gap: float = 0.06) -> list[dict]:
    """Keep a clean single-voice melody line, fold octave spikes, and merge repeats."""
    if not notes:
        return []
    notes = sorted(notes, key=lambda n: (n["t0"], -n["vel"], -n["midi"]))
    kept: list[dict] = []
    for n in notes:
        if not kept:
            kept.append(dict(n))
            continue
        prev = kept[-1]
        # Skip simultaneous weaker/lower harmonic notes overlapping the current melody note
        if n["t0"] < prev["t1"] - 0.05:
            if n["vel"] > prev["vel"] + 0.15 and n["t0"] - prev["t0"] > 0.08:
                prev["t1"] = round(n["t0"], 3)
                if prev["t1"] - prev["t0"] < 0.08:
                    kept.pop()
                kept.append(dict(n))
            continue
        kept.append(dict(n))

    kept = [n for n in kept if n["t1"] - n["t0"] >= 0.08]
    if len(kept) >= 3:
        # Fold isolated octave spikes (>14 semitones from median) back toward the melody register
        med = float(np.median([n["midi"] for n in kept]))
        for n in kept:
            while n["midi"] - med > 11:
                n["midi"] -= 12
            while med - n["midi"] > 11:
                n["midi"] += 12

    # Merge identical consecutive pitch across tiny gaps after octave folding
    merged: list[dict] = []
    for n in kept:
        if merged and merged[-1]["midi"] == n["midi"] and n["t0"] - merged[-1]["t1"] <= merge_gap:
            merged[-1]["t1"] = max(merged[-1]["t1"], n["t1"])
            merged[-1]["vel"] = max(merged[-1]["vel"], n["vel"])
        else:
            merged.append(n)
    return merged


def transcribe_vocal_pyin(
    vocal_wav_path: Path,
    fmin: float = 110.0,
    fmax: float = 880.0,
    min_len_sec: float = 0.10,
) -> list[dict]:
    """Transcribe a clean monophonic singing line using librosa.pyin + median smoothing."""
    import librosa
    from scipy.ndimage import median_filter

    y, sr = librosa.load(str(vocal_wav_path), sr=22050, mono=True)
    if len(y) == 0:
        return []
    hop = 256
    f0, voiced, probs = librosa.pyin(
        y,
        fmin=fmin,
        fmax=fmax,
        sr=sr,
        hop_length=hop,
        fill_na=np.nan,
    )
    times = librosa.frames_to_time(np.arange(len(f0)), sr=sr, hop_length=hop)
    # Convert voiced frames to MIDI and smooth vibrato with a 5-frame median filter
    midi_raw = np.full(len(f0), np.nan, dtype=np.float64)
    valid = voiced & np.isfinite(f0) & (probs >= 0.35)
    midi_raw[valid] = 69.0 + 12.0 * np.log2(f0[valid] / 440.0)

    notes: list[dict] = []
    cur: dict | None = None
    # Fill tiny 1-2 frame unvoiced dips inside a sustained note
    for i in range(1, len(midi_raw) - 1):
        if np.isnan(midi_raw[i]) and np.isfinite(midi_raw[i - 1]) and np.isfinite(midi_raw[i + 1]):
            midi_raw[i] = 0.5 * (midi_raw[i - 1] + midi_raw[i + 1])

    # Median smooth over contiguous voiced runs
    finite_idx = np.where(np.isfinite(midi_raw))[0]
    if len(finite_idx):
        midi_smooth = midi_raw.copy()
        midi_smooth[finite_idx] = median_filter(midi_raw[finite_idx], size=5)
    else:
        midi_smooth = midi_raw

    for ti, m_val in zip(times, midi_smooth):
        if np.isfinite(m_val):
            m = int(round(float(m_val)))
            if m < 45 or m > 84:
                continue
            if cur and cur["midi"] == m:
                cur["t1"] = round(float(ti), 3)
            else:
                if cur and cur["t1"] - cur["t0"] >= min_len_sec:
                    notes.append(cur)
                cur = {"midi": m, "t0": round(float(ti), 3), "t1": round(float(ti) + 0.02, 3), "vel": 0.85}
        else:
            if cur and cur["t1"] - cur["t0"] >= min_len_sec:
                notes.append(cur)
            cur = None
    if cur and cur["t1"] - cur["t0"] >= min_len_sec:
        notes.append(cur)
    return _to_monophonic_melody(notes, merge_gap=0.08)


def transcribe_notes(
    wav_path: Path,
    min_len_sec: float = 0.14,
    monophonic: bool = True,
    fmin: float = 130.0,
    fmax: float = 1050.0,
    min_vel: float = 0.35,
    midi_min: int = 48,
    midi_max: int = 84,
) -> list[dict]:
    """Transcribe clean melody notes from an isolated stem using Spotify Basic Pitch (ONNX)."""
    from basic_pitch.inference import predict

    _, _, note_events = predict(
        str(wav_path),
        onset_threshold=0.68,
        frame_threshold=0.50,
        minimum_note_length=min_len_sec * 1000.0,
        minimum_frequency=fmin,
        maximum_frequency=fmax,
        melodia_trick=True,
    )
    notes: list[dict] = []
    for start_t, end_t, pitch, amp, _ in note_events:
        if end_t - start_t < min_len_sec or float(amp) < min_vel:
            continue
        midi = int(round(pitch))
        if midi < midi_min or midi > midi_max:
            continue
        notes.append({
            "midi": midi,
            "t0": round(float(start_t), 3),
            "t1": round(float(end_t), 3),
            "vel": round(float(amp), 3),
        })
    notes.sort(key=lambda n: (n["t0"], -n["midi"]))
    return _to_monophonic_melody(notes) if monophonic else notes


def transcribe_lyrics(vocal_wav_path: Path, model_size: str = "base") -> list[dict]:
    """Transcribe word-level timed lyrics from the isolated vocal stem via faster-whisper."""
    import librosa
    from faster_whisper import WhisperModel

    audio, _ = librosa.load(str(vocal_wav_path), sr=16000, mono=True)
    model = WhisperModel(model_size, device="cpu", compute_type="int8")
    segments, _ = model.transcribe(audio, word_timestamps=True)
    words: list[dict] = []
    for seg in segments:
        if seg.words:
            for w in seg.words:
                txt = (w.word or "").strip()
                if txt:
                    words.append({
                        "text": txt,
                        "t0": round(float(w.start), 3),
                        "t1": round(float(w.end), 3),
                    })
        else:
            txt = (seg.text or "").strip()
            if txt:
                words.append({
                    "text": txt,
                    "t0": round(float(seg.start), 3),
                    "t1": round(float(seg.end), 3),
                })
    return words


def trim_wav(wav_path: Path, workdir: Path, max_sec: int = 20) -> Path:
    """Trim WAV to the first `max_sec` seconds for fast CPU tuning."""
    if not max_sec or max_sec <= 0:
        return wav_path
    clipped = workdir / "clipped.wav"
    proc = subprocess.run(
        ["ffmpeg", "-y", "-i", str(wav_path), "-t", str(int(max_sec)), str(clipped)],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    if proc.returncode != 0 or not clipped.exists():
        return wav_path
    return clipped


ARENA_MODELS = (
    "nocturne",
    "atlas",
    "metronome",
    "lyra",
    "swagger",
    "virtuoso",
    "solo_piano",
    "solo_komuz",
)
VALID_SPLIT_LAYOUTS = ("2_hand", "3_way")
VALID_LH_STYLES = ("balanced", "grand", "bass_chords", "simple", "power_octaves")


def _handsplit_root() -> Path:
    env_src = os.environ.get("HANDSPLIT_SRC")
    if env_src:
        p = Path(env_src).resolve()
        return p.parent if p.name == "src" else p
    return Path.home() / ".gemini" / "antigravity" / "scratch" / "piano-transcriber"


def _ensure_handsplit_on_path() -> Path:
    """Ensure HandSplit Studio's src/ package is importable and return its path."""
    env_src = os.environ.get("HANDSPLIT_SRC")
    src_dir = Path(env_src).resolve() if env_src else (_handsplit_root() / "src")
    if not src_dir.exists():
        raise RuntimeError(f"HandSplit Studio source not found at {src_dir}. Set HANDSPLIT_SRC.")
    src_str = str(src_dir)
    if src_str not in sys.path:
        sys.path.insert(0, src_str)
    return src_dir


def _chord_notes_komuz_range(root_pc: int, quality: str) -> list[int]:
    third = 4 if quality == "major" else 3
    base = 48 + (root_pc % 12)
    notes = [base, base + third, base + 7]
    return [p - 12 if p > 64 else p for p in notes]


def score_result_to_komuz_bundle(score, vocal_active_hbs: set[int] | None = None) -> dict:
    """Convert a HandSplit Studio ScoreResult into a beat-exact KomuzLab transcription bundle."""
    grid = score.grid
    spm = max(1, grid.slots_per_measure)
    half = max(1, spm // 2)

    # Identify bars containing lyrics as fallback signal when vocal_active_hbs isn't passed
    lyric_bars = {(int(s) // spm) + 1 for s in score.lyrics.keys()}
    raw_vocal = list(getattr(score, "vocal_notes", None) or [])
    mode_name = str(getattr(score, "mode", "") or "")
    is_solo_inst = mode_name in ("solo_piano", "solo_komuz")

    vocal_notes: list[dict] = []
    lead_notes: list[dict] = []

    def _top_by_slot(notes_seq) -> dict[int, object]:
        by_s: dict[int, object] = {}
        for n in notes_seq:
            s = n.start_slot if n.start_slot is not None else grid.time_to_slot(n.start_s)
            prev = by_s.get(s)
            if prev is None or n.pitch > prev.pitch:
                by_s[s] = n
        return by_s

    def _note_to_ev(s: int, n) -> dict:
        dur_slots = n.duration_slots if n.duration_slots is not None else max(1, grid.time_to_slot(n.end_s) - s)
        return {
            "midi": int(n.pitch),
            "t0": round(float(n.start_s), 3),
            "t1": round(float(n.end_s), 3),
            "beat": round(s / 4.0, 3),
            "dur": round(dur_slots / 4.0, 3),
            "vel": round(max(0.1, min(1.0, float(n.velocity) / 127.0)), 3),
        }

    if raw_vocal:
        # True 3-Way Split: dedicated isolated vocal melody + dedicated instrumental lead
        voc_by_slot = _top_by_slot(raw_vocal)
        lead_by_slot = _top_by_slot(score.rh_notes)
        vocal_notes = [_note_to_ev(s, voc_by_slot[s]) for s in sorted(voc_by_slot.keys())]
        lead_notes = [_note_to_ev(s, lead_by_slot[s]) for s in sorted(lead_by_slot.keys())]
    else:
        rh_by_slot = _top_by_slot(score.rh_notes)
        for s in sorted(rh_by_slot.keys()):
            ev = _note_to_ev(s, rh_by_slot[s])
            if is_solo_inst:
                lead_notes.append(ev)
                continue
            hb = s // half
            bar = (s // spm) + 1
            is_vocal = (hb in vocal_active_hbs) if vocal_active_hbs is not None else (bar in lyric_bars)
            if is_vocal:
                vocal_notes.append(ev)
            else:
                lead_notes.append(ev)

    # Lowest LH note per unique start slot as bassline
    lh_by_slot: dict[int, object] = {}
    for n in score.lh_notes:
        s = n.start_slot if n.start_slot is not None else grid.time_to_slot(n.start_s)
        prev = lh_by_slot.get(s)
        if prev is None or n.pitch < prev.pitch:
            lh_by_slot[s] = n

    bass_notes: list[dict] = []
    for s in sorted(lh_by_slot.keys()):
        n = lh_by_slot[s]
        dur_slots = n.duration_slots if n.duration_slots is not None else max(1, grid.time_to_slot(n.end_s) - s)
        bass_notes.append(
            {
                "midi": int(n.pitch),
                "t0": round(float(n.start_s), 3),
                "t1": round(float(n.end_s), 3),
                "beat": round(s / 4.0, 3),
                "dur": round(dur_slots / 4.0, 3),
                "vel": round(max(0.1, min(1.0, float(n.velocity) / 127.0)), 3),
            }
        )

    chords: list[dict] = []
    for c in score.chords:
        beat0 = (c.measure - 1) * grid.beats_per_measure + (c.beat - 1.0)
        s0 = int(round(beat0 * 4))
        s1 = s0 + half
        chords.append(
            {
                "name": c.symbol,
                "beat": round(beat0, 3),
                "dur": round(half / 4.0, 3),
                "t0": round(grid.slot_to_time(s0), 3),
                "t1": round(grid.slot_to_time(s1), 3),
                "notes": _chord_notes_komuz_range(c.root_pc, c.quality),
            }
        )

    lyrics: list[dict] = []
    for s, ev in sorted(score.lyrics.items()):
        t0 = grid.slot_to_time(int(s))
        lyrics.append(
            {
                "text": ev.text,
                "beat": round(int(s) / 4.0, 3),
                "t0": round(t0, 3),
                "t1": round(t0 + 0.15, 3),
            }
        )

    return {
        "title": score.title,
        "bpm": int(score.bpm),
        "key": score.key_signature.name,
        "model": score.mode,
        "model_codename": score.model_codename or score.mode.upper(),
        "split_layout": str(getattr(score, "split_layout", "3_way" if raw_vocal else "2_hand")),
        "lyrics_source": str(getattr(score, "lyrics_source", "") or ""),
        "ts": [int(grid.beats_per_measure), 4],
        "duration": round(float(grid.duration_s), 2),
        "downbeat_offset_s": round(float(grid.downbeat_offset_s), 4),
        "tracks": {
            "vocal": vocal_notes,
            "lead": lead_notes,
            "bass": bass_notes,
            "chords": chords,
        },
        "lyrics": lyrics,
    }


def score_data_json_to_komuz_bundle(data: dict) -> dict:
    """Convert a cached HandSplit Studio score_data.json dict into a KomuzLab bundle (<100 ms)."""
    spm = max(1, int(data.get("slots_per_measure", 16)))
    half = max(1, spm // 2)
    bpm = int(data.get("bpm", 120))
    bpm_div = max(1, int(data.get("beats_per_measure", 4)))
    slot_times = data.get("slot_times") or []

    def _slot_t(s: int) -> float:
        if 0 <= s < len(slot_times):
            return float(slot_times[s])
        return round(float(data.get("downbeat_offset_s", 0.0)) + s * (60.0 / max(1, bpm) / 4.0), 4)

    lyrics_raw = data.get("lyrics") or []
    lyric_bars = {(int(l["slot"]) // spm) + 1 for l in lyrics_raw if l.get("slot") is not None}
    raw_vocal_json = data.get("vocal_notes") or []
    mode = str(data.get("mode", "nocturne"))
    is_solo_inst = mode in ("solo_piano", "solo_komuz")

    def _top_json_by_slot(items: list[dict]) -> dict[int, dict]:
        by_s: dict[int, dict] = {}
        for n in items:
            s = int(n["slot"])
            prev = by_s.get(s)
            if prev is None or int(n["pitch"]) > int(prev["pitch"]):
                by_s[s] = n
        return by_s

    def _json_note_to_ev(s: int, n: dict) -> dict:
        dur_slots = max(1, int(n.get("dur", 1)))
        return {
            "midi": int(n["pitch"]),
            "t0": round(float(n["start_s"]), 3),
            "t1": round(float(n["end_s"]), 3),
            "beat": round(s / 4.0, 3),
            "dur": round(dur_slots / 4.0, 3),
            "vel": round(max(0.1, min(1.0, float(n.get("velocity", 90)) / 127.0)), 3),
        }

    vocal_notes: list[dict] = []
    lead_notes: list[dict] = []
    if raw_vocal_json:
        voc_by_slot = _top_json_by_slot(raw_vocal_json)
        lead_by_slot = _top_json_by_slot(data.get("rh_notes") or [])
        vocal_notes = [_json_note_to_ev(s, voc_by_slot[s]) for s in sorted(voc_by_slot.keys())]
        lead_notes = [_json_note_to_ev(s, lead_by_slot[s]) for s in sorted(lead_by_slot.keys())]
    else:
        rh_by_slot = _top_json_by_slot(data.get("rh_notes") or [])
        for s in sorted(rh_by_slot.keys()):
            ev = _json_note_to_ev(s, rh_by_slot[s])
            if is_solo_inst:
                lead_notes.append(ev)
                continue
            bar = (s // spm) + 1
            if bar in lyric_bars:
                vocal_notes.append(ev)
            else:
                lead_notes.append(ev)

    lh_by_slot: dict[int, dict] = {}
    for n in data.get("lh_notes") or []:
        s = int(n["slot"])
        prev = lh_by_slot.get(s)
        if prev is None or int(n["pitch"]) < int(prev["pitch"]):
            lh_by_slot[s] = n

    bass_notes = [
        {
            "midi": int(lh_by_slot[s]["pitch"]),
            "t0": round(float(lh_by_slot[s]["start_s"]), 3),
            "t1": round(float(lh_by_slot[s]["end_s"]), 3),
            "beat": round(s / 4.0, 3),
            "dur": round(max(1, int(lh_by_slot[s].get("dur", 1))) / 4.0, 3),
            "vel": round(max(0.1, min(1.0, float(lh_by_slot[s].get("velocity", 72)) / 127.0)), 3),
        }
        for s in sorted(lh_by_slot.keys())
    ]

    pc_map = {
        "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
        "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
    }
    chords: list[dict] = []
    for c in data.get("chords") or []:
        sym = str(c["symbol"])
        qual = "minor" if sym.endswith("m") else "major"
        root_name = sym[:-1] if qual == "minor" else sym
        root_pc = pc_map.get(root_name, 0)
        beat0 = (int(c["measure"]) - 1) * bpm_div + (float(c["beat"]) - 1.0)
        s0 = int(round(beat0 * 4))
        chords.append(
            {
                "name": sym,
                "beat": round(beat0, 3),
                "dur": round(half / 4.0, 3),
                "t0": round(_slot_t(s0), 3),
                "t1": round(_slot_t(s0 + half), 3),
                "notes": _chord_notes_komuz_range(root_pc, qual),
            }
        )

    lyrics = [
        {
            "text": str(l["text"]),
            "beat": round(int(l["slot"]) / 4.0, 3),
            "t0": round(float(l.get("start_s", _slot_t(int(l["slot"])))), 3),
            "t1": round(float(l.get("start_s", _slot_t(int(l["slot"])))) + 0.15, 3),
        }
        for l in lyrics_raw
        if l.get("slot") is not None
    ]

    return {
        "title": str(data.get("title", "Transcribed Song")),
        "bpm": bpm,
        "key": str(data.get("key", "")),
        "model": mode,
        "model_codename": str(data.get("model_codename") or mode.upper()),
        "split_layout": str(data.get("split_layout") or ("3_way" if raw_vocal_json else "2_hand")),
        "lyrics_source": str(data.get("lyrics_source") or ""),
        "ts": [bpm_div, 4],
        "duration": round(float(data.get("duration_s", 0.0)), 2),
        "downbeat_offset_s": round(float(data.get("downbeat_offset_s", 0.0)), 4),
        "tracks": {
            "vocal": vocal_notes,
            "lead": lead_notes,
            "bass": bass_notes,
            "chords": chords,
        },
        "lyrics": lyrics,
    }


def _vocal_active_hbs_from_wav(vocals_wav: Path, grid) -> set[int]:
    if not vocals_wav.exists():
        return set()
    import librosa

    y, sr = librosa.load(str(vocals_wav), sr=22050, mono=True)
    if y.size == 0:
        return set()
    half = max(1, grid.slots_per_measure // 2)
    rms_vals: list[float] = []
    for hb in range(grid.num_measures * 2):
        t0 = grid.slot_to_time(hb * half)
        t1 = grid.slot_to_time((hb + 1) * half)
        i0 = max(0, min(len(y) - 1, int(t0 * sr)))
        i1 = max(i0 + 1, min(len(y), int(t1 * sr)))
        seg = y[i0:i1]
        rms_vals.append(float(np.sqrt(np.mean(seg.astype(np.float64) ** 2))))
    thresh = max(0.012, 0.16 * (max(rms_vals) if rms_vals else 0.0))
    return {hb for hb, rms in enumerate(rms_vals) if rms >= thresh}


def transcribe_with_arena(
    wav_path: Path,
    title: str,
    workdir: Path,
    model: str = "nocturne",
    max_sec: int | None = 35,
    split_layout: str = "3_way",
    lh_style: str = "balanced",
    custom_lyrics: str = "",
) -> dict:
    """Run HandSplit Studio's Arena / Transkun / Komuz engine and return a KomuzLab bundle."""
    chosen = (model or "nocturne").strip().lower()
    if chosen not in ARENA_MODELS:
        raise ValueError(f"Unsupported model: {chosen!r}. Choose one of: {', '.join(ARENA_MODELS)}")
    eff_layout = "2_hand" if chosen in ("solo_piano", "solo_komuz") else (split_layout or "3_way").strip().lower()
    if eff_layout not in VALID_SPLIT_LAYOUTS:
        raise ValueError(f"Unsupported split_layout: {eff_layout!r}. Choose one of: {', '.join(VALID_SPLIT_LAYOUTS)}")
    eff_lh = (lh_style or "balanced").strip().lower()
    if eff_lh not in VALID_LH_STYLES:
        raise ValueError(f"Unsupported lh_style: {eff_lh!r}. Choose one of: {', '.join(VALID_LH_STYLES)}")
    _ensure_handsplit_on_path()
    from piano_transcriber.models import JobConfig
    from piano_transcriber.pipeline import run_transcription

    src_wav = trim_wav(wav_path, workdir, max_sec=max_sec) if max_sec and max_sec > 0 else wav_path
    job_dir = workdir / "arena_job"
    include_lyrics = chosen not in ("solo_piano", "solo_komuz")
    cfg = JobConfig(
        mode=chosen,  # type: ignore[arg-type]
        lh_style=eff_lh,  # type: ignore[arg-type]
        split_layout=eff_layout,  # type: ignore[arg-type]
        include_lyrics=include_lyrics,
        custom_lyrics=(custom_lyrics or "").strip(),
    )
    score = run_transcription(src_wav, job_dir, cfg, title=title)
    voc_hbs = _vocal_active_hbs_from_wav(job_dir / "stems" / "vocals.wav", score.grid) if include_lyrics else set()
    return score_result_to_komuz_bundle(score, vocal_active_hbs=voc_hbs if voc_hbs else None)


def transcribe_song(
    wav_path: Path,
    title: str,
    workdir: Path,
    max_sec: int | None = 20,
    model: str | None = None,
    split_layout: str = "3_way",
    lh_style: str = "balanced",
    custom_lyrics: str = "",
) -> dict:
    """Run the transcription pipeline (Arena when model is given, legacy fallback otherwise)."""
    if model:
        return transcribe_with_arena(
            wav_path,
            title,
            workdir,
            model=model,
            max_sec=max_sec,
            split_layout=split_layout,
            lh_style=lh_style,
            custom_lyrics=custom_lyrics,
        )
    if max_sec and max_sec > 0:
        wav_path = trim_wav(wav_path, workdir, max_sec=max_sec)
    stems = separate_stems(wav_path, workdir)
    bpm, beat_times, duration = detect_beats(wav_path)
    vocal_notes = transcribe_vocal_pyin(stems["vocals"])
    lead_notes = transcribe_notes(stems["other"])
    bass_path = stems.get("bass")
    bass_notes = (
        transcribe_notes(bass_path, min_len_sec=0.10, fmin=45.0, fmax=280.0, min_vel=0.28, midi_min=36, midi_max=67)
        if bass_path and bass_path.exists()
        else []
    )
    chords = detect_chords(stems["other"], beat_times=beat_times)
    lyrics = transcribe_lyrics(stems["vocals"])

    return {
        "title": title,
        "bpm": int(round(bpm)),
        "ts": [4, 4],
        "duration": duration,
        "tracks": {
            "vocal": vocal_notes,
            "lead": lead_notes,
            "bass": bass_notes,
            "chords": chords,
        },
        "lyrics": lyrics,
    }
