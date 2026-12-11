// Next Read matching model. Pure functions, shared by the page and test/run.js.

var AXES = [{ k: "W" }, { k: "D" }, { k: "S" }, { k: "U" }, { k: "G" }, { k: "E" }]; // W mood, D effort, S story or ideas, U payoff, G length, E era

function interp(x, pts) {
  if (x <= pts[0][0]) return pts[0][1];
  for (var i = 1; i < pts.length; i++) if (x <= pts[i][0]) return pts[i - 1][1] + ((x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])) * (pts[i][1] - pts[i - 1][1]);
  return pts[pts.length - 1][1];
}
function era(y) { return interp(y, [[1900, 0], [1950, 15], [1980, 35], [2000, 55], [2012, 75], [2020, 90], [2026, 100]]); }
function len(pg) { return interp(pg, [[120, 0], [200, 15], [300, 40], [450, 70], [600, 88], [900, 100]]); }
function pos(b, k) { return k === "E" ? era(b.y) : k === "G" ? len(b.pg) : b[k]; }

// How much a slider matters: nothing within 6 points of the middle, fully at either end.
function weight(v) { return Math.max(0, Math.abs(v - 50) - 6) / 44; }
function active(prefs) { return AXES.some(function (ax) { return weight(prefs[ax.k] == null ? 50 : prefs[ax.k]) > 0; }); }

// fit: 0..1, or null when no slider is set.
function match(b, prefs) {
  var sw = 0, sd = 0, parts = [];
  AXES.forEach(function (ax) {
    var v = prefs[ax.k] == null ? 50 : prefs[ax.k], w = weight(v);
    if (!w) return;
    var p = pos(b, ax.k), d = Math.abs(v - p) / 100;
    sw += w; sd += w * d;
    parts.push({ k: ax.k, w: w, d: d, p: p, v: v });
  });
  return { fit: sw ? 1 - sd / sw : null, parts: parts };
}

// Hard filters: kind ("all", "f" or "n"), genres (any of), curators (any of).
function filter(books, f) {
  return books.filter(function (b) {
    if (f.kind && f.kind !== "all" && b.k !== f.kind) return false;
    if (f.genres && f.genres.length && !b.g.some(function (g) { return f.genres.indexOf(g) >= 0; })) return false;
    if (f.cur && f.cur.length && !(b.by || []).some(function (x) { return f.cur.indexOf(x[0]) >= 0; })) return false;
    return true;
  });
}

// A small, stable nudge per book and seed, so ties don't always fall the same way.
function jitter(seed, id) {
  var h = 2166136261, s = seed + "|" + id;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
}

// Ranked list: fit, a nudge for essential books, and a smaller nudge from the seed.
function rank(books, prefs, seed) {
  return books.map(function (b) {
    var m = match(b, prefs), fit = m.fit == null ? 0.5 : m.fit;
    return { b: b, fit: m.fit, parts: m.parts, score: fit + 0.03 * b.r + 0.02 * jitter(seed || "", b.id) };
  }).sort(function (x, y) { return y.score - x.score || x.b.t.localeCompare(y.b.t); });
}

function authorKey(b) { return String(b.a).replace(/\(.*?\)/g, "").split(/,| and /)[0].trim().toLowerCase(); }

// Picks n books from a ranked list. Skips books already read or already shown and allows one book per
// author. With opts.spread, it first tries to keep to two books per main genre among the closest
// matches; with opts.mixKinds, it also keeps to three novels or three nonfiction books.
var SPREAD_WINDOW = 24;
function pick(ranked, opts) {
  var n = opts.n || 5, skip = {}, out = [], authors = {}, genres = {}, kinds = {};
  (opts.read || []).concat(opts.shown || []).forEach(function (id) { skip[id] = 1; });
  var open = ranked.filter(function (r) { return !skip[r.b.id]; });
  function ok(r, strict) {
    var b = r.b;
    if (out.indexOf(r) >= 0 || authors[authorKey(b)]) return false;
    if (!strict) return true;
    if (opts.spread && (genres[b.g[0]] || 0) >= 2) return false;
    if (opts.mixKinds && (kinds[b.k] || 0) >= 3) return false;
    return true;
  }
  function take(r) { out.push(r); authors[authorKey(r.b)] = 1; genres[r.b.g[0]] = (genres[r.b.g[0]] || 0) + 1; kinds[r.b.k] = (kinds[r.b.k] || 0) + 1; }
  var i;
  if (opts.spread || opts.mixKinds) for (i = 0; i < Math.min(open.length, SPREAD_WINDOW) && out.length < n; i++) if (ok(open[i], true)) take(open[i]);
  for (i = 0; i < open.length && out.length < n; i++) if (ok(open[i], false)) take(open[i]);
  return out;
}

// Up to two short reasons, from the sliders that matter most and that the book sits on the same side of.
// Each is { k: axis, side: "L" or "R" }; the page turns them into words.
function reasons(r) {
  return r.parts.filter(function (p) { return Math.abs(p.p - 50) >= 12 && (p.p - 50) * (p.v - 50) > 0 && p.d < 0.35; })
    .sort(function (a, b) { return b.w * (1 - b.d) - a.w * (1 - a.d); })
    .slice(0, 2)
    .map(function (p) { return { k: p.k, side: p.v < 50 ? "L" : "R" }; });
}

if (typeof module !== "undefined") module.exports = { AXES: AXES, era: era, len: len, pos: pos, weight: weight, active: active, match: match, filter: filter, jitter: jitter, rank: rank, pick: pick, reasons: reasons, authorKey: authorKey };
