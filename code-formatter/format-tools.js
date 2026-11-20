// Language registry + beautify/minify. Pure (no DOM) except lazy CDN loaders.
// JSON, CSS, HTML, XML minifiers are tiny home-grown ones; JS beautify/minify and
// CSS/HTML beautify lazy-load js-beautify / terser from jsDelivr only when first used.
import { convert } from "./json-tools.js";

export const LANGS = {
  json: { label: "JSON" },
  html: { label: "HTML" },
  css: { label: "CSS" },
  js: { label: "JavaScript" },
  xml: { label: "XML / SVG" },
};

// Replace quoted strings with placeholders so later regexes can't touch their contents.
function protect(src, re) {
  const bag = [];
  const text = src.replace(re, (m) => `\u0000${bag.push(m) - 1}\u0000`);
  return { text, restore: (t) => t.replace(/\u0000(\d+)\u0000/g, (_, i) => bag[i]) };
}

export function minifyCss(src) {
  const p = protect(src, /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g);
  const t = p.text
    .replace(/\/\*(?!!)[\s\S]*?\*\//g, "") // comments (keep /*! license */)
    .replace(/\s+/g, " ")
    .replace(/\s*([{};,>])\s*/g, "$1")
    .replace(/\s+:(?=[^{};]*[;}])/g, ":") // declaration colon only — "a :hover" (selector) differs from "a:hover"
    .replace(/:\s+/g, ":")
    .replace(/;}/g, "}")
    .trim();
  return p.restore(t);
}

// ponytail: collapses whitespace to one space between tags (never removes it — inline
// elements like <b>a</b> <i>b</i> would change). Leaves <pre>/<textarea>/<script> intact.
export function minifyHtml(src) {
  const keep = protect(src, /<(pre|textarea|script)\b[\s\S]*?<\/\1>/gi);
  const t = keep.text
    .replace(/<!--(?!\[if)[\s\S]*?-->/g, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (m) =>
      m.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/i, (_, a, css, b) => a + minifyCss(css) + b))
    .replace(/\s+/g, " ")
    .trim();
  return keep.restore(t);
}

// ponytail: assumes data-style XML/SVG (whitespace between tags is not significant).
export function minifyXml(src) {
  const keep = protect(src, /<!\[CDATA\[[\s\S]*?\]\]>/g);
  return keep.restore(keep.text.replace(/<!--[\s\S]*?-->/g, "").replace(/>\s+(?=[<\u0000])/g, ">").replace(/(\u0000\d+\u0000)\s+(?=<)/g, "$1").replace(/\s+/g, " ").trim());
}

const loaded = {};
function loadScript(src) {
  return (loaded[src] ??= new Promise((ok, fail) => {
    const s = Object.assign(document.createElement("script"), { src, async: true });
    s.onload = ok;
    s.onerror = () => { delete loaded[src]; fail(new Error("Couldn't load the helper library (offline or blocked?)")); };
    document.head.appendChild(s);
  }));
}
const BEAUTIFY = "https://cdn.jsdelivr.net/npm/js-beautify@1.15.1/js/lib/beautifier.min.js";
const TERSER = "https://cdn.jsdelivr.net/npm/terser@5.31.0/dist/bundle.min.js";

// -> { text } | { error, line?, col? }.  indent: number | "\t".
export async function run(lang, mode, text, { indent = 2, sort = false } = {}) {
  if (!text.trim()) return { text: "" };
  try {
    if (lang === "json") return convert(text, { indent: mode === "minify" ? 0 : indent, sort });
    if (mode === "minify") {
      if (lang === "css") return { text: minifyCss(text) };
      if (lang === "html") return { text: minifyHtml(text) };
      if (lang === "xml") return { text: minifyXml(text) };
      await loadScript(TERSER);
      const r = await globalThis.Terser.minify(text);
      return { text: r.code ?? "" };
    }
    await loadScript(BEAUTIFY);
    const o = indent === "\t" ? { indent_with_tabs: true } : { indent_size: indent };
    const b = globalThis.beautifier;
    return { text: (lang === "js" ? b.js : lang === "css" ? b.css : b.html)(text, o) };
  } catch (e) {
    return { error: e.message || String(e), line: e.line, col: e.col != null ? e.col + 1 : undefined };
  }
}
