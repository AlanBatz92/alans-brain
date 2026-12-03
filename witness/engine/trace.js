/* Value provenance for the witness scene viewer.
   Reads trace.json beside the case data and does two things:
   1. a "Where every value comes from" panel at the top of the analysis appendix, with counts by kind
      and every untraced value listed by name, so a gap is visible rather than hidden;
   2. tapping any number on the page (elements with data-key) opens its trace: kind, claims, source,
      inputs and method. A value with no trace says so in plain words.
   The rule it shows is the one tools/scene_trace.py checks in the case package. */
"use strict";
const KIND_LABEL = {
  witness_statement: "Witness statement", witness_estimate: "Witness estimate", record: "Record",
  published: "Published figure", from_memory: "From memory", analyst_choice: "Analyst choice",
  analyst_invented: "Invented by the analyst", computed: "Computed", definition: "Definition or standard",
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function caseDir() {
  // A case page under witness/<EVENT_ID>/ names its data folder with <meta name="case-dir" content="./">;
  // a shared viewer page takes ?case=<EVENT_ID> and reads cases/<EVENT_ID>/.
  const m = document.querySelector('meta[name="case-dir"]');
  if (m) return m.content;
  const id = new URLSearchParams(location.search).get("case") || (document.querySelector('meta[name="default-case"]') || {}).content;
  return id && /^EV-[0-9]{8}-[A-Z0-9]+-[A-Z0-9]+$/.test(id) ? `cases/${id}/` : null;
}
const dir = caseDir();
if (dir !== null) {
  Promise.all([fetch(`${dir}case-data.json`).then((r) => r.json()), fetch(`${dir}trace.json`).then((r) => (r.ok ? r.json() : { values: {} }))])
    .then(([D, T]) => init(D, T.values || {}, T.sources || {}))
    .catch((e) => console.error("trace: could not load", e));
}

function keysOf(D) {
  const out = [];
  for (const sec of ["parameters", "constants", "results"]) for (const k of Object.keys(D[sec] || {})) out.push(`${sec}.${k}`);
  return out;
}

function init(D, V, S) {
  const srcText = (s) => esc(s).replace(/\bS\d{2,}\b/g, (sid) => S[sid] ? `<a href="${esc(S[sid].url)}" target="_blank" rel="noopener" title="${esc(S[sid].title)}">${sid}</a>` : sid);
  const memory = Object.keys(V).filter((k) => V[k].kind === "from_memory");
  const weak = (t) => (t.derived_from || []).filter((i) => V[i] && (V[i].kind === "from_memory" || V[i].kind === "analyst_invented"));
  const all = keysOf(D);
  const counts = {}; let untraced = [];
  for (const k of all) { const t = V[k]; if (!t) untraced.push(k); else counts[t.kind] = (counts[t.kind] || 0) + 1; }
  const sec = (s) => all.filter((k) => k.startsWith(s + ".")).length;
  const tr = (s) => all.filter((k) => k.startsWith(s + ".") && V[k]).length;
  const panel = document.createElement("section");
  panel.id = "provenance";
  panel.innerHTML = `<h3>Where every value comes from</h3>
    <p class="sub small">Every setting, constant and result on this page should say what kind of value it is and what it rests on. Tap any number on the page to see its trace.</p>
    <div class="panel" style="display:grid; gap:8px">
      <dl class="kv">
        <dt>Settings</dt><dd><b class="mono">${tr("parameters")}</b> of ${sec("parameters")} traced</dd>
        <dt>Constants</dt><dd><b class="mono">${tr("constants")}</b> of ${sec("constants")} traced</dd>
        <dt>Results</dt><dd><b class="mono">${tr("results")}</b> of ${sec("results")} traced</dd>
      </dl>
      <p class="small">${Object.entries(counts).map(([k, n]) => `${esc(KIND_LABEL[k] || k)}: <b class="mono">${n}</b>`).join(" &middot; ") || "No traced values yet."}</p>
      ${memory.length ? `<details><summary class="small">${memory.length} values are from memory, with a citation still to find</summary><p class="small mono">${memory.map(esc).join("<br>")}</p></details>` : ""}
      ${untraced.length ? `<details><summary class="small">${untraced.length} values have no trace yet</summary><p class="small mono" style="max-height:220px; overflow:auto">${untraced.map(esc).join("<br>")}</p></details>` : `<p class="small">Every value is traced.</p>`}
    </div>`;
  const app = document.querySelector("#appendix > div");
  if (app) app.prepend(panel);

  const pop = document.createElement("div");
  pop.className = "pop"; pop.id = "trace-pop"; pop.setAttribute("role", "dialog");
  pop.innerHTML = `<button type="button" class="x" aria-label="Close">&times;</button><div></div>`;
  document.body.appendChild(pop);
  pop.querySelector(".x").addEventListener("click", () => pop.classList.remove("on"));
  const body = pop.querySelector("div");

  document.addEventListener("click", (ev) => {
    const el = ev.target.closest(".num[data-key]");
    if (!el) return;
    const key = "results." + el.dataset.key;
    const t = V[key];
    const val = (D.results || {})[el.dataset.key];
    body.innerHTML = `<h3 class="mono" style="font-size:13px">${esc(el.dataset.key)}</h3>
      <p>Value: <b class="mono">${esc(val)}</b></p>` + (t ? `
      <p>Kind: <b>${esc(KIND_LABEL[t.kind] || t.kind)}</b></p>
      ${t.claims && t.claims.length ? `<p>Rests on: ${t.claims.map(esc).join(", ")}</p>` : ""}
      ${t.source ? `<p>Source: ${srcText(t.source)}</p>` : ""}
      ${t.derived_from ? `<p>Computed from: <span class="mono">${t.derived_from.map(esc).join(", ")}</span></p>` : ""}
      ${t.method ? `<p>Method: <span class="mono">${esc(t.method)}</span></p>` : ""}
      ${weak(t).length ? `<p class="small">Rests partly on values from memory or invented by the analyst: <span class="mono">${weak(t).map(esc).join(", ")}</span></p>` : ""}
      ${t.note ? `<p class="small muted">${esc(t.note)}</p>` : ""}` :
      `<p><b>No trace recorded.</b> This number came from the case's model, but the model did not record which inputs and method produced it.</p>`);
    const r = el.getBoundingClientRect();
    pop.style.left = Math.max(12, Math.min(r.left, innerWidth - 432)) + "px";
    pop.style.top = Math.min(r.bottom + 6, innerHeight - 220) + "px";
    pop.classList.add("on");
  });
}
