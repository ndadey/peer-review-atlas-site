// Critical Elements page (index.qmd). A rail lists every critical element with a bar
// showing how it was judged across program reviews. The main panel shows one
// element: a bar by finding (click a color to filter) and a table of program
// reviews; a row opens to show ED's request and the peers' notes side by side.
// The page URL keeps the element (?ce=2.4, and &family=ELP for ELP elements).
PRI.load().then(d => {
  const { esc, CODE } = PRI;
  const root = document.getElementById("pri-search");
  const rows = PRI.rows(d);
  const params = new URLSearchParams(location.search);
  const S = { family: params.get("family") === "ELP" ? "ELP" : "Academic", ce: params.get("ce"),
              state: "", type: "", det: "", q: "", codes: new Set(), sort: "finding", open: new Set() };
  const SEG = ["R", "A", "P", "Q", "D", "X", "M"];
  const hq = s => PRI.hi(esc(s), S.q);

  root.innerHTML = `
    <div class="pri-s-bar">
      <div class="pri-seg" data-r="fam"><button data-f="Academic">Academic</button><button data-f="ELP">ELP</button></div>
      <input data-r="q" class="pri-s-q" type="search" placeholder="Search the letters, for example contingency plan" aria-label="Search the letters">
      <select data-r="state" class="pri-s-sel" aria-label="State"></select>
      <select data-r="type" class="pri-s-sel" aria-label="Assessment"></select>
      <select data-r="det" class="pri-s-sel" aria-label="Determination"></select>
    </div>
    <div class="pri-s-layout">
      <nav class="pri-s-rail" aria-label="Critical elements">
        <p class="pri-s-key">Each bar shows how the element was judged across program reviews. The number is how many asked for more evidence.</p>
        <div data-r="rail"></div>
      </nav>
      <section class="pri-s-main" data-r="main" aria-live="polite"></section>
    </div>`;
  const $ = k => root.querySelector(`[data-r="${k}"]`);

  // Every filter except the element and the finding type.
  const base = r => r.family === S.family && (!S.state || r.state === S.state) && (!S.type || r.prog.type === S.type) &&
    (!S.det || (r.rev.determination || "").includes(S.det)) && (!S.q || r.hay.includes(S.q));

  function drawSelects() {
    const fam = d.programs.filter(p => p.family === S.family);
    const states = [...new Set(fam.map(p => p.state))].sort((a, b) => (d.stateName[a] || a).localeCompare(d.stateName[b] || b));
    const types = [...new Set(fam.map(p => p.type))];
    if (!states.includes(S.state)) S.state = "";
    if (!types.includes(S.type)) S.type = "";
    const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`;
    $("state").innerHTML = opt("", "All States", S.state) + states.map(s => opt(s, d.stateName[s] || s, S.state)).join("");
    $("type").innerHTML = opt("", "All assessments", S.type) + types.map(t => opt(t, PRI.TYPE_LABEL[t] || t, S.type)).join("");
    $("det").innerHTML = opt("", "Any determination", S.det) + PRI.DETS.map(x => opt(x, x, S.det)).join("");
    ["state", "type", "det"].forEach(k => $(k).classList.toggle("on", !!S[k]));
  }

  function drawRail() {
    const hits = rows.filter(base);
    let lastSec = null, h = "";
    d.ces.filter(c => c.family === S.family).forEach(c => {
      if (c.section !== lastSec) { h += `<div class="sec">${c.section}. ${esc(c.section_title)}</div>`; lastSec = c.section; }
      const mine = hits.filter(r => r.ce === c.ce);
      const n = mine.filter(r => r.flagged).length;
      const segs = SEG.map(k => [k, mine.filter(r => r.code === k).length]).filter(([, x]) => x);
      h += `<button class="pri-s-ce${c.ce === S.ce ? " on" : ""}${mine.length ? "" : " dim"}" data-ce="${c.ce}"${c.ce === S.ce ? ' aria-current="true"' : ""}>
        <span class="num">${c.ce}</span><span class="t">${esc(c.title)}</span><span class="n">${n || ""}</span>
        <span class="pri-sbar">${segs.map(([k, x]) => `<span class="${k}" style="flex:${x}"></span>`).join("")}</span></button>`;
    });
    $("rail").innerHTML = h;
    $("rail").querySelectorAll("[data-ce]").forEach(b => b.onclick = () => choose(b.dataset.ce));
  }

  // ED's request and the reviewers' notes for one row, side by side.
  function detail(r) {
    const eds = PRI.edGroups(r), peers = PRI.peerNotes(r);
    const ed = eds.length ? eds.map(g => `<div class="scope">${hq(g.scope)}:</div><ul>${g.items.map(it =>
        `<li>${hq(it[0])}${it.length > 1 ? `<ul>${it.slice(1).map(s => `<li>${hq(s)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul>`).join("") +
        `<div class="src"><a href="${PRI.pdf(r.letter, eds[0].page)}" target="_blank" rel="noopener">ED's letter, p. ${eds[0].page}</a></div>`
      : `<p class="none">Not on ED's list of additional evidence.</p>`;
    const pe = peers.length ? peers.map((p, i) => {
      const id = `ps-${r.id}-${i}`, long = p.points.join(" ").length > 420;
      const said = p.needed
        ? (p.points.length ? `<div class="${long ? "clip" : ""}" id="${id}-c">${p.points.length > 1 ? `<ul>${p.points.map(x => `<li>${hq(x)}</li>`).join("")}</ul>` : `<p>${hq(p.points[0])}</p>`}</div>` : `<p>Additional evidence needed.</p>`)
        : `<p>${p.status === "met" ? "No additional evidence required." : p.status === "deferred" ? "See the consortium's notes." : esc(p.statusLabel)}${p.ticked === false ? ` <span class="pri-muted">(no box ticked)</span>` : ""}</p>`;
      return `${peers.length > 1 ? `<div class="who">${esc(p.who)} · ${esc(p.set)} notes</div>` : ""}${said}
        <div class="src">${long ? `<button data-clip="${id}-c">Show all</button>` : ""}${p.evidence ? `<button data-raw="${id}-e">Evidence the State cited</button>` : ""}${p.comments ? `<button data-raw="${id}-m">Comments</button>` : ""}
          ${p.page ? `<a href="${PRI.pdf(r.letter, p.page)}" target="_blank" rel="noopener">${p.who === "Peers" ? "Peers'" : "Staff"} notes, p. ${p.page}</a>` : ""}</div>
        ${p.evidence ? `<pre class="raw" id="${id}-e" hidden>${hq(p.evidence)}</pre>` : ""}${p.comments ? `<pre class="raw" id="${id}-m" hidden>${hq(p.comments)}</pre>` : ""}`;
    }).join("") : `<p class="none">No peer notes for this element.</p>`;
    const onlyStaff = peers.length && peers.every(p => p.who === "Department staff");
    return `<div class="cols"><div class="col"><h4>What ED asked for</h4>${ed}</div>
        <div class="col"><h4>${onlyStaff ? "What Department staff said" : "What the peers said"}</h4>${pe}</div></div>
      <div class="more"><a href="${PRI.pdf(r.letter)}" target="_blank" rel="noopener">Open the letter (PDF)</a>
        <a href="programs.html?program=${encodeURIComponent(r.program_id)}">${esc(r.stateName)}'s ${esc(PRI.progName(r.prog))} over time →</a></div>`;
  }

  // One line of ED's request (or the peers') under the program name.
  function snippet(r) {
    const t = r.ed[0] ? r.ed[0].text : (r.peer.find(p => p.status === "needed" && p.rationale) || {}).rationale;
    return t ? `<span class="snip">${hq(String(t).replace(/^[•·\s]+/, "").replace(/ \| /g, " "))}</span>` : "";
  }

  function drawMain() {
    const list = d.ces.filter(c => c.family === S.family);
    const c = list.find(x => x.ce === S.ce), idx = list.indexOf(c);
    const all = rows.filter(r => r.ce === c.ce && base(r));
    const segs = SEG.map(k => [k, all.filter(r => r.code === k).length]).filter(([, x]) => x);
    const shown = all.filter(r => !S.codes.size || S.codes.has(r.code));
    const sorters = {
      finding: (a, b) => PRI.ORDER[a.code] - PRI.ORDER[b.code] || a.stateName.localeCompare(b.stateName) || (a.date || "").localeCompare(b.date || ""),
      state: (a, b) => a.stateName.localeCompare(b.stateName) || (a.date || "").localeCompare(b.date || "") || a.prog.label.localeCompare(b.prog.label),
      date: (a, b) => (b.date || "").localeCompare(a.date || "") || a.stateName.localeCompare(b.stateName)
    };
    shown.sort(sorters[S.sort]);
    const nFlag = all.filter(r => r.flagged).length, nStates = new Set(all.map(r => r.state)).size;
    const filtered = S.state || S.type || S.det || S.q;

    let h = `<div class="crumb">Section ${c.section} · ${esc(c.section_title)}</div>
      <h2><span class="num">${c.ce}</span> ${esc(c.title)}</h2>
      <p class="sub">${all.length ? `Reviewed ${all.length} time${all.length > 1 ? "s" : ""} across ${nStates} State${nStates > 1 ? "s" : ""}${filtered ? " (with your filters)" : ""}. More evidence was asked for in <b class="flag">${nFlag}</b>.` : "No reviews of this element match your filters."}${PRI.notesHint(S.q) ? ` <span class="pri-muted">${PRI.notesHint(S.q)}</span>` : ""}</p>`;
    if (!all.length) {
      // Point to the elements that do match, most matches first.
      const n = {};
      rows.forEach(r => { if (base(r)) n[r.ce] = (n[r.ce] || 0) + 1; });
      const hits = list.filter(x => n[x.ce]).sort((a, b) => n[b.ce] - n[a.ce]);
      h += hits.length ? `<div class="pri-s-elsewhere"><p>${hits.length} other element${hits.length > 1 ? "s" : ""} match:</p>${hits.slice(0, 10).map(x =>
          `<button data-go="${x.ce}"><b>${x.ce}</b> ${esc(x.title)}<span>${n[x.ce]}</span></button>`).join("")}${hits.length > 10 ? `<p class="pri-muted">…and ${hits.length - 10} more in the list on the left.</p>` : ""}</div>`
        : `<p class="pri-s-empty">Nothing in the index matches. Try fewer words or clear a filter.</p>`;
    }
    if (all.length) {
      h += `<div class="pri-s-big">${segs.map(([k, x]) => `<button class="${k}${S.codes.size && !S.codes.has(k) ? " off" : ""}" data-code="${k}" style="flex:${x}" title="${x} ${esc(CODE[k].label)}">${x / all.length > .09 ? x : ""}</button>`).join("")}</div>
        <div class="pri-s-legend">${segs.map(([k, x]) => `<button data-code="${k}" class="${S.codes.has(k) ? "on" : S.codes.size ? "off" : ""}" title="${esc(CODE[k].help)}"><span class="pri-dot ${k}"></span><b>${x}</b> ${esc(CODE[k].label)}</button>`).join("")}</div>
        <div class="pri-s-tools"><span>Sort by</span><div class="pri-seg">${[["finding", "Finding"], ["state", "State"], ["date", "Newest"]].map(([v, l]) => `<button data-sort="${v}" class="${S.sort === v ? "on" : ""}">${l}</button>`).join("")}</div>
          <span class="sp"></span><button class="link" data-r="expand">${shown.length && shown.every(r => S.open.has(r.id)) ? "Collapse all" : "Expand all"}</button></div>`;
      h += shown.length ? `<table class="pri-s-table"><thead><tr><th>Finding</th><th>State</th><th>Assessment</th><th>Letter</th><th>Determination</th><th></th></tr></thead><tbody>` +
        shown.map(r => {
          const o = S.open.has(r.id);
          return `<tr class="row${o ? " open" : ""}" data-id="${r.id}" tabindex="0" aria-expanded="${o}">
              <td><span class="pri-badge ${r.code}" title="${esc(CODE[r.code].help)}">${esc(CODE[r.code].label)}</span></td>
              <td class="st">${esc(r.stateName)}</td>
              <td class="pg">${esc(PRI.progName(r.prog))}<span class="tn">${esc(PRI.testName(r.prog))}</span>${o ? "" : snippet(r)}</td>
              <td class="dt">${PRI.fmtMonth(r.date)}<small>${esc(r.rev.review_type || "")}</small></td>
              <td><span class="det">${esc(r.rev.determination || "")}</span></td><td class="ch" aria-hidden="true">${o ? "▲" : "▼"}</td></tr>` +
            (o ? `<tr class="detail"><td colspan="6">${detail(r)}</td></tr>` : "");
        }).join("") + `</tbody></table>`
        : `<p class="pri-s-empty">No findings of that type. Click a highlighted finding type to clear it.</p>`;
    }
    const prev = list[idx - 1], next = list[idx + 1];
    h += `<div class="pri-s-pager">${prev ? `<button data-go="${prev.ce}"><small>← Previous element</small>${prev.ce} ${esc(prev.title)}</button>` : "<span></span>"}
      ${next ? `<button data-go="${next.ce}" class="nx"><small>Next element →</small>${next.ce} ${esc(next.title)}</button>` : ""}</div>`;
    const main = $("main");
    main.innerHTML = h;

    main.querySelectorAll("[data-code]").forEach(b => b.onclick = () => { const k = b.dataset.code; S.codes.has(k) ? S.codes.delete(k) : S.codes.add(k); drawMain(); });
    main.querySelectorAll("[data-sort]").forEach(b => b.onclick = () => { S.sort = b.dataset.sort; drawMain(); });
    main.querySelectorAll("[data-go]").forEach(b => b.onclick = () => choose(b.dataset.go));
    const toggle = id => { S.open.has(id) ? S.open.delete(id) : S.open.add(id); drawMain(); };
    main.querySelectorAll("tr.row").forEach(tr => {
      tr.onclick = () => toggle(+tr.dataset.id);
      tr.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(+tr.dataset.id); } };
    });
    if ($("expand")) $("expand").onclick = () => { if (shown.every(r => S.open.has(r.id))) S.open.clear(); else shown.forEach(r => S.open.add(r.id)); drawMain(); };
    main.querySelectorAll("tr.detail").forEach(tr => tr.onclick = e => {
      const raw = e.target.closest("[data-raw]"), clip = e.target.closest("[data-clip]");
      if (raw) { const t = document.getElementById(raw.dataset.raw); t.hidden = !t.hidden; }
      if (clip) { const t = document.getElementById(clip.dataset.clip); t.classList.toggle("clip"); clip.textContent = t.classList.contains("clip") ? "Show all" : "Show less"; }
    });
  }

  function choose(ce) {
    S.ce = ce; S.codes.clear(); S.open.clear();
    draw();
    const top = root.getBoundingClientRect().top + window.scrollY - 80;
    if (window.scrollY > top) window.scrollTo({ top });
  }

  function draw() {
    const list = d.ces.filter(c => c.family === S.family);
    if (!S.ce || !list.some(c => c.ce === S.ce)) {
      // Open on the element where ED most often required more evidence.
      const n = {};
      rows.forEach(r => { if (r.family === S.family && r.code === "R") n[r.ce] = (n[r.ce] || 0) + 1; });
      S.ce = list.slice().sort((a, b) => (n[b.ce] || 0) - (n[a.ce] || 0))[0].ce;
    }
    const p = new URLSearchParams();
    if (S.family !== "Academic") p.set("family", S.family);
    p.set("ce", S.ce);
    history.replaceState(null, "", "?" + p);
    drawSelects(); drawRail(); drawMain();
  }

  $("fam").querySelectorAll("button").forEach(b => {
    b.classList.toggle("on", b.dataset.f === S.family);
    b.onclick = () => {
      S.family = b.dataset.f; S.ce = null; S.codes.clear(); S.open.clear();
      $("fam").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      draw();
    };
  });
  ["state", "type", "det"].forEach(k => $(k).onchange = e => { S[k] = e.target.value; S.open.clear(); draw(); });
  let timer;
  $("q").addEventListener("input", e => {
    clearTimeout(timer);
    timer = setTimeout(() => { S.q = e.target.value.trim().toLowerCase(); S.open.clear(); draw(); }, 150);
  });
  // On the published site the State's evidence and the peers' comments load
  // separately (see common.js): all of it once someone uses the search box, and
  // one letter's when its row opens. Redraw when they arrive.
  ["focus", "input"].forEach(t => $("q").addEventListener(t, () => PRI.needAllNotes()));
  window.addEventListener("pri-notes", () => { drawRail(); drawMain(); });
  draw();
});
