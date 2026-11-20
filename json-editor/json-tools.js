// Pure JSON helpers (no DOM) — unit-tested by json-tools.test.mjs.

// Parse text; on failure return { error, line, col } (1-based) instead of throwing.
// V8 reports "position N", Firefox "line L column C" — handle both.
export function parse(text) {
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    const msg = String(e.message);
    let line = 1, col = 1;
    let pos = /position (\d+)/.exec(msg);
    // Newer V8 omits "position": locate the quoted snippet (10 chars of context each side).
    const sn = !pos && /Unexpected token '(.)', (\.\.\.)?"([\s\S]*?)"?(\.\.\.)? is not valid JSON/.exec(msg);
    if (sn) {
      const at = text.indexOf(sn[3]);
      if (at >= 0) pos = [0, at + (sn[2] ? 10 : Math.max(sn[3].indexOf(sn[1]), 0))];
    }
    const lc = /line (\d+) column (\d+)/.exec(msg);
    if (lc) {
      line = +lc[1];
      col = +lc[2];
    } else if (pos) {
      const before = text.slice(0, +pos[1]);
      line = before.split("\n").length;
      col = +pos[1] - before.lastIndexOf("\n");
    } else if (/end of JSON|Unexpected end/i.test(msg)) {
      const lines = text.split("\n");
      line = lines.length;
      col = lines[lines.length - 1].length + 1;
    }
    return { error: msg, line, col };
  }
}

export function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object")
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}

// indent: number | "\t" | 0 (minified). Returns { text } or { error, line, col }.
export function convert(text, { indent = 0, sort = false } = {}) {
  if (!text.trim()) return { text: "" };
  const r = parse(text);
  if (r.error) return r;
  return { text: JSON.stringify(sort ? sortKeys(r.value) : r.value, null, indent) };
}

export const byteSize = (s) => new TextEncoder().encode(s).length;
