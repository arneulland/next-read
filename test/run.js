// Checks the catalog and the matching model. Run: node test/run.js
const assert = require("assert");
const { GENRES, CURATORS, TAGS, BOOKS } = require("../books.js");
const M = require("../model.js");
const { TEXT } = require("../i18n.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("every book is complete", () => {
  const ids = new Set();
  for (const b of BOOKS) {
    assert(b.id && !ids.has(b.id), "unique id " + b.id); ids.add(b.id);
    assert(b.t && b.a && b.s && b.y && b.pg > 50, "fields " + b.t);
    assert(["f", "n"].includes(b.k) && b.g.length && b.g.every((g) => GENRES[g] && GENRES[g].k === b.k), "genres " + b.t);
    for (const k of "WDSU") assert(b[k] >= 0 && b[k] <= 100, k + " " + b.t);
    assert(!/torghatten|kelly sizer|\bmembers\b/i.test(b.s), "no site-specific words: " + b.t);
  }
});

t("every recommendation points to a known curator and source", () => {
  const cur = Object.fromEntries(CURATORS.map((c) => [c.id, c]));
  for (const b of BOOKS) for (const [cid, src] of b.by || []) {
    assert(cur[cid] && cur[cid].src[src], b.t + " -> " + cid + "/" + src);
  }
  for (const c of CURATORS) for (const s of Object.values(c.src)) assert(s.url === null || /^https:\/\//.test(s.url), c.name);
});

t("sliders in the middle mean no preference", () => {
  assert.strictEqual(M.weight(50), 0);
  assert.strictEqual(M.weight(56), 0);
  assert.strictEqual(M.weight(100), 1);
  assert.strictEqual(M.match(BOOKS[0], {}).fit, null);
  assert.strictEqual(M.active({ W: 52 }), false);
  assert.strictEqual(M.active({ W: 10 }), true);
});

t("a light, easy novel request returns light, easy novels", () => {
  const pool = M.filter(BOOKS, { kind: "f" });
  const five = M.pick(M.rank(pool, { W: 0, D: 0 }, "x"), { n: 5, spread: true });
  assert.strictEqual(five.length, 5);
  for (const r of five) { assert.strictEqual(r.b.k, "f"); assert(r.b.W <= 40 && r.b.D <= 35, r.b.t); }
});

t("picks never repeat an author and skip books marked read", () => {
  const ranked = M.rank(BOOKS, { U: 100 }, "x");
  const first = M.pick(ranked, { n: 5, spread: true });
  const authors = first.map((r) => M.authorKey(r.b));
  assert.strictEqual(new Set(authors).size, 5);
  const again = M.pick(ranked, { n: 5, spread: true, read: [first[0].b.id] });
  assert(!again.some((r) => r.b.id === first[0].b.id));
});

t("show five more never repeats the first five", () => {
  const ranked = M.rank(BOOKS, {}, "x");
  const a = M.pick(ranked, { n: 5, spread: true, mixKinds: true });
  const b = M.pick(ranked, { n: 5, spread: true, mixKinds: true, shown: a.map((r) => r.b.id) });
  assert.strictEqual(b.length, 5);
  assert(!b.some((r) => a.includes(r)));
});

t("a blank slate mixes novels and nonfiction", () => {
  const five = M.pick(M.rank(BOOKS, {}, "2026-12-09"), { n: 5, spread: true, mixKinds: true });
  const f = five.filter((r) => r.b.k === "f").length;
  assert(f >= 2 && f <= 3, "novels: " + f);
});

t("curator and topic filters", () => {
  const tangen = M.filter(BOOKS, { cur: ["tangen"] });
  assert.strictEqual(tangen.length, CURATORS.find((c) => c.id === "tangen").n);
  const novelsByTangen = M.filter(BOOKS, { kind: "f", cur: ["tangen"] });
  assert(novelsByTangen.length >= 2 && novelsByTangen.every((b) => b.k === "f"));
  const scifi = M.filter(BOOKS, { genres: ["scifi"] });
  assert(scifi.length > 10 && scifi.every((b) => b.g.includes("scifi")));
});

t("era and length scales", () => {
  assert.strictEqual(M.era(1800), 0);
  assert.strictEqual(M.era(2030), 100);
  assert(M.len(110) === 0 && M.len(1200) === 100 && M.len(300) === 40);
});

t("every interface text exists in English and Norwegian", () => {
  const keys = (o) => Object.keys(o).sort().join(",");
  assert.strictEqual(keys(TEXT.en), keys(TEXT.no));
  for (const lang of ["en", "no"]) {
    for (const [k, v] of Object.entries(TEXT[lang])) if (k !== "axes" && k !== "roles") assert(typeof v === "string" && v.trim(), lang + "." + k);
    for (const ax of M.AXES) assert(TEXT[lang].axes[ax.k] && TEXT[lang].axes[ax.k].length === 5 && TEXT[lang].axes[ax.k].every(Boolean), lang + " axis " + ax.k);
    const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    for (const k of Object.keys(TEXT.en)) if (k !== "axes" && k !== "roles") assert.strictEqual(vars(TEXT.en[k]), vars(TEXT.no[k]), "placeholders in " + k);
  }
  for (const g of Object.values(GENRES)) assert(g.name && g.name_no, "genre names");
  for (const role of Object.keys(M.ROLES)) for (const lang of ["en", "no"]) assert(TEXT[lang].roles[role] && TEXT[lang].roles[role].length === 3, lang + " role " + role);
  for (const c of CURATORS) assert(c.line && c.line_no, "curator lines " + c.name);
});

t("reasons name an axis and a side", () => {
  const r = M.rank(BOOKS, { W: 0, U: 100 }, "x")[0];
  for (const x of M.reasons(r)) assert(M.AXES.some((a) => a.k === x.k) && ["L", "R"].includes(x.side));
});

t("a consultant gets consulting, improvement and change books first", () => {
  const pool = M.filter(BOOKS, { kind: "all" });
  const five = M.pick(M.rank(pool, {}, "x", "consult"), { n: 5, spread: true });
  for (const r of five) assert(r.role >= 0.85, r.b.t + " " + r.role);
  const lean = M.pick(M.rank(M.filter(BOOKS, { genres: ["improve"] }), {}, "x", "consult"), { n: 5 });
  assert(lean.some((r) => r.b.t === "The Toyota Way"), "The Toyota Way in the improvement five");
  assert.strictEqual(M.roleFit(BOOKS.find((b) => b.k === "f"), "consult"), 0);
});

t("a page of 25 books keeps the spread rules", () => {
  const page = M.pick(M.rank(BOOKS, {}, "x"), { n: 25, spread: true, mixKinds: true });
  assert.strictEqual(page.length, 25);
  assert.strictEqual(new Set(page.map((r) => M.authorKey(r.b))).size, 25);
  const perGenre = {}; page.forEach((r) => (perGenre[r.b.g[0]] = (perGenre[r.b.g[0]] || 0) + 1));
  assert(Math.max(...Object.values(perGenre)) <= 10, JSON.stringify(perGenre));
  const novels = page.filter((r) => r.b.k === "f").length;
  assert(novels >= 10 && novels <= 15, "novels " + novels);
  const next = M.pick(M.rank(BOOKS, {}, "x"), { n: 25, spread: true, mixKinds: true, shown: page.map((r) => r.b.id) });
  assert(next.length === 25 && !next.some((r) => page.includes(r)));
});

t("a small shelf shows every book on it, even two by one author", () => {
  const pool = M.filter(BOOKS, { cur: ["bezos"] }); // ten books, two of them by Jim Collins
  assert(pool.length < 25);
  assert.strictEqual(M.pick(M.rank(pool, {}, "x"), { n: 25, spread: true }).length, pool.length);
});

t("every book has three hashtags, and a hashtag finds its books", () => {
  for (const b of BOOKS) assert(b.tg.length === 3 && new Set(b.tg).size === 3 && b.tg.every((k) => TAGS[k] && TAGS[k].en && TAGS[k].no && !/\s/.test(TAGS[k].no)), b.t);
  const lean = M.filter(BOOKS, { tag: "lean" });
  assert(lean.some((b) => b.t === "The Toyota Way") && lean.every((b) => b.tg.includes("lean")));
});

console.log(`\n${n} checks passed, ${BOOKS.length} books`);
