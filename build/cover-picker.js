// Cover picker for Next Read. Paste into the browser console on a page of the site (it uses BOOKS and COVERS),
// or pass a list of ids: CoverPicker.run(["book-id", ...]). Progress is in CoverPicker.state; results in
// CoverPicker.state.res, one entry per book: { p: chosen Open Library cover id, or an image URL, or "" for the
// plain jacket; s: score; f: flags; a: alternatives }.
//
// How it chooses, without anyone picking by hand:
// 1. Finds the book's work on Open Library and collects covers from the work and its editions. Audio editions
//    and editions in other languages are skipped.
// 2. Measures every candidate image: shape (square covers are usually audiobooks), contrast and detail (blank or
//    near-blank covers), colour (pale, grey scans of title pages), size, and how much it looks like the book's
//    other covers (a cover unlike all the others is often for a different book).
// 3. Reads the text on the best few with OCR. A cover that shows the title or author gains; a cover full of words
//    that are neither loses, and so does one that says it is an audiobook.
// 4. Keeps the best one if it scores well enough. Otherwise the page shows its own plain jacket.
(function () {
  "use strict";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const shortTitle = (t) => norm(String(t).replace(/[:(].*$/, "")).replace(/^(the|a|an) /, "");
  const surname = (a) => { const f = String(a).replace(/\(.*?\)/g, "").split(/,| and /)[0].trim().split(/\s+/).filter((w) => !/^(jr|sr)\.?$/i.test(w)); return f[f.length - 1]; };
  const STOP = new Set(["the", "a", "an", "of", "and", "to", "in", "on", "for", "how", "why", "what", "is", "it", "with", "from", "your", "our", "you"]);
  const OTHER_LANGS = { "den-profesjonelle-samtalen": ["nor", "nob"], "geiger": ["swe"] };
  const OL = "https://covers.openlibrary.org/b/id/";

  const state = { done: 0, total: 0, res: {}, errors: [], startedAt: 0, finishedAt: 0, phase: "idle" };

  // Open Library asks for gentle use: one API call at a time, a little apart.
  let apiChain = Promise.resolve();
  function api(url) {
    const p = apiChain.then(async () => {
      for (let k = 0; k < 3; k++) {
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
          if (r.status === 429 || r.status >= 500) { await sleep(4000 * (k + 1)); continue; }
          return await r.json();
        } catch (e) { await sleep(2000); }
      }
      return null;
    });
    apiChain = p.then(() => sleep(650));
    return p;
  }

  function loadImage(url, cors) {
    return new Promise((res) => {
      const i = new Image();
      if (cors) i.crossOrigin = "anonymous";
      const to = setTimeout(() => res(null), 20000);
      i.onload = () => { clearTimeout(to); res(i); };
      i.onerror = () => { clearTimeout(to); res(null); };
      i.src = url;
    });
  }

  const cv = document.createElement("canvas"), cx = cv.getContext("2d", { willReadFrequently: true });
  function measure(img) {
    const W = 96, H = Math.max(1, Math.round((96 * img.naturalHeight) / img.naturalWidth));
    cv.width = W; cv.height = H; cx.drawImage(img, 0, 0, W, H);
    let d; try { d = cx.getImageData(0, 0, W, H).data; } catch (e) { return null; }
    const n = W * H, L = new Float32Array(n);
    let sL = 0, sL2 = 0, sS = 0, sRG = 0, sRG2 = 0, sYB = 0, sYB2 = 0, bL = 0, bL2 = 0, bn = 0;
    for (let p = 0; p < n; p++) {
      const r = d[p * 4], g = d[p * 4 + 1], b = d[p * 4 + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      L[p] = l; sL += l; sL2 += l * l; sS += mx ? (mx - mn) / mx : 0;
      const rg = r - g, yb = 0.5 * (r + g) - b; sRG += rg; sRG2 += rg * rg; sYB += yb; sYB2 += yb * yb;
      const x = p % W, y = (p / W) | 0;
      if (x < 3 || y < 3 || x >= W - 3 || y >= H - 3) { bL += l; bL2 += l * l; bn++; }
    }
    const mean = sL / n, std = Math.sqrt(Math.max(0, sL2 / n - mean * mean));
    const mRG = sRG / n, mYB = sYB / n;
    const colorful = Math.sqrt(Math.max(0, sRG2 / n - mRG * mRG) + Math.max(0, sYB2 / n - mYB * mYB)) + 0.3 * Math.sqrt(mRG * mRG + mYB * mYB);
    let edges = 0;
    for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) { const p = y * W + x; if (Math.abs(L[p] - L[p - 1]) + Math.abs(L[p] - L[p - W]) > 40) edges++; }
    const bMean = bL / bn, bStd = Math.sqrt(Math.max(0, bL2 / bn - bMean * bMean));
    // 6 x 9 colour layout, for comparing a cover with the book's other covers
    const vec = [];
    for (let gy = 0; gy < 9; gy++) for (let gx = 0; gx < 6; gx++) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let y = Math.floor((gy * H) / 9); y < Math.floor(((gy + 1) * H) / 9); y++) for (let x = gx * 16; x < (gx + 1) * 16; x++) { const p = (y * W + x) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; c++; }
      vec.push(r / (c || 1), g / (c || 1), b / (c || 1));
    }
    return { mean, std, sat: sS / n, colorful, edges: edges / n, bMean, bStd, vec };
  }
  function sim(a, b) {
    const ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
    return da && db ? num / Math.sqrt(da * db) : 0;
  }

  let ocrWorkers = [], ocrNext = 0;
  async function ocrInit(n) {
    if (ocrWorkers.length) return;
    if (typeof Tesseract === "undefined") {
      await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    }
    for (let i = 0; i < n; i++) ocrWorkers.push({ w: await Tesseract.createWorker("eng"), busy: Promise.resolve() });
  }
  function ocr(img) {
    const slot = ocrWorkers[ocrNext++ % ocrWorkers.length];
    const job = slot.busy.then(async () => {
      const c = document.createElement("canvas"), k = Math.min(2.2, 700 / img.naturalWidth);
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      try { const r = await slot.w.recognize(c); return norm(r.data.text); } catch (e) { return ""; }
    });
    slot.busy = job.catch(() => {});
    return job;
  }

  function heuristic(c) {
    let s = 0; const f = [];
    const asp = c.h / c.w;
    if (asp < 1.18) { s -= 3; f.push("square"); } else if (asp > 1.85) { s -= 1.5; f.push("tall"); } else if (asp >= 1.38 && asp <= 1.62) s += 0.7;
    if (c.w < 180) { s -= 1.5; f.push("small"); } else if (c.w >= 300) s += 0.4;
    const m = c.m;
    if (m) {
      if (m.std < 22 || m.edges < 0.015) { s -= 3.5; f.push("blank"); }
      if (m.sat < 0.12 && m.mean > 170 && m.edges < 0.09) { s -= 2.5; f.push("scan"); }
      if (m.bStd < 10 && m.bMean > 200 && m.mean > 150 && m.sat < 0.2) { s -= 0.8; f.push("border"); }
      if (m.colorful > 30) s += 0.5;
      if (m.edges > 0.05) s += 0.3;
    }
    if (c.eng) s += 0.4;
    if (c.year >= 2000) s += 0.4;
    if (c.year >= 2010) s += 0.3;
    if (c.isbn) s += 0.2;
    return { s, f };
  }

  async function pickOne(b) {
    const out = { p: "", s: -99, f: [], a: [] };
    const st = shortTitle(b.t), sn = norm(surname(b.a));
    const q = new URLSearchParams({ title: b.t.replace(/[:(].*$/, ""), author: surname(b.a), fields: "key,title,author_name,cover_i,edition_count", limit: "10" });
    let j = await api("https://openlibrary.org/search.json?" + q);
    let docs = (j && j.docs) || [];
    const tOK = (t) => { const x = shortTitle(t); return x === st || x.startsWith(st + " ") || st.startsWith(x + " "); };
    let works = docs.filter((d) => tOK(d.title) && (d.author_name || []).some((a) => norm(a).includes(sn)));
    if (!works.length) works = docs.filter((d) => tOK(d.title));
    works.sort((x, y) => (y.edition_count || 0) - (x.edition_count || 0));
    works = works.slice(0, 2);
    const cands = new Map();
    const add = (id, meta) => { if (id > 0 && !cands.has(id)) cands.set(id, { id, url: OL + id + "-L.jpg", ...meta }); };
    const allow = OTHER_LANGS[b.id] || [];
    for (const w of works) {
      if (w.cover_i) add(w.cover_i, { src: "work", eng: false, year: 0 }); // can come from any edition, in any language
      const ed = await api("https://openlibrary.org" + w.key + "/editions.json?limit=60");
      const entries = ((ed && ed.entries) || []).map((e) => {
        const langs = (e.languages || []).map((l) => l.key.split("/").pop());
        const year = +((String(e.publish_date || "").match(/(19|20)\d\d/) || [0])[0]);
        return { e, langs, year, eng: langs.includes("eng"), audio: /audio|cd|mp3|cassette|audible|sound/i.test(e.physical_format || ""), isbn: (e.isbn_10 || [])[0] || null };
      }).filter((x) => (x.e.covers || []).some((c) => c > 0) && !x.audio
        && !/\((chinese|japanese|korean|spanish|german|french|italian|russian|portuguese|polish|dutch|turkish|arabic|hebrew|vietnamese|thai)\b[^)]*\)/i.test(x.e.title || "")
        // English editions, editions in the book's own language, or editions without a language whose title
        // matches (Open Library often leaves out the language, and a Spanish "Antifrágil" must not slip through).
        && (x.langs.includes("eng") || x.langs.some((l) => allow.includes(l)) || (!x.langs.length && tOK(x.e.title || ""))))
        .sort((x, y) => (y.eng - x.eng) || (y.year - x.year));
      for (const x of entries.slice(0, 10)) add(x.e.covers.find((c) => c > 0), { src: "edition", eng: x.eng, year: x.year, isbn: x.isbn, fmt: x.e.physical_format || "" });
      if (cands.size >= 10) break;
    }
    if (!cands.size) { out.f.push("no-candidates"); return out; }
    const list = [...cands.values()].slice(0, 10);
    await Promise.all(list.map(async (c) => {
      const img = await loadImage(c.url, true);
      if (!img || img.naturalWidth < 40) { c.bad = true; return; }
      c.img = img; c.w = img.naturalWidth; c.h = img.naturalHeight; c.m = measure(img);
    }));
    const ok = list.filter((c) => !c.bad);
    if (!ok.length) { out.f.push("no-images"); return out; }
    for (const c of ok) {
      const h = heuristic(c); c.s = h.s; c.f = h.f;
      const sims = ok.filter((o) => o !== c && o.m && c.m).map((o) => sim(c.m.vec, o.m.vec)).sort((x, y) => y - x);
      if (sims.length) { const top = sims.slice(0, 2).reduce((a, x) => a + x, 0) / Math.min(2, sims.length); c.cons = top; c.s += Math.max(-0.5, Math.min(1, top)); }
    }
    ok.sort((x, y) => y.s - x.s);
    // Read the text on the three best.
    const words = st.split(" ").filter((w) => w.length > 2 && !STOP.has(w));
    await Promise.all(ok.slice(0, 3).map(async (c) => {
      const txt = await ocr(c.img); c.ocr = txt.slice(0, 160);
      const toks = txt.split(" ").filter((w) => w.length > 2);
      const hit = words.length ? words.filter((w) => txt.includes(w)).length / words.length : 0;
      const auth = sn.length > 2 && txt.includes(sn);
      if (hit >= 0.5) c.s += 2; else if (hit > 0) c.s += 1;
      if (auth) c.s += 1;
      if (!hit && !auth && toks.length >= 6) { c.s -= 3; c.f.push("wrong-text"); }
      if (/audio|unabridged|read by|narrated|audiobook/.test(txt)) { c.s -= 2.5; c.f.push("audio-text"); }
      c.read = Math.round(hit * 100) + (auth ? "+a" : "");
    }));
    ok.sort((x, y) => y.s - x.s);
    const best = ok[0];
    out.s = Math.round(best.s * 10) / 10;
    out.f = best.f.slice();
    out.p = best.s >= 0.5 ? best.id : "";
    if (!out.p) out.f.push("jacket");
    out.r = best.read || "";
    out.a = ok.slice(0, 5).map((c) => [c.id, Math.round(c.s * 10) / 10, c.f.join("/"), c.read || ""]);
    return out;
  }

  async function run(ids, opts) {
    opts = opts || {};
    const books = (ids ? ids.map((id) => BOOKS.find((b) => b.id === id)) : BOOKS).filter(Boolean);
    state.total = books.length; state.done = 0; state.startedAt = Date.now(); state.phase = "ocr-init";
    await ocrInit(opts.ocrWorkers || 3);
    state.phase = "running";
    let i = 0;
    async function lane() {
      while (i < books.length) {
        const b = books[i++];
        try { state.res[b.id] = await pickOne(b); } catch (e) { state.errors.push([b.id, String(e)]); state.res[b.id] = { p: "", s: -99, f: ["error"], a: [] }; }
        state.done++;
      }
    }
    await Promise.all(Array.from({ length: opts.lanes || 4 }, lane));
    state.phase = "done"; state.finishedAt = Date.now();
    return state;
  }

  window.CoverPicker = { run, state, pickOne };
})();
