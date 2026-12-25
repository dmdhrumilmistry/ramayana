// Every line that is spoken in the game, read out of its source: who says it
// and what. node scripts/voices/lines.mjs > lines.json
import { readFileSync } from 'node:fs';
import { parseAst } from 'vite';
import { lineId, spoken, voiceOf } from '../../src/audio/casting.js';

const FILES = ['scripts', 'before', 'after', 'story', 'smalltalk', 'roam', 'folk', 'household', 'npcs', 'princes', 'acts', 'war', 'archery', 'film', 'might', 'deeds', 'combat', 'scenes'];
const out = new Map(), odd = [];
const str = (n) => n?.type === 'Literal' && typeof n.value === 'string' ? n.value : n?.type === 'TemplateLiteral' && !n.expressions.length ? n.quasis[0].value.cooked : null;
// A text may be one of two, by some condition.
const texts = (n) => { const s = str(n); if (s !== null) return [s]; if (n?.type === 'ConditionalExpression') return [...texts(n.consequent), ...texts(n.alternate)]; if (n?.type === 'LogicalExpression') return [...texts(n.left), ...texts(n.right)]; return []; };
const FOLK = { vanara: 'Vānara', vanaraHome: 'Vānara', sage: 'Sage', citizen: 'Townsman', lady: 'Townswoman' };
const EITHER = ['Townsman', 'Townswoman'];
const add = (who, text, file, how = '') => {
  if (/^(Right|Left)[A-Z]/.test(who)) return; // a limb, not a speaker
  if (!text || !/[a-z]/i.test(text)) return;
  // Lists of small talk that more than one kind of person draws on.
  if (who[0] === '@') { const k = who.slice(1); if (k === 'murmur') return; (FOLK[k] ? [FOLK[k]] : k === 'pampa' ? ['Sage', 'Vānara', ...EITHER] : k === 'kishkindha' ? ['Vānara'] : [...EITHER, ...(k === 'ayodhya' ? ['Sage'] : [])]).forEach((w) => add(w, text, file, how)); return; }
  const voice = voiceOf(who.replace('~', ''), who[0] === '~'), id = lineId(voice, text);
  if (!out.has(id)) out.set(id, { id, voice, who, how, text: spoken(text), file });
};

for (const file of FILES) {
  const src = readFileSync(new URL(`../../src/game/${file}.js`, import.meta.url), 'utf8'), ast = parseAst(src);
  // The player answers as whoever the next chapter in the file is played as.
  const parts = [...src.matchAll(/^  id: '\w+',(?: as: '([^']+)')?/gm)].map((m) => [m.index, m[1] ?? 'Hanumān']), hero = (n) => parts.find((q) => q[0] > n.start)?.[1] ?? 'Hanumān';
  const picked = (up) => { const c = up.find((u) => u.type === 'CallExpression' && u.callee.name === 'pick'); return c && str(c.arguments[0]); };
  const names = {}, makers = {}, sets = {}, sayers = {};
  // The newer chapters share theirs (acts.js).
  if (/import \{[^}]*\bsay\b[^}]*\} from '\.\/acts\.js'/.test(src)) { sayers.say = 1; makers.N = { type: 'Literal', value: '' }; }
  // const H = 'Hanumān', const S = (text, how) => ['Sugrīva', text, how]
  const first = (n) => {
    if (n.type === 'VariableDeclarator' && n.init) {
      if (str(n.init)) names[n.id.name] = str(n.init);
      const f = n.init, body = f.type === 'ArrowFunctionExpression' ? f.body : null;
      if (body?.type === 'ArrayExpression' && f.params[0]?.type === 'Identifier' && body.elements[1]?.name === f.params[0].name) makers[n.id.name] = body.elements[0];
      if (body?.type === 'ArrowFunctionExpression') sayers[n.id.name] = 1; // say = (who) => (t, how) => ...
      if (f.type === 'CallExpression' && sayers[f.callee.name]) makers[n.id.name] = f.arguments[0];
      if (f.type === 'ObjectExpression' && f.properties.every((p) => str(p.value))) sets[n.id.name] = Object.fromEntries(f.properties.map((p) => [p.key.name, p.value]));
    }
  };
  const walk = (n, f, up) => { if (!n || typeof n.type !== 'string') return; f(n, up); for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach((c) => c && walk(c, f, [n, ...up])); else if (v && typeof v === 'object') walk(v, f, [n, ...up]); } };
  walk(ast, first, []);
  // Q.boon, or Q.boon.replace(/[“”]/g, ''): a line kept in a table.
  const kept = (n) => { if (n?.type === 'CallExpression' && n.callee.property?.name === 'replace') n = n.callee.object; return n?.type === 'MemberExpression' && sets[n.object.name]?.[n.property.name] || n; };
  // In small talk the speaker is whoever was met: named by the list he is in.
  const CHILD = ['morning', 'boons'], young = (w, up) => (w === 'Hanumān' && file === 'before' && up.some((u) => u.type === 'VariableDeclarator' && CHILD.includes(u.id.name)) ? '~' + w : w);
  const met = (up) => { for (const u of up) if (u.type === 'VariableDeclarator' && u.id.name) return '@' + u.id.name; return '@'; };
  const who = (n, up) => str(n) ?? (n?.type === 'Identifier' ? names[n.name] ?? met(up) : null);
  walk(ast, (n, up) => {
    if (n.type === 'ArrayExpression' && n.elements.length >= 2 && n.elements.length <= 3 && n.elements[0]) {
      const w = who(n.elements[0], up), T = texts(kept(n.elements[1]));
      const how = n.elements[2] ? str(n.elements[2]) : undefined;
      if (how && /^[^a-z]/.test(how)) return; // a row of names or hints, not a line and how it is said
      if (w !== null && T.length && how !== null && (/^[A-ZĀĪŪṚŚṢ]/.test(w) || w === '' || w[0] === '@') && T.every((t) => t.length > 7 || /[.!?]/.test(t))) T.forEach((t) => add(young(w, up), t, file, how));
    }
    if (n.type === 'CallExpression') {
      const c = n.callee;
      // say('Indra')('My thunderbolt ...')
      if (c.type === 'CallExpression' && sayers[c.callee.name]) texts(n.arguments[0]).forEach((t) => add(young(str(c.arguments[0]) ?? '', up), t, file, str(n.arguments[1]) ?? ''));
      if (c.type === 'Identifier' && makers[c.name]) { const w = who(makers[c.name], up), T = texts(n.arguments[0]); if (!T.length) odd.push([file, src.slice(n.start, n.start + 90)]); T.forEach((t) => add(young(w, up), t, file, str(n.arguments[1]) ?? '')); }
      if (c.type === 'MemberExpression' && c.property.name === 'say' && !(c.object.type === 'ThisExpression')) { const a = n.arguments[0], T = texts(a?.type === 'MemberExpression' && sets[a.object.name]?.[a.property.name] || a); if (!T.length) odd.push([file, src.slice(n.start, n.start + 90)]); T.forEach((t) => add(n.arguments[1] ? who(n.arguments[1], up) ?? '' : '', t, file)); }
    }
    if (n.type === 'ObjectExpression') {
      const p = Object.fromEntries(n.properties.filter((q) => q.key).map((q) => [q.key.name ?? q.key.value, q.value]));
      if (p.text && (p.then || p.how || p.set || p.say)) { if (p.say?.value !== false) texts(p.text).forEach((t) => add((p.who && who(p.who, up)) || young(picked(up) ?? hero(n), up), t, file, str(p.how) ?? '')); }
      // Chapter titles' lines, and what is told as a new company comes on.
      if (p.line && (p.title || p.men || p.pull)) for (const k of ['line', 'close', 'off']) texts(p[k]).forEach((t) => add('', t, file));
      else if (p.text && p.who) texts(p.text).forEach((t) => add(who(p.who, up) ?? '', t, file));
    }
  }, []);
}
if (process.argv[2] === '-s') { const by = {}; let c = 0; for (const { voice, text } of out.values()) { by[voice] = (by[voice] ?? 0) + 1; c += text.length; } console.log(out.size, 'lines', c, 'letters', by, odd); }
else console.log(JSON.stringify([...out.values()]));
