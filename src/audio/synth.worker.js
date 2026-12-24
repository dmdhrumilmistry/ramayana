import { SOUNDS } from './synth.js';

for (const [name, make] of Object.entries(SOUNDS)) {
  const ch = make();
  postMessage({ name, ch }, ch.map((c) => c.buffer));
}
postMessage({ done: true });
