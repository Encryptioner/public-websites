import { convert, byteSize } from "./json-tools.js";

const SAMPLE = '{"name":"Public Websites","tags":["json","editor"],"nested":{"ok":true,"n":1.5,"none":null}}';
const $ = (el, sel) => el.querySelector(sel);

// Build one editor pane (line-number gutter + textarea + toolbar + status bar).
function mountPane(el, { readOnly, onInput }) {
  const out = readOnly;
  el.innerHTML = `
    <div class="bar"><span class="title">${el.dataset.title}</span><button data-a="copy" class="primary">Copy</button></div>
    <div class="tools">
      ${out ? '<button data-a="use">Use as input ↑</button><button data-a="download">Download</button>' : '<button data-a="paste">Paste</button><button data-a="upload">Upload</button><button data-a="sample">Sample</button><button data-a="clear">Clear</button>'}
      <input type="file" accept=".json,application/json,text/plain" hidden />
    </div>
    <div class="edit"><div class="gutter">1</div><textarea spellcheck="false" autocomplete="off" aria-label="${el.dataset.title}" placeholder="${out ? "Result appears here" : "Paste, type, upload or drop a .json file…"}" ${out ? "readonly" : ""}></textarea></div>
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
      ta.focus(); ta.setSelectionRange(idx, idx);
      ta.scrollTop = Math.max(0, (line - 4) * 19.5);
    },
  };
  const refresh = () => {
    $(el, ".size").textContent = ta.value ? `${ta.value.length} chars · ${byteSize(ta.value)} B` : "";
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
    el.addEventListener("drop", (e) => { e.preventDefault(); e.dataTransfer.files[0]?.text().then((t) => pane.set(t)); });
    file.addEventListener("change", () => file.files[0]?.text().then((t) => { pane.set(t); file.value = ""; }));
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
    else if (a === "sample") pane.set(el.closest("#minify") ? JSON.stringify(JSON.parse(SAMPLE), null, 2) : SAMPLE);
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

for (const sec of document.querySelectorAll(".conv")) {
  const minify = sec.dataset.mode === "minify";
  const opts = () => ({
    indent: minify ? 0 : ({ tab: "\t" }[$(sec, "[data-opt=indent]").value] ?? +$(sec, "[data-opt=indent]").value),
    sort: $(sec, "[data-opt=sort]").checked,
  });
  let input, output;
  const run = () => {
    if (!output) return; // initial pane mount fires onInput before output exists
    const src = input.value, r = convert(src, opts());
    if (r.error) {
      output.set("");
      input.status(`<span class="bad">✕ Line ${r.line}, Col ${r.col}: ${r.error.replace(/, (\.\.\.)?".*$/s, "").replace(/</g, "&lt;")}</span>`, "bad", r.line);
      $(input.el, ".msg .bad").onclick = () => input.goto(r.line, r.col);
    } else {
      output.set(r.text);
      input.status(src.trim() ? '<span class="good">✓ Valid JSON</span>' : "", "");
      if (minify && src.trim()) output.status(`Saved ${Math.max(0, byteSize(src) - byteSize(r.text))} B`, "");
    }
  };
  input = mountPane($(sec, '[data-role=in]'), { readOnly: false, onInput: () => run() });
  // output.set() triggers its own refresh; its onInput must not re-run conversion
  output = mountPane($(sec, '[data-role=out]'), { readOnly: true });
  $(sec, '[data-role=out]').addEventListener("use", () => input.set(output.value));
  sec.addEventListener("change", run);
  run();
}
