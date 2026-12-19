"""Generate 10 original demo songs (JukeBoxDemo1..10) as mono 16-bit WAV files.

Pure standard library. Every song is seeded, so re-running gives identical files.
Usage: python make_demo_songs.py <output-folder>
"""
import math
import random
import struct
import sys
import wave
from pathlib import Path

SR = 22050
TABLE_N = 4096
MASK = TABLE_N - 1

# Song number -> length in seconds (agreed scenario).
DURATIONS = {1: 40, 2: 45, 3: 35, 4: 30, 5: 50, 6: 25, 7: 55, 8: 20, 9: 60, 10: 40}

MAJOR = [0, 2, 4, 5, 7, 9, 11]
MINOR = [0, 2, 3, 5, 7, 8, 10]
PROG_MAJOR = [[0, 4, 5, 3], [0, 5, 3, 4], [5, 3, 0, 4], [0, 3, 0, 4], [3, 4, 2, 5]]
PROG_MINOR = [[0, 5, 2, 6], [0, 5, 3, 4], [0, 6, 5, 6], [0, 3, 6, 2]]

TIMBRES = {
    'warm': [(1, 1.0), (2, 0.35), (3, 0.15)],
    'organ': [(1, 1.0), (2, 0.5), (4, 0.25), (8, 0.08)],
    'soft': [(1, 1.0), (2, 0.15)],
    'square': [(1, 1.0), (3, 0.33), (5, 0.2), (7, 0.14)],
    'bell': [(1, 1.0), (2.76, 0.4), (5.4, 0.2)],
    'triangle': [(1, 1.0), (3, -0.11), (5, 0.04)],
}


def table(harmonics):
    values = [sum(a * math.sin(2 * math.pi * h * i / TABLE_N) for h, a in harmonics) for i in range(TABLE_N)]
    peak = max(abs(v) for v in values)
    return [v / peak for v in values]


TABLES = {name: table(h) for name, h in TIMBRES.items()}


def freq(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def add_tone(buf, start, length, midi, amp, timbre, attack=0.01, release=0.08, decay=None):
    """Wavetable note with attack/release and optional exponential decay."""
    n = len(buf)
    if start >= n or length <= 0:
        return
    tab = TABLES[timbre]
    inc = freq(midi) * TABLE_N / SR
    a = max(1, int(attack * SR))
    r = max(1, int(release * SR))
    total = min(length + r, n - start)
    d = math.exp(-1.0 / (decay * SR)) if decay else 1.0
    level = 1.0
    phase = 0.0
    for i in range(total):
        if i < a:
            env = i / a
        elif i >= length:
            env = max(0.0, 1.0 - (i - length) / r)
        else:
            env = 1.0
        buf[start + i] += amp * env * level * tab[int(phase) & MASK]
        phase += inc
        level *= d


def add_pluck(buf, start, length, midi, amp, rng):
    """Karplus-Strong plucked string."""
    n = len(buf)
    if start >= n:
        return
    period = max(2, int(SR / freq(midi)))
    ring = [rng.uniform(-1, 1) for _ in range(period)]
    r = int(0.05 * SR)
    total = min(length + r, n - start)
    idx = 0
    for i in range(total):
        v = ring[idx]
        nxt = idx + 1 if idx + 1 < period else 0
        ring[idx] = 0.4985 * (v + ring[nxt])
        idx = nxt
        env = 1.0 if i < length else max(0.0, 1.0 - (i - length) / r)
        buf[start + i] += amp * env * v


def add_kick(buf, start, amp):
    n = len(buf)
    phase = 0.0
    for i in range(min(int(0.28 * SR), n - start)):
        t = i / SR
        f = 45 + 85 * math.exp(-t * 30)
        phase += 2 * math.pi * f / SR
        buf[start + i] += amp * math.exp(-t * 14) * math.sin(phase)


def add_snare(buf, start, amp, rng):
    n = len(buf)
    for i in range(min(int(0.18 * SR), n - start)):
        t = i / SR
        noise = rng.uniform(-1, 1) * math.exp(-t * 22)
        tone = math.sin(2 * math.pi * 190 * t) * math.exp(-t * 30)
        buf[start + i] += amp * (0.75 * noise + 0.35 * tone)


def add_hat(buf, start, amp, rng):
    n = len(buf)
    prev = 0.0
    for i in range(min(int(0.045 * SR), n - start)):
        x = rng.uniform(-1, 1)
        buf[start + i] += amp * (x - prev) * math.exp(-i / SR * 90)
        prev = x


DRUMS = {
    # 16th-note grid per bar: (kick, snare, hat) step sets
    'pop': ({0, 8}, {4, 12}, set(range(0, 16, 2))),
    'four': ({0, 4, 8, 12}, {4, 12}, {2, 6, 10, 14}),
    'break': ({0, 6, 10}, {4, 12}, set(range(0, 16, 2))),
    'lofi': ({0, 7, 10}, {4, 12}, {0, 2, 4, 6, 8, 10, 12, 14, 15}),
    'light': ({0}, {8}, {0, 4, 8, 12}),
}

RHYTHMS = [
    [1, 0, 1, 0, 1, 1, 0, 0],
    [1, 0, 0, 1, 0, 0, 1, 0],
    [1, 1, 0, 1, 0, 1, 1, 0],
    [1, 0, 1, 1, 1, 0, 0, 0],
    [1, 0, 0, 0, 1, 0, 1, 1],
    [0, 0, 1, 0, 1, 0, 1, 0],
]


def make_song(number):
    rng = random.Random(4920 + number)
    seconds = DURATIONS[number]
    n = seconds * SR
    minor = number % 2 == 0
    scale = MINOR if minor else MAJOR
    prog = rng.choice(PROG_MINOR if minor else PROG_MAJOR)
    root = rng.choice([45, 46, 47, 48, 49, 50, 51, 52])  # A2..E3
    bpm = rng.choice([84, 90, 96, 100, 108, 112, 120, 126])
    beat = 60.0 / bpm
    bar = 4 * beat
    s16 = beat / 4
    pad_timbre = rng.choice(['warm', 'organ', 'soft'])
    lead = rng.choice(['pluck', 'bell', 'square', 'triangle'])
    drums = rng.choice(list(DRUMS))
    bass_style = rng.choice(['roots', 'pulse', 'fifths'])
    bars = int(seconds / bar) + 2

    def note(degree, octave=0):
        return root + 12 * octave + scale[degree % 7] + 12 * (degree // 7)

    def chord_tones(chord):
        return {chord % 7, (chord + 2) % 7, (chord + 4) % 7}

    # Two 2-bar motifs (A and B): rhythm + relative scale steps.
    def motif():
        rhythm = [rng.choice(RHYTHMS) for _ in range(2)]
        steps, current = [], rng.randint(2, 6)
        for r in rhythm:
            for hit in r:
                if hit:
                    current = max(0, min(11, current + rng.choice([-2, -1, -1, 0, 1, 1, 2])))
                steps.append(current if hit else None)
        return steps

    motifs = {'A': motif(), 'B': motif()}
    plan = ['intro', 'intro'] + (['A'] * 4 + ['B'] * 4) * 8

    pad, bass, lead_buf, drum_buf = ([0.0] * n for _ in range(4))
    for b in range(bars):
        start = int(b * bar * SR)
        if start >= n:
            break
        chord = prog[b % len(prog)]
        section = plan[b]
        # Pad: triad, slightly overlapping bars.
        for tone in (chord, chord + 2, chord + 4):
            add_tone(pad, start, int((bar + 0.15) * SR), note(tone, 1), 0.07, pad_timbre, attack=0.25, release=0.35)
        # Bass.
        bass_root = note(chord, -1)
        if bass_style == 'roots':
            hits = [(0, bass_root, 2), (2, bass_root, 2)]
        elif bass_style == 'pulse':
            hits = [(i / 2, bass_root, 0.5) for i in range(8)]
        else:
            hits = [(0, bass_root, 1.5), (1.5, bass_root + 7, 0.5), (2, bass_root, 1.5), (3.5, bass_root + 12, 0.5)]
        if section != 'intro':
            for at, midi, length in hits:
                add_tone(bass, start + int(at * beat * SR), int(length * beat * SR * 0.9), midi, 0.24, 'triangle',
                         attack=0.005, release=0.05, decay=0.6)
        # Drums (hats only in the intro).
        kicks, snares, hats = DRUMS[drums]
        for step in range(16):
            at = start + int(step * s16 * SR)
            if at >= n:
                break
            if section != 'intro':
                if step in kicks:
                    add_kick(drum_buf, at, 0.55)
                if step in snares:
                    add_snare(drum_buf, at, 0.22, rng)
            if step in hats:
                add_hat(drum_buf, at, 0.06 if step % 4 else 0.09, rng)
        # Lead melody: motif steps, strong beats snapped to chord tones.
        if section in motifs:
            steps = motifs[section][(b % 2) * 8:(b % 2) * 8 + 8]
            tones = chord_tones(chord)
            for slot, degree in enumerate(steps):
                if degree is None:
                    continue
                if slot % 2 == 0 and degree % 7 not in tones:
                    degree = min(range(degree - 2, degree + 3), key=lambda d: (d % 7 not in tones, abs(d - degree)))
                length = 1
                while slot + length < 8 and steps[slot + length] is None and length < 3:
                    length += 1
                at = start + int(slot * 2 * s16 * SR)
                dur = int(length * 2 * s16 * SR * 0.85)
                midi = note(degree, 2)
                if lead == 'pluck':
                    add_pluck(lead_buf, at, dur, midi, 0.30, rng)
                elif lead == 'bell':
                    add_tone(lead_buf, at, dur, midi, 0.20, 'bell', attack=0.003, release=0.2, decay=0.5)
                else:
                    add_tone(lead_buf, at, dur, midi, 0.16, lead, attack=0.01, release=0.08)

    # Echo on the lead (dotted 8th), then mix.
    delay = int(beat * 0.75 * SR)
    for i in range(delay, n):
        lead_buf[i] += 0.32 * lead_buf[i - delay]
    mix = [p + b + l + d for p, b, l, d in zip(pad, bass, lead_buf, drum_buf)]

    # Fade in/out, normalise, soft-clip.
    fade_in, fade_out = int(0.4 * SR), int(2.5 * SR)
    for i in range(fade_in):
        mix[i] *= i / fade_in
    for i in range(fade_out):
        mix[n - 1 - i] *= i / fade_out
    peak = max(abs(v) for v in mix) or 1.0
    gain = 0.89 / peak
    samples = [int(32767 * math.tanh(v * gain * 1.1) / math.tanh(1.1)) for v in mix]
    info = f'{seconds}s, {"minor" if minor else "major"}, {bpm} bpm, lead={lead}, pad={pad_timbre}, drums={drums}, bass={bass_style}'
    return samples, info


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for number in range(1, 11):
        samples, info = make_song(number)
        path = out / f'JukeBoxDemo{number}.wav'
        with wave.open(str(path), 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(struct.pack(f'<{len(samples)}h', *samples))
        print(f'{path.name}: {info}', flush=True)


if __name__ == '__main__':
    main()
