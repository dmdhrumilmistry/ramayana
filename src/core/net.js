// Fetching that does not give up at the first dropped connection: a phone going
// from one mast to the next must not leave the story without one of its people.

const wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));

/** The answer's body as `as` ('arrayBuffer', 'blob', 'json'), asked for again after a break in the line or a busy server. */
export async function get(url, as = 'arrayBuffer', { tries = 4, html = true } = {}) {
  for (let i = 1; ; i++) {
    let final = false;
    try {
      const res = await fetch(url);
      if (!res.ok) { final = res.status < 500 && res.status !== 429 && res.status !== 408; throw new Error(`${url}: ${res.status}`); }
      if (!html && /html/.test(res.headers.get('content-type') ?? '')) { final = true; throw new Error(`no ${url}`); }
      return await res[as]();
    } catch (e) {
      if (final || i >= tries) throw e;
      await wait(0.5 * 2.2 ** (i - 1) * (0.8 + Math.random() * 0.4));
    }
  }
}
