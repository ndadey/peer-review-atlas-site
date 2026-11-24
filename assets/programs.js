// Programs page: State and program dropdowns, a grid of critical elements x
// reviews (oldest first), and a reading panel beside it. The panel shows one
// element's history from letter to letter, or, when a review's column heading
// is picked, what that letter asked for and what changed since the one before.
PRI.load().then(d => {
  const { esc, CODE } = PRI;
  PRI.rows(d);
  const root = document.getElementById("pri-programs");
  const params = new URLSearchParams(location.search);
  const progs = d.programs.filter(p => d.program_letters.some(x => x.program_id === p.program_id));
  let pid = progs.some(p => p.program_id === params.get("program")) ? params.get("program") : progs[0].program_id;
  let M, view = null; // { kind: "el", ce } or { kind: "rev", i }
  let grid, panel;

  // Short review types for the column headings; the full type is in the tooltip and the panel.
  const RT = { "Initial review": "Initial", "Resubmission": "Resub.", "Follow-up review": "Follow-up", "Review": "Review", "Full review of new tests": "New tests" };
  const req = c => c === "R" || c === "A", ask = c => req(c) || c === "P";
  const year = r => (r.letter_date || "n.d.").slice(0, 4);
  const reviewsOf = p => d.program_letters.filter(x => x.program_id === p).sort((a, b) => (a.letter_date || "").localeCompare(b.letter_date || ""));

  // Where an element stands now, judged from the last two reviews that looked at it.
  function trend(codes, revs) {
    const seen = codes.map((c, i) => ({ c, i })).filter(o => !["N", "X"].includes(o.c));
    if (!seen.length) return "";
    const last = seen[seen.length - 1], prev = seen.length > 1 ? seen[seen.length - 2] : null;
    const crossed = prev && revs.slice(prev.i + 1, last.i + 1).some(r => r.new_assessments);
    let t = "";
    if (req(last.c)) t = !prev ? "Required" : ask(prev.c) ? "Still required" : prev.c === "M" ? "Reopened" : "Required";
    else if (last.c === "P") t = "Peers only";
    else if (last.c === "M") t = prev && ask(prev.c) ? "Met now" : "Met";
    else if (last.c === "D") t = "See consortium notes";
    else if (last.c === "Q") t = "Needs check";
    const changed = req(last.c) ? prev && ask(prev.c) : last.c === "M" && prev && ask(prev.c);
    return t + (crossed && changed ? " · new tests" : "");
  }
  const trendKind = t => !t ? "none" : /^(Still required|Required|Reopened)/.test(t) ? "req" : /^Met now/.test(t) ? "metnow"
    : /^Met/.test(t) ? "met" : /^Peers only/.test(t) ? "peer" : "other";
  const trendBadge = t => `<span class="pri-p-tb ${trendKind(t)}">${esc(t || "Not reviewed")}</span>`;
  const sq = (k, title) => `<span class="pri-sq ${k}" title="${esc(title || CODE[k].label)}"></span>`;
  const badge = k => `<span class="pri-badge ${k}" title="${esc(CODE[k].help)}">${esc(CODE[k].label)}</span>`;
  // The first line of ED's request, or else of the peers' reasons.
  const snippet = r => {
    if (!r) return "";
    const t = r.ed[0] ? r.ed[0].text : (r.peer.find(p => p.status === "needed" && p.rationale) || {}).rationale;
    return t ? esc(String(t).replace(/^[•·\s]+/, "").replace(/ \| /g, " ")) : "";
  };

  // One program's reviews (oldest first) and, per element, the finding in each review.
  function model() {
    const prog = d.programBy[pid];
    const revs = reviewsOf(pid).map((r, i) => ({ ...r, brk: i > 0 && !!r.new_assessments }));
    const els = d.ces.filter(c => c.family === prog.family).map(c => {
      const rows = revs.map(r => d.rowByKey[pid + "|" + r.letter + "|" + c.ce] || null);
      const codes = rows.map(r => r ? r.code : "N");
      const t = trend(codes, revs);
      return { ...c, rows, codes, trend: t, kind: trendKind(t) };
    });
    return { prog, revs, els };
  }

  // ED's request and the reviewers' notes for one finding, stacked.
  function detail(r) {
    const eds = PRI.edGroups(r), peers = PRI.peerNotes(r);
    const ed = eds.length ? eds.map(g => `<div class="scope">${esc(g.scope)}:</div><ul>${g.items.map(it =>
        `<li>${esc(it[0])}${it.length > 1 ? `<ul>${it.slice(1).map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul>`).join("") +
        `<div class="src"><a href="${PRI.pdf(r.letter, eds[0].page)}" target="_blank" rel="noopener">ED's letter, p. ${eds[0].page}</a></div>`
      : `<p class="none">Not on ED's list of additional evidence.</p>`;
    const pe = peers.length ? peers.map((p, i) => {
      const id = `pp-${r.id}-${i}`, long = p.points.join(" ").length > 420;
      const said = p.needed
        ? (p.points.length ? `<div class="${long ? "clip" : ""}" id="${id}-c">${p.points.length > 1 ? `<ul>${p.points.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p>${esc(p.points[0])}</p>`}</div>` : `<p>Additional evidence needed.</p>`)
        : `<p>${p.status === "met" ? "No additional evidence required." : p.status === "deferred" ? "See the consortium's notes." : esc(p.statusLabel)}${p.ticked === false ? ` <span class="pri-muted">(no box ticked)</span>` : ""}</p>`;
      return `${peers.length > 1 ? `<div class="who">${esc(p.who)} · ${esc(p.set)} notes</div>` : ""}${said}
        <div class="src">${long ? `<button data-clip="${id}-c">Show all</button>` : ""}${p.evidence ? `<button data-raw="${id}-e">Evidence the State cited</button>` : ""}${p.comments ? `<button data-raw="${id}-m">Comments</button>` : ""}
          ${p.page ? `<a href="${PRI.pdf(r.letter, p.page)}" target="_blank" rel="noopener">${p.who === "Peers" ? "Peers'" : "Staff"} notes, p. ${p.page}</a>` : ""}</div>
        ${p.evidence ? `<pre class="raw" id="${id}-e" hidden>${esc(p.evidence)}</pre>` : ""}${p.comments ? `<pre class="raw" id="${id}-m" hidden>${esc(p.comments)}</pre>` : ""}`;
    }).join("") : `<p class="none">No peer notes for this element.</p>`;
    const onlyStaff = peers.length && peers.every(p => p.who === "Department staff");
    return `<div class="col"><h4>What ED asked for</h4>${ed}</div>
      <div class="col"><h4>${onlyStaff ? "What Department staff said" : "What the peers said"}</h4>${pe}</div>`;
  }

  function gridHtml() {
    const used = new Set(M.els.flatMap(e => e.codes));
    const legend = ["R", "A", "P", "M", "D", "Q", "X", "N"].filter(k => used.has(k))
      .map(k => `<span>${sq(k)}${esc(CODE[k].label)}</span>`).join("");
    let h = `<div class="pri-p-legend">${legend}</div>
      <table class="pri-p-grid"><thead><tr><th class="el">Critical element</th>` +
      M.revs.map((r, i) => `<th class="colh${r.brk ? " brk" : ""}" data-rev="${i}" tabindex="0"
          title="${esc(PRI.fmtDate(r.letter_date) + " · " + r.review_type + (r.determination ? " · " + r.determination : "") + ". Click to see what this letter asked for.")}">
        ${r.brk ? `<span class="nt">New tests</span>` : ""}<b>${year(r)}</b><small>${esc(RT[r.review_type] || r.review_type)}</small></th>`).join("") +
      `<th class="now">Now</th></tr></thead><tbody>`;
    let lastSec = null;
    M.els.forEach(e => {
      if (e.section !== lastSec) { h += `<tr class="sec"><td colspan="${M.revs.length + 2}">${esc(e.section)}. ${esc(e.section_title)}</td></tr>`; lastSec = e.section; }
      h += `<tr class="el" data-ce="${esc(e.ce)}" tabindex="0"><th><span class="n">${esc(e.ce)}</span>${esc(e.title)}</th>` +
        e.codes.map((k, i) => `<td class="${M.revs[i].brk ? "brk" : ""}" data-i="${i}">${sq(k, year(M.revs[i]) + " " + M.revs[i].review_type + ": " + CODE[k].label)}</td>`).join("") +
        `<td class="now">${trendBadge(e.trend)}</td></tr>`;
    });
    return h + `</tbody></table>`;
  }

  function elView(e) {
    const idx = M.els.indexOf(e);
    const tl = `<div class="tl">${M.revs.map((r, i) => `<button class="st${r.brk ? " brk" : ""}" data-goto="${i}" title="${esc(r.review_type + ": " + CODE[e.codes[i]].label)}">${sq(e.codes[i])}<b>${year(r)}</b>${esc(RT[r.review_type] || r.review_type)}</button>`).join("")}</div>`;
    const blocks = M.revs.map((rv, i) => {
      const r = e.rows[i];
      const head = rv.brk ? `<div class="brkn">The State replaced these tests here; the reviews below looked at all-new evidence.</div>` : "";
      if (!r) return head + `<div class="rv skip" id="pri-p-rv-${i}">${PRI.fmtDate(rv.letter_date)} · ${esc(rv.review_type)}: not part of this review.</div>`;
      return head + `<div class="rv" id="pri-p-rv-${i}"><div class="rv-h"><b>${PRI.fmtDate(rv.letter_date)}</b><span>${esc(rv.review_type)}</span>${badge(r.code)}
        <a href="${PRI.pdf(rv.letter)}" target="_blank" rel="noopener">Letter (PDF)</a></div>${detail(r)}</div>`;
    }).join("");
    return `<div class="ph"><span>Element ${idx + 1} of ${M.els.length}</span><span class="sp"></span>
        <button data-step="-1" ${idx ? "" : "disabled"} title="Previous element (↑)" aria-label="Previous element">↑</button>
        <button data-step="1" ${idx < M.els.length - 1 ? "" : "disabled"} title="Next element (↓)" aria-label="Next element">↓</button></div>
      <div class="pb"><div class="crumb">Section ${esc(e.section)} · ${esc(e.section_title)}</div>
        <h2><span class="num">${esc(e.ce)}</span> ${esc(e.title)}</h2>${trendBadge(e.trend)}${tl}${blocks}</div>`;
  }

  function revView(i) {
    const rv = M.revs[i], prev = i > 0 ? M.revs[i - 1] : null;
    const by = k => M.els.filter(e => e.codes[i] === k);
    const flagged = M.els.filter(e => req(e.codes[i])), peers = by("P");
    const item = e => `<li data-ce="${esc(e.ce)}" tabindex="0"><b>${esc(e.ce)}</b><span>${esc(e.title)}<small>${snippet(e.rows[i])}</small></span></li>`;
    let changes = "";
    if (prev && !rv.brk) {
      const resolved = M.els.filter(e => ask(e.codes[i - 1]) && e.codes[i] === "M");
      const still = M.els.filter(e => ask(e.codes[i - 1]) && req(e.codes[i]));
      const fresh = M.els.filter(e => !ask(e.codes[i - 1]) && req(e.codes[i]));
      const chips = list => list.length ? `<div class="chips">${list.map(e => `<button class="chip" data-ce="${esc(e.ce)}" title="${esc(e.title)}">${esc(e.ce)}</button>`).join("")}</div>` : `<p class="none">None</p>`;
      changes = `<h4>Compared with the ${year(prev)} review</h4>
        <div class="chg M">Now met (${resolved.length})</div>${chips(resolved)}
        <div class="chg R">Still required (${still.length})</div>${chips(still)}
        <div class="chg R">Newly required (${fresh.length})</div>${chips(fresh)}`;
    } else if (rv.brk) changes = `<div class="brkn">The State replaced its tests before this review, so it looked at all-new evidence and isn't compared with the earlier ones.</div>`;
    return `<div class="ph"><span>Review ${i + 1} of ${M.revs.length}</span><span class="sp"></span>
        <button data-rstep="-1" ${i ? "" : "disabled"} title="Earlier review (←)" aria-label="Earlier review">←</button>
        <button data-rstep="1" ${i < M.revs.length - 1 ? "" : "disabled"} title="Later review (→)" aria-label="Later review">→</button></div>
      <div class="pb"><div class="crumb">${esc(rv.review_type)}${rv.determination ? " · " + esc(rv.determination) : ""}</div>
        <h2>${PRI.fmtDate(rv.letter_date)} letter</h2><a href="${PRI.pdf(rv.letter)}" target="_blank" rel="noopener">Open the letter (PDF)</a>
        <div class="counts"><div><b class="R">${flagged.length}</b><span>ED required</span></div><div><b class="P">${peers.length}</b><span>Peers only</span></div>
          <div><b class="M">${by("M").length}</b><span>Met</span></div><div><b class="N">${by("N").length}</b><span>Not reviewed</span></div></div>
        ${changes}
        ${flagged.length ? `<h4>ED required evidence on</h4><ul class="lst">${flagged.map(item).join("")}</ul>` : ""}
        ${peers.length ? `<h4>Peers asked, ED did not</h4><ul class="lst">${peers.map(item).join("")}</ul>` : ""}</div>`;
  }

  // Redraw everything for a new program.
  function draw() {
    M = model();
    if (!view || (view.kind === "el" && !M.els.some(e => e.ce === view.ce)) || (view.kind === "rev" && view.i >= M.revs.length))
      view = { kind: "el", ce: (M.els.find(e => e.kind === "req") || M.els[0]).ce };
    const states = [...new Set(progs.map(p => p.state))].sort((a, b) => (d.stateName[a] || a).localeCompare(d.stateName[b] || b));
    const stateOpts = states.map(s => `<option value="${esc(s)}"${s === M.prog.state ? " selected" : ""}>${esc(d.stateName[s] || s)}</option>`).join("");
    const programOpts = progs.filter(p => p.state === M.prog.state).map(p =>
      `<option value="${esc(p.program_id)}"${p.program_id === pid ? " selected" : ""}>${esc(p.label)}</option>`).join("");
    const first = M.revs[0], last = M.revs[M.revs.length - 1];
    const span = year(first) === year(last) ? year(first) : year(first) + "–" + year(last);
    root.innerHTML = `
      <div class="pri-s-bar pri-p-bar">
        <select class="pri-s-sel" data-r="state" aria-label="State">${stateOpts}</select>
        <select class="pri-s-sel pri-p-prog" data-r="program" aria-label="Assessment program">${programOpts}</select>
        <span class="pri-p-sum">${M.revs.length} review${M.revs.length === 1 ? "" : "s"}, ${span}${last.determination ? ` · latest determination: <b>${esc(last.determination)}</b>` : ""}</span>
      </div>
      <div class="pri-p-layout"><div class="pri-p-main">${gridHtml()}</div>
        <div class="pri-p-panel" role="region" aria-label="Reading panel" aria-live="polite"></div></div>`;
    grid = root.querySelector(".pri-p-main");
    panel = root.querySelector(".pri-p-panel");
    const choose = p => { pid = p; view = null; history.replaceState(null, "", "?program=" + encodeURIComponent(pid)); draw(); };
    root.querySelector('[data-r="program"]').onchange = e => choose(e.target.value);
    root.querySelector('[data-r="state"]').onchange = e => choose(progs.find(p => p.state === e.target.value).program_id);
    show(view);
  }

  // Show an element or a review in the panel and mark it in the grid.
  function show(v, opts = {}) {
    view = v;
    grid.querySelectorAll(".sel").forEach(x => x.classList.remove("sel"));
    const mark = v.kind === "el" ? grid.querySelector(`tr.el[data-ce="${v.ce}"]`) : grid.querySelector(`th[data-rev="${v.i}"]`);
    mark.classList.add("sel");
    panel.innerHTML = v.kind === "el" ? elView(M.els.find(e => e.ce === v.ce)) : revView(v.i);
    panel.scrollTop = 0;
    if (opts.focus) mark.focus({ preventScroll: true });
    if (opts.scroll) mark.scrollIntoView({ block: "nearest" });
    if (opts.goto != null) goto(opts.goto);
  }
  // Scroll the panel to one review's block in an element's history.
  function goto(i) {
    const blk = panel.querySelector("#pri-p-rv-" + i);
    if (!blk) return;
    if (panel.scrollHeight > panel.clientHeight + 1) {
      const ph = panel.querySelector(".ph");
      panel.scrollTop += blk.getBoundingClientRect().top - panel.getBoundingClientRect().top - ph.offsetHeight - 10;
    } else blk.scrollIntoView({ block: "start" });
  }
  const stepEl = (k, opts) => {
    const i = M.els.findIndex(x => x.ce === view.ce) + k;
    if (i >= 0 && i < M.els.length) { show({ kind: "el", ce: M.els[i].ce }, opts); return true; }
  };
  const stepRev = (k, opts) => {
    const i = view.i + k;
    if (i >= 0 && i < M.revs.length) { show({ kind: "rev", i }, opts); return true; }
  };

  root.addEventListener("click", e => {
    if (!grid || !e.target.closest(".pri-p-layout")) return;
    const c = e.target.closest("th[data-rev]"); if (c) return show({ kind: "rev", i: +c.dataset.rev });
    const row = e.target.closest("tr.el");
    if (row) { const cell = e.target.closest("td[data-i]"); return show({ kind: "el", ce: row.dataset.ce }, { goto: cell ? +cell.dataset.i : null }); }
    const s = e.target.closest("[data-step]"); if (s) return stepEl(+s.dataset.step);
    const rs = e.target.closest("[data-rstep]"); if (rs) return stepRev(+rs.dataset.rstep);
    const g = e.target.closest("[data-goto]"); if (g) return goto(+g.dataset.goto);
    const el = e.target.closest("[data-ce]"); if (el) return show({ kind: "el", ce: el.dataset.ce }, { scroll: true });
    const raw = e.target.closest("[data-raw]"), clip = e.target.closest("[data-clip]");
    if (raw) { const t = document.getElementById(raw.dataset.raw); t.hidden = !t.hidden; }
    if (clip) { const t = document.getElementById(clip.dataset.clip); t.classList.toggle("clip"); clip.textContent = t.classList.contains("clip") ? "Show all" : "Show less"; }
  });
  document.addEventListener("keydown", e => {
    if (!grid || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
    // Enter or Space on a focused row, column heading or list item picks it.
    const t = e.target.closest && e.target.closest("tr.el, th[data-rev], .lst li");
    if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); return t.click(); }
    // Arrow keys step through elements (up/down) or reviews (left/right).
    const onGrid = !!(e.target.closest && e.target.closest("tr.el, th[data-rev]"));
    let moved = false;
    if (view.kind === "el" && (e.key === "ArrowDown" || e.key === "ArrowUp")) moved = stepEl(e.key === "ArrowDown" ? 1 : -1, { scroll: true, focus: onGrid });
    if (view.kind === "rev" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) moved = stepRev(e.key === "ArrowRight" ? 1 : -1, { focus: onGrid });
    if (moved) e.preventDefault();
  });

  // On the published site the State's evidence and the peers' comments load one
  // letter at a time (see common.js). Redraw the reading panel when they arrive.
  window.addEventListener("pri-notes", () => {
    if (!view || view.kind !== "el") return;
    const top = panel.scrollTop;
    panel.innerHTML = elView(M.els.find(e => e.ce === view.ce));
    panel.scrollTop = top;
  });

  draw();
});
