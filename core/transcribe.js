/* KomuzLab mix-and-match transcription core: engine JSON -> mel + KScore with lyrics & chords. No DOM.
   Works in Node (module.exports) and in the page (self.KTranscribe). */
(function (root) {
  'use strict';

  const KOMUZ_LOW = 48;  // C3 (safe low end for open strings)
  const KOMUZ_HIGH = 73; // C#5 (top comfortable fret on Si string)
  const KOMUZ_CENTER = 61; // C#4 (sweet spot of Komuz Position 1-3)

  function quantizeBeat(sec, bpm, step) {
    const b = (sec * bpm) / 60;
    return Math.max(0, Math.round(b / step) * step);
  }

  function clampBeats(b, step) {
    const q = Math.round(b / step) * step;
    return Math.min(4, Math.max(step, q));
  }

  /**
   * Pick ONE whole-track octave shift k in [-3..3] so every stepwise interval stays intact
   * (never folds individual notes one-by-one, which would tear melodies across the Komuz neck).
   */
  function chooseOctaveShift(notes) {
    const pitches = [];
    for (const n of notes) {
      if (n != null && typeof n.midi === 'number' && Number.isFinite(n.midi)) {
        pitches.push(Math.round(n.midi));
      }
    }
    if (!pitches.length) return 0;
    if (pitches.every((p) => p >= KOMUZ_LOW && p <= KOMUZ_HIGH)) return 0;

    let bestK = 0;
    let bestInRange = -1;
    let bestDist = Infinity;
    const sortedBase = pitches.slice().sort((a, b) => a - b);
    const medBase = sortedBase[Math.floor(sortedBase.length / 2)];
    for (const k of [0, -1, 1, -2, 2, -3, 3]) {
      let inRange = 0;
      for (const p of pitches) {
        const sp = p + 12 * k;
        if (sp >= KOMUZ_LOW && sp <= KOMUZ_HIGH) inRange++;
      }
      const dist = Math.abs((medBase + 12 * k) - KOMUZ_CENTER);
      if (inRange > bestInRange || (inRange === bestInRange && dist < bestDist - 0.1)) {
        bestInRange = inRange;
        bestDist = dist;
        bestK = k;
      }
    }
    return bestK;
  }

  function _noteBeatAndDur(n, bpm, step) {
    if (typeof n.beat === 'number' && Number.isFinite(n.beat)) {
      const b0 = Math.max(0, Math.round(n.beat / step) * step);
      const rawDur = (typeof n.dur === 'number' && Number.isFinite(n.dur) && n.dur > 0) ? n.dur : step;
      return { b0, dur: clampBeats(rawDur, step) };
    }
    const b0 = quantizeBeat(Number(n.t0) || 0, bpm, step);
    const b1 = quantizeBeat(Number(n.t1) || (Number(n.t0) || 0) + 0.25, bpm, step);
    return { b0, dur: clampBeats(Math.max(step, b1 - b0), step) };
  }

  /**
   * Combine selected tracks from an engine bundle into quantized events, `mel`, and `KScore`.
   * @param {object} bundle - { title, bpm, ts, tracks: { vocal, lead, bass, chords }, lyrics }
   * @param {object} opts - { vocal, lead, bass, chords, lyrics, chordNotes, grid }
   * @param {object} KScore - KScore module (optional in Node if passed, uses root.KScore in browser)
   */
  function mixTracks(bundle, opts, KScore) {
    KScore = KScore || root.KScore;
    opts = opts || {};
    const bpm = Math.max(30, Math.min(240, Number(bundle && bundle.bpm) || 90));
    const ts = (bundle && Array.isArray(bundle.ts) && bundle.ts.length === 2) ? bundle.ts.slice() : [4, 4];
    const step = opts.grid === 0.5 ? 0.5 : 0.25;
    const tracks = (bundle && bundle.tracks) || {};

    const useVocal = opts.vocal !== false;
    const useLead = opts.lead !== false;
    const useBass = !!opts.bass;
    const useChords = opts.chords !== false;
    const useLyrics = opts.lyrics !== false;
    const includeChordNotes = opts.chordNotes != null ? !!opts.chordNotes : (!useVocal && !useLead && !useBass && useChords);

    // Compute ONE whole-track octave shift from the primary voice (vocal leads whenever present,
    // so stray high synth notes in `lead` never drag the whole vocal melody down an octave!)
    const melodyPool = [];
    if (useVocal && Array.isArray(tracks.vocal) && tracks.vocal.length) {
      melodyPool.push(...tracks.vocal);
    } else if (useLead && Array.isArray(tracks.lead)) {
      melodyPool.push(...tracks.lead);
    }
    const melodyShift = chooseOctaveShift(melodyPool) * 12;

    // Collect note events by quantized onset beat
    const bucket = new Map(); // beat -> { beat, midis: Set, dur, hasVocal, lyric, chord }
    const ensure = (b) => {
      const k = Math.round(b * 1000) / 1000;
      if (!bucket.has(k)) bucket.set(k, { beat: k, midis: new Set(), dur: step, hasVocal: false, lyric: null, chord: null });
      return bucket.get(k);
    };

    const addMelodyNotes = (arr, isVocal) => {
      if (!Array.isArray(arr)) return;
      for (const n of arr) {
        if (n == null || typeof n.midi !== 'number') continue;
        const midi = Math.round(n.midi) + melodyShift;
        const { b0, dur } = _noteBeatAndDur(n, bpm, step);
        const cell = ensure(b0);
        // Voice priority: never let a stray synth/lead note hijack an active vocal melody slot!
        if (!isVocal && useVocal && cell.hasVocal) continue;
        if (cell.midis.size > 0) {
          const top = Math.max(...cell.midis);
          if (midi > top) {
            cell.midis.clear();
            cell.midis.add(midi);
          }
        } else {
          cell.midis.add(midi);
        }
        if (isVocal) cell.hasVocal = true;
        if (dur > cell.dur) cell.dur = dur;
      }
    };

    if (useVocal) addMelodyNotes(tracks.vocal, true);
    if (useLead) addMelodyNotes(tracks.lead, false);

    // Add bassline strictly BELOW the melody and capped to 3 total komuz strings
    if (useBass && Array.isArray(tracks.bass)) {
      const hasMelody = useVocal || useLead;
      for (const n of tracks.bass) {
        if (n == null || typeof n.midi !== 'number') continue;
        let midi = Math.round(n.midi);
        const { b0, dur } = _noteBeatAndDur(n, bpm, step);
        const cell = ensure(b0);
        if (hasMelody && cell.midis.size > 0) {
          const top = Math.max(...cell.midis);
          while (midi >= top && midi - 12 >= 36) midi -= 12;
          if (midi >= top) continue;
          if (cell.midis.size >= 3) continue;
          cell.midis.add(midi);
        } else {
          while (midi < 44) midi += 12;
          while (midi > 64) midi -= 12;
          if (cell.midis.size < 3) cell.midis.add(midi);
        }
        if (dur > cell.dur) cell.dur = dur;
      }
    }

    if (useChords && Array.isArray(tracks.chords)) {
      for (const c of tracks.chords) {
        if (!c || !c.name) continue;
        const { b0, dur: cDur } = _noteBeatAndDur(c, bpm, step);
        const b1 = b0 + Math.max(step, cDur);
        const cell = ensure(b0);
        if (!cell.chord) cell.chord = String(c.name);
        if (includeChordNotes && Array.isArray(c.notes) && c.notes.length) {
          if (!useVocal && !useLead) {
            // Chords-only mode: keep up to 3-string chord voicings
            for (const m of c.notes.slice(0, 3)) cell.midis.add(Math.round(m));
            if (cDur > cell.dur) cell.dur = cDur;
          } else {
            // Keep harmony tones strictly below the melody (<= 3 komuz strings)
            const span = Math.max(1, b1 - b0);
            const arpStep = span >= 2 ? 0.5 : step;
            c.notes.forEach((m, idx) => {
              const ab = b0 + idx * arpStep;
              if (ab >= b1 - 1e-6) return;
              const acell = ensure(ab);
              const mm = Math.round(m);
              if (acell.midis.size === 0) {
                acell.midis.add(mm);
              } else if (acell.midis.size < 3) {
                const top = Math.max(...acell.midis);
                if (mm < top) acell.midis.add(mm);
              }
              if (idx === 0 && !acell.chord) acell.chord = String(c.name);
            });
          }
        }
      }
    }

    // Sort buckets by beat and drop empty note buckets unless they carry a chord/lyric
    const sorted = Array.from(bucket.values())
      .filter((x) => x.midis.size > 0)
      .sort((a, b) => a.beat - b.beat);

    // Attach lyrics to the nearest note event at or near each word's beat
    if (useLyrics && Array.isArray(bundle && bundle.lyrics) && sorted.length) {
      for (const w of bundle.lyrics) {
        const txt = w && typeof w.text === 'string' ? w.text.trim() : '';
        if (!txt) continue;
        const wb = (typeof w.beat === 'number' && Number.isFinite(w.beat))
          ? w.beat
          : ((Number(w.t0) || 0) * bpm / 60);
        let best = null;
        let bestDist = Infinity;
        for (const ev of sorted) {
          const d = Math.abs(ev.beat - wb);
          if (d < bestDist) { bestDist = d; best = ev; }
        }
        if (best && bestDist <= 2.0) {
          best.lyric = best.lyric ? best.lyric + ' ' + txt : txt;
        }
      }
    }

    // If chords are enabled and a chord fell on a beat without a note, attach its label to the nearest note
    if (useChords && Array.isArray(tracks.chords) && sorted.length) {
      for (const c of tracks.chords) {
        if (!c || !c.name) continue;
        const cb = (typeof c.beat === 'number' && Number.isFinite(c.beat))
          ? Math.max(0, Math.round(c.beat / step) * step)
          : quantizeBeat(Number(c.t0) || 0, bpm, step);
        const exact = sorted.find((x) => x.beat === cb);
        if (exact) {
          if (!exact.chord) exact.chord = String(c.name);
        } else {
          let nearest = null;
          let bestD = Infinity;
          for (const ev of sorted) {
            const d = Math.abs(ev.beat - cb);
            if (d < bestD) { bestD = d; nearest = ev; }
          }
          if (nearest && bestD <= 1.0 && !nearest.chord) nearest.chord = String(c.name);
        }
      }
    }

    // Build contiguous mel events with explicit rests so notes stay at their real beats
    const events = [];
    const mel = [];
    let cursorBeat = 0;
    const pushRest = (gap) => {
      let left = Math.round(gap / step) * step;
      while (left >= step - 1e-6) {
        const chunk = Math.min(4, left);
        events.push({ ps: [], beats: chunk, rest: true, lyric: null, chord: null });
        mel.push([[], chunk, null, false]);
        left = Math.round((left - chunk) / step) * step;
      }
    };
    for (let i = 0; i < sorted.length; i++) {
      const cur = sorted[i];
      if (cur.beat > cursorBeat + step * 0.5) {
        pushRest(cur.beat - cursorBeat);
        cursorBeat = cur.beat;
      }
      const next = sorted[i + 1];
      let dur = cur.dur;
      if (next) {
        const gap = Math.max(step, Math.round((next.beat - cursorBeat) / step) * step);
        dur = Math.min(dur, gap);
      }
      dur = clampBeats(dur, step);
      const ps = Array.from(cur.midis).sort((a, b) => b - a).slice(0, 3);
      events.push({ ps, beats: dur, lyric: cur.lyric, chord: cur.chord });
      mel.push([ps, dur, null, false]);
      cursorBeat = Math.round((cursorBeat + dur) / step) * step;
    }

    let score = null;
    if (KScore && mel.length) {
      score = KScore.fromMel(mel, { ts, tempo: bpm });
      let evIdx = 0;
      let skipTie = false;
      for (const bar of score.bars) {
        for (const ev of bar.ev) {
          if (ev.rest) continue;
          if (!skipTie && evIdx < events.length) {
            const meta = events[evIdx];
            if (meta.lyric) ev.lyric = meta.lyric;
            if (meta.chord) ev.chord = meta.chord;
            evIdx++;
          }
          skipTie = !!ev.tie;
        }
      }
    }

    return {
      title: (bundle && bundle.title) || 'Transcribed song',
      bpm,
      key: (bundle && bundle.key) || '',
      model: (bundle && bundle.model_codename) || (bundle && bundle.model) || '',
      ts,
      octaveShift: melodyShift / 12,
      events,
      mel,
      score,
    };
  }

  const api = { mixTracks, quantizeBeat, chooseOctaveShift };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KTranscribe = api;
})(typeof self !== 'undefined' ? self : globalThis);
