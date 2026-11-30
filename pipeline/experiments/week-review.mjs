// Weekly review: how the week's projections and calls did, broken down by game environment, weather, team, position,
// injury context, over/under side and stat, each next to the same breakdown for the season so far, so a bad or good
// week can be told apart from a real pattern. Also grades the Hard Rock lines and fits the learned adjustments in
// pipeline/lib/learn.mjs on everything graded before the week (walk-forward), to show whether they would have helped.
// Usage: node pipeline/experiments/week-review.mjs [week] [season]   (needs data/out from `npm run update`)
// Writes reviews/<season>-w<week>.json (tracked in git) alongside the printed report, so later weeks can compare.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, CACHE } from '../lib/config.mjs';
import { loadPlayers, buildCalib, buildPicks, valueLines, betInfo, payout, normName, STATS, MIN_EDGE, MAX_EDGE } from '../lib/picks.mjs';
import { fitLearned, applyLearned, pickRows, lineRows } from '../lib/learn.mjs';

const meta = JSON.parse(fs.readFileSync(path.join(OUT, 'meta.json'), 'utf8'));
const S = +(process.argv[3] || meta.current_season);
const allGames = JSON.parse(fs.readFileSync(path.join(OUT, 'games.json'), 'utf8')).filter(g => g.game_type === 'REG' || g.game_type == null);
const doneWeeks = [...new Set(allGames.filter(g => g.season === S && g.done).map(g => g.week))];
const W = +(process.argv[2] || Math.max(...doneWeeks));
const players = loadPlayers(path.join(OUT, 'players'));
const byGsis = Object.fromEntries(players.map(p => [p.gsis, p]));
const before = (g, w = W) => g.season < S || (g.season === S && g.week < w);
const inWeek = g => g.season === S && g.week === W;
const out = { season: S, week: W, generated: new Date().toISOString() };

const pct = (a, b) => (b ? `${a}/${b} ${String(Math.round((100 * a) / b)).padStart(3)}%` : '–');
const f1 = v => (v == null || Number.isNaN(v) ? '–' : (Math.round(v * 10) / 10).toFixed(1));
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const line = (label, wk, ssn) => console.log(`  ${label.padEnd(26)} ${wk.padEnd(30)} ${ssn}`);
const head = t => console.log(`\n== ${t} ==\n  ${''.padEnd(26)} ${'this week'.padEnd(30)} season ${S} before week ${W}`);

// ---------------------------------------------------------------- game environments
const lastDone = (team, day) => allGames.filter(x => x.done && (x.home === team || x.away === team) && x.gameday < day).sort((a, b) => (a.gameday < b.gameday ? 1 : -1))[0]?.game_id;
const playedLast = (gsis, team, day) => { const id = lastDone(team, day); return !id || !!byGsis[gsis]?.log.some(x => x.game_id === id && x.stats); };

const envTags = g => {
  const t = [];
  t.push(g.indoor ? 'indoors' : 'outdoors');
  if (!g.indoor && g.wind >= 15) t.push('wind 15+ mph');
  if (!g.indoor && g.temp != null && g.temp < 40) t.push('cold (<40F)');
  if (!g.indoor && g.precip > 0.05) t.push('rain/snow');
  if (g.div_game) t.push('division game');
  if (g.kick_et >= 19) t.push('night game');
  if (Math.min(g.home_rest ?? 7, g.away_rest ?? 7) <= 4) t.push('short rest');
  if (Math.abs(g.spread_line ?? 0) >= 7) t.push('spread 7+');
  if ((g.total_line ?? 0) >= 47) t.push('total 47+'); else if ((g.total_line ?? 99) <= 41) t.push('total 41 or less');
  return t;
};
const gameRow = g => {
  const m = g.home_score - g.away_score, t = g.home_score + g.away_score;
  const lean = g.pred.total > g.total_line ? 'O' : 'U';
  return { g, m, t, merr: Math.abs(g.pred.margin - m), verr: Math.abs((g.spread_line ?? 0) - m), terr: Math.abs(g.pred.total - t), vterr: Math.abs((g.total_line ?? t) - t),
    tbias: t - g.pred.total, win: Math.sign(g.pred.margin) === Math.sign(m), ou: t === g.total_line ? null : (lean === 'O') === (t > g.total_line),
    ats: m === g.spread_line || g.pred.margin === g.spread_line ? null : Math.sign(g.pred.margin - g.spread_line) === Math.sign(m - g.spread_line) };
};
const gw = allGames.filter(g => inWeek(g) && g.done && g.pred).map(gameRow);
const gs = allGames.filter(g => g.season === S && before(g) && g.done && g.pred).map(gameRow);
const gsum = l => !l.length ? '–' : `n=${l.length} tot err ${f1(mean(l.map(r => r.terr)))} (V ${f1(mean(l.map(r => r.vterr)))}) bias ${f1(mean(l.map(r => r.tbias)))} O/U ${pct(l.filter(r => r.ou).length, l.filter(r => r.ou != null).length)}`;

console.log(`Week ${W} review, ${S}: ${gw.length} games graded`);
console.log('\nGames (model vs Vegas):');
for (const r of gw) console.log(`  ${(r.g.away + '@' + r.g.home).padEnd(8)} ${String(r.g.away_score).padStart(2)}-${String(r.g.home_score).padEnd(2)}  model ${r.g.pred.margin > 0 ? r.g.home : r.g.away} by ${f1(Math.abs(r.g.pred.margin))}, total ${f1(r.g.pred.total)} | Vegas ${r.g.spread_line > 0 ? r.g.home : r.g.away} -${Math.abs(r.g.spread_line)}, ${r.g.total_line} | ${r.win ? 'W' : 'L'} ATS ${r.ats == null ? '-' : r.ats ? 'W' : 'L'} O/U ${r.ou == null ? '-' : r.ou ? 'W' : 'L'} | ${envTags(r.g).join(', ')}`);
head('Game environment and weather (totals)');
line('all games', `W ${pct(gw.filter(r => r.win).length, gw.length)} mErr ${f1(mean(gw.map(r => r.merr)))} (V ${f1(mean(gw.map(r => r.verr)))})`, `W ${pct(gs.filter(r => r.win).length, gs.length)} mErr ${f1(mean(gs.map(r => r.merr)))} (V ${f1(mean(gs.map(r => r.verr)))})`);
line('ATS', pct(gw.filter(r => r.ats).length, gw.filter(r => r.ats != null).length), pct(gs.filter(r => r.ats).length, gs.filter(r => r.ats != null).length));
const tags = [...new Set([...gw, ...gs].flatMap(r => envTags(r.g)))];
out.environment = {};
for (const t of tags) {
  const a = gw.filter(r => envTags(r.g).includes(t)), b = gs.filter(r => envTags(r.g).includes(t));
  if (!a.length) continue;
  line(t, gsum(a), gsum(b));
  out.environment[t] = { week: a.length, weekTotalBias: mean(a.map(r => r.tbias)), seasonTotalBias: mean(b.map(r => r.tbias)), seasonN: b.length };
}

// ---------------------------------------------------------------- teams
head('Teams: points scored vs projected');
const teamErr = (rows, team) => rows.flatMap(r => [r.g.home === team ? r.g.home_score - r.g.pred.home_pts : null, r.g.away === team ? r.g.away_score - r.g.pred.away_pts : null]).filter(v => v != null);
const teams = [...new Set(gw.flatMap(r => [r.g.home, r.g.away]))].sort();
out.teams = {};
for (const t of teams.map(t => ({ t, w: teamErr(gw, t)[0], s: mean(teamErr(gs, t)), n: teamErr(gs, t).length })).sort((a, b) => Math.abs(b.w) - Math.abs(a.w))) {
  line(t.t, `${t.w > 0 ? '+' : ''}${f1(t.w)} pts vs proj`, `avg ${t.s > 0 ? '+' : ''}${f1(t.s)} over ${t.n} games${Math.abs(t.s) >= 3 && t.n >= 6 ? '  <- persistent' : ''}`);
  out.teams[t.t] = { week: t.w, season: t.s, n: t.n };
}

// ---------------------------------------------------------------- players by position and stat
const pg = [];
for (const p of players) for (const g of p.log) {
  if (!g.stats || !g.proj || g.season !== S || !(g.week <= W)) continue;
  pg.push({ p, g, wk: g.week === W });
}
head('Players: projection error by position and stat (players projected for real volume)');
const VOL = { passing_yards: 150, completions: 14, attempts: 20, rushing_yards: 20, carries: 6, receiving_yards: 20, receptions: 2, fantasy_points_ppr: 6 };
out.players = {};
for (const pos of ['QB', 'RB', 'WR', 'TE']) for (const k of [...Object.keys(STATS), 'fantasy_points_ppr']) {
  if (k !== 'fantasy_points_ppr' && !STATS[k].pos.includes(pos)) continue;
  const rows = pg.filter(r => r.p.pos === pos && r.g.proj[k] >= VOL[k]);
  const a = rows.filter(r => r.wk), b = rows.filter(r => !r.wk);
  if (a.length < 3) continue;
  const e = l => `n=${l.length} MAE ${f1(mean(l.map(r => Math.abs((r.g.stats[k] ?? 0) - r.g.proj[k]))))} bias ${f1(mean(l.map(r => (r.g.stats[k] ?? 0) - r.g.proj[k])))}`;
  line(`${pos} ${k}`, e(a), e(b));
  out.players[`${pos} ${k}`] = { weekBias: mean(a.map(r => (r.g.stats[k] ?? 0) - r.g.proj[k])), seasonBias: mean(b.map(r => (r.g.stats[k] ?? 0) - r.g.proj[k])) };
}
console.log('  biggest misses this week (PPR):');
for (const r of pg.filter(r => r.wk && r.g.proj.fantasy_points_ppr >= 6).sort((x, y) => Math.abs(y.g.stats.fantasy_points_ppr - y.g.proj.fantasy_points_ppr) - Math.abs(x.g.stats.fantasy_points_ppr - x.g.proj.fantasy_points_ppr)).slice(0, 8))
  console.log(`    ${r.p.name} ${r.p.pos} ${r.g.team}: ${f1(r.g.stats.fantasy_points_ppr)} vs proj ${f1(r.g.proj.fantasy_points_ppr)}${r.g.injury ? ` (${r.g.injury})` : ''}${r.g.ctx?.vac_tgt > 0.1 || r.g.ctx?.vac_car > 0.1 ? ' (teammates out)' : ''}`);

// ---------------------------------------------------------------- injuries
head('Injury context (PPR error, players projected 6+)');
const ppr = l => `n=${l.length} MAE ${f1(mean(l.map(r => Math.abs(r.g.stats.fantasy_points_ppr - r.g.proj.fantasy_points_ppr))))} bias ${f1(mean(l.map(r => r.g.stats.fantasy_points_ppr - r.g.proj.fantasy_points_ppr)))}`;
const vol = pg.filter(r => r.g.proj.fantasy_points_ppr >= 6);
const injGroups = { 'listed Questionable, played': r => /quest/i.test(r.g.injury || ''), 'no injury tag': r => !r.g.injury, 'teammates out (10%+ of targets/carries open)': r => r.g.ctx?.vac_tgt > 0.1 || r.g.ctx?.vac_car > 0.1, 'missed team\'s previous game': r => !playedLast(r.p.gsis, r.g.team, r.g.gameday) };
out.injuries = {};
for (const [k, f] of Object.entries(injGroups)) { const a = vol.filter(r => r.wk && f(r)), b = vol.filter(r => !r.wk && f(r)); if (a.length) { line(k, ppr(a), ppr(b)); out.injuries[k] = { week: a.length, weekBias: mean(a.map(r => r.g.stats.fantasy_points_ppr - r.g.proj.fantasy_points_ppr)), seasonBias: mean(b.map(r => r.g.stats.fantasy_points_ppr - r.g.proj.fantasy_points_ppr)) }; } }

// ---------------------------------------------------------------- confident calls (season-average trends)
// Calibration as the live page had it: out-of-sample games before this week.
const calibBefore = w => { const rows = []; for (const p of players) for (const g of p.log) { if (!g.stats || !g.proj || g.season < S - 1 || !before(g, w)) continue; for (const [k, c] of Object.entries(STATS)) if (c.pos.includes(p.pos) && g.proj[k] != null) rows.push({ k, pred: g.proj[k], act: g.stats[k] ?? 0 }); } return buildCalib(rows); };
const calib = calibBefore(W);
const callsFor = (w, cal) => { const all = []; const picks = buildPicks(players, cal, S, g => g.week === w && (g.game_type === 'REG' || g.game_type == null), (p, g) => !g.injury && playedLast(p.gsis, g.team, g.gameday));
  for (const [gid, l] of Object.entries(picks)) l.forEach((c, i) => c.hit != null && all.push({ ...c, gid, rank: i + 1, game: allGames.find(x => x.game_id === gid) })); return all; };
const cw = callsFor(W, calib);
const cs = []; for (let w = 4; w < W; w++) cs.push(...callsFor(w, calibBefore(w)));
const csum = l => (l.length ? `${pct(l.filter(c => c.hit).length, l.length)} (claimed ${Math.round(100 * mean(l.map(c => c.conf)))}%)` : '–');
head('Confident calls vs season average');
const callGroups = { 'all': () => true, 'ranked 1-5': c => c.rank <= 5, 'ranked 6-10': c => c.rank > 5, 'OVER': c => c.over, 'UNDER': c => !c.over,
  ...Object.fromEntries(['QB', 'RB', 'WR', 'TE'].map(p => [p, c => c.pos === p])), ...Object.fromEntries(Object.keys(STATS).map(k => [k, c => c.k === k])),
  'indoors': c => c.game?.indoor, 'outdoors': c => !c.game?.indoor, 'wind 15+ mph': c => !c.game?.indoor && c.game?.wind >= 15, 'cold (<40F)': c => !c.game?.indoor && c.game?.temp < 40,
  'player on favorite': c => c.game && (c.team === c.game.home ? c.game.spread_line > 0 : c.game.spread_line < 0), 'player on underdog': c => c.game && (c.team === c.game.home ? c.game.spread_line < 0 : c.game.spread_line > 0) };
out.calls = {};
for (const [k, f] of Object.entries(callGroups)) { const a = cw.filter(f), b = cs.filter(f); if (!a.length) continue; line(k, csum(a), csum(b)); out.calls[k] = { week: [a.filter(c => c.hit).length, a.length], season: [b.filter(c => c.hit).length, b.length], claimed: mean(b.map(c => c.conf)) }; }

// ---------------------------------------------------------------- Hard Rock lines
head('Hard Rock lines (every graded line, model side)');
const graded = [];
for (const g of allGames.filter(g => g.season === S && g.done)) {
  const f = path.join(CACHE, 'props', `${g.game_id}.json`); if (!fs.existsSync(f)) continue;
  let sheet = []; try { sheet = JSON.parse(fs.readFileSync(path.join(OUT, 'games', `${g.game_id}.json`), 'utf8')); } catch {}
  const cal = calibBefore(g.week);
  for (const v of valueLines(JSON.parse(fs.readFileSync(f, 'utf8')), sheet, cal, r => playedLast(r.gsis, r.team, g.gameday))) if (v.hit != null) graded.push({ ...betInfo(v), game: g, wk: g.week === W });
}
const hsum = l => (l.length ? `${pct(l.filter(x => x.hit).length, l.length)} ${l.reduce((a, x) => a + (x.pl ?? 0), 0) >= 0 ? '+' : ''}${f1(l.reduce((a, x) => a + (x.pl ?? 0), 0))}u` : '–');
const lineGroups = { 'all lines': () => true, 'edge 5-12 pts': x => x.edge >= MIN_EDGE && x.edge <= MAX_EDGE, 'edge over 12 pts': x => x.edge > MAX_EDGE, 'edge under 5 pts': x => x.edge < MIN_EDGE,
  'tier: bet': x => x.tier === 'bet', 'tier: lean': x => x.tier === 'lean', 'model OVER': x => x.over, 'model UNDER': x => !x.over,
  ...Object.fromEntries(Object.keys(STATS).map(k => [k, x => x.stat === k])), ...Object.fromEntries(['QB', 'RB', 'WR', 'TE'].map(p => [p, x => x.pos === p])) };
out.lines = {};
for (const [k, f] of Object.entries(lineGroups)) { const a = graded.filter(x => x.wk && f(x)), b = graded.filter(x => !x.wk && f(x)); if (!a.length) continue; line(k, hsum(a), hsum(b)); out.lines[k] = { week: [a.filter(x => x.hit).length, a.length], season: [b.filter(x => x.hit).length, b.length] }; }
const brier = (l, p) => mean(l.map(x => (p(x) - (x.hit ? 1 : 0)) ** 2));
const wkL = graded.filter(x => x.wk);
console.log(`  Brier score on the side the model took (lower is better): model ${brier(wkL, x => x.model).toFixed(4)}, Hard Rock (vig removed) ${brier(wkL, x => x.book).toFixed(4)}, half-and-half ${brier(wkL, x => (x.model + x.book) / 2).toFixed(4)}`);
out.brier = { model: brier(wkL, x => x.model), book: brier(wkL, x => x.book), blend: brier(wkL, x => (x.model + x.book) / 2), n: wkL.length };

// ---------------------------------------------------------------- Best TD chances
head('Best TD chances (top 10 of the week)');
const tdRows = [];
for (const g of allGames.filter(g => inWeek(g) && g.done)) {
  let sheet = []; try { sheet = JSON.parse(fs.readFileSync(path.join(OUT, 'games', `${g.game_id}.json`), 'utf8')); } catch {}
  for (const r of sheet) if (r.proj && !r.injury && r.stats && playedLast(r.gsis, r.team, g.gameday)) tdRows.push({ r, p: 1 - Math.exp(-((r.proj.rushing_tds || 0) + (r.proj.receiving_tds || 0))), sc: (r.stats.rushing_tds || 0) + (r.stats.receiving_tds || 0) });
}
const top = tdRows.sort((a, b) => b.p - a.p).slice(0, 10);
line('top 10 scored', `${pct(top.filter(x => x.sc > 0).length, top.length)} (expected ${f1(top.reduce((a, x) => a + x.p, 0))})`, '');
console.log('   ', top.map(x => `${x.r.name} ${Math.round(x.p * 100)}% ${x.sc ? '✓' : '✗'}`).join(', '));

// ---------------------------------------------------------------- learned adjustments, walk-forward
// Fit on everything graded before the week, applied to the week: did it help?
head('Learned adjustments (fit on games before this week, tested on this week)');
const histCalls = []; for (let w = 4; w < W; w++) histCalls.push(...callsFor(w, calibBefore(w)));
const learned = fitLearned({ calls: pickRows(histCalls), lines: lineRows(graded.filter(x => !x.wk)) });
const adjCalls = cw.map(c => ({ ...c, conf2: applyLearned(learned, { kind: 'call', stat: c.k, over: c.over, p: c.conf }) }));
const lb = (l, k) => mean(l.map(c => (c[k] - (c.hit ? 1 : 0)) ** 2));
line('calls Brier (lower better)', `as shown ${lb(adjCalls, 'conf').toFixed(4)} -> learned ${lb(adjCalls, 'conf2').toFixed(4)}`, `n=${adjCalls.length}`);
const adjLines = wkL.map(x => ({ ...x, p2: applyLearned(learned, { kind: 'line', stat: x.stat, over: x.over, p: x.model, book: x.book }) }));
line('lines Brier (lower better)', `model ${lb(adjLines, 'model').toFixed(4)} -> learned ${lb(adjLines, 'p2').toFixed(4)}`, `n=${adjLines.length}, model weight ${learned.lines.w.toFixed(2)}`);
// Candidate rules for picking Hard Rock lines, re-tested every week on every line graded so far (each game scored by
// a blend weight fit without it). Adopt a rule on the bet board only once it has beaten the current one for weeks.
head('Line-picking rules, all graded lines so far (top 3 per game)');
const seasonAvg = (x) => { const p = players.find(p => normName(p.name) === normName(x.name) && p.log.some(l => l.game_id === x.game.game_id)); if (!p) return null;
  const prior = p.log.filter(l => l.season === S && l.gameday < x.game.gameday && l.stats); return prior.length >= 3 ? mean(prior.map(l => l.stats[x.stat] ?? 0)) : null; };
for (const x of graded) { const a = seasonAvg(x); x.trend = a == null ? null : x.over ? x.proj > a : x.proj < a; }
const gids = [...new Set(graded.map(x => x.game.game_id))];
const projSide = x => (x.over ? x.proj > x.line : x.proj < x.line);
const RULES = {
  'biggest EV, any gap (checks too)': [() => true, x => x.ev2],
  'biggest EV, gap 12 or less': [x => x.edge <= MAX_EDGE, x => x.ev2],
  'proj side + trend + gap 3-10': [x => projSide(x) && x.trend && x.edge >= 0.03 && x.edge < 0.10, x => x.ev2],
  'every model side, best price': [x => x.edge <= MAX_EDGE, x => payout(x.price)],
};
out.rules = {};
for (const [name, [keep, score]] of Object.entries(RULES)) {
  let n = 0, h = 0, pl = 0;
  for (const id of gids) {
    const w = fitLearned({ lines: lineRows(graded.filter(x => x.game.game_id !== id)) }).lines.w;
    const t = graded.filter(x => x.game.game_id === id && keep(x)).map(x => { const p = x.book + w * (x.model - x.book), win = payout(x.price); return { ...x, ev2: p * win - (1 - p), win }; })
      .filter(x => x.ev2 > 0).sort((a, b) => score(b) - score(a)).slice(0, 3);
    for (const x of t) { n++; if (x.hit) { h++; pl += x.win; } else pl -= 1; }
  }
  line(name, `${pct(h, n)} ${pl >= 0 ? '+' : ''}${f1(pl)}u`, `ROI ${n ? Math.round((100 * pl) / n) : 0}% over ${gids.length} games`);
  out.rules[name] = { n, hit: h, units: pl };
}

out.learned = learned;
out.walkForward = { callsBrier: [lb(adjCalls, 'conf'), lb(adjCalls, 'conf2')], linesBrier: [lb(adjLines, 'model'), lb(adjLines, 'p2')] };

const REV = path.join(OUT, '..', '..', 'reviews');
fs.mkdirSync(REV, { recursive: true });
fs.writeFileSync(path.join(REV, `${S}-w${W}.json`), JSON.stringify(out, null, 1));
console.log(`\nwrote reviews/${S}-w${W}.json`);
