"""The score: each piece written out for an orchestra and Indian soloists,
performed, mixed in a hall and saved as two layers that play together: `calm`
(drone, strings, the tunes) and `drive` (drums, ostinato, brass).

    python scripts/music/compose.py public/music [piece ...]

Needs: fluidsynth and the FluidR3 GM soundfont (MIT), pip: numpy scipy mido; ffmpeg.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import mido
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR, SA, SF = 44100, 49, '/usr/share/sounds/sf2/FluidR3_GM.sf2'   # Sa is C sharp
NOTE = dict(S=0, r=1, R=2, g=3, G=4, m=5, M=6, P=7, d=8, D=9, n=10, N=11)
rng = np.random.default_rng(108)

# General MIDI programs, how each speaks, and where it sits: pan, level, hall.
BAND = {
    'flute': (73, 0.18, 0.95, 0.30), 'shehnai': (111, -0.15, 0.42, 0.30), 'violin': (40, -0.28, 0.72, 0.36), 'cello': (42, 0.26, 0.85, 0.30), 'sitar': (104, -0.22, 0.80, 0.20),
    'santur': (15, 0.30, 0.62, 0.26), 'horn': (60, -0.20, 0.80, 0.38), 'brass': (61, 0.12, 0.62, 0.34), 'trombone': (57, 0.25, 0.62, 0.34), 'choir': (52, 0.0, 0.80, 0.45), 'ooh': (53, 0.0, 0.70, 0.45),
    'strings': (48, 0.0, 0.74, 0.34), 'slow': (49, 0.0, 0.80, 0.40), 'trem': (44, 0.0, 0.55, 0.36), 'pizz': (45, -0.12, 0.85, 0.28), 'bass': (43, 0.10, 0.95, 0.16), 'harp': (46, 0.34, 0.75, 0.34),
    'timpani': (47, 0.06, 1.0, 0.34), 'taiko': (116, 0.0, 1.0, 0.26), 'bell': (14, 0.2, 0.30, 0.5), 'glock': (9, 0.25, 0.30, 0.4), 'marimba': (12, -0.3, 0.6, 0.2),
}
SOLO = ('flute', 'shehnai', 'violin', 'cello', 'horn', 'sitar')

PIECES = {
    # Morning on the mountain. Bhupali.
    'dawn': dict(bpm=80, scale='SRGPD', chords=['SGP', 'DSG', 'PRD', 'SGP'], groove='keherwa', level=-20.5,
        A="S:1 R:1 G:1.5 P:.5 | D:1 ~P:1 G:2 | R:1 G:.5 P:.5 G:1 R:1 | ~S:4",
        B="G:1 P:1 D:1.5 S':.5 | D:1 S':1 ~R':2 | S':1 D:.5 P:.5 D:1 P:1 | G:1 R:1 ~S:2",
        C="S':2 R':.5 G':.5 ~R':1 | S':1 D:1 ~P:2 | G:.5 P:.5 D:1 P:.5 G:.5 R:1 | G:1 ~R:1 S:2",
        form=[('flute A', 'slow harp'), ('flute B', 'slow harp cello'), ('santur C', 'strings bass pizz tabla'), ('violin A', 'strings bass harp tabla flute+'), ('flute C', 'strings bass harp tabla horn_'), ('violin+flute B', 'strings bass choir tabla harp'), ('horn+violin C', 'strings bass choir tabla harp bell'), ('flute A', 'slow harp')]),
    # The leap over the sea: his theme. Hamsadhvani.
    'leap': dict(bpm=120, scale='SRGPN', chords=['SGP', 'GPN', 'PNR', 'SGP'], groove='drive', level=-18,
        A="S:1 S:.5 R:.5 G:1 P:1 | N:1.5 P:.5 S':2 | R':1 S':.5 N:.5 P:1 G:1 | R:2 S:2",
        B="P:1 P:.5 N:.5 S':2 | G':1.5 R':.5 S':2 | N:.5 S':.5 N:.5 P:.5 G:1 P:1 | G:1 R:1 S:2",
        C="S':1.5 R':.5 G':2 | P':1.5 G':.5 R':2 | G':.5 R':.5 S':.5 N:.5 R':1 N:1 | ~S':4",
        form=[('horn A', 'strings bass'), ('horn+trombone A', 'strings bass choir'), ('violin+flute B', 'strings bass harp tabla'), ('flute A', 'strings pizz bass harp tabla'), ('horn+violin C', 'strings bass choir tabla bell'), ('sitar B', 'pizz bass strings tabla'), ('shehnai A', 'strings bass tabla horn_'), ('violin B', 'strings bass choir tabla'), ('horn+violin+flute C', 'strings bass choir tabla bell harp'), ('horn A', 'strings bass choir')]),
    # Lanka across the water at dusk. Yaman.
    'city': dict(bpm=84, scale='SRGMPDN', chords=['SGP', 'RMD', 'NRM', 'SGP'], groove='keherwa', level=-20.5,
        A=".N:1 R:1 G:2 | M:1 D:.5 N:.5 ~D:1 P:1 | M:.5 P:.5 G:1 ~R:2 | .N:.5 R:.5 S:3",
        B="G:1 M:1 D:1 N:1 | ~S':3 N:.5 D:.5 | P:1 M:.5 G:.5 R:1 G:1 | ~R:1 S:3",
        C="N:1 R':1 ~G':2 | R':.5 S':.5 N:1 ~D:2 | M:1 D:1 N:1 D:.5 M:.5 | P:1 ~G:1 R:.5 S:1.5",
        form=[('santur A', 'slow bell'), ('flute A', 'slow harp'), ('sitar B', 'slow pizz tabla bass'), ('violin A', 'strings harp tabla bass'), ('flute C', 'strings choir harp tabla bass'), ('cello B', 'strings pizz tabla bass flute+'), ('violin+flute C', 'strings choir harp tabla bass bell'), ('santur A', 'slow bell')]),
    # The search by moonlight. Malkauns.
    'night': dict(bpm=66, scale='Sgmdn', chords=['Sg', 'mdS', 'ngm', 'Sm'], groove='steps', level=-23,
        A="S:2 -:2 | g:1 ~m:1 g:.5 S:1.5 | .n:1 S:1 ~g:2 | m:1 g:1 ~S:2",
        B="m:1 d:1 ~n:2 | d:1 ~m:3 | g:1 m:.5 g:.5 S:2 | .d:1 .n:1 ~S:2",
        C="S':2 ~n:2 | d:.5 n:.5 S':1 ~d:2 | m:1.5 g:.5 ~m:2 | g:1 .n:1 ~S:2",
        form=[('- A', 'slow pizz_'), ('flute A', 'slow pizz_ bell'), ('cello B', 'slow pizz_ harp'), ('sitar A', 'trem pizz_ bass'), ('flute C', 'slow ooh pizz_ bass'), ('violin B', 'slow pizz_ harp bass')]),
    # Sita under the tree: grief, and the ring. Shivaranjani.
    'sita': dict(bpm=58, scale='SRgPD', chords=['SgP', 'DSg', 'PR', 'SgP'], groove=None, level=-21,
        A="S:1 R:1 ~g:2 | P:1.5 g:.5 ~R:2 | g:1 R:1 S:1 .D:1 | ~S:4",
        B="P:1 D:1 ~S':2 | D:1 P:1 ~g:2 | R:.5 g:.5 P:1 ~g:1 R:1 | ~S:4",
        C="S':1 R':.5 g':.5 ~R':2 | S':1 ~D:1 P:2 | g:.5 P:.5 D:1 P:.5 g:.5 R:1 | g:1 R:.5 .D:.5 ~S:2",
        form=[('violin A', 'slow'), ('flute B', 'slow harp'), ('cello A', 'slow harp ooh'), ('violin B', 'slow harp bass cello_'), ('violin+flute C', 'strings choir harp bass'), ('flute A', 'slow harp')]),
    # Havoc in the grove. Bhairav, fast.
    'havoc': dict(bpm=138, scale='SrGmPdN', chords=['SGP', 'rmd', 'mdS', 'PNr'], groove='war', level=-17.5,
        A="S:.5 r:.5 G:.5 m:.5 P:2 | d:.5 P:.5 m:.5 G:.5 m:2 | G:.5 m:.5 P:.5 d:.5 P:1 m:1 | G:1 r:1 S:2",
        B="P:1 d:.5 N:.5 S':2 | r':1 S':.5 N:.5 d:2 | P:.5 d:.5 P:.5 m:.5 G:1 m:1 | r:2 S:2",
        C="S':1 S':.5 r':.5 G':2 | r':.5 S':.5 N:.5 d:.5 P:2 | d:1 N:1 r':1 N:1 | ~S':4",
        form=[('trombone+horn A', 'trem bass'), ('trombone+horn B', 'trem bass strings'), ('sitar A', 'pizz bass trem'), ('shehnai B', 'strings bass pizz'), ('horn+violin C', 'strings bass choir'), ('trombone+horn A', 'strings bass choir'), ('violin B', 'strings bass'), ('sitar+violin A', 'pizz bass strings'), ('horn+brass C', 'strings bass choir bell'), ('trombone+horn A', 'trem bass choir')]),
    # Lanka ablaze. Bhairav, higher and wider.
    'fire': dict(bpm=144, scale='SrGmPdN', chords=['SGP', 'dSm', 'rmd', 'SGP'], groove='war', level=-17.5,
        A="S':2 N:.5 d:.5 P:1 | d:1.5 P:.5 m:1 G:1 | P:1 m:.5 G:.5 r:1 G:1 | r:1 S:3",
        B="P:.5 P:.5 d:1 N:1 S':1 | r':2 S':2 | N:.5 S':.5 N:.5 d:.5 P:2 | m:.5 G:.5 r:1 S:2",
        C="G':1.5 r':.5 S':2 | m':1 G':.5 r':.5 S':1 N:1 | d:1 N:1 S':1 r':1 | ~S':4",
        form=[('horn+violin A', 'strings bass choir'), ('trombone+horn B', 'strings bass choir'), ('shehnai A', 'trem bass pizz'), ('violin+flute B', 'strings bass'), ('horn+brass C', 'strings bass choir bell'), ('sitar B', 'pizz bass trem'), ('horn+trombone A', 'strings bass choir'), ('violin+shehnai C', 'strings bass choir'), ('horn+brass C', 'strings bass choir bell'), ('trombone+horn B', 'strings bass choir')]),
    # Home, with the word they waited for: his theme, at ease.
    'home': dict(bpm=108, scale='SRGPN', chords=['SGP', 'GPN', 'PNR', 'SGP'], groove='dance', level=-18.5,
        A="S:1 S:.5 R:.5 G:1 P:1 | N:1.5 P:.5 S':2 | R':1 S':.5 N:.5 P:1 G:1 | R:2 S:2",
        B="G':1 G':.5 R':.5 S':1 N:1 | S':1.5 N:.5 P:2 | G:.5 P:.5 N:.5 S':.5 R':1 N:1 | ~S':4",
        C="P:.5 N:.5 S':1 R':.5 G':1.5 | R':1 S':1 N:2 | P:1 N:.5 S':.5 N:1 P:1 | G:1 R:1 S:2",
        form=[('flute A', 'slow harp'), ('santur+flute A', 'strings harp bass tabla'), ('violin B', 'strings harp bass tabla'), ('shehnai C', 'strings pizz bass tabla'), ('horn+violin A', 'strings choir bass tabla harp'), ('sitar C', 'pizz bass tabla strings'), ('flute+violin B', 'strings choir harp bass tabla bell'), ('horn+violin+flute A', 'strings choir harp bass tabla bell')]),
}

# Sixteen steps: tabla strokes (D dha, G ge, N na, T tin, k te), the dholak and the great drums.
GROOVES = {
    'keherwa': dict(tabla=['D.GNT.kND.GNT.kN', 'D.GNT.NND.kNTkkN'], dhol='G.....N.G...N...', big='O...............', shake='x.x.x.x.x.x.x.x.'),
    'steps': dict(tabla=['G.......N...k...', 'G.....k.N.....k.'], dhol='G.......G.......', big='O.........o.....', shake='................'),
    'drive': dict(tabla=['D.NNG.NND.NNGNkN', 'D.NNGNkND.kNGNNN'], dhol='G..NG.N.G..NG.NN', big='O.....o.O..o..o.', shake='x.xxx.xxx.xxx.xx'),
    'war': dict(tabla=['D.kNG.kND.kNGNkN', 'DNkNG.kNDDkNGNkN'], dhol='G.NNG.N.GNNNG.N.', big='O..o..O.o..O..oo', shake='xxxxxxxxxxxxxxxx'),
    'dance': dict(tabla=['D.NNT.NND.NNTNkN', 'D.NNTkNND.kNTNNN'], dhol='G..NG.N.G..NG.N.', big='O.......O.....o.', shake='x.xxx.xxx.xxx.xx'),
}


def read(line):
    out, t = [], 0.0
    for w in line.replace('|', ' ').split():
        n, d = w.split(':'); d = float(d)
        slide = n[0] == '~'; n = n.lstrip('~')
        low = n[0] == '.'; n = n.lstrip('.')
        if n[0] != '-':
            out.append((t, d, NOTE[n[0]] - 12 * low + 12 * n.count("'"), slide))
        t += d
    return out


class Part:
    """One player: notes in beats, with bends, swells and vibrato."""
    def __init__(self, who, bpm):
        self.prog, self.pan, self.gain, self.hall = BAND[who]
        self.who, self.bpm, self.ev = who, bpm, []

    def note(self, t, d, key, v, spread=0.010):
        t = max(0, t + rng.normal(0, spread) * self.bpm / 60)
        self.ev.append((t, 1, 'on', int(key), int(np.clip(v, 1, 127))))
        self.ev.append((t + max(0.05, d), 0, 'off', int(key), 0))

    def cc(self, t, n, v): self.ev.append((max(0, t), 0.5, 'cc', n, int(np.clip(v, 0, 127))))

    def bend(self, t, semis): self.ev.append((max(0, t), 0.6, 'bend', 0, int(np.clip(semis / 12 * 8191, -8192, 8191))))

    def swell(self, t, d, a, b, c, n=10):
        for i in range(n + 1):
            u = i / n
            self.cc(t + d * u, 11, a + (b - a) * np.sin(np.pi * min(u / 0.6, 1) / 2) if u < 0.6 else b + (c - b) * ((u - 0.6) / 0.4))

    def line(self, notes, t0, octave, v, slides=True):
        """A tune, sung rather than typed: joined notes, touches from above, swelling long ones."""
        for i, (t, d, k, slide) in enumerate(notes):
            key = SA + octave * 12 + k
            nxt = notes[i + 1] if i + 1 < len(notes) else None
            joined = nxt and abs(nxt[0] - t - d) < 1e-6
            at, hold = t0 + t, d * (1.02 if joined else 0.9)
            if self.who in ('sitar',):
                hold = d * 1.3
            loud = v * (1 + 0.10 * (t % 4 == 0) + 0.05 * (d > 1)) * (0.95 + 0.1 * rng.random())
            if slides and slide and i:
                # Drawn from the note before, as a voice does.
                gap = np.clip(notes[i - 1][2] - k, -5, 5)
                for j in range(9):
                    u = j / 8
                    self.bend(at - 0.02 + 0.34 * u, gap * (1 - u * u * (3 - 2 * u)))
            elif slides and d >= 1 and rng.random() < 0.4 and self.who != 'sitar':
                for u, b in ((0, 2), (0.05, 2), (0.09, 1), (0.13, 0)):
                    self.bend(at + u, b)
            else:
                self.bend(at - 0.01, 0)
            self.note(at, hold, key, loud, 0.006)
            if self.who not in ('sitar', 'santur', 'harp', 'marimba'):
                if d >= 1:
                    self.swell(at, d, 84, 116, 92)
                    # Vibrato opens as the note is held.
                    for j in range(1, int(d * 6)):
                        self.cc(at + j / 6, 1, 0 if j / 6 < 0.35 else min(60, 90 * (j / 6 - 0.35)))
                    self.cc(at + d, 1, 0)
                else:
                    self.cc(at, 11, 98)

    def render(self, beats):
        m = mido.MidiFile(ticks_per_beat=960); tr = mido.MidiTrack(); m.tracks.append(tr)
        tr.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(self.bpm)))
        # Bends reach an octave.
        for c, v in ((101, 0), (100, 0), (6, 12), (38, 0), (7, 110), (11, 110), (91, 0), (93, 0)):
            tr.append(mido.Message('control_change', control=c, value=v))
        tr.append(mido.Message('program_change', program=self.prog))
        last = 0
        for t, _, what, a, b in sorted(self.ev, key=lambda e: (e[0], e[1])):
            tick = int(t * 960); dt = tick - last; last = tick
            tr.append(mido.Message('note_on', note=a, velocity=b, time=dt) if what == 'on' else mido.Message('note_off', note=a, time=dt) if what == 'off' else
                      mido.Message('control_change', control=a, value=b, time=dt) if what == 'cc' else mido.Message('pitchwheel', pitch=b, time=dt))
        with tempfile.TemporaryDirectory() as d:
            m.save(f'{d}/a.mid')
            subprocess.run(['fluidsynth', '-ni', '-q', '-R', '0', '-C', '0', '-g', '0.7', '-r', str(SR), '-O', 'float', '-T', 'raw', '-F', f'{d}/a.raw', SF, f'{d}/a.mid'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            x = np.fromfile(f'{d}/a.raw', '<f4').reshape(-1, 2)
        n = int(beats * 60 / self.bpm * SR) + SR * 4
        return np.pad(x[:n], ((0, max(0, n - len(x))), (0, 0)))


# -- what General MIDI has not got -----------------------------------------------------------

def modes(dur, parts, noise=0, nd=200, seed=0):
    t = np.arange(int(dur * SR)) / SR
    x = sum(a * np.sin(2 * np.pi * (f(t) if callable(f) else f * t) + p) * np.exp(-t * d) for f, a, d, p in parts)
    return x + noise * np.random.default_rng(seed).normal(size=len(t)) * np.exp(-t * nd)


def tabla():
    """The loaded skins ring in whole numbers; the bass drum's note is bent by the heel of the hand."""
    f = 440 * 2 ** ((SA + 12 - 69) / 12)
    low = lambda a, b, r: (lambda t: a * t + (b - a) * (1 - np.exp(-t * r)) / r * 1.0)  # noqa: E731
    na = modes(0.9, [(f, 0.25, 16, 0), (2 * f, 1.0, 9, 0.3), (3 * f, 0.75, 11, 1), (4 * f, 0.35, 15, 2), (5 * f, 0.18, 22, 0.5)], 0.5, 260, 1)
    tin = modes(1.4, [(f, 1.0, 4.2, 0), (2 * f, 0.45, 6, 0.4), (3 * f, 0.16, 9, 1)], 0.25, 320, 2)
    te = modes(0.2, [(f * 1.6, 0.25, 60, 0), (f * 2.9, 0.15, 80, 1)], 0.7, 75, 3)
    ge = modes(1.3, [(low(98, 78, 9), 1.0, 4.4, 0), (low(196, 160, 9), 0.30, 9, 0.5), (low(290, 250, 9), 0.12, 16, 0)], 0.18, 90, 4)
    L = max(len(na), len(ge)); pad = lambda x: np.pad(x, (0, L - len(x)))  # noqa: E731
    return dict(N=na * 0.55, T=tin * 0.55, k=te * 0.5, G=ge * 0.85, D=pad(na) * 0.5 + pad(ge) * 0.8)


def tanpura(freq, dur, seed):
    """A plucked string over a curved bridge: its overtones bloom one after another."""
    t = np.arange(int(dur * SR)) / SR; r = np.random.default_rng(seed); x = np.zeros_like(t)
    for h in range(1, 34):
        if freq * h > 9000:
            break
        bloom = 0.05 + 0.030 * h
        env = (1 - np.exp(-t / (0.004 + bloom * 0.35))) * np.exp(-t * (0.55 + 0.035 * h)) * (0.7 + 0.3 * np.sin(2 * np.pi * (0.33 + 0.05 * h) * t + r.random() * 6))
        x += env * np.sin(2 * np.pi * freq * h * (1 + 0.00004 * h * h) * t + r.random() * 6) / h ** 0.62
    return x * 0.10


def hall():
    n = int(3.0 * SR); t = np.arange(n) / SR; r = np.random.default_rng(5); out = np.zeros((n, 2))
    for c in range(2):
        x = r.normal(size=n)
        bands = 0
        for lo, hi, rt in ((60, 400, 2.6), (400, 1800, 2.3), (1800, 6500, 1.45)):
            bands = bands + sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x) * 10 ** (-3 * t / rt)
        early = np.zeros(n)
        for _ in range(14):
            early[int(r.uniform(0.012, 0.085) * SR)] += r.choice([-1, 1]) * r.uniform(0.3, 1)
        out[:, c] = bands * (1 - np.exp(-t / 0.03)) + early * 1.4
    return out / np.sqrt((out ** 2).sum(0))


HALL, TABLA = hall(), tabla()


def place(x, pan):
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    a = (pan + 1) * np.pi / 4
    return x * np.array([np.cos(a), np.sin(a)]) * 1.414


def compose(name):
    P = PIECES[name]; bpm = P['bpm']; bars = len(P['form']) * 4; loops = 2; beats = bars * 4
    total = beats * loops; spb = 60 / bpm; n = int(total * spb * SR) + SR * 4
    tunes = {k: read(P[k]) for k in 'ABC'}
    chords = [[NOTE[c] for c in ch] for ch in P['chords']]
    scale = [NOTE[c] for c in P['scale']]
    parts = {'calm': {}, 'drive': {}}
    get = lambda stem, who: parts[stem].setdefault(who, Part(who, bpm))  # noqa: E731
    raw = {k: np.zeros((n, 2)) for k in ('calm', 'drive')}
    wet = {k: np.zeros((n, 2)) for k in ('calm', 'drive')}

    def put(stem, x, beat, pan=0, gain=1, send=0.2):
        i = int(beat * spb * SR)
        if i >= n:
            return
        y = place(x, pan)[:n - i] * gain
        raw[stem][i:i + len(y)] += y; wet[stem][i:i + len(y)] += y * send

    voicing = lambda ch, lo: sorted({lo + (c - lo) % 12 for c in ch})  # noqa: E731
    for rep in range(loops):
        for s, (lead, under) in enumerate(P['form']):
            who, which = lead.split(); t0 = (rep * bars + s * 4) * 4; U = under.split()
            lift = 0.86 + 0.20 * np.sin(np.pi * (s + 0.5) / len(P['form']))     # the piece as one breath
            for k, w in enumerate(w for w in who.split('+') if w != '-'):
                o = dict(flute=2, violin=1, shehnai=1, sitar=1, santur=2, horn=0, trombone=0, brass=0, cello=0)[w]
                top = max(x[2] for x in tunes[which])
                if w in ('horn', 'trombone', 'cello') and top < 13:
                    o += 0 if w == 'trombone' else 0
                get('calm', w).line(tunes[which], t0, o, (96 if k == 0 else 80) * lift)
            for b in range(4):
                t = t0 + b * 4; ch = chords[b]; last = b == 3
                for u in U:
                    if u in ('strings', 'slow'):
                        V = voicing(ch, SA) + [SA + 12 + ch[0] % 12] if u == 'strings' else voicing(ch, SA - 5)
                        for q in V:
                            get('calm', u).note(t - 0.05, 4.15, q, 66 * lift, 0.015)
                        get('calm', u).swell(t, 4, 70, 104, 76)
                    elif u in ('choir', 'ooh'):
                        for q in voicing(ch, SA + 7)[:3]:
                            get('calm', u).note(t, 4.1, q, 70 * lift, 0.02)
                        get('calm', u).swell(t, 4, 60, 100, 70)
                    elif u == 'trem':
                        for q in voicing(ch, SA)[:3]:
                            get('calm', u).note(t, 4.0, q, 58, 0.01)
                        get('calm', u).swell(t, 4, 60, 108, 80)
                    elif u == 'bass':
                        root = SA - 24 + ch[0] if ch[0] < 8 else SA - 36 + ch[0]
                        get('calm', 'bass').note(t, 2.9, root + 12 if root < 28 else root, 82 * lift); get('calm', 'bass').note(t + 3, 0.95, (root if root >= 28 else root + 12) + (7 if 7 in scale else 5) - 12 * (root > 40), 68)
                    elif u == 'harp':
                        V = voicing(ch, SA) + voicing(ch, SA + 12) + [SA + 24 + ch[0] % 12]
                        for i in range(8):
                            k = [0, 1, 2, 3, 4, 5, 4, 3][i] if b % 2 == 0 else [5, 4, 3, 2, 3, 4, 5, 6][i]
                            get('calm', 'harp').note(t + i * 0.5, 1.4, V[k % len(V)], (72 if i % 4 == 0 else 54) * lift, 0.012)
                    elif u in ('pizz', 'pizz_'):
                        V = voicing(ch, SA - 12)
                        for i in ([0, 1.5, 2, 3, 3.5] if u == 'pizz' else [0, 2.5]):
                            get('calm', 'pizz').note(t + i, 0.4, V[int(i) % len(V)] + (12 if i % 1 else 0), 78 if i == 0 else 60)
                    elif u == 'bell' and b == 0:
                        get('calm', 'glock').note(t, 3, SA + 36 + ch[0], 52); get('calm', 'bell').note(t, 4, SA + 12 + ch[0], 60)
                    elif u in ('horn_', 'cello_'):
                        # A slow answering voice under the tune: the chord's third moving to its fifth.
                        q = voicing(ch, SA - 5)
                        get('calm', u[:-1]).note(t, 2.0, q[1 % len(q)], 62); get('calm', u[:-1]).note(t + 2, 2.0, q[-1], 60); get('calm', u[:-1]).swell(t, 4, 70, 100, 74)
                    elif u == 'flute+' and b in (1, 3):
                        # The gaps are filled by a turn of the scale.
                        run = [scale[(i + b) % len(scale)] + 12 * ((i + b) // len(scale)) for i in (4, 3, 2, 3, 4, 2)]
                        for i, q in enumerate(run):
                            get('calm', 'flute').note(t + 2.25 + i * 0.25, 0.27, SA + 24 + q, 66 + 4 * i, 0.006)
                    elif u == 'tabla' and P['groove']:
                        G = GROOVES[P['groove']]['tabla']; pat = G[1] if last else G[0]
                        if last:
                            pat = pat[:10] + 'NkNDNk'
                        for i, c in enumerate(pat):
                            if c != '.':
                                put('calm', TABLA[c], t + i / 4 + (0.02 if i % 2 else 0) + abs(rng.normal(0, 0.004)), -0.12 if c in 'GD' else 0.10, (0.42 if i % 4 == 0 else 0.30) * (0.85 + 0.3 * rng.random()) * lift, 0.16)
                # -- the driving layer --
                G = GROOVES.get(P['groove'] or 'steps'); hot = 0.85 + 0.2 * lift
                for i in range(16):
                    at = t + i / 4; ac = 1.0 if i % 8 == 0 else 0.8 if i % 4 == 0 else 0.62
                    c = G['dhol'][i]
                    if c != '.':
                        put('drive', TABLA[c], at, -0.3, 0.62 * ac * hot, 0.22)
                        get('drive', 'taiko').note(at, 0.4, 62 if c == 'G' else 69, 66 * ac, 0.004)
                    c = G['big'][i]
                    if last and i >= 12 and P['groove'] in ('war', 'drive'):
                        c = 'o'
                    if c != '.':
                        get('drive', 'taiko').note(at, 1.0, 45 if c == 'O' else 50, (122 if c == 'O' else 92), 0.004)
                        if c == 'O':
                            get('drive', 'timpani').note(at, 1.6, SA - 12 + (ch[0] if ch[0] < 6 else ch[0] - 12), 92, 0.004)
                    if G['shake'][i] != '.':
                        x = rng.normal(size=int(0.05 * SR)) * np.exp(-np.arange(int(0.05 * SR)) / SR * 90)
                        put('drive', np.diff(x, prepend=0), at, 0.42, 0.07 * ac, 0.15)
                # Strings in quick bows on the chord, the figure climbing within the bar.
                V = voicing(ch, SA - 12); ost = [0, 0, 2, 0, 1, 0, 2, 1] if len(V) > 2 else [0, 0, 1, 0, 1, 0, 1, 0]
                fast = P['groove'] in ('war', 'drive', 'dance')
                for i in range(16 if fast else 8):
                    q = V[ost[i % 8] % len(V)] + (12 if (i // 8) and fast else 0); d = 0.25 if fast else 0.5
                    get('drive', 'strings').note(t + i * d, d * 0.62, q, (96 if i % 4 == 0 else 70) * hot, 0.005)
                    if i % 2 == 0:
                        get('drive', 'cello').note(t + i * d, d * 1.1, V[0], (92 if i % 4 == 0 else 72), 0.005)
                    get('drive', 'pizz').note(t + i * d, 0.2, q + 12, 58 if i % 4 else 80, 0.005)
                if P['groove'] in ('war', 'drive', 'dance') and s % 2:
                    for q in voicing(ch, SA - 5)[:3]:
                        for i, d in ((0, 1.2), (1.5, 0.4), (3.0, 0.9)) if not last else ((0, 0.7), (1, 0.7), (2, 1.8)):
                            get('drive', 'brass').note(t + i, d, q, 88 if i == 0 else 74, 0.008)
            if s % 2 == 0 and P['groove'] in ('war', 'drive', 'dance'):
                m = int(2.6 * SR); e = np.arange(m) / SR
                crash = sosfilt(butter(2, 3500, 'high', fs=SR, output='sos'), rng.normal(size=m)) * np.exp(-e * 2.2) * (1 - np.exp(-e * 400))
                put('drive', crash, t0, 0.25, 0.09, 0.4)
        # The drone under everything: Pa Sa Sa SA.
        unit = 4 if bpm < 100 else 8
        first = NOTE['P'] if 'P' in P['scale'] else NOTE['m']
        for t in np.arange(0, beats, unit):
            for i, (k, o) in enumerate(((first, -1), (0, 0), (0, 0), (0, -1))):
                key = SA + k + 12 * o
                put('calm', TANPURA.setdefault((key, i), tanpura(440 * 2 ** ((key - 69) / 12), 6.0, i)), rep * beats + t + i * unit / 4, 0.4 * (-1) ** i, 0.26, 0.25)

    out = {}
    for stem in ('calm', 'drive'):
        mix, send = raw[stem], wet[stem]
        for who, p in parts[stem].items():
            x = p.render(total)[:n]
            if len(x) < n:
                x = np.pad(x, ((0, n - len(x)), (0, 0)))
            if who in ('strings', 'slow', 'violin', 'trem'):
                x = sosfilt(butter(1, 5200, 'low', fs=SR, output='sos'), x, axis=0)     # sampled strings are sharp on top
            if stem == 'drive' and who == 'strings':
                x = x * 0.8
            x = x * np.array([1 - max(0, p.pan), 1 + min(0, p.pan)]) * p.gain * 2.2
            mix += x; send += x * p.hall
        rev = np.stack([fftconvolve(send[:, c], HALL[:, c])[:n] for c in range(2)], 1)
        y = mix + rev * 0.9
        y = sosfilt(butter(2, 32, 'high', fs=SR, output='sos'), y, axis=0)
        # The second time round, so that what rang on from the end is there at the start.
        a = int(beats * spb * SR); b = 2 * a
        out[stem] = (y, a, b)
    # The two are balanced together, then held under one ceiling.
    y, a, b = out['calm']; rms = np.sqrt(np.mean(y[a:b] ** 2)); g = 10 ** (P['level'] / 20) / rms
    yd, _, _ = out['drive']; gd = 10 ** ((P['level'] + (0.5 if P['groove'] in ('war', 'drive') else -2.5)) / 20) / np.sqrt(np.mean(yd[a:b] ** 2))
    res = {}
    for stem, k in (('calm', g), ('drive', gd)):
        x = out[stem][0] * k
        x = np.tanh(x * 1.15) / 1.15
        pre, post = int(0.12 * SR), int(0.5 * SR)
        res[stem] = x[a - pre:b + post] if b + post <= len(x) else x[a - pre:]
    return res, (b - a) / SR


TANPURA = {}


def sting(kind):
    """A flourish for a chapter done, a fall for a life lost."""
    n = int(6 * SR); y, w = np.zeros((n, 2)), np.zeros((n, 2)); bpm = 96
    parts = {k: Part(k, bpm) for k in ('horn', 'brass', 'strings', 'harp', 'timpani', 'taiko', 'choir', 'glock', 'cello', 'bass', 'trombone')}
    if kind == 'win':
        for i, k in enumerate((0, 4, 7, 12, 16, 19, 24, 28)):
            parts['harp'].note(i * 0.12, 2, SA + k, 88); parts['glock'].note(i * 0.12, 1, SA + 24 + k % 12, 44)
        for t, d, k in ((0, 0.45, 0), (0.5, 0.45, 7), (1, 3.4, 12)):
            parts['horn'].note(t, d, SA + k, 112); parts['trombone'].note(t, d, SA + k - 12, 100)
        for q in (0, 4, 7, 12):
            parts['strings'].note(1, 3.6, SA + q, 96); parts['choir'].note(1, 3.4, SA + 7 + (q - 7) % 12, 88); parts['brass'].note(1, 2.6, SA + q - 12, 84)
        for t, v in ((0, 90), (0.5, 96), (1, 126)):
            parts['taiko'].note(t, 1, 45, v); parts['timpani'].note(t, 1.5, SA - 12, v)
        parts['bass'].note(1, 3, SA - 12, 96)
    else:
        for t, d, k in ((0, 0.9, 3), (1, 0.9, 2), (2, 3.4, 0)):
            parts['cello'].note(t, d, SA + k, 104); parts['horn'].note(t, d, SA + k, 84); parts['strings'].note(t, d, SA + k - 12, 88)
        for q in (0, 3, 7):
            parts['choir'].note(2, 3, SA + q, 78)
        parts['taiko'].note(0, 1, 43, 120); parts['timpani'].note(0, 2, SA - 12, 110); parts['timpani'].note(2, 2, SA - 12, 84); parts['bass'].note(2, 3, SA - 12, 90)
    for p in parts.values():
        if p.ev:
            x = p.render(9)[:n]; x = np.pad(x, ((0, n - len(x)), (0, 0))) * p.gain * 2.2; y += x; w += x * p.hall
    y += np.stack([fftconvolve(w[:, c], HALL[:, c])[:n] for c in range(2)], 1) * 0.9
    y *= (10 ** (-17 / 20) / np.sqrt(np.mean(y[:3 * SR] ** 2))); y *= np.minimum(1, (n - np.arange(n)) / (1.2 * SR))[:, None]
    return np.tanh(y)


def save(x, path, rate='96k', ch=2):
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-ac', str(ch), '-ar', '32000', '-c:a', 'libmp3lame', '-b:a', rate, str(path)], input=x.astype('<f4').tobytes(), check=True)


if __name__ == '__main__':
    dest = Path(sys.argv[1]); dest.mkdir(parents=True, exist_ok=True)
    f = dest / 'index.json'; index = json.loads(f.read_text()) if f.exists() else {}
    for name in sys.argv[2:] or [*PIECES, 'win', 'lose']:
        if name in ('win', 'lose'):
            save(sting(name), dest / f'{name}.mp3', '80k'); continue
        res, length = compose(name)
        for stem, x in res.items():
            save(x, dest / f'{name}-{stem}.mp3', '80k' if stem == 'calm' else '64k', 2)
        index[name] = dict(length=round(length, 5), pre=0.12)
        r = {k: 20 * np.log10(np.sqrt(np.mean(v ** 2))) for k, v in res.items()}
        print(name, round(length, 1), 's', {k: round(float(v), 1) for k, v in r.items()}, 'peak', round(float(max(np.abs(v).max() for v in res.values())), 2), flush=True)
        g = json.loads(f.read_text()) if f.exists() else {}
        g[name] = index[name]; f.write_text(json.dumps(g))
