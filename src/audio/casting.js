// Who speaks with which voice, and what a line's recording is called. Used by
// the game and by scripts/voices, which makes the recordings.

// One voice to a name: it is his in every chapter, whatever he feels.
const VOICE = {
  '': 'teller', 'Hanumān': 'hanuman', 'Rāma': 'rama', 'Lakṣmaṇa': 'lakshmana', 'Sītā': 'sita', 'Bharata': 'bharata', 'Śatrughna': 'shatrughna', 'Lava': 'lava', 'Kuśa': 'kusha',
  'Sugrīva': 'sugriva', 'Vālī': 'vali', 'Jāmbavān': 'jambavan', 'Aṅgada': 'angada', 'Nala': 'nala', 'Nīla': 'nila', 'Suṣeṇa': 'sushena', 'Tārā': 'tara', 'Añjanā': 'anjana', 'Vānara': 'vanara', 'Vānaras': 'vanara',
  'Rāvaṇa': 'ravana', Beggar: 'beggar', 'Vibhīṣaṇa': 'vibhishana', 'Kumbhakarṇa': 'kumbha', 'Indrajit': 'indrajit', 'Prahasta': 'prahasta', 'Mandodarī': 'mandodari', 'Trijaṭā': 'crone', 'Śūrpaṇakhā': 'siren', 'Mārīca': 'marica', 'Khara': 'khara', 'Tāṭakā': 'tataka',
  'Laṅkā': 'lankini', 'Surasā': 'surasa', 'Siṃhikā': 'simhika', 'Rākṣasī': 'fury', 'Rākṣasīs': 'fury', 'Guard': 'warrior', 'Guards': 'warrior', 'Rākṣasa': 'warrior',
  'Daśaratha': 'dasharatha', 'Kaikeyī': 'kaikeyi', 'Janaka': 'janaka', 'Guha': 'guha', 'Viśvāmitra': 'vishvamitra', 'Paraśurāma': 'axeman', 'Vālmīki': 'poet', 'Svayaṃprabhā': 'svayam', 'Jaṭāyu': 'jatayu', 'Sampāti': 'sampati', 'Mātali': 'matali',
  'Brahmā': 'brahma', 'Indra': 'indra', 'The Sun': 'sun', 'Vāyu': 'vayu', 'Agni': 'agni', 'Garuḍa': 'garuda', 'The Earth': 'earth', 'The Ocean': 'ocean', 'Maināka': 'mainaka', 'The Cāraṇas': 'caranas',
  Sage: 'sage', Townsman: 'townsman', Townswoman: 'townswoman',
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
