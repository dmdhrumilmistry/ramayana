"""Speaks the game's lines (Kokoro 82M, Apache-2.0) and writes one small mp3 for each.

    node scripts/voices/lines.mjs > lines.json
    python scripts/voices/speak.py lines.json public/voice kokoro.onnx voices.bin [voice ...]

Lines already made are kept. Needs: pip install kokoro-onnx soundfile; ffmpeg.
"""
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro

# Who sounds like what: a blend of the model's voices (the h* ones are Indian),
# how fast he talks, and how far his voice is shifted, in semitones: a giant's
# is slowed down like a big bell's, a child's the other way.
CAST = {
    'teller': (dict(bm_george=0.55, hm_omega=0.45), 0.94, -0.6),
    'hanuman': (dict(hm_omega=0.55, am_michael=0.45), 1.0, 0.0),
    'child': (dict(hf_alpha=0.55, af_nova=0.45), 1.0, 4.6),
    'mother': (dict(hf_beta=0.6, af_heart=0.4), 0.94, 0.0),
    'rama': (dict(hm_psi=0.6, bm_lewis=0.4), 0.92, 0.0),
    'lakshmana': (dict(hm_omega=0.45, am_puck=0.55), 1.04, 0.6),
    'sita': (dict(hf_alpha=0.55, af_heart=0.45), 0.93, 0.3),
    'sugriva': (dict(hm_psi=0.5, am_eric=0.5), 1.05, 0.8),
    'vali': (dict(hm_psi=0.5, am_fenrir=0.5), 0.96, -2.4),
    'jambavan': (dict(bm_lewis=0.55, hm_omega=0.45), 0.88, -2.6),
    'angada': (dict(hm_omega=0.45, am_liam=0.55), 1.06, 1.0),
    'ravana': (dict(am_onyx=0.6, hm_psi=0.4), 0.93, -2.6),
    'vibhishana': (dict(hm_psi=0.5, bm_daniel=0.5), 0.97, -0.6),
    'queen': (dict(hf_beta=0.6, bf_emma=0.4), 0.92, -0.6),
    'crone': (dict(hf_alpha=0.5, bf_isabella=0.5), 0.86, -1.6),
    'fury': (dict(hf_beta=0.45, af_kore=0.55), 0.98, -3.4),
    'mountain': (dict(am_adam=0.5, bm_george=0.5), 0.92, -4.6),
    'warrior': (dict(am_fenrir=0.6, hm_omega=0.4), 1.04, -1.8),
    'sage': (dict(bm_fable=0.5, hm_psi=0.5), 0.86, -0.8),
    'vanara': (dict(hm_psi=0.5, am_puck=0.5), 1.08, 1.6),
    'townsman': (dict(hm_omega=0.6, am_echo=0.4), 1.03, -0.4),
    'townswoman': (dict(hf_beta=0.55, af_sarah=0.45), 1.03, 0.4),
}
# How the feeling of a line bends it: (speed, semitones, loudness).
MOOD = {'sad': (0.90, -0.5, 0.85), 'tender': (0.93, -0.2, 0.88), 'plead': (0.97, 0.4, 0.95), 'fear': (1.08, 0.9, 0.95), 'angry': (1.06, 0.5, 1.25), 'joy': (1.05, 0.7, 1.08), 'resolve': (1.0, 0.0, 1.12), 'wonder': (0.95, 0.5, 0.95), 'think': (0.94, -0.2, 0.9), 'scorn': (0.95, -0.3, 1.05), 'proud': (0.96, 0.0, 1.08)}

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


def main():
    src, dest, model, voices, *only = sys.argv[1:]
    lines = json.loads(Path(src).read_text())
    dest = Path(dest); dest.mkdir(parents=True, exist_ok=True)
    K = Kokoro(model, voices)
    known, blends = {}, {}
    index = dest / 'index.json'
    if index.exists():
        known = json.loads(index.read_text())
    want = {l['id'] for l in lines}
    for gone in [k for k in known if k not in want]:
        known.pop(gone); (dest / f'{gone}.mp3').unlink(missing_ok=True)
    for n, l in enumerate(lines):
        if only and l['voice'] not in only and l['id'] not in only:
            continue
        out = dest / f"{l['id']}.mp3"
        if out.exists() and l['id'] in known and not only:
            continue
        mix, speed, tone = CAST[l['voice']]
        if l['voice'] not in blends:
            blends[l['voice']] = sum(K.get_voice_style(v) * w for v, w in mix.items()).astype(np.float32)
        mood = next((w for w in l['how'].split() if w in MOOD), None)
        ms, mt, loud = MOOD.get(mood, (1, 0, 1))
        shift = 2 ** ((tone + mt) / 12)
        ph = sounds(K, unicodedata.normalize('NFC', l['text']), 'en-gb')
        # Slowing the tape for a deeper voice also slows the words: speak faster by as much.
        a, sr = K.create(ph, voice=blends[l['voice']], speed=float(np.clip(speed * ms / shift, 0.5, 2.0)), is_phonemes=True)
        # Cut the silence at either end.
        e = np.abs(a) > 0.012 * max(np.abs(a).max(), 1e-4)
        i, j = np.argmax(e), len(a) - np.argmax(e[::-1])
        a = a[max(0, i - int(0.03 * sr)):min(len(a), j + int(0.12 * sr))]
        rms = np.sqrt(np.mean(a[np.abs(a) > 0.02] ** 2))
        a = np.tanh(a * (0.13 * loud / rms) * 0.9) / 0.9
        f = subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(int(sr * shift)), '-ac', '1', '-i', '-',
                            '-af', 'highpass=f=70,equalizer=f=250:t=q:w=1:g=1.5,equalizer=f=3200:t=q:w=1.2:g=2', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '40k', '-write_xing', '0', str(out)],
                           input=a.astype('<f4').tobytes())
        f.check_returncode()
        known[l['id']] = round(len(a) / sr / shift, 2)
        print(n, l['voice'], known[l['id']], ph[:110], flush=True)
        if n % 10 == 0:
            index.write_text(json.dumps(known, separators=(',', ':')))
    index.write_text(json.dumps(known, separators=(',', ':')))


if __name__ == '__main__':
    main()
