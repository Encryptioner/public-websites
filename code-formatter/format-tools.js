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
  sql: { label: "SQL" },
  yaml: { label: "YAML" },
};

// File extension -> language, used to auto-switch on upload / drop.
export const EXT = { json: "json", html: "html", htm: "html", css: "css", js: "js", mjs: "js", cjs: "js", xml: "xml", svg: "xml", sql: "sql", yml: "yaml", yaml: "yaml" };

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

// ponytail: strips comments + collapses whitespace around ( ) , ; = < > only; keeps string literals.
export function minifySql(src) {
  const p = protect(src, /'(?:''|[^'])*'|"(?:""|[^"])*"|`[^`]*`/g);
  return p.restore(p.text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/\s+/g, " ")
    .replace(/\s*([(),;=<>])\s*/g, "$1").trim());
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
const SQLFMT = "https://cdn.jsdelivr.net/npm/sql-formatter@15.4.0/dist/sql-formatter.min.js";
const YAML = "https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js";
const TERSER = "https://cdn.jsdelivr.net/npm/terser@5.31.0/dist/bundle.min.js";

// -> { text } | { error, line?, col? }.  indent: number | "\t".
export async function run(lang, mode, text, { indent = 2, sort = false } = {}) {
  if (!text.trim()) return { text: "" };
  try {
    if (lang === "json") return convert(text, { indent: mode === "minify" ? 0 : indent, sort });
    if (lang === "yaml") { // validates by parsing; comments are not preserved
      await loadScript(YAML);
      const y = globalThis.jsyaml, docs = y.loadAll(text);
      const o = mode === "minify" ? { flowLevel: 0, lineWidth: -1 } : { indent: indent === "\t" ? 2 : indent, lineWidth: -1 };
      return { text: docs.map((d) => y.dump(d, { ...o, sortKeys: sort }).trimEnd()).join("\n---\n") };
    }
    if (mode === "minify") {
      if (lang === "sql") return { text: minifySql(text) };
      if (lang === "css") return { text: minifyCss(text) };
      if (lang === "html") return { text: minifyHtml(text) };
      if (lang === "xml") return { text: minifyXml(text) };
      await loadScript(TERSER);
      const r = await globalThis.Terser.minify(text);
      return { text: r.code ?? "" };
    }
    if (lang === "sql") {
      await loadScript(SQLFMT);
      return { text: globalThis.sqlFormatter.format(text, indent === "\t" ? { useTabs: true } : { tabWidth: indent }) };
    }
    await loadScript(BEAUTIFY);
    const o = indent === "\t" ? { indent_with_tabs: true } : { indent_size: indent };
    const b = globalThis.beautifier;
    return { text: (lang === "js" ? b.js : lang === "css" ? b.css : b.html)(text, o) };
  } catch (e) {
    if (e.mark) return { error: e.reason, line: e.mark.line + 1, col: e.mark.column + 1 };
    return { error: e.message || String(e), line: e.line, col: e.col != null ? e.col + 1 : undefined };
  }
}
