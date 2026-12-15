// Next Read page. Uses BOOKS, GENRES, CURATORS (books.js), COVERS (covers.js), TEXT (i18n.js) and the model (model.js).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const BYID = Object.fromEntries(BOOKS.map((b) => [b.id, b]));
  const CUR = Object.fromEntries(CURATORS.map((c) => [c.id, c]));
  const KEY = "next-read-v1";
  const SEED = new Date().toLocaleDateString("sv");
  const LANGS = ["en", "no"];
  const N = 25, TOP = 5; // books per page, and how many of them are shown in full

  // ---- state: the URL wins (shared links), then this browser's last visit, then the browser's language
  const browserLang = (navigator.languages || [navigator.language || ""]).some((l) => /^(nb|nn|no)\b/i.test(l)) ? "no" : "en";
  let S = { view: "books", lang: browserLang, role: null, kind: "all", genres: [], cur: [], tag: null, prefs: {}, read: [] };
  let SHOWN = [];
  try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) S = { ...S, ...s }; } catch (e) {}
  if (!LANGS.includes(S.lang)) S.lang = browserLang;
  if (!["books", "pods"].includes(S.view)) S.view = "books";
  if (!ROLES[S.role]) S.role = null;
  const roleMeansNonfiction = () => { if (S.role) { S.kind = "n"; S.genres = S.genres.filter((g) => GENRES[g] && GENRES[g].k === "n"); } };
  if (!TAGS[S.tag]) S.tag = null;
  const HASH_KEYS = ["view", "lang", "role", "kind", "g", "by", "tag"].concat(AXES.map((ax) => ax.k));
  function fromHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    // Only a shared link carries state. Plain anchors like #results or #about must not reset the choices.
    if (![...h.keys()].some((k) => HASH_KEYS.includes(k))) return false;
    const list = (k, ok) => (h.get(k) || "").split(",").filter((x) => x && ok(x));
    S.view = h.get("view") === "pods" ? "pods" : "books";
    if (LANGS.includes(h.get("lang"))) S.lang = h.get("lang");
    S.role = ROLES[h.get("role")] ? h.get("role") : null;
    S.kind = ["all", "f", "n"].includes(h.get("kind")) ? h.get("kind") : "all";
    S.genres = list("g", (x) => GENRES[x]);
    S.cur = list("by", (x) => CUR[x]);
    S.tag = TAGS[h.get("tag")] ? h.get("tag") : null;
    S.prefs = {};
    AXES.forEach((ax) => { const v = Number(h.get(ax.k)); if (h.has(ax.k) && v >= 0 && v <= 100) S.prefs[ax.k] = v; });
    roleMeansNonfiction();
    return true;
  }
  roleMeansNonfiction();
  fromHash();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
    const h = new URLSearchParams();
    if (S.view === "pods") h.set("view", "pods");
    if (S.lang === "no") h.set("lang", "no");
    if (S.role) h.set("role", S.role);
    if (S.kind !== "all") h.set("kind", S.kind);
    if (S.genres.length) h.set("g", S.genres.join(","));
    if (S.cur.length) h.set("by", S.cur.join(","));
    if (S.tag) h.set("tag", S.tag);
    AXES.forEach((ax) => { const v = S.prefs[ax.k]; if (v != null && weight(v) > 0) h.set(ax.k, v); });
    const str = h.toString();
    history.replaceState(null, "", str ? "#" + str : location.pathname);
  }
  const filters = () => ({ kind: S.kind, genres: S.genres, cur: S.cur, tag: S.tag });

  // ---- words ---------------------------------------------------------------------------------
  const t = (key, vars) => String(TEXT[S.lang][key] ?? TEXT.en[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));
  const axisWords = (k) => { const a = TEXT[S.lang].axes[k]; return { name: a[0], left: a[1], right: a[2], tagL: a[3], tagR: a[4] }; };
  const genreName = (g) => (S.lang === "no" ? GENRES[g].name_no : GENRES[g].name);
  const curLine = (c) => (S.lang === "no" ? c.line_no : c.line);
  const names = (list) => (list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " " + t("and") + " " + list[list.length - 1]);
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const tagLabel = (k) => "#" + TAGS[k][S.lang === "no" ? "no" : "en"];
  const tagButtons = (b) => `<span class="hash" role="group" aria-label="${esc(t("tagsLabel"))}">${(b.tg || []).map((k) =>
    `<button type="button" class="tag" data-tag="${k}">${esc(tagLabel(k))}</button>`).join("")}</span>`;
  function drawText() {
    document.documentElement.lang = S.lang === "no" ? "nb" : "en";
    document.title = t("docTitle");
    document.querySelectorAll("[data-t]").forEach((el) => (el.textContent = t(el.dataset.t)));
    document.querySelectorAll("[data-t-aria]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.tAria)));
    $("h1").dataset.t = S.view === "pods" ? "h1Pod" : "h1";
    $("h1").textContent = t($("h1").dataset.t);
    $("intro").textContent = t(S.view === "pods" ? "podIntro" : "intro", { n: BOOKS.length });
    document.querySelectorAll("[data-view-only]").forEach((el) => (el.hidden = el.dataset.viewOnly !== S.view));
    document.querySelectorAll("#views [data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === S.view)));
    document.querySelectorAll("#lang [data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === S.lang)));
    AXES.forEach((ax) => {
      const w = axisWords(ax.k);
      $("n" + ax.k).textContent = w.name; $("l" + ax.k).textContent = w.left; $("r" + ax.k).textContent = w.right;
    });
  }
  $("views").addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]"); if (!b || b.dataset.view === S.view) return;
    S.view = b.dataset.view; drawText(); save();
  });
  $("lang").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lang]"); if (!b || b.dataset.lang === S.lang) return;
    S.lang = b.dataset.lang; drawText(); drawControls(); save(); render();
  });

  // ---- role: one at a time, select it again to clear it -----------------------------------
  const roleWords = (r) => TEXT[S.lang].roles[r];
  function drawRoles() {
    $("roles").innerHTML = Object.keys(ROLES).map((r) =>
      `<button type="button" class="chip" data-role="${r}" aria-pressed="${S.role === r}">${esc(roleWords(r)[0])}</button>`).join("");
  }
  $("roles").addEventListener("click", (e) => {
    const b = e.target.closest("[data-role]"); if (!b) return;
    S.role = S.role === b.dataset.role ? null : b.dataset.role;
    roleMeansNonfiction(); // a role is about books for work, so it picks nonfiction
    changed();
  });

  // ---- kind ---------------------------------------------------------------------------------
  function drawKind() {
    document.querySelectorAll("#kind [data-kind]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.kind === S.kind)));
  }
  $("kind").addEventListener("click", (e) => {
    const b = e.target.closest("[data-kind]"); if (!b) return;
    S.kind = b.dataset.kind;
    if (S.kind !== "all") S.genres = S.genres.filter((g) => GENRES[g].k === S.kind);
    if (S.kind !== "n") S.role = null;
    changed();
  });
  $("kind").addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const order = ["all", "f", "n"], i = order.indexOf(S.kind) + (e.key === "ArrowRight" ? 1 : -1);
    S.kind = order[(i + 3) % 3];
    if (S.kind !== "all") S.genres = S.genres.filter((g) => GENRES[g].k === S.kind);
    if (S.kind !== "n") S.role = null;
    changed();
    document.querySelector(`#kind [data-kind="${S.kind}"]`).focus();
  });

  // ---- topic and curator chips -----------------------------------------------------------------
  function drawGenres() {
    const groups = [["f", t("novels")], ["n", t("nonfiction")]].filter(([k]) => S.kind === "all" || S.kind === k);
    $("genres").innerHTML = groups.map(([k, label]) =>
      (groups.length > 1 ? `<span class="sub">${esc(label)}</span>` : "") +
      Object.keys(GENRES).filter((id) => GENRES[id].k === k)
        .sort((x, y) => (S.role ? (ROLES[S.role][y] || 0) - (ROLES[S.role][x] || 0) : 0)).map((id) =>
        `<button type="button" class="chip" data-g="${id}" aria-pressed="${S.genres.includes(id)}">${esc(genreName(id))}</button>`).join("")
    ).join("");
  }
  $("genres").addEventListener("click", (e) => {
    const b = e.target.closest("[data-g]"); if (!b) return;
    const g = b.dataset.g;
    S.genres = S.genres.includes(g) ? S.genres.filter((x) => x !== g) : S.genres.concat(g);
    changed();
  });
  function drawCurators() {
    const pool = filter(BOOKS, { kind: S.kind });
    $("curators").innerHTML = CURATORS.map((c) => {
      const n = pool.filter((b) => (b.by || []).some((x) => x[0] === c.id)).length;
      return `<button type="button" class="chip${n ? "" : " zero"}" data-c="${c.id}" aria-pressed="${S.cur.includes(c.id)}" title="${esc(curLine(c))}">${esc(c.name)}<small>${n}</small></button>`;
    }).join("");
  }
  $("curators").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    const c = b.dataset.c;
    S.cur = S.cur.includes(c) ? S.cur.filter((x) => x !== c) : S.cur.concat(c);
    changed();
  });

  // ---- sliders ---------------------------------------------------------------------------------
  $("dials").innerHTML = AXES.map((ax) => `
    <div class="dial">
      <div class="top-row"><label for="s${ax.k}" id="n${ax.k}"></label><output id="o${ax.k}" for="s${ax.k}"></output></div>
      <input id="s${ax.k}" type="range" min="0" max="100" step="1" aria-describedby="e${ax.k}">
      <div class="ends" id="e${ax.k}"><span id="l${ax.k}"></span><span id="r${ax.k}"></span></div>
    </div>`).join("");
  function sliderState(k, v) {
    const w = weight(v), ax = axisWords(k);
    if (!w) return [t("noPref"), false];
    const side = v < 50 ? ax.left : ax.right;
    return [w > 0.6 ? side : t("leaning", { side: lower(side) }), true];
  }
  function drawSliders() {
    AXES.forEach((ax) => {
      const v = S.prefs[ax.k] ?? 50, [txt, on] = sliderState(ax.k, v), o = $("o" + ax.k), s = $("s" + ax.k);
      if (+s.value !== v) s.value = v;
      o.textContent = txt; o.classList.toggle("on", on); s.classList.toggle("on", on);
      s.setAttribute("aria-valuetext", txt);
    });
  }
  let rt;
  AXES.forEach((ax) => ($("s" + ax.k).oninput = (e) => {
    S.prefs[ax.k] = +e.target.value; drawSliders();
    clearTimeout(rt); rt = setTimeout(changed, 120);
  }));

  $("reset").onclick = () => { S = { ...S, role: null, kind: "all", genres: [], cur: [], tag: null, prefs: {} }; changed(); };

  // A hashtag shows every book that carries it. It starts from the whole shelf, keeping the role and sliders.
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tag]"); if (!b) return;
    S = { ...S, tag: b.dataset.tag, kind: "all", genres: [], cur: [] };
    if ($("dlg").open) $("dlg").close();
    changed();
    $("results").focus({ preventScroll: true });
    $("results").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

  // ---- covers ---------------------------------------------------------------------------------
  const JACKETS = [[222, "34%", "26%"], [0, "45%", "33%"], [152, "33%", "26%"], [36, "62%", "34%"], [285, "24%", "32%"], [205, "22%", "33%"], [190, "52%", "25%"], [18, "48%", "34%"]];
  function jacket(b) { let h = 0; for (const c of b.t) h = (h * 31 + c.charCodeAt(0)) >>> 0; return JACKETS[h % JACKETS.length]; }
  const CACHE_KEY = "next-read-covers-v2";
  let CACHE = {};
  try { CACHE = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch (e) {}
  // covers.js holds the cover chosen for each book by build/cover-picker.js; "" means the plain jacket.
  const coverUrl = (b) => (typeof COVERS !== "undefined" && b.id in COVERS ? COVERS[b.id] : CACHE[b.id]) || null;
  // Open Library covers come in two sizes: the medium one, and a large one for sharp screens and the details view.
  const large = (url) => url.replace(/^(https:\/\/covers\.openlibrary\.org\/b\/id\/\d+)-M\.jpg$/, "$1-L.jpg");
  // All covers on the page start loading at once, so none of them pops in late while scrolling;
  // the five at the top go first.
  function coverHtml(b, first, big) {
    const [h, s, l] = jacket(b), url = coverUrl(b), L = url && large(url);
    const src = big && L ? L : url, set = !big && L !== url ? ` srcset="${esc(url)} 1x, ${esc(L)} 2x"` : "";
    return `<span class="jk" style="--h:${h};--s:${s};--l:${l}" lang="en"><b>${esc(b.t)}</b><i>${esc(b.a)}</i></span>` +
      (url ? `<img src="${esc(src)}"${set} alt=""${first ? ' fetchpriority="high"' : ""} decoding="async" onload="if(this.naturalWidth>40)this.classList.add('ok')" onerror="this.remove()">` : "");
  }
  // Books without a stored cover: ask Open Library from the browser, once, and remember the answer.
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[:(].*$/, "").replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/^(the|a|an) /, "").replace(/\s+/g, " ").trim();
  const surname = (a) => { const f = String(a).replace(/\(.*?\)/g, "").split(/,| and /)[0].trim().split(/\s+/).filter((w) => !/^(jr|sr)\.?$/i.test(w)); return f[f.length - 1]; };
  const pending = new Set();
  async function lookCover(b) {
    if (coverUrl(b) || pending.has(b.id) || CACHE[b.id] === "" || (typeof COVERS !== "undefined" && b.id in COVERS)) return;
    pending.add(b.id);
    try {
      const q = new URLSearchParams({ title: b.t, author: surname(b.a), fields: "title,author_name,cover_i,edition_count", limit: "10" });
      const r = await fetch("https://openlibrary.org/search.json?" + q, { signal: AbortSignal.timeout(7000) });
      const j = await r.json(), want = norm(b.t), sn = norm(surname(b.a));
      const docs = (j.docs || []).filter((d) => d.cover_i && (d.author_name || []).some((a) => norm(a).includes(sn)));
      const most = (x, y) => (y.edition_count || 0) - (x.edition_count || 0);
      const hit = docs.filter((d) => norm(d.title) === want).sort(most)[0] || docs.filter((d) => norm(d.title).startsWith(want + " ")).sort(most)[0];
      CACHE[b.id] = hit ? `https://covers.openlibrary.org/b/id/${hit.cover_i}-M.jpg` : "";
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(CACHE)); } catch (e) {}
      if (hit) document.querySelectorAll(`[data-cover="${b.id}"]`).forEach((el) => (el.innerHTML = coverHtml(b, false, el.id === "dCover")));
    } catch (e) { /* keep the jacket */ }
    pending.delete(b.id);
  }

  // ---- results ---------------------------------------------------------------------------------
  const matchPct = (r) => (r.fit == null ? null : Math.min(99, Math.round(r.fit * 100)));
  const ROLE_TAG = 0.85;
  const reasonWords = (r) => (S.role && r.role >= ROLE_TAG ? [roleWords(S.role)[1]] : [])
    .concat(reasons(r).map((x) => { const w = axisWords(x.k); return x.side === "L" ? w.tagL : w.tagR; })).slice(0, 2);
  const firstSentence = (s) => { const m = s.match(/^.+?[.!?](\s|$)/); return m ? m[0].trim() : s; };
  const yearText = (y) => (y < 1000 ? t("around", { y }) : y);
  let CURPICKS = [];

  function render() {
    const pool = filter(BOOKS, filters());
    const ranked = rank(pool, S.prefs, SEED, S.role);
    const any = active(S.prefs);
    // Spread the five over topics unless the reader picked topics; mix novels and nonfiction only on a blank slate.
    const opts = { n: 5, read: S.read, spread: !S.genres.length, mixKinds: S.kind === "all" && !any && !S.genres.length && !S.role };
    let picks = pick(ranked, { ...opts, n: N, shown: SHOWN });
    if (!picks.length && SHOWN.length) { SHOWN = []; picks = pick(ranked, { ...opts, n: N }); }
    if (any) picks.sort((x, y) => y.score - x.score);
    CURPICKS = picks;

    const narrowed = S.kind !== "all" || S.genres.length || S.cur.length || S.role || S.tag;
    const np = picks.length;
    $("resTitle").textContent = SHOWN.length ? t("titleMore", { n: np }) : any || narrowed ? t("titleYours", { n: np }) : t("titleStart", { n: np });
    const kindWord = t(S.kind === "f" ? "kindF" : S.kind === "n" ? "kindN" : "kindAll");
    let note;
    if (!pool.length) note = t("noneMatch");
    else if (pool.length <= N && narrowed) note = pool.length === 1 ? t("fewMatch1") : t("fewMatch", { n: pool.length });
    else if (!any && !narrowed) note = t("blank");
    else note = t("picked", { n: pool.length, kind: kindWord, by: S.cur.length ? t("pickedBy", { names: names(S.cur.map((c) => CUR[c].name)) }) : "" });
    if (S.role && pool.length) note += " " + roleWords(S.role)[2];
    if (pool.length > 1 && (any || narrowed)) note += " " + t("selectHint");
    $("resNote").textContent = note;
    $("tagActive").hidden = !S.tag;
    $("tagActive").innerHTML = S.tag ? `${esc(t("tagActive", { tag: "" })).replace(/\s*\.$/, "")} <b>${esc(tagLabel(S.tag))}</b>. <button class="textbtn" type="button" id="clearTag">${esc(t("clearTag"))}</button>` : "";
    if (S.tag) $("clearTag").onclick = () => { S.tag = null; changed(); };
    $("more").hidden = pool.length <= N;
    $("more").textContent = t("more", { n: N });

    $("picks").innerHTML = picks.slice(0, TOP).map((r, i) => {
      const b = r.b, m = matchPct(r), why = reasonWords(r);
      const by = (b.by || []).map((x) => CUR[x[0]].name);
      return `<li class="pick">
        <button class="open" type="button" data-i="${i}">
          <span class="cover" data-cover="${b.id}">${coverHtml(b, true)}</span>
          <span class="body">
            <span class="title" lang="en">${esc(b.t)}</span>
            <span class="by">${esc(b.a)}, ${esc(yearText(b.y))}</span>
            <span class="sum" lang="en">${esc(firstSentence(b.s))}</span>
            <span class="tags">${m != null ? `<span class="m hl">${esc(t("match", { m }))}</span>` : ""}${why.map((w) => `<span>${esc(w)}</span>`).join("")}</span>
            ${by.length ? `<span class="rec">${esc(t("recLine"))} <b>${esc(names(by))}</b></span>` : ""}
          </span>
        </button>
        <span class="side">${tagButtons(b)}<button class="textbtn" type="button" data-read="${i}">${esc(t("readIt"))}</button></span>
      </li>`;
    }).join("");
    // The rest as a shelf of covers; select one to see it in full.
    const rest = picks.slice(TOP);
    $("restTitle").hidden = !rest.length;
    $("restTitle").textContent = t("restTitle", { n: rest.length });
    $("grid").innerHTML = rest.map((r, j) => {
      const b = r.b, m = matchPct(r), tag = reasonWords(r)[0];
      return `<li class="card"><button class="open" type="button" data-i="${j + TOP}">
          <span class="cover" data-cover="${b.id}">${coverHtml(b)}</span>
          <span class="t" lang="en">${esc(b.t)}</span>
          <span class="a">${esc(b.a)}</span>
          ${m != null ? `<span class="m"><span class="hl">${esc(t("match", { m }))}</span></span>` : ""}
          ${tag ? `<span class="why-tag">${esc(tag)}</span>` : ""}
        </button>${tagButtons(b)}</li>`;
    }).join("");
    picks.forEach((r) => lookCover(r.b));

    const nr = S.read.length;
    $("readNote").hidden = !nr;
    $("readNote").innerHTML = nr ? `${esc(nr === 1 ? t("readNote1") : t("readNote", { n: nr }))} <button class="textbtn" type="button" id="clearRead">${esc(nr === 1 ? t("showAgain1") : t("showAgain"))}</button>` : "";
    if (nr) $("clearRead").onclick = () => { S.read = []; save(); render(); };
    drawShelf(pool);
  }
  $("grid").addEventListener("click", (e) => {
    const o = e.target.closest("[data-i]"); if (o) openBook(CURPICKS[+o.dataset.i]);
  });
  $("picks").addEventListener("click", (e) => {
    const o = e.target.closest("[data-i]"); if (o) return openBook(CURPICKS[+o.dataset.i]);
    const rd = e.target.closest("[data-read]");
    if (rd) { const id = CURPICKS[+rd.dataset.read].b.id; if (!S.read.includes(id)) S.read.push(id); save(); render(); }
  });
  $("more").onclick = () => {
    SHOWN = SHOWN.concat(CURPICKS.map((r) => r.b.id));
    render();
    $("results").focus({ preventScroll: true });
    if ($("results").getBoundingClientRect().top < 0) $("results").scrollIntoView({ block: "start" });
  };
  // On phones the button opens the share sheet (LinkedIn, messages, mail); elsewhere it copies the link.
  const canShare = typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches;
  if (canShare) $("share").dataset.t = "share";
  $("share").onclick = async () => {
    save();
    const btn = $("share");
    if (canShare) { try { await navigator.share({ title: document.title, url: location.href }); } catch (e) { /* closed */ } return; }
    try { await navigator.clipboard.writeText(location.href); btn.textContent = t("copied"); }
    catch (e) { btn.textContent = t("copyFail"); }
    setTimeout(() => (btn.textContent = t("copy")), 2200);
  };

  // ---- whole shelf -----------------------------------------------------------------------------
  function drawShelf(pool) {
    const q = norm($("find").value);
    const all = rank(pool, S.prefs, SEED, S.role).filter((r) => !q || norm([r.b.t, r.b.a].concat((r.b.tg || []).flatMap((k) => [TAGS[k].en, TAGS[k].no])).join(" ")).includes(q));
    const narrowed = pool.length !== BOOKS.length;
    $("allSum").textContent = narrowed ? t("shelfSome", { n: pool.length }) : t("shelfAll", { n: BOOKS.length });
    $("shelf").tBodies[0].innerHTML = all.map((r) => {
      const m = matchPct(r), read = S.read.includes(r.b.id);
      return `<tr class="${read ? "read" : ""}"><td><button type="button" data-id="${r.b.id}" lang="en">${esc(r.b.t)}</button><span>${esc(r.b.a)}${read ? esc(t("readMark")) : ""}</span></td><td>${esc(genreName(r.b.g[0]))}</td><td class="num">${r.b.y}</td><td class="num">${r.b.pg}</td><td class="num">${m == null ? "" : esc(S.lang === "no" ? m + " %" : m + "%")}</td></tr>`;
    }).join("") || `<tr><td colspan="5">${esc(t("noFind"))}</td></tr>`;
  }
  $("find").addEventListener("input", () => drawShelf(filter(BOOKS, filters())));
  $("shelf").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]"); if (!b) return;
    openBook(rank([BYID[b.dataset.id]], S.prefs, SEED, S.role)[0]);
  });

  // ---- book details ------------------------------------------------------------------------------
  let OPEN = null;
  function openBook(r) {
    OPEN = r;
    const b = r.b, m = matchPct(r);
    $("dCover").dataset.cover = b.id;
    $("dCover").innerHTML = coverHtml(b, true, true);
    lookCover(b);
    $("dTitle").textContent = b.t;
    $("dTitle").lang = "en";
    $("dBy").textContent = b.a;
    const year = b.y < 1000 ? t("written", { y: b.y }) : t("published", { y: b.y });
    $("dMeta").innerHTML = [m != null ? `<span class="hl soft">${esc(t("match", { m }))}</span>` : "", S.role && r.role >= ROLE_TAG ? esc(roleWords(S.role)[1]) + "." : "", esc(year), esc(t("pages", { n: b.pg })), esc(b.g.map(genreName).join(", ")) + "."].filter(Boolean).join(" ");
    $("dSum").textContent = b.s;
    $("dTags").innerHTML = tagButtons(b);
    const recs = b.by || [];
    $("dRecWrap").hidden = !recs.length;
    $("dRec").innerHTML = recs.map(([cid, src]) => {
      const c = CUR[cid], s = c.src[src], label = s.url ? s.label : t("ownList");
      return `<li><b>${esc(c.name)}</b><span>${esc(curLine(c))}. ${esc(t("source"))}: ${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener" lang="en">${esc(label)}</a>` : esc(label)}</span></li>`;
    }).join("");
    const why = r.parts.length ? r.parts.slice().sort((a, c) => c.w - a.w).map((p) => {
      const w = axisWords(p.k), want = lower(p.v < 50 ? w.left : w.right);
      const mid = Math.abs(p.p - 50) < 12, where = mid ? t("between") : lower(p.p < 50 ? w.left : w.right);
      if (p.d < 0.2) return ["✓", w.name, mid ? t("betweenOk") : t("asked", { where })];
      return [p.d < 0.4 ? "≈" : "✗", w.name, t("leanedTo", { where, want })];
    }) : [["·", t("noSliders"), t("noSlidersText")]];
    $("dWhy").innerHTML = why.map(([mk, k, txt]) => `<li><span class="mk" aria-hidden="true">${mk}</span><span><b>${esc(k)}:</b> ${esc(txt)}</span></li>`).join("");
    const q = encodeURIComponent(b.t + " " + surname(b.a));
    $("dGood").href = "https://www.goodreads.com/search?q=" + q;
    $("dShop").href = "https://www.ark.no/sok?text=" + q; // Adlibris closed in Norway in 2026
    $("dAmz").href = "https://www.amazon.com/s?k=" + q + "&i=stripbooks";
    $("dRead").textContent = S.read.includes(b.id) ? t("unread") : t("readIt");
    if (!$("dlg").open) $("dlg").showModal();
  }
  $("dClose").onclick = () => $("dlg").close();
  $("dlg").addEventListener("click", (e) => { if (e.target === $("dlg")) $("dlg").close(); });
  $("dRead").onclick = () => {
    const id = OPEN.b.id;
    S.read = S.read.includes(id) ? S.read.filter((x) => x !== id) : S.read.concat(id);
    save(); $("dlg").close(); render();
  };

  // On small screens the shortcut to the books hides once the books are on screen.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((es) => es.forEach((e) => $("jump").classList.toggle("away", e.isIntersecting)), { rootMargin: "0px 0px -30% 0px" }).observe($("results"));
  }

  // ---- small screens: the controls fold away behind one button ----------------------------------------
  function drawFiltersBtn() {
    const n = (S.role ? 1 : S.kind !== "all" ? 1 : 0) + S.genres.length + S.cur.length + (S.tag ? 1 : 0)
      + AXES.filter((ax) => weight(S.prefs[ax.k] ?? 50) > 0).length;
    $("filtersN").textContent = n ? t("filtersOn", { n }) : "";
  }
  function setPanel(open) { $("controls").classList.toggle("open", open); $("filtersBtn").setAttribute("aria-expanded", String(open)); }
  $("filtersBtn").onclick = () => setPanel(!$("controls").classList.contains("open"));
  $("jump").addEventListener("click", (e) => {
    e.preventDefault(); setPanel(false);
    $("results").focus({ preventScroll: true }); $("results").scrollIntoView({ block: "start" });
  });

  // ---- go ------------------------------------------------------------------------------------------
  function drawControls() { drawRoles(); drawKind(); drawGenres(); drawCurators(); drawSliders(); drawFiltersBtn(); }
  function changed() { SHOWN = []; drawControls(); save(); render(); }
  window.addEventListener("hashchange", () => { if (fromHash()) { SHOWN = []; drawText(); drawControls(); render(); } });
  drawText(); drawControls(); render();
})();
