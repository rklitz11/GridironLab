// Every pick posted on the board (data/cache/picks), graded from the box scores, split every useful way.
// Units are flat 1u per pick here so groups compare fairly (the board stakes Leans at ½u).
import fs from 'node:fs';
import path from 'node:path';
import { OUT, CACHE } from '../lib/config.mjs';
import { normName, payout } from '../lib/picks.mjs';
const dir = path.join(CACHE, 'picks');
const games = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(OUT, 'games.json'), 'utf8')).map(g => [g.game_id, g]));
const rows = [];
for (const f of fs.readdirSync(dir)) {
  const lock = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const id = lock.game_id, g = games[id];
  if (!g?.done) continue;
  const sheet = JSON.parse(fs.readFileSync(path.join(OUT, 'games', `${id}.json`), 'utf8'));
  const by = new Map(sheet.map(r => [normName(r.name), r]));
  const perPlayer = {};
  lock.bets.forEach((b, i) => {
    const r = by.get(normName(b.name));
    if (!r?.stats) return;
    const act = r.stats[b.stat] ?? 0;
    if (act === b.line) return;
    const hit = b.over ? act > b.line : act < b.line;
    const fav = r.team === g.home ? g.spread_line : -g.spread_line;
    const tm = r.team === g.home ? g.home_score - g.away_score : g.away_score - g.home_score;
    perPlayer[b.name] = (perPlayer[b.name] ?? 0) + 1;
    rows.push({ ...b, id, wk: +id.slice(5, 7), rank: i, hit, act, pl: hit ? payout(b.price) : -1, fav, margin: tm, team: r.team,
      era: +id.slice(5, 7) >= 13 ? 'new' : 'old', gap: Math.abs(b.proj - b.line) / Math.max(b.line, 1) });
  });
}
const S = (lab, r) => { if (!r.length) return; const w = r.filter(x => x.hit).length; const u = r.reduce((a, x) => a + x.pl, 0);
  const be = r.reduce((a, x) => a + 1 / (1 + payout(x.price)), 0) / r.length;
  console.log(lab.padEnd(36), `${w}-${r.length - w}`.padEnd(7), `${Math.round((100 * w) / r.length)}%`.padEnd(5), `need ${Math.round(be * 100)}%`.padEnd(9), `${u >= 0 ? '+' : ''}${u.toFixed(1)}u flat`, `ROI ${Math.round((100 * u) / r.length)}%`); };
const NEW = rows.filter(r => r.era === 'new');
console.log(`posted graded picks: ${rows.length} (weeks 11-12 old rules ${rows.length - NEW.length}, weeks 13+ new rules ${NEW.length})\n`);
S('ALL weeks 11+', rows); S('old rules (wk 11-12)', rows.filter(r => r.era === 'old')); S('new rules (wk 13+)', NEW);
for (const w of [...new Set(NEW.map(r => r.wk))].sort()) S(`  week ${w}`, NEW.filter(r => r.wk === w));
const groups = {
  'stat+side': r => `${r.stat} ${r.over ? 'over' : 'under'}`,
  price: r => (r.price <= -200 ? 'a) -200 or worse' : r.price <= -150 ? 'b) -199..-150' : r.price <= -120 ? 'c) -149..-120' : r.price < 0 ? 'd) -119..-101' : 'e) plus'),
  'blended chance': r => (r.chance == null ? 'n/a' : r.chance >= 0.68 ? 'a) 68%+' : r.chance >= 0.62 ? 'b) 62-68%' : r.chance >= 0.58 ? 'c) 58-62%' : 'd) <58%'),
  'chance minus need (edge)': r => { if (r.chance == null) return 'n/a'; const e = r.chance - 1 / (1 + payout(r.price)); return e >= 0.06 ? 'a) 6+ pts' : e >= 0.03 ? 'b) 3-6 pts' : 'c) <3 pts'; },
  tier: r => r.tier, 'top play': r => (r.top ? 'top' : 'not top'), 'rank in game': r => `#${Math.min(r.rank + 1, 4)}${r.rank >= 3 ? '+' : ''}`,
  position: r => r.pos, 'line size': r => (r.line <= 1.5 ? 'a) 0.5-1.5' : r.line <= 5.5 ? 'b) 2.5-5.5' : r.line <= 30 ? 'c) 6-30' : 'd) 30+'),
  'news flag (big gap)': r => (r.news ? 'big gap' : 'normal'), 'projection gap': r => (r.gap >= 0.3 ? 'a) 30%+' : r.gap >= 0.15 ? 'b) 15-30%' : 'c) <15%'),
  'team script (vegas)': r => (r.fav >= 3 ? 'fav 3+' : r.fav <= -3 ? 'dog 3+' : 'close'),
};
for (const [name, f] of Object.entries(groups)) {
  console.log(`\n-- ${name} (new rules) --`);
  const m = {}; for (const r of NEW) (m[f(r)] ??= []).push(r);
  for (const k of Object.keys(m).sort()) S('  ' + k, m[k]);
}
console.log('\n-- biggest misses (new rules) --');
for (const r of NEW.filter(r => !r.hit).sort((a, b) => Math.abs(b.act - b.line) / Math.max(b.line, 1) - Math.abs(a.act - a.line) / Math.max(a.line, 1)).slice(0, 10))
  console.log(`  wk${r.wk} ${r.name} ${r.over ? 'O' : 'U'}${r.line} ${r.stat} ${r.price} proj ${r.proj?.toFixed?.(1) ?? r.proj} act ${r.act} chance ${Math.round((r.chance ?? 0) * 100)}%`);
fs.writeFileSync('/tmp/posted.json', JSON.stringify(rows));
