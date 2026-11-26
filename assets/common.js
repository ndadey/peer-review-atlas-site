// Shared helpers for the peer review index pages. Loads data/index.json once.
window.PRI = window.PRI || (function () {
  let cache = null;

  // ---- Peer notes loaded on demand ----
  // For the published site, pipeline/split_site_data.R moves the evidence each
  // State cited and the peers' comments out of index.json ("notes": "split"); each
  // peer note keeps "n", its place in data/notes/<letter>.json. A letter's notes
  // load the first time one of its notes is drawn (peerNotes), and every letter's
  // (data/notes/all.json) the first time a search box is used (needAllNotes).
  // Pages redraw on the "pri-notes" event. An unsplit index.json (a local
  // preview) already holds the text, and none of this does anything.
  let data = null, split = false, allNotes = null, allLoading = false, notesTimer = null;
  const notesDone = {}, notesBusy = {};
  const announce = () => { clearTimeout(notesTimer); notesTimer = setTimeout(() => window.dispatchEvent(new Event("pri-notes")), 60); };
  function mergeNotes(letter, list) {
    (data.cellsByLetter[letter] || []).forEach(c => (c.peer || []).forEach(p => {
      if (p.n != null && list[p.n]) { p.evidence_text = list[p.n][0]; p.comments_text = list[p.n][1]; }
    }));
    notesDone[letter] = true;
  }
  function needNotes(letter) {
    if (!split || notesDone[letter] || notesBusy[letter]) return;
    notesBusy[letter] = true;
    fetch(`data/notes/${encodeURIComponent(letter)}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(list => { mergeNotes(letter, list); announce(); })
      .catch(e => console.error(`Could not load the notes for ${letter}:`, e))
      .finally(() => { delete notesBusy[letter]; });
  }
  function needAllNotes() {
    if (!split) return Promise.resolve();
    if (allNotes) return allNotes;
    allLoading = true;
    allNotes = fetch("data/notes/all.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(all => {
      allLoading = false;
      Object.keys(all).forEach(L => { if (!notesDone[L]) mergeNotes(L, all[L]); });
      // Rows built before now were searched without this text; add it.
      if (data.rows) data.rows.forEach(r => {
        const more = r.peer.map(p => [p.comments_text, p.evidence_text].join(" ")).join(" ").trim();
        if (more) r.hay += " " + more.toLowerCase();
      });
      announce();
    }).catch(e => { console.error("Could not load the notes for searching:", e); allNotes = null; allLoading = false; announce(); });
    return allNotes;
  }
  // Shown beside search results until every letter's notes are in.
  const notesHint = q => q && allLoading ? "Still loading the State evidence and peer comments to search…" : "";

  const CODE = {
    R: { label: "ED required", short: "ED", help: "On ED's list of additional evidence needed" },
    A: { label: "ED added", short: "ED+", help: "On ED's list, though the peers required no additional evidence" },
    P: { label: "Peers only", short: "P", help: "Peers asked; not on ED's list" },
    M: { label: "Met", short: "✓", help: "No additional evidence required" },
    D: { label: "See consortium notes", short: "→", help: "State notes point to the consortium's notes" },
    Q: { label: "Needs check", short: "?", help: "Summary statement could not be read" },
    X: { label: "Not applicable", short: "n/a", help: "Marked not applicable" },
    N: { label: "Not reviewed", short: "–", help: "Not part of this review" }
  };
  const FLAGGED = ["R", "A", "P", "Q"];
  const TYPE_LABEL = { "General": "General", "AA-AAAS": "Alternate (AA-AAAS)", "LSNR": "Locally selected HS",
                       "ELP": "ELP", "Alt ELP": "Alternate ELP" };
  const STATUS = { needed: "evidence needed", met: "no additional evidence", deferred: "see consortium notes", unclear: "unclear", "n/a": "not applicable", blank: "left blank" };

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = iso => iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "";
  // Links go to ED's copy of each letter (index.json's url), so the site does not
  // serve the PDFs itself. urlBy is filled by load(), before any page draws a link.
  let urlBy = {};
  const pdf = (letter, page) => (urlBy[letter] || `letters/${encodeURIComponent(letter)}.pdf`) + (page ? `#page=${page}` : "");
  const numSort = (a, b) => a.localeCompare(b, undefined, { numeric: true });

  // Split a run of bulleted text into list items.
  const bullets = text => {
    const parts = String(text || "").split(/\s*[•·]\s*/).map(s => s.trim()).filter(Boolean);
    if (parts.length <= 1) return `<span>${esc(parts[0] || "")}</span>`;
    return "<ul>" + parts.map(p => `<li>${esc(p)}</li>`).join("") + "</ul>";
  };
  const edItem = t => esc(t).replace(/ \| /g, "<br> – ");
  const pageLink = (letter, page) => page ? ` · <a href="${pdf(letter, page)}" target="_blank" rel="noopener">p. ${page}</a>` : "";

  // ED's items for one cell, grouped under their scope lines.
  function renderEd(cell) {
    if (!cell.ed || !cell.ed.length) return "";
    const scopes = [...new Set(cell.ed.map(e => e.scope))];
    const body = scopes.map(s => {
      const items = cell.ed.filter(e => e.scope === s);
      return `<div><i>${esc(s || "No scope given")}:</i><ul>${items.map(e => `<li>${edItem(e.text)}</li>`).join("")}</ul></div>`;
    }).join("");
    return `<div class="pri-src"><span class="who">ED's list of additional evidence needed${pageLink(cell.letter, cell.ed[0].page)}</span>${body}</div>`;
  }

  // The peers' (or Department staff's) summary for one cell, with the evidence
  // the State cited and the reviewers' comments folded underneath.
  function renderPeers(cell, openEvidence) {
    needNotes(cell.letter);
    return (cell.peer || []).map(p => {
      const who = p.reviewer === "Department staff" ? "Department staff" : "Peers";
      const more = (p.evidence_text ? `<details class="pri-more"${openEvidence ? " open" : ""}><summary>Evidence the State cited</summary><pre>${esc(p.evidence_text)}</pre></details>` : "") +
                   (p.comments_text ? `<details class="pri-more"><summary>${who === "Peers" ? "Peers'" : "Staff"} comments</summary><pre>${esc(p.comments_text)}</pre></details>` : "");
      return `<div class="pri-src"><span class="who">${who} · ${esc(p.set_label)} notes · ${esc(STATUS[p.status] || p.status)}${p.ticked === false ? " (no box ticked)" : ""}${pageLink(cell.letter, p.page)}</span>
              ${p.status === "needed" && p.rationale ? bullets(p.rationale) : ""}${more}</div>`;
    }).join("");
  }

  // ---- Shared by the Critical Elements and Elements by State pages ----
  const ORDER = { R: 0, A: 1, P: 2, Q: 3, D: 4, X: 5, M: 6, N: 7 };
  const DETS = ["Meets", "Substantially meets", "Partially meets", "Does not meet"];
  const LONG = { R: "ED required more evidence", A: "ED added it, though the peers were satisfied",
                 P: "Peers asked for more; ED did not list it", M: "No additional evidence needed",
                 D: "The State's notes point to the consortium's notes", Q: "The summary statement could not be read",
                 X: "Marked not applicable", N: "Not part of this review" };
  const fmtMonth = iso => iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { year: "numeric", month: "short" }) : "";
  // Wrap matches of q in <mark>, outside tags only. html must already be escaped.
  const hi = (html, q) => {
    if (!q) return html;
    const re = new RegExp("(" + esc(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
    return html.split(/(<[^>]+>)/).map(s => s.startsWith("<") ? s : s.replace(re, "<mark>$1</mark>")).join("");
  };
  // "General R/LA and mathematics (PARCC)" -> name "General R/LA and mathematics", test "PARCC", short "Gen R/LA+M".
  const progName = p => p.label.replace(/\s*\([^)]*\)\s*$/, "");
  const testName = p => (p.label.match(/\(([^)]+)\)\s*$/) || [, ""])[1];
  const progShort = p => {
    if (p.type === "LSNR") return "HS (local)";
    const t = { "General": "Gen", "AA-AAAS": "Alt", "ELP": "", "Alt ELP": "Alt" }[p.type] ?? p.type;
    const s = { RLAM: "R/LA+M", SCI: "Sci", ELP: "ELP" }[p.subject] || p.subject;
    return t ? t + " " + s : s;
  };
  // ED's items grouped under their scope lines; " | " separates sub-items.
  function edGroups(cell) {
    const out = [];
    (cell.ed || []).forEach(e => {
      const scope = (e.scope || "No scope given").replace(/:\s*$/, "");
      let g = out.find(x => x.scope === scope);
      if (!g) out.push(g = { scope, items: [], page: e.page });
      g.items.push(e.text.split(" | "));
    });
    return out;
  }
  function peerNotes(cell) {
    needNotes(cell.letter);
    return (cell.peer || []).map(p => ({
      who: p.reviewer === "Department staff" ? "Department staff" : "Peers",
      set: p.set_label, status: p.status, statusLabel: STATUS[p.status] || p.status, ticked: p.ticked,
      needed: p.status === "needed",
      points: p.status === "needed" ? String(p.rationale || "").split(/\s*[•·]\s*/).map(s => s.trim()).filter(Boolean) : [],
      evidence: p.evidence_text || "", comments: p.comments_text || "", page: p.page
    }));
  }
  // One row per program x letter x element that was part of the review, with
  // everything the pages filter and sort on. Built once and cached on d.
  function rows(d) {
    if (d.rows) return d.rows;
    d.rows = d.cells.filter(c => c.code !== "N").map((c, i) => {
      const prog = d.programBy[c.program_id], rev = d.reviewBy[c.program_id + "|" + c.letter] || {};
      const ceInfo = d.ceByKey[prog.family + "|" + c.ce] || { title: "", section: c.ce[0], section_title: "" };
      const L = d.letterBy[c.letter];
      const hay = [ceInfo.title, prog.label, c.ce,
        ...c.ed.map(e => e.scope + " " + e.text),
        ...c.peer.map(p => [p.rationale, p.comments_text, p.evidence_text].join(" "))].join(" ").toLowerCase();
      return { ...c, id: i, prog, rev, ceInfo, family: prog.family, state: prog.state,
               stateName: d.stateName[prog.state] || prog.state, date: L.letter_date, flagged: FLAGGED.includes(c.code), hay };
    });
    d.rowById = Object.fromEntries(d.rows.map(r => [r.id, r]));
    d.rowByKey = Object.fromEntries(d.rows.map(r => [r.program_id + "|" + r.letter + "|" + r.ce, r]));
    return d.rows;
  }

  function load() {
    if (cache) return cache;
    cache = fetch("data/index.json").then(r => r.json()).then(d => {
      d.ceByKey = {};
      d.ces.forEach(c => { d.ceByKey[c.family + "|" + c.ce] = c; });
      d.letterBy = Object.fromEntries(d.letters.map(l => [l.letter, l]));
      urlBy = Object.fromEntries(d.letters.filter(l => l.url).map(l => [l.letter, l.url]));
      d.programBy = Object.fromEntries(d.programs.map(p => [p.program_id, p]));
      d.reviewBy = {};
      d.program_letters.forEach(pl => { d.reviewBy[pl.program_id + "|" + pl.letter] = pl; });
      d.stateName = Object.fromEntries((d.states || []).map(s => [s.state, s.name]));
      data = d; split = d.notes === "split";
      d.cellsByLetter = {};
      d.cells.forEach(c => { (d.cellsByLetter[c.letter] = d.cellsByLetter[c.letter] || []).push(c); });
      // A letter whose notes have no evidence or comments has no notes file.
      if (split) Object.keys(d.cellsByLetter).forEach(L => {
        if (!d.cellsByLetter[L].some(c => (c.peer || []).some(p => p.n != null))) notesDone[L] = true;
      });
      return d;
    });
    return cache;
  }

  return { load, CODE, FLAGGED, TYPE_LABEL, STATUS, esc, fmtDate, pdf, bullets, edItem, numSort, renderEd, renderPeers,
           ORDER, DETS, LONG, fmtMonth, hi, progName, testName, progShort, edGroups, peerNotes, rows, needAllNotes, notesHint };
})();
