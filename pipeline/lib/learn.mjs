// Learned adjustments: corrections fit on every call and Hard Rock line already graded, applied to the next ones.
// They are refit on every page build from finished games only, so they never see the games they adjust.
//
// 1. Confident calls: for each stat and side (OVER/UNDER), a slope k on the shown confidence: p' = 0.5 + k (p - 0.5).
//    k < 1 means that kind of call has been claiming too much, k > 1 too little. Each stat/side's k is pulled toward
//    the all-calls k in proportion to how few graded calls it has (CALL_PRIOR), so a handful of results can't swing it.
// 2. Hard Rock lines: how much to trust the model against the book. p' = book + w (model - book), w fit on graded
//    lines and pulled toward 0.5 when there are few (LINE_PRIOR). w near 0 means the book has been the better
//    guide, so a gap needs to be much bigger before it is worth betting.
export const CALL_PRIOR = 80, LINE_PRIOR = 150, K_MIN = 0.3, K_MAX = 1.3;

const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// least-squares slope through (0.5, 0.5): minimises the Brier score of 0.5 + k d
const slope = rows => { let num = 0, den = 0; for (const r of rows) { const d = r.p - 0.5; num += d * (r.y - 0.5); den += d * d; } return den > 0 ? num / den : 1; };

/** calls: [{stat, over, p, y}] where p is the confidence shown and y is 1 for a hit. */
export const pickRows = calls => calls.filter(c => c.hit != null).map(c => ({ stat: c.k, over: !!c.over, p: c.conf, y: c.hit ? 1 : 0 }));
/** lines: graded valueLines rows, on the side the model took. */
export const lineRows = lines => lines.filter(x => x.hit != null).map(x => ({ stat: x.stat, over: !!x.over, model: x.model, book: x.book, y: x.hit ? 1 : 0 }));

export function fitLearned({ calls = [], lines = [] }) {
  const kAll = calls.length ? clip(slope(calls), K_MIN, K_MAX) : 1;
  const groups = {};
  for (const c of calls) (groups[`${c.stat}:${c.over ? 'over' : 'under'}`] ??= []).push(c);
  const k = {};
  for (const [key, rows] of Object.entries(groups)) {
    const raw = clip(slope(rows), K_MIN, K_MAX);
    k[key] = { k: (rows.length * raw + CALL_PRIOR * kAll) / (rows.length + CALL_PRIOR), n: rows.length, hit: rows.reduce((a, r) => a + r.y, 0) / rows.length, claimed: rows.reduce((a, r) => a + r.p, 0) / rows.length };
  }
  let num = 0, den = 0;
  for (const l of lines) { const d = l.model - l.book; num += d * (l.y - l.book); den += d * d; }
  const wRaw = den > 0 ? clip(num / den, 0, 1) : 0.5;
  const w = (lines.length * wRaw + LINE_PRIOR * 0.5) / (lines.length + LINE_PRIOR);
  // Per stat and side (e.g. receptions:under): how much the model has earned on that kind of line, pulled toward the
  // overall w in proportion to how few graded lines it has (LINE_PRIOR), so the board leans to what has worked.
  const lg = {};
  for (const l of lines) (lg[`${l.stat}:${l.over ? 'over' : 'under'}`] ??= []).push(l);
  const byStatSide = {};
  for (const [key, rows] of Object.entries(lg)) {
    let n2 = 0, d2 = 0;
    for (const l of rows) { const d = l.model - l.book; n2 += d * (l.y - l.book); d2 += d * d; }
    const raw = d2 > 0 ? clip(n2 / d2, 0, 1) : w;
    byStatSide[key] = { w: (rows.length * raw + LINE_PRIOR * w) / (rows.length + LINE_PRIOR), raw, n: rows.length, hit: rows.reduce((a, r) => a + r.y, 0) / rows.length };
  }
  return { calls: { kAll, n: calls.length, byStatSide: k }, lines: { w, wRaw, n: lines.length, byStatSide } };
}

/** Adjusted probability for a call ({kind:'call', stat, over, p}) or a line ({kind:'line', model p, book}). */
export function applyLearned(learned, x) {
  if (!learned) return x.p;
  if (x.kind === 'call') {
    const g = learned.calls.byStatSide[`${x.stat}:${x.over ? 'over' : 'under'}`];
    const k = g ? g.k : learned.calls.kAll;
    return clip(0.5 + k * (x.p - 0.5), 0.01, 0.99);
  }
  return clip(x.book + learned.lines.w * (x.p - x.book), 0.01, 0.99);
}
