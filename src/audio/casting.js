// Who speaks with which voice, and what a line's recording is called. Used by
// the game and by scripts/voices, which makes the recordings.

const VOICE = {
  '': 'teller', 'Hanumān': 'hanuman', 'Rāma': 'rama', 'Lakṣmaṇa': 'lakshmana', 'Sītā': 'sita', 'Sugrīva': 'sugriva', 'Vālī': 'vali', 'Jāmbavān': 'jambavan', 'Aṅgada': 'angada',
  'Rāvaṇa': 'ravana', 'Vibhīṣaṇa': 'vibhishana', 'Mandodarī': 'queen', 'Tārā': 'queen', 'Añjanā': 'mother', 'Trijaṭā': 'crone', 'Laṅkā': 'fury', 'Surasā': 'fury', 'Siṃhikā': 'fury', 'Rākṣasī': 'fury', 'Rākṣasīs': 'fury',
  'Maināka': 'mountain', 'Kumbhakarṇa': 'mountain', 'Indrajit': 'warrior', 'Prahasta': 'warrior', 'Guard': 'warrior', 'Guards': 'warrior', 'Rākṣasa': 'warrior', 'Bharata': 'lakshmana', 'Suṣeṇa': 'sage', 'Nala': 'vanara', 'Nīla': 'vanara',
  'Brahmā': 'sage', 'Indra': 'rama', 'The Sun': 'mountain', 'Vāyu': 'mountain', 'The Cāraṇas': 'queen', 'The Ocean': 'mountain',
  'Viśvāmitra': 'sage', 'Tāṭakā': 'fury', 'Śūrpaṇakhā': 'siren', 'Janaka': 'king', 'Daśaratha': 'king', 'Kaikeyī': 'queen', 'Guha': 'townsman', 'Paraśurāma': 'axeman', 'Jaṭāyu': 'bird', 'Sampāti': 'bird', Beggar: 'sage', 'Mārīca': 'warrior', 'Khara': 'warrior',
  'Svayaṃprabhā': 'mother', 'Lava': 'lava', 'Kuśa': 'kusha', 'Vālmīki': 'poet', 'Garuḍa': 'mountain', 'Mātali': 'townsman', 'Agni': 'mountain', 'The Earth': 'mother', 'Śatrughna': 'warrior',
  Sage: 'sage', 'Vānara': 'vanara', 'Vānaras': 'vanara', Townsman: 'townsman', Townswoman: 'townswoman',
};

/** The voice for a name; child: Hanumān while he is small. */
export const voiceOf = (who, child = false) => (child && who === 'Hanumān' ? 'child' : VOICE[who] ?? 'vanara');

/** The words as they are said: no quotation marks or brackets. */
export const spoken = (text) => text.replace(/[“”()‘]/g, '').replace(/’(?=[\s.,;:!?]|$)/g, '').replace(/\s+/g, ' ').trim();

/** The name of a line's recording. */
export function lineId(voice, text) {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (const c of voice + '|' + spoken(text)) { const k = c.codePointAt(0); a = Math.imul(a ^ k, 0x01000193); b = Math.imul(b ^ k, 0x5bd1e995); b ^= b >>> 15; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
