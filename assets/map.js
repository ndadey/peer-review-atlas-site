// Elements by State page (map.qmd): one grid of every critical element (rows) in every program review
// (columns), grouped by State, each square colored by its finding. Clicking a
// square, an element or a column opens a side panel; the search box and the
// legend dim whatever does not match. The States menu and the assessment and
// determination dropdowns narrow which reviews (columns) are shown; the page URL
// keeps them (?state=MO,TX&type=General&det=Partially+meets, and &family=ELP).
PRI.load().then(d => {
  const { esc, CODE } = PRI;
  const root = document.getElementById("pri-map");
  const rows = PRI.rows(d);
  const params = new URLSearchParams(location.search);
  const S = { family: params.get("family") === "ELP" ? "ELP" : "Academic", codes: new Set(), q: "",
              states: new Set((params.get("state") || "").toUpperCase().split(",").map(s => s.trim()).filter(Boolean)),
              type: params.get("type") || "", det: PRI.DETS.includes(params.get("det")) ? params.get("det") : "" };
  const inStates = st => !S.states.size || S.states.has(st);
  // A review passes the assessment and determination dropdowns (same test as the Critical Elements page).
  const typeDetOk = (prog, determination) => (!S.type || prog.type === S.type) && (!S.det || (determination || "").includes(S.det));
  // "Missouri", "2 States", or "" for all of them.
  const statesText = () => S.states.size === 1 ? (d.stateName[[...S.states][0]] || [...S.states][0]) : S.states.size ? `${S.states.size} States` : "";
  const hq = s => PRI.hi(esc(s), S.q);
  const progIndex = Object.fromEntries(d.programs.map((p, i) => [p.program_id, i]));
  let cols = [], ces = [], view = null; // view: {kind: "cell", id} | {kind: "ce", ce} | {kind: "col", col}
  // The drawn grid's squares, element rows, column heads and count cells. draw()
  // builds the grid only when the reviews or elements shown change; selecting a
  // square, searching and the legend update these in place (paint, select), since
  // rebuilding ~20,000 squares took most of a second each time.
  let G = null, selEl = null;

  root.innerHTML = `
    <div class="pri-m-bar">
      <div class="pri-seg" data-r="fam"><button data-f="Academic">Academic</button><button data-f="ELP">ELP</button></div>
      <details class="pri-m-dd" data-r="statedd"><summary data-r="statelab" aria-label="States">All States</summary><div class="menu" data-r="statemenu"></div></details>
      <select data-r="type" class="pri-s-sel" aria-label="Assessment"></select>
      <select data-r="det" class="pri-s-sel" aria-label="Determination"></select>
      <input data-r="q" class="pri-s-q pri-m-q" type="search" placeholder="Highlight findings that mention…" aria-label="Highlight findings that mention">
      <div class="pri-m-legend" data-r="legend"></div>
      <span class="pri-m-status" data-r="status"></span>
    </div>
    <div class="pri-m-scroll"><table class="pri-m-grid" data-r="grid"></table></div>
    <div class="pri-m-tip" data-r="tip" role="tooltip"></div>
    <aside class="pri-m-drawer" data-r="drawer" aria-label="Finding detail">
      <div class="top"><span data-r="pos"></span><span class="sp"></span>
        <button data-r="prev" title="Previous in this row (←)">←</button><button data-r="next" title="Next in this row (→)">→</button><button data-r="close" title="Close (Esc)">Close</button></div>
      <div class="body" data-r="body"></div>
    </aside>`;
  const $ = k => root.querySelector(`[data-r="${k}"]`);

  const matches = r => r && (!S.codes.size || S.codes.has(r.code)) && (!S.q || r.hay.includes(S.q));
  const reviewsOf = pid => d.program_letters.filter(x => x.program_id === pid).sort((a, b) => (a.letter_date || "").localeCompare(b.letter_date || ""));

  // The States menu lists the States with reviews in this family, with how many
  // pass the assessment and determination dropdowns. Ticked States with no
  // reviews in the family (for example, no ELP letters yet) are dropped, as is an
  // assessment type the family doesn't have.
  function drawFilters() {
    const nRev = {}, nShow = {};
    d.program_letters.forEach(pl => {
      const p = d.programBy[pl.program_id];
      if (p.family !== S.family) return;
      nRev[p.state] = (nRev[p.state] || 0) + 1;
      if (typeDetOk(p, pl.determination)) nShow[p.state] = (nShow[p.state] || 0) + 1;
    });
    const states = Object.keys(nRev).sort((a, b) => (d.stateName[a] || a).localeCompare(d.stateName[b] || b));
    [...S.states].forEach(s => { if (!nRev[s]) S.states.delete(s); });
    const names = [...S.states].map(s => d.stateName[s] || s).sort();
    $("statelab").textContent = names.length === 2 ? names.join(", ") : statesText() || "All States";
    $("statedd").classList.toggle("on", S.states.size > 0);
    $("statemenu").innerHTML = `<button class="all" data-all${S.states.size ? "" : " disabled"}>All States</button>` +
      states.map(s => { const n = nShow[s] || 0;
        return `<label><input type="checkbox" value="${esc(s)}"${S.states.has(s) ? " checked" : ""}>${esc(d.stateName[s] || s)}<span class="n" title="${n} program review${n === 1 ? "" : "s"}">${n}</span></label>`; }).join("");

    const types = [...new Set(d.programs.filter(p => p.family === S.family).map(p => p.type))];
    if (!types.includes(S.type)) S.type = "";
    const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`;
    $("type").innerHTML = opt("", "All assessments", S.type) + types.map(t => opt(t, PRI.TYPE_LABEL[t] || t, S.type)).join("");
    $("det").innerHTML = opt("", "Any determination", S.det) + PRI.DETS.map(x => opt(x, x, S.det)).join("");
    $("type").classList.toggle("on", !!S.type);
    $("det").classList.toggle("on", !!S.det);

    const p = new URLSearchParams();
    if (S.family !== "Academic") p.set("family", S.family);
    if (S.states.size) p.set("state", [...S.states].sort().join(","));
    if (S.type) p.set("type", S.type);
    if (S.det) p.set("det", S.det);
    history.replaceState(null, "", p.toString() ? "?" + p.toString().replace(/%2C/g, ",") : location.pathname);
  }

  function build() {
    drawFilters();
    cols = d.program_letters.filter(pl => { const p = d.programBy[pl.program_id]; return p.family === S.family && inStates(p.state) && typeDetOk(p, pl.determination); })
      .map(pl => ({ ...pl, prog: d.programBy[pl.program_id], stateName: d.stateName[d.programBy[pl.program_id].state] || d.programBy[pl.program_id].state }))
      .sort((a, b) => a.stateName.localeCompare(b.stateName) || progIndex[a.program_id] - progIndex[b.program_id] || (a.letter_date || "").localeCompare(b.letter_date || ""));
    ces = d.ces.filter(c => c.family === S.family);
    cols.forEach(c => { c.cells = {}; ces.forEach(e => { c.cells[e.ce] = d.rowByKey[c.program_id + "|" + c.letter + "|" + e.ce] || null; }); });
  }

  function drawLegend() {
    $("legend").innerHTML = `<span class="lab">Show</span>` + ["R", "A", "P", "M", "D", "Q"].map(k =>
      `<button data-k="${k}" class="${S.codes.has(k) ? "on" : S.codes.size ? "off" : ""}" title="${esc(CODE[k].help)}"><span class="pri-sq ${k}"></span>${esc(CODE[k].label)}</button>`).join("") +
      `<span class="lab"><span class="pri-sq N"></span>Not reviewed</span>`;
    $("legend").querySelectorAll("[data-k]").forEach(b => b.onclick = () => {
      const k = b.dataset.k; S.codes.has(k) ? S.codes.delete(k) : S.codes.add(k); drawLegend(); paint(); if (view && view.kind !== "cell") open(view);
    });
  }

  // Builds the grid for the current reviews (cols) and elements (ces), then paints it.
  function draw() {
    selEl = null;
    if (!cols.length) {
      G = null;
      $("grid").innerHTML = `<tbody><tr><td class="pri-m-empty">No program reviews match these filters. Change the States, assessment or determination to see more.</td></tr></tbody>`;
      $("status").textContent = "0 program reviews";
      return;
    }
    const spans = [];
    cols.forEach((c, i) => { const last = spans[spans.length - 1]; if (last && last.state === c.prog.state) last.n++; else spans.push({ state: c.prog.state, name: c.stateName, n: 1, start: i }); });
    const firstOf = new Set(spans.map(s => s.start).filter(i => i > 0));
    const gap = (i, tag) => firstOf.has(i) ? `<${tag} class="gap"></${tag}>` : "";
    let h = `<thead><tr><th class="lbl"></th>${spans.map((s, k) => (k ? `<th class="gap"></th>` : "") +
        `<th class="state" colspan="${s.n}" title="${esc(s.name)}">${esc(s.n < 2 ? s.state : s.name)}</th>`).join("")}<th></th></tr>
      <tr><th class="lbl head">Critical element</th>` +
      cols.map((c, i) => gap(i, "th") + `<th class="colh" data-col="${i}" tabindex="0"><div>${esc(PRI.progShort(c.prog))} <i>${(c.letter_date || "n.d.").slice(0, 4)}</i></div></th>`).join("") +
      `<th class="tot">Asked</th></tr></thead><tbody>`;
    const sq = []; // [row, column index] for each square, in the order they are drawn
    let lastSec = null;
    ces.forEach(e => {
      if (e.section !== lastSec) { h += `<tr class="sect"><td>${e.section}. ${esc(e.section_title)}</td><td colspan="${cols.length + spans.length}"></td></tr>`; lastSec = e.section; }
      const cells = cols.map((c, i) => {
        const r = c.cells[e.ce];
        if (!r) return gap(i, "td") + `<td><span class="pri-sq N"></span></td>`;
        sq.push([r, i]);
        return gap(i, "td") + `<td><span class="pri-sq ${r.code}" data-id="${r.id}"></span></td>`;
      }).join("");
      h += `<tr><th class="lbl" data-ce="${e.ce}" title="${esc(e.ce + " " + e.title)}" tabindex="0"><span><b>${e.ce}</b>${esc(e.title)}</span></th>${cells}<td class="tot"></td></tr>`;
    });
    h += `</tbody><tfoot><tr><td class="lbl">Asked for more evidence</td>` + cols.map((c, i) => gap(i, "td") + `<td data-foot></td>`).join("") + `<td></td></tr></tfoot>`;
    const grid = $("grid");
    grid.innerHTML = h;
    const els = grid.querySelectorAll(".pri-sq[data-id]");
    G = { sq: sq.map(([r, i], k) => ({ el: els[k], r, col: i })), byId: {}, row: {}, tot: {},
          colh: [...grid.querySelectorAll(".colh")], foot: [...grid.querySelectorAll("[data-foot]")] };
    G.sq.forEach(s => { G.byId[s.r.id] = s.el; });
    grid.querySelectorAll("tbody th[data-ce]").forEach(th => { G.row[th.dataset.ce] = th.parentNode; G.tot[th.dataset.ce] = th.parentNode.lastElementChild; });
    paint();
  }

  // Dims the squares that don't match the search box and legend, recounts the
  // "Asked" totals and the status line, and marks the selection.
  function paint() {
    if (!G) return;
    let nMatch = 0;
    const byRow = {}, byCol = new Array(cols.length).fill(0);
    G.sq.forEach(s => {
      const m = matches(s.r);
      if (s.el.classList.contains("dim") === m) s.el.classList.toggle("dim", !m);
      if (!m) return;
      nMatch++;
      if (s.r.flagged) { byRow[s.r.ce] = (byRow[s.r.ce] || 0) + 1; byCol[s.col]++; }
    });
    // Changing a cell's text makes the browser lay the table out again, so only
    // counts that changed are written.
    const put = (el, n) => { const t = n ? String(n) : ""; if (el.textContent !== t) el.textContent = t; };
    Object.keys(G.tot).forEach(ce => put(G.tot[ce], byRow[ce]));
    G.foot.forEach((el, i) => put(el, byCol[i]));
    const total = G.sq.length;
    $("status").textContent = (S.codes.size || S.q ? `${nMatch} of ${total} findings highlighted`
      : `${total} findings in ${cols.length} program review${cols.length === 1 ? "" : "s"}${S.states.size ? " in " + statesText() : ""}`) +
      (PRI.notesHint(S.q) ? ". " + PRI.notesHint(S.q) : "");
    select();
  }

  // Outlines the open square, or highlights the open element row or column.
  function select() {
    if (selEl) selEl.classList.remove("sel");
    selEl = !G || !view ? null : view.kind === "cell" ? G.byId[view.id] : view.kind === "ce" ? G.row[view.ce] : G.colh[view.col];
    if (selEl) selEl.classList.add("sel");
  }

  // ---- tooltip ----
  const tip = $("tip");
  $("grid").addEventListener("mousemove", e => {
    const sq = e.target.closest(".pri-sq[data-id]"), ch = e.target.closest(".colh");
    if (sq) {
      const r = d.rowById[sq.dataset.id];
      tip.innerHTML = `<b>${esc(r.stateName)}</b> · ${esc(r.prog.label)}<br>${PRI.fmtMonth(r.date)} · ${esc(r.rev.review_type || "")}<br><b>${r.ce} ${esc(r.ceInfo.title)}</b><br><span class="pri-badge ${r.code}">${esc(CODE[r.code].label)}</span>`;
    } else if (ch) {
      const c = cols[ch.dataset.col];
      tip.innerHTML = `<b>${esc(c.stateName)}</b> · ${esc(c.prog.label)}<br>${PRI.fmtDate(c.letter_date)} · ${esc(c.review_type)}<br>${esc(c.determination || "")}`;
    } else { tip.style.display = "none"; return; }
    tip.style.display = "block";
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
    const y = e.clientY + 16 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 16;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  });
  $("grid").addEventListener("mouseleave", () => { tip.style.display = "none"; });

  // ---- side panel ----
  function peersHtml(r) {
    const peers = PRI.peerNotes(r);
    if (!peers.length) return `<p class="pri-muted">No peer notes for this element.</p>`;
    return peers.map((p, i) => {
      const id = `pm-${r.id}-${i}`;
      const said = p.needed ? (p.points.length ? (p.points.length > 1 ? `<ul>${p.points.map(x => `<li>${hq(x)}</li>`).join("")}</ul>` : `<p>${hq(p.points[0])}</p>`) : `<p>Additional evidence needed.</p>`)
        : `<p>${p.status === "met" ? "No additional evidence required." : p.status === "deferred" ? "See the consortium's notes." : esc(p.statusLabel)}</p>`;
      return `${peers.length > 1 || p.who !== "Peers" ? `<div class="who">${esc(p.who)} · ${esc(p.set)} notes</div>` : ""}${said}
        <div class="src">${p.evidence ? `<button data-raw="${id}-e">Evidence the State cited</button>` : ""}${p.comments ? `<button data-raw="${id}-m">Comments</button>` : ""}
          ${p.page ? `<a href="${PRI.pdf(r.letter, p.page)}" target="_blank" rel="noopener">${p.who === "Peers" ? "Peers'" : "Staff"} notes, p. ${p.page}</a>` : ""}</div>
        ${p.evidence ? `<pre class="raw" id="${id}-e" hidden>${hq(p.evidence)}</pre>` : ""}${p.comments ? `<pre class="raw" id="${id}-m" hidden>${hq(p.comments)}</pre>` : ""}`;
    }).join("");
  }
  const searchLink = ce => `index.html?${S.family !== "Academic" ? "family=" + S.family + "&" : ""}ce=${encodeURIComponent(ce)}`;
  const programLink = pid => `programs.html?program=${encodeURIComponent(pid)}`;

  function cellView(r) {
    const eds = PRI.edGroups(r), revs = reviewsOf(r.program_id);
    const tl = revs.length > 1 ? `<h4>This element in ${esc(r.stateName)}'s reviews of this program</h4><div class="tl">` + revs.map(rv => {
      const rr = d.rowByKey[r.program_id + "|" + rv.letter + "|" + r.ce], k = rr ? rr.code : "N";
      return `<button class="step${rv.letter === r.letter ? " cur" : ""}" ${rr ? `data-open="${rr.id}"` : "disabled"} title="${esc(CODE[k].label)}"><span class="pri-sq ${k}"></span>${(rv.letter_date || "n.d.").slice(0, 4)}</button>`;
    }).join("") + `</div>` : "";
    return `<div class="kick">${esc(r.stateName)} · ${esc(r.prog.label)}</div>
      <div class="meta">${PRI.fmtDate(r.date)} · ${esc(r.rev.review_type || "")}${r.rev.determination ? " · " + esc(r.rev.determination) : ""} · <a href="${PRI.pdf(r.letter)}" target="_blank" rel="noopener">Letter (PDF)</a></div>
      <h2><span class="num">${r.ce}</span> ${esc(r.ceInfo.title)}</h2>
      <span class="pri-badge ${r.code}">${esc(PRI.LONG[r.code])}</span>
      ${tl}
      <h4>What ED asked for</h4>${eds.length ? eds.map(g => `<div class="scope">${hq(g.scope)}:</div><ul>${g.items.map(it => `<li>${hq(it[0])}${it.length > 1 ? `<ul>${it.slice(1).map(s => `<li>${hq(s)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul>`).join("") +
        `<div class="src"><a href="${PRI.pdf(r.letter, eds[0].page)}" target="_blank" rel="noopener">ED's letter, p. ${eds[0].page}</a></div>` : `<p class="pri-muted">Not on ED's list of additional evidence.</p>`}
      <h4>What the peers said</h4>${peersHtml(r)}
      <div class="links"><a href="${searchLink(r.ce)}">Compare ${r.ce} across States on the Critical Elements page →</a><a href="${programLink(r.program_id)}">${esc(r.stateName)}'s ${esc(PRI.progName(r.prog))} over time →</a></div>
      <p class="hint">Use ← → to move along this row, ↑ ↓ to move between elements, Esc to close.</p>`;
  }
  const listItem = (r, sub) => `<li data-open="${r.id}"><span class="pri-sq ${r.code}"></span><span>${sub}<small>${esc(CODE[r.code].label)}${r.ed[0] ? " · " + esc(r.ed[0].text.replace(/ \| /g, " ").slice(0, 110)) + (r.ed[0].text.length > 110 ? "…" : "") : ""}</small></span></li>`;
  function ceView(ce) {
    const e = ces.find(x => x.ce === ce);
    const rs = rows.filter(r => r.family === S.family && inStates(r.state) && typeDetOk(r.prog, r.rev.determination) && r.ce === ce && matches(r)).sort((a, b) => PRI.ORDER[a.code] - PRI.ORDER[b.code] || a.stateName.localeCompare(b.stateName));
    return `<div class="kick">Section ${e.section} · ${esc(e.section_title)}</div><h2><span class="num">${e.ce}</span> ${esc(e.title)}</h2>
      <p class="pri-muted">${rs.length} review${rs.length === 1 ? "" : "s"}${S.codes.size || S.q ? " highlighted" : ""}; more evidence asked for in ${rs.filter(r => r.flagged).length}.</p>
      <div class="links"><a href="${searchLink(ce)}">Open ${ce} on the Critical Elements page →</a></div>
      <ul class="dl">${rs.map(r => listItem(r, `<b>${esc(r.stateName)}</b> · ${esc(PRI.progShort(r.prog))} · ${(r.date || "n.d.").slice(0, 4)}`)).join("")}</ul>`;
  }
  function colView(i) {
    const c = cols[i];
    const rs = ces.map(e => c.cells[e.ce]).filter(r => r && matches(r)).sort((a, b) => PRI.ORDER[a.code] - PRI.ORDER[b.code] || PRI.numSort(a.ce, b.ce));
    const fl = rs.filter(r => r.flagged), rest = rs.filter(r => !r.flagged);
    return `<div class="kick">${esc(c.stateName)} · ${esc(c.prog.label)}</div>
      <div class="meta">${PRI.fmtDate(c.letter_date)} · ${esc(c.review_type)}${c.determination ? " · " + esc(c.determination) : ""} · <a href="${PRI.pdf(c.letter)}" target="_blank" rel="noopener">Letter (PDF)</a></div>
      <h2>${fl.length} element${fl.length === 1 ? "" : "s"} needing more evidence</h2>
      <div class="links"><a href="${programLink(c.program_id)}">This program over time →</a></div>
      <ul class="dl">${fl.map(r => listItem(r, `<b>${r.ce}</b> ${esc(r.ceInfo.title)}`)).join("")}</ul>
      ${rest.length ? `<h4>${rest.length} with no additional evidence needed</h4><ul class="dl">${rest.map(r => listItem(r, `<b>${r.ce}</b> ${esc(r.ceInfo.title)}`)).join("")}</ul>` : ""}`;
  }

  function open(v) {
    view = v;
    const body = $("body");
    if (v.kind === "cell") { const r = d.rowById[v.id]; body.innerHTML = cellView(r); $("pos").textContent = `${r.ce} · ${r.stateName} ${(r.date || "n.d.").slice(0, 4)}`; }
    else if (v.kind === "ce") { body.innerHTML = ceView(v.ce); $("pos").textContent = `Element ${v.ce} ${S.states.size ? "in " + statesText() : "across States"}`; }
    else { body.innerHTML = colView(v.col); $("pos").textContent = "One program review"; }
    $("prev").disabled = $("next").disabled = v.kind !== "cell";
    body.scrollTop = 0;
    $("drawer").classList.add("open");
    select();
  }
  function close() { $("drawer").classList.remove("open"); view = null; select(); }
  function step(dx, dy) {
    const r = d.rowById[view.id];
    let ci = cols.findIndex(c => c.program_id === r.program_id && c.letter === r.letter), ei = ces.findIndex(e => e.ce === r.ce);
    while (true) {
      ci += dx; ei += dy;
      if (ci < 0 || ci >= cols.length || ei < 0 || ei >= ces.length) return;
      const n = cols[ci].cells[ces[ei].ce];
      if (n && matches(n)) return open({ kind: "cell", id: n.id });
    }
  }
  const activate = t => {
    const sq = t.closest(".pri-sq[data-id]"); if (sq) return open({ kind: "cell", id: +sq.dataset.id });
    const lb = t.closest("[data-ce]"); if (lb) return open({ kind: "ce", ce: lb.dataset.ce });
    const ch = t.closest(".colh"); if (ch) return open({ kind: "col", col: +ch.dataset.col });
  };
  $("grid").addEventListener("click", e => activate(e.target));
  $("grid").addEventListener("keydown", e => { if (e.key === "Enter") activate(e.target); });
  $("body").addEventListener("click", e => {
    const o = e.target.closest("[data-open]"); if (o) return open({ kind: "cell", id: +o.dataset.open });
    const w = e.target.closest("[data-raw]"); if (w) { const t = document.getElementById(w.dataset.raw); t.hidden = !t.hidden; }
  });
  $("close").onclick = close;
  $("prev").onclick = () => step(-1, 0);
  $("next").onclick = () => step(1, 0);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && $("statedd").open) { $("statedd").open = false; return; }
    if (!view || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === "Escape") return close();
    if (view.kind !== "cell") return;
    const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (mv) { e.preventDefault(); step(...mv); }
  });

  $("fam").querySelectorAll("button").forEach(b => {
    b.classList.toggle("on", b.dataset.f === S.family);
    b.onclick = () => {
      S.family = b.dataset.f; $("fam").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      $("drawer").classList.remove("open"); view = null; build(); draw();
    };
  });
  // Ticking a State redraws the grid but leaves the menu open for the next tick.
  const refresh = () => { $("drawer").classList.remove("open"); view = null; build(); draw(); };
  $("statemenu").addEventListener("change", e => { const s = e.target.value; e.target.checked ? S.states.add(s) : S.states.delete(s); refresh(); });
  $("statemenu").addEventListener("click", e => { if (e.target.closest("[data-all]")) { S.states.clear(); refresh(); } });
  $("type").onchange = e => { S.type = e.target.value; refresh(); };
  $("det").onchange = e => { S.det = e.target.value; refresh(); };
  document.addEventListener("click", e => { if (!e.target.closest('[data-r="statedd"]')) $("statedd").open = false; });
  let timer;
  $("q").addEventListener("input", e => {
    clearTimeout(timer);
    timer = setTimeout(() => { S.q = e.target.value.trim().toLowerCase(); paint(); if (view && view.kind !== "cell") open(view); }, 150);
  });
  // On the published site the State's evidence and the peers' comments load
  // separately (see common.js): all of it once someone uses the search box, and
  // one letter's when a square opens. Redraw when they arrive.
  ["focus", "input"].forEach(t => $("q").addEventListener(t, () => PRI.needAllNotes()));
  window.addEventListener("pri-notes", () => {
    if (S.q) paint();
    if (!view) return;
    const body = $("body"), top = body.scrollTop;
    body.innerHTML = view.kind === "cell" ? cellView(d.rowById[view.id]) : view.kind === "ce" ? ceView(view.ce) : colView(view.col);
    body.scrollTop = top;
  });
  build(); drawLegend(); draw();
});
