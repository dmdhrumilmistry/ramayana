"""Speaks the game's lines (Kokoro 82M, Apache-2.0) and writes one small mp3 for each.

    node scripts/voices/lines.mjs > lines.json
    python scripts/voices/speak.py lines.json public/voice kokoro.onnx voices.bin [voice ...]

Lines already made are kept. Needs: pip install kokoro-onnx praat-parselmouth; ffmpeg.
"""
import json
import multiprocessing
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

import numpy as np
import onnxruntime as ort
import parselmouth
from kokoro_onnx import Kokoro

# Who sounds like what. A character is one fixed point: a blend of the model's
# voices (the h* ones are Indian), his pace, the middle pitch of his voice in
# Hz, the size of his throat (1: as the model has it; below 1 a bigger body),
# and how far his pitch ranges about that middle. What he feels (MOOD) moves
# him about his point and never off it.
CAST = {
    'teller': (dict(bm_george=0.55, hm_omega=0.45), 0.92, 112, 0.98, 1.15),
    'hanuman': (dict(hm_omega=0.55, am_michael=0.45), 1.0, 124, 1.0, 1.25),
    'child': (dict(hf_alpha=0.55, af_nova=0.45), 1.0, 292, 1.16, 1.2),
    'rama': (dict(hm_psi=0.6, bm_lewis=0.4), 0.92, 116, 1.0, 1.15),
    'lakshmana': (dict(hm_omega=0.45, am_puck=0.55), 1.04, 137, 1.02, 1.25),
    'bharata': (dict(hm_psi=0.45, am_liam=0.55), 0.95, 128, 1.01, 1.15),
    'shatrughna': (dict(am_puck=0.5, am_echo=0.5), 1.08, 148, 1.04, 1.3),
    'sita': (dict(hf_alpha=0.55, af_heart=0.45), 0.93, 207, 1.0, 1.15),
    'lava': (dict(af_nova=0.4, hf_beta=0.35, am_puck=0.25), 1.05, 262, 1.10, 1.25),
    'kusha': (dict(af_sky=0.45, hf_alpha=0.3, am_liam=0.25), 0.98, 240, 1.07, 1.15),
    'sugriva': (dict(hm_psi=0.5, am_eric=0.5), 1.05, 140, 0.98, 1.3),
    'vali': (dict(hm_psi=0.5, am_fenrir=0.5), 0.96, 98, 0.93, 1.2),
    'jambavan': (dict(bm_lewis=0.55, hm_omega=0.45), 0.88, 90, 0.90, 1.15),
    'angada': (dict(hm_omega=0.45, am_liam=0.55), 1.06, 152, 1.04, 1.3),
    'nala': (dict(am_eric=0.6, hm_omega=0.4), 1.04, 145, 1.0, 1.2),
    'nila': (dict(am_puck=0.45, hm_psi=0.55), 1.05, 131, 0.97, 1.2),
    'sushena': (dict(bm_fable=0.4, bm_lewis=0.6), 0.9, 106, 0.96, 1.1),
    'tara': (dict(bf_emma=0.55, hf_alpha=0.45), 0.95, 196, 0.98, 1.2),
    'anjana': (dict(hf_beta=0.6, af_heart=0.4), 0.94, 192, 0.98, 1.2),
    'vanara': (dict(hm_psi=0.5, am_puck=0.5), 1.08, 150, 1.03, 1.3),
    'ravana': (dict(am_onyx=0.6, hm_psi=0.4), 0.93, 92, 0.90, 1.3),
    'beggar': (dict(am_onyx=0.35, hm_psi=0.35, bm_fable=0.3), 0.86, 112, 0.96, 1.05),
    'vibhishana': (dict(hm_psi=0.5, bm_daniel=0.5), 0.97, 110, 0.96, 1.15),
    'kumbha': (dict(am_adam=0.6, hm_omega=0.4), 0.84, 68, 0.80, 1.2),
    'indrajit': (dict(am_fenrir=0.6, hm_psi=0.4), 1.0, 104, 0.96, 1.3),
    'prahasta': (dict(am_adam=0.55, am_eric=0.45), 0.98, 94, 0.92, 1.15),
    'mandodari': (dict(hf_beta=0.6, bf_emma=0.4), 0.92, 184, 0.97, 1.15),
    'crone': (dict(hf_alpha=0.5, bf_isabella=0.5), 0.86, 170, 0.95, 1.3),
    'siren': (dict(af_bella=0.5, hf_beta=0.5), 0.95, 200, 0.97, 1.4),
    'marica': (dict(bm_fable=0.5, am_echo=0.5), 0.98, 118, 0.95, 1.2),
    'khara': (dict(am_fenrir=0.55, am_adam=0.45), 1.02, 88, 0.88, 1.25),
    'tataka': (dict(af_kore=0.5, hf_beta=0.5), 0.94, 138, 0.86, 1.4),
    'lankini': (dict(hf_beta=0.45, af_kore=0.55), 0.98, 156, 0.90, 1.3),
    'surasa': (dict(bf_isabella=0.5, hf_alpha=0.5), 0.9, 148, 0.87, 1.3),
    'simhika': (dict(af_river=0.5, hf_beta=0.5), 0.9, 132, 0.85, 1.3),
    'fury': (dict(hf_beta=0.5, af_alloy=0.5), 1.0, 164, 0.92, 1.3),
    'warrior': (dict(am_fenrir=0.6, hm_omega=0.4), 1.04, 108, 0.94, 1.25),
    'dasharatha': (dict(bm_george=0.5, hm_psi=0.5), 0.85, 108, 0.97, 1.2),
    'kaikeyi': (dict(bf_emma=0.6, hf_beta=0.4), 0.94, 205, 1.0, 1.1),
    'janaka': (dict(bm_daniel=0.55, hm_omega=0.45), 0.92, 104, 0.97, 1.15),
    'guha': (dict(am_michael=0.5, hm_psi=0.5), 1.0, 114, 0.95, 1.25),
    'vishvamitra': (dict(bm_fable=0.5, hm_psi=0.5), 0.88, 100, 0.95, 1.2),
    'axeman': (dict(am_onyx=0.4, bm_daniel=0.6), 0.96, 96, 0.93, 1.3),
    'poet': (dict(bm_george=0.4, bm_fable=0.3, hm_omega=0.3), 0.86, 118, 0.98, 1.15),
    'svayam': (dict(af_heart=0.5, bf_isabella=0.5), 0.88, 186, 0.98, 1.1),
    'jatayu': (dict(bm_lewis=0.5, am_echo=0.5), 0.9, 122, 0.92, 1.25),
    'sampati': (dict(bm_lewis=0.4, bm_fable=0.6), 0.84, 98, 0.89, 1.2),
    'matali': (dict(am_liam=0.5, bm_daniel=0.5), 0.98, 126, 0.99, 1.15),
    'brahma': (dict(bm_george=0.6, bm_lewis=0.4), 0.82, 88, 0.92, 1.05),
    'indra': (dict(bm_daniel=0.5, hm_psi=0.5), 0.94, 108, 0.94, 1.15),
    'sun': (dict(am_adam=0.5, bm_george=0.5), 0.88, 92, 0.90, 1.1),
    'vayu': (dict(bm_daniel=0.4, am_echo=0.6), 0.9, 104, 0.90, 1.15),
    'agni': (dict(am_fenrir=0.4, bm_george=0.6), 0.9, 100, 0.90, 1.15),
    'garuda': (dict(am_michael=0.5, bm_lewis=0.5), 0.92, 96, 0.88, 1.15),
    'earth': (dict(bf_emma=0.5, af_heart=0.5), 0.84, 164, 0.92, 1.05),
    'ocean': (dict(am_onyx=0.5, bm_lewis=0.5), 0.84, 80, 0.86, 1.1),
    'mainaka': (dict(am_adam=0.5, hm_omega=0.5), 0.88, 84, 0.85, 1.15),
    'caranas': (dict(bf_alice=0.5, hf_alpha=0.5), 0.94, 214, 1.02, 1.15),
    'sage': (dict(bm_fable=0.5, hm_omega=0.5), 0.88, 110, 0.97, 1.15),
    'townsman': (dict(hm_omega=0.6, am_echo=0.4), 1.03, 121, 0.98, 1.25),
    'townswoman': (dict(hf_beta=0.55, af_sarah=0.45), 1.03, 212, 1.0, 1.25),
}
# How the feeling of a line bends it: (pace, semitones, loudness, how far the
# pitch ranges, the breath between two sentences in seconds).
MOOD = {
    '': (1.0, 0.0, 1.0, 1.0, 0.20), 'calm': (0.96, -0.2, 0.95, 0.9, 0.26), 'warm': (0.98, 0.1, 0.98, 1.05, 0.20), 'sad': (0.88, -0.9, 0.82, 0.72, 0.42), 'tender': (0.92, -0.3, 0.84, 0.86, 0.32),
    'plead': (1.0, 0.7, 0.98, 1.25, 0.22), 'fear': (1.10, 1.0, 0.95, 1.2, 0.12), 'angry': (1.07, 0.9, 1.28, 1.4, 0.12), 'stern': (0.95, -0.4, 1.12, 1.0, 0.28), 'joy': (1.05, 0.9, 1.10, 1.35, 0.14),
    'resolve': (0.98, 0.1, 1.12, 1.1, 0.22), 'wonder': (0.92, 0.6, 0.92, 1.3, 0.34), 'think': (0.94, -0.3, 0.92, 0.95, 0.32), 'scorn': (0.94, -0.2, 1.05, 1.3, 0.24), 'proud': (0.95, 0.1, 1.10, 1.2, 0.24), 'pain': (0.90, 0.3, 0.88, 1.0, 0.36),
}

IPA = [('jñ', 'ɡj'), ('ai', 'aɪ'), ('au', 'aʊ'), ('kh', 'k'), ('gh', 'ɡ'), ('ch', 'tʃ'), ('jh', 'dʒ'), ('ṭh', 't'), ('ḍh', 'd'), ('th', 't'), ('dh', 'd'), ('ph', 'p'), ('bh', 'b'), ('ā', 'ɑː'), ('ī', 'iː'), ('ū', 'uː'), ('ṛ', 'ɹi'), ('ś', 'ʃ'), ('ṣ', 'ʃ'), ('ṭ', 't'), ('ḍ', 'd'), ('ṇ', 'n'), ('ṅ', 'ŋ'), ('ñ', 'n'), ('ṃ', 'm'), ('ṁ', 'm'), ('ḥ', 'h'),
       ('c', 'tʃ'), ('j', 'dʒ'), ('y', 'j'), ('r', 'ɹ'), ('g', 'ɡ'), ('e', 'eɪ'), ('o', 'oʊ'), ('i', 'ɪ'), ('u', 'ʊ'), ('a', 'ʌ')]
LONG = ('ɑː', 'iː', 'uː', 'eɪ', 'oʊ', 'aɪ', 'aʊ')
VOWEL = LONG + ('ɪ', 'ʊ', 'ʌ', 'ə')
# Names written without their marks, or that English spelling would mislead.
PLAIN = {'indra': 'indra', 'lanka': 'laṅkā', 'mahendra': 'mahendra', 'garuda': 'garuḍa', 'janaka': 'janaka', 'yama': 'yama', 'varuna': 'varuṇa', 'bharata': 'bharata', 'nala': 'nala', 'indrajit': 'indrajit', 'meghanada': 'meghanāda', 'vedas': 'vedas', 'trikuta': 'trikūṭa', 'lakshman': 'lakṣman', 'akampana': 'akampana', 'arista': 'ariṣṭa', 'kosala': 'kosala', 'guha': 'guha', 'prahasta': 'prahasta', 'yojana': 'yojana', 'yojanas': 'yojanas', 'brahmin': None, 'naga': 'nāga', 'mantras': 'mantras'}


def sanskrit(word):
    """A name in roman letters with marks, as sounds."""
    w, out, i = word.lower(), [], 0
    w = re.sub(r'([bcdghjklmnprstvyṭḍṇśṣ])\1', r'\1', w)
    while i < len(w):
        for a, b in IPA:
            if w.startswith(a, i):
                out.append(b); i += len(a); break
        else:
            out.append(w[i]); i += 1
    if out[-1] == 'ʌ':
        out[-1] = 'ə'
    if len(out) > 1 and out[-1] == 's' and out[-2] == 'ʌ':
        out[-2] = 'ə'; out[-1] = 'z'
    v = [k for k, s in enumerate(out) if s in VOWEL]
    if len(v) > 1:
        # The weight falls on the last long syllable but the very last.
        heavy = lambda n: out[v[n]] in LONG or v[n + 1] - v[n] > 2  # noqa: E731
        at = len(v) - 2
        if not heavy(at) and len(v) > 2:
            at = len(v) - 3
            if not heavy(at) and len(v) > 3:
                at = len(v) - 4
        out.insert(v[at], 'ˈ')
    return ''.join(out)


MARKED = re.compile(r"[A-Za-zĀāĪīŪūṚṛṄṅÑñṬṭḌḍṆṇŚśṢṣṂṃṀṁḤḥ]+")


def sounds(K, text, lang):
    """The line as phonemes, its names said as they are in Sanskrit."""
    text = text.replace('—', ', ').replace('–', ', ').replace('...', '… ').replace('’', "'")
    parts, last = [], 0
    for m in MARKED.finditer(text):
        w = m.group()
        marked = not w.isascii()
        s = w if marked else PLAIN.get(w.lower())
        if not s:
            continue
        poss = re.match(r"'s\b", text[m.end():])
        parts.append((text[last:m.start()], sanskrit(s) + ('z' if poss else '')))
        last = m.end() + (2 if poss else 0)
    parts.append((text[last:], ''))
    out = ''
    for plain, name in parts:
        if plain.strip():
            lead = ' ' if plain[0] == ' ' else ''
            # Stops at either end are lost by the phonemizer when they stand alone.
            head = re.match(r'^[\s,.;:!?…]*', plain).group()
            body = plain[len(head):]
            out += head.rstrip() + (' ' if head.endswith(' ') or lead and not head else '')
            if body.strip():
                out += K.tokenizer.phonemize(body.strip(), lang) + (' ' if body[-1] == ' ' else '')
        elif plain:
            out += ' '
        out += name
    return re.sub(r'\s+', ' ', out).strip()


def style(K, mix):
    """The model keeps another voice for every length of line; a character has one, the middle of them."""
    return np.repeat(sum(K.get_voice_style(v)[20:180].mean(0, keepdims=True) * w for v, w in mix.items()), 510, 0).astype(np.float32)


def pitch(a, sr, lo=60, hi=520):
    f = parselmouth.Sound(a.astype(np.float64), sr).to_pitch_ac(0.01, lo, very_accurate=False, pitch_ceiling=hi).selected_array['frequency']
    return f[f > 0]


def middle(a, sr):
    f = pitch(a, sr)
    if len(f) < 6:
        return 0
    m = float(np.median(f))
    f = pitch(a, sr, max(50, m * 0.55), m * 2.1)
    return float(np.median(f)) if len(f) > 5 else m


def trim(a, sr, before=0.02, after=0.07):
    e = np.abs(a) > 0.012 * max(np.abs(a).max(), 1e-4)
    i, j = np.argmax(e), len(a) - np.argmax(e[::-1])
    return a[max(0, i - int(before * sr)):min(len(a), j + int(after * sr))]


def say(K, text, who, how, blend):
    """One line, sentence by sentence: each with its own rise and fall, all in one voice."""
    mix, pace, hz, throat, wide = CAST[who]
    ms, mt, loud, mr, breath = MOOD[next((w for w in how.split() if w in MOOD), '')]
    said = [p for p in re.split(r'(?<=[.!?…])\s+', text.strip()) if re.search(r'\w', p)]
    # Two or three words alone come out clipped: they go with their neighbour.
    parts = []
    for p in said:
        if parts and (len(p) < 14 or len(parts[-1]) < 14):
            parts[-1] += ' ' + p
        else:
            parts.append(p)
    out, sr = [], 24000
    for n, p in enumerate(parts):
        a, sr = K.create(sounds(K, unicodedata.normalize('NFC', p), 'en-gb'), voice=blend, speed=float(np.clip(pace * ms, 0.5, 2.0)), is_phonemes=True)
        a = trim(a, sr)
        m = middle(a, sr)
        if m:
            fall = 0.35 - 0.8 * n / max(1, len(parts) - 1) if len(parts) > 1 else 0
            call = p.endswith('!')
            want = hz * 2 ** ((mt + fall + 0.5 * call) / 12)
            v = parselmouth.praat.call(parselmouth.Sound(a.astype(np.float64), sr), 'Change gender', max(50, m * 0.55), min(700, m * 2.1), throat, want, wide * mr * (1.12 if call else 1), 1.0)
            a = v.values[0].astype(np.float32)
        else:
            call = False
        r = np.sqrt(np.mean(a[np.abs(a) > 0.1 * np.abs(a).max()] ** 2))
        a = np.tanh(a * (0.13 * loud * (1.1 if call else 1) / r) * 0.9) / 0.9
        out += [a, np.zeros(int(breath * sr), np.float32)]
    return np.concatenate(out[:-1] + [np.zeros(int(0.06 * sr), np.float32)]).astype(np.float32), sr


def work(job):
    lines, dest, model, voices = job
    o = ort.SessionOptions(); o.intra_op_num_threads = 1; o.inter_op_num_threads = 1
    K = Kokoro.from_session(ort.InferenceSession(model, o, providers=['CPUExecutionProvider']), voices)
    blends, made = {}, {}
    for l in lines:
        b = blends.setdefault(l['voice'], None)
        if b is None:
            b = blends[l['voice']] = style(K, CAST[l['voice']][0])
        a, sr = say(K, l['text'], l['voice'], l['how'], b)
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-',
                        '-af', 'highpass=f=60,equalizer=f=250:t=q:w=1:g=1.2,equalizer=f=3200:t=q:w=1.2:g=2', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '40k', '-write_xing', '0', f"{dest}/{l['id']}.mp3"],
                       input=a.astype('<f4').tobytes(), check=True)
        made[l['id']] = round(len(a) / sr, 2)
        print(l['voice'], made[l['id']], l['text'][:80], flush=True)
    return made


def main():
    src, dest, model, voices, *only = sys.argv[1:]
    lines = json.loads(Path(src).read_text())
    dest = Path(dest); dest.mkdir(parents=True, exist_ok=True)
    index = dest / 'index.json'
    known = json.loads(index.read_text()) if index.exists() else {}
    want = {l['id'] for l in lines}
    for gone in [k for k in known if k not in want]:
        known.pop(gone); (dest / f'{gone}.mp3').unlink(missing_ok=True)
    todo = [l for l in lines if (l['voice'] in only or l['id'] in only if only else not ((dest / f"{l['id']}.mp3").exists() and l['id'] in known))]
    jobs = max(1, (os.cpu_count() or 2) - 1)
    # In small parcels, so that what is made is written down as it goes.
    parcels = [(todo[i:i + 12], str(dest), model, voices) for i in range(0, len(todo), 12)]
    with multiprocessing.get_context('spawn').Pool(jobs) as pool:
        for made in pool.imap_unordered(work, parcels):
            known.update(made); index.write_text(json.dumps(known, separators=(',', ':')))
    index.write_text(json.dumps(dict(sorted(known.items())), separators=(',', ':')))


if __name__ == '__main__':
    main()
