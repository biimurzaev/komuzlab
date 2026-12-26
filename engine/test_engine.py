"""Unit tests for KomuzLab transcription engine (offline, no ML model downloads)."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

from engine.chords import detect_chords_from_chroma
from engine.pipeline import transcribe_song
from engine.url_guard import validate_media_url


class TestUrlGuard(unittest.TestCase):
    def test_accepts_public_https(self):
        url = validate_media_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        self.assertTrue(url.startswith("https://"))

    def test_rejects_local_and_file_schemes(self):
        for bad in [
            "file:///C:/Windows/System32/cmd.exe",
            "http://127.0.0.1:8765/health",
            "http://localhost:5173/komuzlab.html",
            "http://192.168.1.1/admin",
            "javascript:alert(1)",
            "",
        ]:
            with self.assertRaises(ValueError):
                validate_media_url(bad)


class TestChordDetection(unittest.TestCase):
    def test_detects_c_major_then_a_minor(self):
        # 20 frames over 2 seconds: first 10 frames C-E-G, next 10 frames A-C-E
        chroma = np.zeros((12, 20), dtype=np.float64)
        for pc in (0, 4, 7):  # C, E, G
            chroma[pc, :10] = 1.0
        for pc in (9, 0, 4):  # A, C, E
            chroma[pc, 10:] = 1.0
        times = np.linspace(0.0, 1.9, 20)
        chords = detect_chords_from_chroma(chroma, times, beat_times=np.array([0.0, 1.0, 2.0]))
        self.assertEqual([c["name"] for c in chords], ["C", "Am"])


class TestPipelineContract(unittest.TestCase):
    def test_transcribe_song_combines_all_tracks(self):
        with tempfile.TemporaryDirectory() as tmp:
            workdir = Path(tmp)
            wav = workdir / "song.wav"
            wav.write_bytes(b"RIFF")

            fake_stems = {
                "vocals": workdir / "vocals.wav",
                "other": workdir / "other.wav",
                "bass": workdir / "bass.wav",
                "drums": workdir / "drums.wav",
            }
            with (
                patch("engine.pipeline.separate_stems", return_value=fake_stems),
                patch("engine.pipeline.detect_beats", return_value=(120.0, np.array([0.0, 0.5, 1.0]), 10.0)),
                patch(
                    "engine.pipeline.transcribe_vocal_pyin",
                    return_value=[{"midi": 64, "t0": 0.0, "t1": 0.5, "vel": 0.9}],
                ),
                patch(
                    "engine.pipeline.transcribe_notes",
                    return_value=[{"midi": 67, "t0": 0.0, "t1": 0.5, "vel": 0.8}],
                ),
                patch(
                    "engine.pipeline.detect_chords",
                    return_value=[{"name": "C", "t0": 0.0, "t1": 2.0, "notes": [48, 52, 55]}],
                ),
                patch(
                    "engine.pipeline.transcribe_lyrics",
                    return_value=[{"text": "hello", "t0": 0.05, "t1": 0.45}],
                ),
            ):
                res = transcribe_song(wav, "Test Song", workdir)

            self.assertEqual(res["title"], "Test Song")
            self.assertEqual(res["bpm"], 120)
            self.assertEqual(res["tracks"]["vocal"][0]["midi"], 64)
            self.assertEqual(res["tracks"]["lead"][0]["midi"], 67)
            self.assertEqual(res["tracks"]["chords"][0]["name"], "C")
            self.assertEqual(res["lyrics"][0]["text"], "hello")


class TestArenaBridge(unittest.TestCase):
    def test_score_result_to_komuz_bundle_preserves_grid_beats_and_separates_voices(self):
        from engine.pipeline import _ensure_handsplit_on_path, score_result_to_komuz_bundle

        _ensure_handsplit_on_path()
        from piano_transcriber.models import ChordEvent, KeySignature, LyricEvent, NoteEvent, RhythmGrid, ScoreResult

        slot_times = [i * 0.125 for i in range(33)]
        grid = RhythmGrid(bpm=120, beat_times=slot_times[::4], slot_times=slot_times, duration_s=4.0, downbeat_offset_s=0.0)
        key_sig = KeySignature(tonic_pc=8, mode="minor", fifths=5, name="G# minor")
        rh = [
            NoteEvent(start_s=0.0, end_s=0.5, pitch=63, velocity=92, hand="R", start_slot=0, duration_slots=4),  # intro lead
            NoteEvent(start_s=1.0, end_s=1.25, pitch=75, velocity=95, hand="R", start_slot=8, duration_slots=2),  # vocal hb 1
            NoteEvent(start_s=1.0, end_s=1.25, pitch=68, velocity=78, hand="R", start_slot=8, duration_slots=2),  # lower harmony
        ]
        lh = [
            NoteEvent(start_s=0.0, end_s=1.0, pitch=44, velocity=72, hand="L", start_slot=0, duration_slots=8),
            NoteEvent(start_s=0.0, end_s=1.0, pitch=56, velocity=68, hand="L", start_slot=0, duration_slots=8),
        ]
        chords = [ChordEvent(measure=1, beat=1.0, root_pc=8, quality="minor", symbol="G#m")]
        lyrics = {8: LyricEvent(start_s=1.0, text="mi", syllabic="single", slot=8)}
        score = ScoreResult(
            title="Mirage",
            bpm=120,
            key_signature=key_sig,
            grid=grid,
            rh_notes=rh,
            lh_notes=lh,
            chords=chords,
            lyrics=lyrics,
            mode="nocturne",
            model_codename="NOCTURNE",
        )
        bundle = score_result_to_komuz_bundle(score, vocal_active_hbs={1})
        self.assertEqual(bundle["model_codename"], "NOCTURNE")
        self.assertEqual(bundle["key"], "G# minor")
        self.assertEqual(bundle["tracks"]["lead"][0]["midi"], 63)
        self.assertEqual(bundle["tracks"]["lead"][0]["beat"], 0.0)
        self.assertEqual(bundle["tracks"]["lead"][0]["dur"], 1.0)
        self.assertEqual(bundle["tracks"]["vocal"][0]["midi"], 75)
        self.assertEqual(bundle["tracks"]["vocal"][0]["beat"], 2.0)
        self.assertEqual(bundle["tracks"]["vocal"][0]["dur"], 0.5)
        self.assertEqual(bundle["tracks"]["bass"][0]["midi"], 44)
        self.assertEqual(bundle["tracks"]["chords"][0]["name"], "G#m")
        self.assertEqual(bundle["lyrics"][0]["text"], "mi")
        self.assertEqual(bundle["lyrics"][0]["beat"], 2.0)


if __name__ == "__main__":
    unittest.main()
