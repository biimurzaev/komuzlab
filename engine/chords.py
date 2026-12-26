"""Chord recognition from chroma frames (pure numpy/scipy, no C++ Vamp plugins)."""
from __future__ import annotations

import numpy as np

PITCH_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

# (suffix, intervals_from_root)
CHORD_TEMPLATES: list[tuple[str, tuple[int, ...]]] = [
    ("", (0, 4, 7)),       # major
    ("m", (0, 3, 7)),      # minor
    ("7", (0, 4, 7, 10)),  # dominant 7
]


def _build_template_matrix() -> tuple[list[str], np.ndarray, list[list[int]]]:
    labels: list[str] = []
    rows: list[np.ndarray] = []
    midi_lists: list[list[int]] = []
    for root in range(12):
        for suffix, intervals in CHORD_TEMPLATES:
            vec = np.zeros(12, dtype=np.float64)
            for iv in intervals:
                vec[(root + iv) % 12] = 1.0
            vec /= np.linalg.norm(vec)
            labels.append(f"{PITCH_NAMES[root]}{suffix}")
            rows.append(vec)
            # Voicing around C3..B3 (MIDI 48..59) for playable/clean chord notes
            base = 48 + root
            midi_lists.append([base + iv for iv in intervals])
    return labels, np.vstack(rows), midi_lists


_LABELS, _TEMPLATES, _MIDIS = _build_template_matrix()


def detect_chords_from_chroma(
    chroma: np.ndarray,
    frame_times: np.ndarray,
    beat_times: np.ndarray | None = None,
    min_energy: float = 1e-4,
) -> list[dict]:
    """Match 12xN chroma matrix against major/minor/7th templates and merge consecutive chords."""
    if chroma.ndim != 2 or chroma.shape[0] != 12 or chroma.shape[1] == 0:
        return []

    n_frames = chroma.shape[1]
    if beat_times is not None and len(beat_times) >= 2:
        segments = [(float(beat_times[i]), float(beat_times[i + 1])) for i in range(len(beat_times) - 1)]
        if float(frame_times[-1]) > float(beat_times[-1]):
            segments.append((float(beat_times[-1]), float(frame_times[-1])))
    else:
        step = 1.0
        t_end = float(frame_times[-1]) if len(frame_times) else 0.0
        t = 0.0
        segments = []
        while t < t_end:
            segments.append((t, min(t_end, t + step)))
            t += step

    raw: list[dict] = []
    for t0, t1 in segments:
        mask = (frame_times >= t0) & (frame_times < t1)
        if not np.any(mask):
            continue
        seg_vec = np.mean(chroma[:, mask], axis=1)
        norm = float(np.linalg.norm(seg_vec))
        if norm < min_energy:
            continue
        scores = _TEMPLATES @ (seg_vec / norm)
        best_idx = int(np.argmax(scores))
        raw.append({
            "name": _LABELS[best_idx],
            "t0": round(t0, 3),
            "t1": round(t1, 3),
            "notes": _MIDIS[best_idx],
        })

    # Merge consecutive identical chords, then absorb tiny (< 1.2s) transitional flickers
    merged: list[dict] = []
    for item in raw:
        if merged and merged[-1]["name"] == item["name"] and abs(merged[-1]["t1"] - item["t0"]) < 0.05:
            merged[-1]["t1"] = item["t1"]
        else:
            merged.append(dict(item))

    if len(merged) >= 3:
        cleaned: list[dict] = [merged[0]]
        for i in range(1, len(merged) - 1):
            cur = merged[i]
            dur = cur["t1"] - cur["t0"]
            if dur < 1.2 and cleaned[-1]["name"] == merged[i + 1]["name"]:
                cleaned[-1]["t1"] = cur["t1"]
            else:
                cleaned.append(cur)
        cleaned.append(merged[-1])
        # Re-merge any adjacent identical chords created by absorbing flickers
        final: list[dict] = []
        for item in cleaned:
            if final and final[-1]["name"] == item["name"]:
                final[-1]["t1"] = item["t1"]
            else:
                final.append(item)
        return final
    return merged
