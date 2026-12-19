// Week 13 rules for the Hard Rock board (from the week 11–12 review; see reviews/LESSONS.md, "2026 week 12 follow-up").
//
// 1. Lock: a game's bets, leans and checks are saved to data/cache/picks/<game_id>.json the first time they are
//    computed before kickoff. From then on the page shows and grades exactly those picks, so a later model change
//    can never re-pick a game that has already been bet (week 12's record was rewritten that way on Nov 30).
// 2. Yardage props (pass, rush, rec yds) are a full Bet only when the projection is 12%+ away from the line;
//    otherwise they top out at Lean. Small-gap yardage Bets went 5–9 in weeks 11–12.
// 3. Receptions, carries, attempts and completions keep the standard Bet rules (receptions went 11–5).
// 4. Big-gap Checks on RBs and WRs: bet ½u once the role is confirmed. QB rushing Checks stay "confirm first".
// 5. Team scoring is matched to Vegas: each team's player projections are scaled by Vegas implied points / model
//    points (model team totals were no better than Vegas, and when they disagreed by 2+ the model was right ~45%).
// 6. Script: lead backs on teams favored by 3+ get +5% rushing and no rushing unders; TEs on underdogs get −5%
//    receiving. Over the season RBs on favorites ran +1.1 PPR over projection and TEs on underdogs −0.8.
import fs from 'node:fs';
import path from 'node:path';
import { CACHE } from './config.mjs';

export const YARD_STATS = new Set(['passing_yards', 'rushing_yards', 'receiving_yards']);
export const YARD_GAP = 0.12;
const FULL = ['passing_yards', 'passing_tds', 'rushing_yards', 'rushing_tds', 'receiving_yards', 'receiving_tds', 'fantasy_points_ppr'];
const VOLUME = ['attempts', 'completions', 'carries', 'targets', 'receptions'];
const RUSH = ['carries', 'rushing_yards', 'rushing_tds'];
const REC = ['targets', 'receptions', 'receiving_yards', 'receiving_tds'];
export const FAV_SPREAD = 3, RB_FAV_BUMP = 1.05, TE_DOG_CUT = 0.95;

/** Vegas implied points for each side, or null when the game has no line yet. nflverse spread_line = home margin. */
export function vegasPoints(g) {
  if (g.spread_line == null || g.total_line == null) return null;
  return { home: (g.total_line + g.spread_line) / 2, away: (g.total_line - g.spread_line) / 2 };
}
/** Team's Vegas spread from its own side: positive = favored by that many. */
export const teamFav = (g, team) => (g.spread_line == null ? 0 : team === g.home ? g.spread_line : -g.spread_line);

const scaleObj = (o, keys, f) => { if (o) for (const k of keys) if (typeof o[k] === 'number') o[k] *= f; };
const scaleRange = (rg, keys, f) => { if (rg) for (const k of keys) if (Array.isArray(rg[k])) rg[k] = rg[k].map(v => v * f); };

/**
 * Rules 5 and 6 on an upcoming game's player sheet (mutates and returns it). Yardage, TDs and PPR move with the
 * team factor; volume (attempts, carries, targets, catches) moves half as much, since more points come partly from
 * efficiency. Each row gets `adj` describing what was applied, and the game gets `g.anchor`.
 */
export function anchorSheet(g, sheet) {
  const vp = vegasPoints(g), mp = g.pred;
  if (g.done || !vp || !mp?.home_pts || !mp?.away_pts) return sheet;
  const fac = { [g.home]: Math.min(1.25, Math.max(0.75, vp.home / mp.home_pts)), [g.away]: Math.min(1.25, Math.max(0.75, vp.away / mp.away_pts)) };
  g.anchor = { home_pts: vp.home, away_pts: vp.away, home_f: fac[g.home], away_f: fac[g.away] };
  const leadRb = {};
  for (const r of sheet) if (r.pos === 'RB' && !r.injury && (r.proj?.carries ?? 0) > (leadRb[r.team]?.proj?.carries ?? 0)) leadRb[r.team] = r;
  for (const r of sheet) {
    const f = fac[r.team];
    if (!f || !r.proj) continue;
    scaleObj(r.proj, FULL, f);
    scaleObj(r.proj, VOLUME, 1 + (f - 1) / 2);
    scaleRange(r.range, FULL, f);
    scaleRange(r.range, VOLUME, 1 + (f - 1) / 2);
    r.adj = { f };
    const fav = teamFav(g, r.team);
    if (r.pos === 'RB' && fav >= FAV_SPREAD && leadRb[r.team] === r) {
      scaleObj(r.proj, RUSH, RB_FAV_BUMP); scaleRange(r.range, RUSH, RB_FAV_BUMP);
      scaleObj(r.proj, ['fantasy_points_ppr'], RB_FAV_BUMP); scaleRange(r.range, ['fantasy_points_ppr'], RB_FAV_BUMP);
      r.adj.leadFavRb = true;
    }
    if (r.pos === 'TE' && fav < 0) {
      scaleObj(r.proj, REC, TE_DOG_CUT); scaleRange(r.range, REC, TE_DOG_CUT);
      scaleObj(r.proj, ['fantasy_points_ppr'], TE_DOG_CUT); scaleRange(r.range, ['fantasy_points_ppr'], TE_DOG_CUT);
      r.adj.dogTe = true;
    }
  }
  return sheet;
}

/** Rules 2 and 6 on a tiered line (output of betInfo). Returns the line with a possibly lowered tier. */
export function applyTierRules(x, row) {
  if (x.tier === 'pass') return x;
  if (!x.over && row?.adj?.leadFavRb && (x.stat === 'carries' || x.stat === 'rushing_yards')) return { ...x, tier: 'pass', units: 0, pl: null, ruled: 'lead back of a favorite: no rushing unders' };
  if (x.tier === 'bet' && YARD_STATS.has(x.stat) && Math.abs(x.proj - x.line) / Math.max(x.line, 1) < YARD_GAP) {
    const units = 0.5, pl = x.hit == null ? (x.act != null ? 0 : null) : x.hit ? units * (x.price > 0 ? x.price / 100 : 100 / -x.price) : -units;
    return { ...x, tier: 'lean', units, pl, ruled: 'yardage within 12% of the line' };
  }
  return x;
}

/** Rule 4: what to do with a Check. */
export const checkNote = x => (x.pos === 'QB' && (x.stat === 'rushing_yards' || x.stat === 'carries') ? 'QB rushing: confirm news first, often skip'
  : x.pos === 'RB' || x.pos === 'WR' ? 'confirm role, then ½u' : 'confirm role/injury news first');

// ---------------------------------------------------------------- rule 1: locked picks
const LOCK_DIR = path.join(CACHE, 'picks');
const KEEP = ['name', 'pos', 'team', 'stat', 'line', 'over', 'price', 'model', 'book', 'chance', 'w', 'edge', 'proj', 'ev', 'breakeven', 'agrees', 'tier', 'units', 'top', 'news', 'ruled'];
export const lockFile = id => path.join(LOCK_DIR, `${id}.json`);
export function readLock(id) { try { return JSON.parse(fs.readFileSync(lockFile(id), 'utf8')); } catch { return null; } }
export function writeLock(g, fetched, nLines, bets) {
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  const out = { game_id: g.game_id, locked_at: new Date().toISOString(), lines_fetched_at: fetched, lines_checked: nLines,
    bets: bets.map(b => Object.fromEntries(KEEP.filter(k => b[k] !== undefined).map(k => [k, b[k]]))) };
  fs.writeFileSync(lockFile(g.game_id), JSON.stringify(out, null, 1));
  return out;
}
/** Grade a locked pick against the box score (sheet rows with stats). */
export function gradeLocked(b, byName, normName) {
  const r = byName.get(normName(b.name));
  if (!r?.stats) return { ...b, act: undefined, hit: undefined, pl: null };
  const act = r.stats[b.stat] ?? 0;
  const hit = act === b.line ? null : b.over ? act > b.line : act < b.line;
  const win = b.price > 0 ? b.price / 100 : 100 / -b.price;
  return { ...b, act, hit, pl: hit == null ? 0 : hit ? b.units * win : -b.units };
}
/** Kickoff as a UTC instant (gameday + gametime are US Eastern). */
export function kickoffMs(g) {
  const probe = new Date(`${g.gameday}T12:00:00Z`);
  const et = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' }).formatToParts(probe).find(p => p.type === 'timeZoneName').value;
  const off = +(et.match(/GMT([+-]\d+)/)?.[1] ?? -5);
  return Date.parse(`${g.gameday}T${g.gametime || '13:00'}:00Z`) - off * 3600e3;
}

// ---------------------------------------------------------------- Dec 1 (second change): 3 picks per game, calibrated
// Back-test in pipeline/experiments/blend-tiers.mjs (705 graded Hard Rock lines, 17 games, each game scored with a
// blend weight fit on the others): ranking each game's lines by expected return picked plus-money long shots and
// went 47%; ranking by the chance of hitting, after blending the model's chance with Hard Rock's (learn.mjs), went
// 36–15 (71%, +12.6u) for 3 per game. Plus-money sides lost across all lines (41%, −13u on 108). Big model-vs-book
// gaps were the best group (74%), so they are no longer split off as Checks; they carry a "confirm news" note.
export const PICKS_PER_GAME = 3;     // always up to 3 when there are qualifying lines
export const MAX_PICKS = 6;          // more when the extra lines are strong too (user, Dec 10)
export const EXTRA_CHANCE = 0.62;    // an extra pick past the 3rd must be a Bet with at least this chance (weeks 11–12: extras at 0.55–0.60 went 20–19, 6–7)
export let STAT_WEIGHTS = false;     // per stat-and-side blend weight (learn.mjs). Off: walk-forward weeks 11–13 it did worse (59–34 +9.6u vs 61–32 +15.9u with one weight). Re-test weekly.
export const setStatWeights = v => { STAT_WEIGHTS = v; };
export const BET_MIN_EV = 0.04;     // blended expected return for a 1u Bet; below it (but above 0) a ½u Lean
export const TOP_CHANCE = 0.68;     // blended chance for a "Top play" tag (about the best 10 a week in the back-test)
export const NEWS_EDGE = 0.12;      // raw model-vs-book gap that gets the "confirm news first" note

/**
 * Choose a game's picks. `all` are valueLines rows (model's side), `learned` from fitLearned on graded lines of
 * finished games, `byName` the game's sheet rows. Returns 3 picks when it can, up to MAX_PICKS when the extras are strong Bets, best chance first, with variety.
 */
export function choosePicks(all, learned, byName, normName, payout) {
  const w0 = learned?.lines?.w ?? 0.5;
  const cands = [];
  for (const x of all) {
    // per stat-and-side weight when STAT_WEIGHTS is on (off: it lost walk-forward)
    const w = (STAT_WEIGHTS ? learned?.lines?.byStatSide?.[`${x.stat}:${x.over ? 'over' : 'under'}`]?.w : undefined) ?? w0;
    const chance = x.book + w * (x.model - x.book);
    const win = payout(x.price), ev = chance * win - (1 - chance);
    if (x.price > 0 || x.price < MIN_PRICE) continue;                           // minus prices, nothing worse than -250
    const gap = Math.abs(x.proj - x.line) / Math.max(x.line, 1);
    if (YARD_STATS.has(x.stat) && gap < YARD_GAP) continue;                     // rule 2: yardage needs a 12%+ gap
    const row = byName.get(normName(x.name));
    if (!x.over && row?.adj?.leadFavRb && (x.stat === 'carries' || x.stat === 'rushing_yards')) continue; // rule 6
    // Dec 19: the model's side has to clear Hard Rock's price after blending to be staked. A line that doesn't is a
    // "Read" (no stake, graded as if 1u): the model's view of the game, shown so each game keeps its 3 picks.
    const tier = ev >= BET_MIN_EV ? 'bet' : ev > 0 ? 'lean' : 'read', units = tier === 'bet' ? 1 : tier === 'lean' ? 0.5 : 1;
    const pl = x.hit == null ? (x.act != null ? 0 : null) : x.hit ? units * win : -units;
    cands.push({ ...x, chance, w, ev, breakeven: 1 / (1 + win), tier, units, pl, top: tier === 'bet' && chance >= TOP_CHANCE, news: x.edge > NEWS_EDGE });
  }
  // Several picks on one player are allowed (user, Dec 19), but never both sides of one line.
  cands.sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || b.chance - a.chance);
  const out = [], seen = new Set();
  for (const c of cands) {
    const k = `${normName(c.name)}|${c.stat}`;
    if (seen.has(k)) continue;
    if (out.length >= PICKS_PER_GAME && !(c.tier === 'bet' && c.chance >= EXTRA_CHANCE)) continue;
    seen.add(k); out.push(c);
    if (out.length === MAX_PICKS) break;
  }
  return out;
}
const TIER_RANK = { bet: 0, lean: 1, read: 2 };
export const MIN_PRICE = -250;

/**
 * Parlay picker: 2- and 3-leg parlays from picks in different games (legs in one game move together, so they're
 * left out), highest combined chance first, each leg used once. Chance multiplies the legs' blended chances.
 */
export function parlays(picks, payout, { twos = 2, threes = 1 } = {}) {
  const legs = picks.filter(x => x.chance != null && x.price < 0).sort((a, b) => b.chance - a.chance).slice(0, 12);
  const dec = x => 1 + payout(x.price);
  const make = ls => { const d = ls.reduce((a, x) => a * dec(x), 1), c = ls.reduce((a, x) => a * x.chance, 1);
    return { legs: ls, dec: d, price: d >= 2 ? Math.round((d - 1) * 100) : -Math.round(100 / (d - 1)), chance: c, need: 1 / d, ev: c * d - 1 }; };
  const combos = [];
  for (let i = 0; i < legs.length; i++) for (let j = i + 1; j < legs.length; j++) {
    if (legs[i].gid === legs[j].gid) continue;
    combos.push(make([legs[i], legs[j]]));
    for (let k = j + 1; k < legs.length; k++) if (legs[k].gid !== legs[i].gid && legs[k].gid !== legs[j].gid) combos.push(make([legs[i], legs[j], legs[k]]));
  }
  const used = new Set(), out = [];
  for (const n of [[2, twos], [3, threes]]) {
    let got = 0;
    for (const c of combos.filter(c => c.legs.length === n[0]).sort((a, b) => b.chance - a.chance)) {
      if (got >= n[1] || c.legs.some(l => used.has(l))) continue;
      c.legs.forEach(l => used.add(l)); out.push(c); got++;
    }
  }
  return out;
}

/** Season split of every graded posted pick, for the "where it wins and misses" panel. */
export function splits(picks) {
  const grp = {
    'Prop type': x => ({ passing_yards: 'Pass yds', attempts: 'Pass att', completions: 'Completions', rushing_yards: 'Rush yds', carries: 'Carries', receiving_yards: 'Rec yds', receptions: 'Receptions' })[x.stat] || x.stat,
    Side: x => (x.over ? 'Over' : 'Under'),
    Position: x => x.pos,
    Price: x => (x.price > 0 ? 'Plus money' : 'Minus money'),
    Tier: x => ({ bet: 'Bet', lean: 'Lean', check: 'Check (if bet)', read: 'Read (if bet)' })[x.tier],
  };
  const out = {};
  for (const [name, f] of Object.entries(grp)) {
    const m = {};
    for (const x of picks) { if (x.hit == null) continue; const k = f(x); const r = (m[k] ??= { w: 0, l: 0, pl: 0 }); r[x.hit ? 'w' : 'l']++; r.pl += x.pl || 0; }
    out[name] = Object.entries(m).sort((a, b) => b[1].w + b[1].l - (a[1].w + a[1].l));
  }
  return out;
}
