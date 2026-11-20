import { byteSize } from "./json-tools.js";
import { LANGS, EXT, run as convertText } from "./format-tools.js";

// Minified samples; the "readable" sample is produced by beautifying these.
const SAMPLES = {
  json: '{"name":"Code Formatter","tags":["json","css"],"nested":{"ok":true,"n":1.5,"none":null}}',
  html: '<!doctype html><html><head><title>Hi</title><style>body{margin:0}</style></head><body><h1 class="t">Hello</h1><p>One <b>two</b> <i>three</i></p></body></html>',
  css: '@media (max-width:600px){.card{padding:8px}}.card:hover{color:#fff;background:linear-gradient(#000,#333)}',
  js: 'function add(a,b){const sum=a+b;if(sum>10){return"big"}return sum}console.log(add(1,2));',
  sql: "select u.id,u.name,count(o.id) as orders from users u left join orders o on o.user_id=u.id where u.active=1 -- active only\ngroup by u.id,u.name order by orders desc limit 10;",
  yaml: "{name: app, version: 1, tags: [a, b], nested: {ok: true, n: 1.5}}",
  xml: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="red"/><!-- dot --></svg>',
};
let lang = "json";
const $ = (el, sel) => el.querySelector(sel);

// Build one editor pane (line-number gutter + textarea + toolbar + status bar).
function mountPane(el, { readOnly, onInput, onFile }) {
  const out = readOnly;
  el.innerHTML = `
    <div class="bar"><span class="title">${el.dataset.title}</span><button data-a="copy" class="primary">Copy</button></div>
    <div class="tools">
      ${out ? '<button data-a="use">Use as input ↑</button><button data-a="download">Download</button>' : '<button data-a="paste">Paste</button><button data-a="upload">Upload</button><button data-a="sample">Sample</button><button data-a="clear">Clear</button>'}
      <input type="file" accept=".json,.html,.htm,.css,.js,.mjs,.xml,.svg,text/*,application/json" hidden />
    </div>
    <div class="edit"><div class="gutter">1</div><textarea spellcheck="false" autocomplete="off" aria-label="${el.dataset.title}" placeholder="${out ? "Result appears here" : "Paste, type, upload or drop a file…"}" ${out ? "readonly" : ""}></textarea></div>
    <div class="status"><span class="msg" role="status" aria-live="polite"></span><span class="pos">Ln 1, Col 1</span><span class="size"></span></div>`;
  const ta = $(el, "textarea"), gut = $(el, ".gutter"), msg = $(el, ".msg"), file = $(el, "input[type=file]");
  let errLine = 0;

  const drawGutter = () => {
    const n = ta.value.split("\n").length;
    gut.innerHTML = Array.from({ length: n }, (_, i) => (i + 1 === errLine ? `<span class="err">${i + 1}</span>` : i + 1)).join("\n");
    gut.scrollTop = ta.scrollTop;
  };
  const drawPos = () => {
    const before = ta.value.slice(0, ta.selectionStart).split("\n");
    $(el, ".pos").textContent = `Ln ${before.length}, Col ${before.at(-1).length + 1}`;
  };
  const pane = {
    el,
    get value() { return ta.value; },
    set(text) { ta.value = text; refresh(); },
    status(html, cls, line = 0) {
      msg.innerHTML = html; msg.className = "msg " + cls; errLine = line;
      el.classList.toggle("invalid", cls === "bad"); drawGutter();
    },
    goto(line, col) { // jump caret to error
      const idx = ta.value.split("\n").slice(0, line - 1).reduce((a, l) => a + l.length + 1, 0) + col - 1;
      ta.focus(); ta.setSelectionRange(idx, idx); drawPos();
      ta.scrollTop = Math.max(0, (line - 4) * 19.5);
    },
  };
  const refresh = () => {
    $(el, ".size").textContent = ta.value ? `${ta.value.length} chars · ${byteSize(ta.value)} B` : "";
    for (const b of el.querySelectorAll('[data-a="copy"],[data-a="download"],[data-a="use"],[data-a="clear"]')) b.disabled = !ta.value;
    drawGutter(); drawPos(); onInput?.(pane);
  };
  ta.addEventListener("input", refresh);
  ta.addEventListener("scroll", () => (gut.scrollTop = ta.scrollTop));
  for (const ev of ["keyup", "click"]) ta.addEventListener(ev, drawPos);
  ta.addEventListener("keydown", (e) => { // Tab inserts spaces instead of leaving the field
    if (e.key === "Tab" && !readOnly && !e.shiftKey) {
      e.preventDefault(); document.execCommand("insertText", false, "  ");
    }
  });
  // drag-drop a file onto an input pane
  if (!out) {
    el.addEventListener("dragover", (e) => e.preventDefault());
    el.addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; f?.text().then((t) => { onFile?.(f.name); pane.set(t); }); });
    file.addEventListener("change", () => { const f = file.files[0]; f?.text().then((t) => { onFile?.(f.name); pane.set(t); file.value = ""; }); });
  }
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-a]"); if (!b) return;
    const a = b.dataset.a;
    if (a === "copy") {
      try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); document.execCommand("copy"); }
      b.classList.add("ok"); const t = b.textContent; b.textContent = "Copied ✓";
      setTimeout(() => { b.classList.remove("ok"); b.textContent = t; }, 1200);
    } else if (a === "paste") {
      try { pane.set(await navigator.clipboard.readText()); } catch { ta.focus(); pane.status("Clipboard blocked — press Ctrl+V in the box.", ""); }
    } else if (a === "upload") file.click();
    else if (a === "sample") el.dispatchEvent(new CustomEvent("sample", { bubbles: true }));
    else if (a === "clear") { pane.set(""); ta.focus(); }
    else if (a === "download") {
      const url = URL.createObjectURL(new Blob([ta.value], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: "data.json" }).click();
      URL.revokeObjectURL(url);
    } else if (a === "use") el.dispatchEvent(new CustomEvent("use", { bubbles: true }));
  });
  refresh();
  return pane;
}

const secs = [];
for (const sec of document.querySelectorAll(".conv")) {
  const minify = sec.dataset.mode === "minify";
  const indentSel = $(sec, "[data-opt=indent]");
  const opts = () => ({
    indent: minify ? 0 : indentSel.value === "tab" ? "\t" : +indentSel.value,
    sort: $(sec, "[data-opt=sort]").checked,
  });
  let input, output, runId = 0;
  const run = async () => {
    if (!output) return; // initial pane mount fires onInput before output exists
    const id = ++runId, src = input.value;
    if (src.trim() && lang !== "json") input.status("Working…", "");
    const r = await convertText(lang, sec.dataset.mode, src, opts());
    if (id !== runId) return; // a newer keystroke superseded this run
    if (r.error) {
      output.set("");
      output.status("", "");
      const where = r.line ? `Line ${r.line}${r.col ? `, Col ${r.col}` : ""}: ` : "";
      const msg = r.error.replace(/, (\.\.\.)?".*$/s, "").replace(/</g, "&lt;");
      input.status(`<span class="bad" title="Jump to error">✕ ${where}${msg}</span>`, "bad", r.line || 0);
      if (r.line) $(input.el, ".msg .bad").onclick = () => input.goto(r.line, r.col || 1);
    } else {
      output.set(r.text);
      input.status(src.trim() && (lang === "json" || lang === "yaml") ? `<span class="good">✓ Valid ${LANGS[lang].label}</span>` : "", "");
      if (minify && src.trim()) output.status(`Saved ${Math.max(0, byteSize(src) - byteSize(r.text))} B`, "");
    }
  };
  input = mountPane($(sec, "[data-role=in]"), { readOnly: false, onInput: () => run(), onFile: (name) => { const l = EXT[name.split(".").pop().toLowerCase()]; if (l && l !== lang) setLang(l); } });
  output = mountPane($(sec, "[data-role=out]"), { readOnly: true });
  $(sec, "[data-role=out]").addEventListener("use", () => input.set(output.value));
  $(sec, "[data-role=in]").addEventListener("sample", async () => {
    const min = SAMPLES[lang];
    input.set(minify ? (await convertText(lang, "beautify", min, { indent: 2 })).text : min);
  });
  sec.addEventListener("change", run);
  secs.push({ sec, run, input });
}

// Language picker (radio-style buttons); choice lives in ?lang= so links are shareable.
const langBox = document.getElementById("langs");
const drafts = {}; // per-language input text, so switching tabs never mixes languages
function setLang(l, push = true) {
  for (const { sec, input } of secs) (drafts[lang] ??= {})[sec.id] = input.value;
  lang = LANGS[l] ? l : "json";
  for (const b of langBox.children) { b.setAttribute("aria-checked", b.dataset.l === lang); b.tabIndex = b.dataset.l === lang ? 0 : -1; }
  for (const { sec, run, input } of secs) {
    input.value_ = drafts[lang]?.[sec.id] ?? "";
    for (const el of sec.querySelectorAll("[data-only]")) el.hidden = !el.dataset.only.split(" ").includes(lang);
    input.set(input.value_); // set() triggers run()
  }
  if (push) { const u = new URL(location); u.searchParams.set("lang", lang); history.replaceState(null, "", u); }
}
langBox.innerHTML = Object.entries(LANGS).map(([k, v]) => `<button type="button" role="radio" data-l="${k}">${v.label}</button>`).join("");
langBox.addEventListener("click", (e) => { const b = e.target.closest("[data-l]"); if (b) setLang(b.dataset.l); });
setLang(new URLSearchParams(location.search).get("lang"), false);
