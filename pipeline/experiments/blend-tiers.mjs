// Week 13 prep (Dec 1): with the line chance blended toward Hard Rock's (learn.mjs), where should the Bet / Lean
// cut-offs sit if the board keeps 3 picks per game? Leave-one-game-out: each game's lines are scored with a blend
// weight fit on the other games only.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, CACHE } from '../lib/config.mjs';
import { loadPlayers, buildCalib, calibRows, valueLines, payout, MAX_EDGE } from '../lib/picks.mjs';
import { fitLearned, lineRows } from '../lib/learn.mjs';
const meta = JSON.parse(fs.readFileSync(path.join(OUT, 'meta.json'), 'utf8'));
const games = JSON.parse(fs.readFileSync(path.join(OUT, 'games.json'), 'utf8')).filter(g => g.done && fs.existsSync(path.join(CACHE, 'props', `${g.game_id}.json`)));
const calib = buildCalib(calibRows(loadPlayers(path.join(OUT, 'players')), meta.test_from));
const per = {};
for (const g of games) {
  const sheet = JSON.parse(fs.readFileSync(path.join(OUT, 'games', `${g.game_id}.json`), 'utf8'));
  per[g.game_id] = valueLines(JSON.parse(fs.readFileSync(path.join(CACHE, 'props', `${g.game_id}.json`), 'utf8')), sheet, calib).filter(x => x.hit != null);
}
const ev = (p, price) => p * payout(price) - (1 - p);
const rows = [];
for (const id of Object.keys(per)) {
  const others = Object.entries(per).filter(([k]) => k !== id).flatMap(([, v]) => v);
  const { w } = fitLearned({ lines: lineRows(others) }).lines;
  for (const x of per[id]) {
    // blended chance on BOTH sides, then take the side with the better blended EV
    const po = x.over ? x.model : 1 - x.model, bo = x.over ? x.book : 1 - x.book;
    const pb = bo + w * (po - bo);
    const side = [{ over: true, p: pb }, { over: false, p: 1 - pb }];
    // price for each side is only stored for the model's side; recover the other from the book chance
    for (const s of side) s.price = s.over === x.over ? x.price : null;
    const s = side.find(z => z.over === x.over);
    rows.push({ id, x, w, pb: s.p, ev: ev(s.p, x.price), rawEdge: x.edge, y: x.hit ? 1 : 0, pl: x.hit ? payout(x.price) : -1 });
  }
}
const summ = (lab, r) => console.log(lab.padEnd(44), `n=${r.length}`.padEnd(7), `hit ${(100 * r.reduce((a, z) => a + z.y, 0) / (r.length || 1)).toFixed(0)}%`.padEnd(9), `units ${r.reduce((a, z) => a + z.pl, 0).toFixed(2)}`, `avg claimed ${(100 * r.reduce((a, z) => a + z.pb, 0) / (r.length || 1)).toFixed(0)}%`);
console.log('games', Object.keys(per).length, 'graded lines', rows.length, 'blend w ~', rows[0]?.w.toFixed(2));
const byGame = id => rows.filter(r => r.id === id && r.rawEdge <= MAX_EDGE).sort((a, b) => b.ev - a.ev);
const top3 = Object.keys(per).flatMap(id => byGame(id).slice(0, 3));
summ('top 3/game by blended EV (gap<=12)', top3);
for (const [lo, hi] of [[0.06, 9], [0.03, 0.06], [0, 0.03], [-9, 0]]) summ(`  of those, blended EV ${lo}..${hi}`, top3.filter(r => r.ev >= lo && r.ev < hi));
const top1 = Object.keys(per).flatMap(id => byGame(id).slice(0, 1));
summ('best 1/game', top1);
const wk = rows.filter(r => r.rawEdge <= MAX_EDGE).sort((a, b) => b.ev - a.ev);
for (const n of [10, 20, 30]) summ(`best ${n} across all games`, wk.slice(0, n));
const checks = Object.keys(per).flatMap(id => rows.filter(r => r.id === id && r.rawEdge > MAX_EDGE).sort((a, b) => b.ev - a.ev).slice(0, 2));
summ('checks: top 2/game (gap>12)', checks);
summ('all graded lines', rows);

console.log('\n-- what to rank the 3 per game by (gap<=12 unless noted, blended EV > 0) --');
const gapPct = r => Math.abs(r.x.proj - r.x.line) / Math.max(r.x.line, 1);
const keys = {
  'blended EV': r => r.ev, 'blended chance': r => r.pb, 'raw edge': r => r.rawEdge, 'projection gap %': r => gapPct(r),
  'chance, minus prices only': r => (r.x.price < 0 ? r.pb : -1), 'gap %, count stats': r => (['receptions', 'carries', 'attempts', 'completions'].includes(r.x.stat) ? gapPct(r) : -1),
};
for (const [lab, key] of Object.entries(keys)) {
  const pick = Object.keys(per).flatMap(id => rows.filter(r => r.id === id && r.rawEdge <= MAX_EDGE && r.ev > 0 && key(r) > -1).sort((a, b) => key(b) - key(a)).slice(0, 3));
  summ(lab, pick);
  const pickAny = Object.keys(per).flatMap(id => rows.filter(r => r.id === id && r.ev > 0 && key(r) > -1).sort((a, b) => key(b) - key(a)).slice(0, 3));
  summ('  same, any gap', pickAny);
}
console.log('\n-- all lines by side/price/stat (model side) --');
for (const [lab, f] of [['plus price', r => r.x.price > 0], ['minus price', r => r.x.price < 0], ['over', r => r.x.over], ['under', r => !r.x.over], ['yards', r => /yards/.test(r.x.stat)], ['counts', r => !/yards/.test(r.x.stat)], ['gap>=12%', r => gapPct(r) >= 0.12], ['gap<12%', r => gapPct(r) < 0.12]]) summ(lab, rows.filter(f));

console.log('\n-- 3 per game ranked by blended chance, blended EV > 0, with filters --');
const variants = {
  'any': r => true, 'minus price': r => r.x.price < 0, 'price <= +110': r => r.x.price <= 110,
  'gap >= 12%': r => gapPct(r) >= 0.12, 'minus + gap >= 12%': r => r.x.price < 0 && gapPct(r) >= 0.12,
  'minus + yards need gap>=12%': r => r.x.price < 0 && (!/yards/.test(r.x.stat) || gapPct(r) >= 0.12),
};
const chosen = {};
for (const [lab, f] of Object.entries(variants)) {
  const pick = Object.keys(per).flatMap(id => rows.filter(r => r.id === id && r.ev > 0 && f(r)).sort((a, b) => b.pb - a.pb).slice(0, 3).map((r, i) => ({ ...r, rank: i })));
  chosen[lab] = pick; summ(lab, pick);
  for (const i of [0, 1, 2]) summ(`    pick #${i + 1} in game`, pick.filter(r => r.rank === i));
}
const best = chosen['minus + yards need gap>=12%'];
console.log('\n-- tiers within that set: blended chance cut-offs --');
for (const [lo, hi] of [[0.62, 1], [0.58, 0.62], [0.55, 0.58], [0, 0.55]]) summ(`  chance ${lo}-${hi}`, best.filter(r => r.pb >= lo && r.pb < hi));
for (const [lo, hi] of [[0.08, 9], [0.04, 0.08], [0, 0.04]]) summ(`  EV ${lo}-${hi}`, best.filter(r => r.ev >= lo && r.ev < hi));
summ('  big raw gap (>12 pts) in set', best.filter(r => r.rawEdge > MAX_EDGE));
summ('  normal gap in set', best.filter(r => r.rawEdge <= MAX_EDGE));
const top10 = best.slice().sort((a, b) => b.pb - a.pb);
for (const n of [8, 10, 12]) summ(`  week top ${n} by chance (17 games)`, top10.slice(0, n));
