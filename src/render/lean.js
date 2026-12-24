// Memory. Pictures and shapes are copied to the graphics card the first time
// they are drawn, and the page's own copy is of no use after that: here it is
// let go. A phone ends a page that grows too large, so this is what lets the
// whole land and its people stand at once.
//
// What has been let go cannot be sent again, so if the device takes the
// graphics away (a long sleep, a lost driver) the page starts afresh; the
// chapters done and the journal are kept.

let widest = 4096, card = null;
/** The renderer pictures are sent to, and the largest side a figure's may have. */
export function lendTo(renderer, side = 4096) { card = renderer; widest = side; }

function drop(source) {
  const im = source.data;
  if (!im) return;
  source.data = im.data ? { data: null, width: im.width, height: im.height, depth: im.depth } : { width: im.width, height: im.height };
  im.close?.();
}

/** Let go of pictures once every texture that shows them has been sent. */
export function lendPictures(textures) {
  const waiting = new Map();
  for (const t of new Set(textures)) {
    if (!t?.source?.data) continue;
    if (!waiting.has(t.source)) waiting.set(t.source, new Set());
    waiting.get(t.source).add(t);
  }
  for (const [source, left] of waiting) for (const t of left) {
    t.onUpdate = () => {
      left.delete(t);
      t.onUpdate = null;
      if (!left.size) queueMicrotask(() => drop(source));
    };
  }
  // Sent now rather than when first seen: no picture waits in memory, and
  // nobody's first appearance holds up a frame.
  if (card) for (const left of [...waiting.values()]) for (const t of [...left]) card.initTexture(t);
}

/** All the pictures of a loaded figure, brought down to size and lent. */
export async function lendFigure(gltf) {
  const textures = new Set();
  gltf.scene.traverse((o) => {
    for (const m of [].concat(o.material ?? [])) for (const v of Object.values(m)) if (v?.isTexture) { v.anisotropy = 4; textures.add(v); }
  });
  const sources = new Set([...textures].map((t) => t.source));
  for (const s of sources) {
    const im = s.data;
    if (!(im instanceof ImageBitmap) || Math.max(im.width, im.height) <= widest) continue;
    const k = widest / Math.max(im.width, im.height);
    s.data = await createImageBitmap(im, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: Math.round(im.width * k), resizeHeight: Math.round(im.height * k), resizeQuality: 'medium' });
    im.close();
  }
  lendPictures(textures);
}

/** Let go of the corners and triangles of shapes that never change. */
export function lendShapes(geometries) {
  const done = function () { this.array = null; };
  for (const g of geometries) {
    if (!g.boundingSphere) g.computeBoundingSphere();
    for (const a of [...Object.values(g.attributes), g.index]) {
      if (!a) continue;
      if (a.isInterleavedBufferAttribute) a.data.onUpload(done); else a.onUpload(done);
    }
  }
}
