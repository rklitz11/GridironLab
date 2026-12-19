# Lessons from weekly reviews

Each week `node pipeline/experiments/week-review.mjs` grades the week (game environments, weather, teams, positions, injuries, over/under side, stat, Hard Rock lines) next to the season so far and writes `reviews/<season>-w<week>.json`. A lesson is acted on only when it holds across the season, not just in one week. Lessons that change the code are marked **adopted**. The rest are **watching**: re-check them in the next review.

## 2026 week 12 (Thanksgiving week, 15 games graded before CAR@TB)

**What went well**
- Game model: 11/15 winners, 8/14 against the spread. Average margin error 7.3, the same as Vegas. It took the right side on totals in the two biggest disagreements with Vegas: KC@BUF in cold and rain (model 35, Vegas 46.5, actual 23) and NE@LAC (model 47.5, Vegas 36.5, actual 45).
- Confident calls: 73/102 (72%) against 69% claimed. Ranks 1–5 hit 74%. Every position and stat was near or above its claimed rate except pass attempts (3/6).
- Hard Rock lines: the model's side won 342/597 (57%), where the book's fair odds put those sides at 50%. That held for overs (56%) and unders (58%), and for every position.
- Best TD chances: 6/10 against 5.1 expected.

**What went wrong**
- Divisional games ran 9 points over the model's totals (n=5), and the two short-rest Thanksgiving divisional shootouts (CHI@DET 74 points, PHI@DAL 77) ran even higher. Season-long divisional bias is −1.0 (n=52), so **watching**, not adopted.
- Indoor totals ran +7.6 this week, against a season bias of +0.6. Also driven by the same two games. **Watching.**
- Bad weather (cold, rain or snow, n=3) came in 13 points under the model's totals. The season bias in rain or snow is −0.2 (n=15). **Watching.** If it repeats, the weather features may be too weak.
- OVER calls hit 8/14 (57%), against 70% season-long. One week; **watching**.
- Big misses were backs on teams with absences, all low: Stevenson (42 vs 11), J. Taylor (33 vs 14), Javonte Williams (33 vs 16). Season-long, the "teammates out" group has no bias (−0.3), so the share re-scaling is working on average. **Watching.**
- Persistent team biases over 10+ games: DAL +4.9 and LV +4.9 points vs projection; SF +4.6; CIN +3.7; PHI −4.4; MIA −4.2; MIN −3.4; LAC −3.3. These are the teams to be most skeptical of. **Watching.** A team-level correction would need a back-test first.

**Learned adjustments**
- Confident calls are already calibrated. The per-stat/side correction in `pipeline/lib/learn.mjs` changed nothing (Brier 0.2004 → 0.2005). Not adopted.
- Hard Rock lines: mixing the model's chance 50/50 with the book's (learned weight 0.51 on 639 graded lines) gave a better Brier score than either alone (0.2422 vs model 0.2450 and book 0.2458). The book is about as good a guide as the model, so a gap is half as big as it looks. **Adopted for reading lines**: line picks use the blended chance.
- Which lines to bet (top 3 per game, each game scored without itself): biggest blended EV with any gap went 32/48, +13.4u. Excluding gaps over 12 points went 25/48, −0.4u. Stricter filters (projection side + season trend + gap 3–10) lost. That's 48 picks in one week, inside the noise. **Watching.** Keep the board as is and re-test with week 13.

## 2026 week 12 follow-up (Dec 1, interactive review of the bets as posted)

The Nov 30 7:27 PM refresh recomputed the bet board for games that were already final, so the page showed 24 different week 12 picks than the ones posted before kickoff and the season record jumped from Bets 17–17 to 20–13. Graded as posted, weeks 11–12 are Bets 23–19 (+1.83u), Leans 1–2 (−0.73u), Checks 20–10 (+8.30u if bet).

From the posted bets (small sample, 36 Bets/Leans and 30 Checks) and the season's 3,781 graded projections:
- Yardage Bets with the projection within ~10% of the line went 5–9; with a 12%+ gap, yardage went 8–4. Receptions Bets went 11–5 (+5.5u); plus-money prices 6–3 (+4.3u) against 12–15 (−5.9u) at minus prices.
- Checks beat Bets. RB/WR role-based unders did most of the winning; QB rushing unders (Richardson twice) were the worst misses.
- Projections are unbiased overall (QB −0.1, RB +0.5, WR +0.2, TE −0.1 PPR). RBs on Vegas favorites ran +1.1 PPR over projection (n=291); TEs on underdogs −0.8 (n=197).
- Team points: model MAE 7.40 vs Vegas 7.31; when the model's total or spread disagreed with Vegas by 2+, it was right 43/86 and 29/65.

**Adopted for week 13** (pipeline/lib/rules.mjs):
1. Picks are locked to data/cache/picks/<game_id>.json the first time they are computed before kickoff, and graded from that file. Week 11–12 locks were restored from the page as posted.
2. Yardage props need the projection 12%+ from the line to be a Bet; otherwise Lean.
3. Count props keep the standard Bet rules.
4. Checks: RB/WR "confirm role, then ½u"; QB rushing checks "confirm news first, often skip".
5. Player projections for upcoming games are scaled to Vegas implied team points (yards/TDs/PPR by the factor, volume by half of it, capped 0.75–1.25).
6. Lead back of a team favored by 3+: +5% rushing, no rushing unders. TEs on underdogs: −5% receiving.

Re-check every one of these after week 13 against the locked picks; drop any that loses ground.

## 2026 week 13 board change (Dec 1, second change, interactive)

Kept 3 picks per game (the user wants options and a read on every game), but changed how they are chosen. Back-test in `pipeline/experiments/blend-tiers.mjs`: 705 graded Hard Rock lines from 17 games, each game scored with a blend weight fit on the other games (w ≈ 0.53 model / 0.47 book).
- Ranking by expected return (the old board) chose plus-money long shots: top 3 per game 24–27. Plus-money sides lost across all lines, 44–64 (−13.1u).
- Ranking by the blended chance of hitting, minus prices only, top 3 per game: 36–15 (71%, +12.6u). Picks #1–2 in a game hit 76%, #3 59%.
- Big model-vs-book gaps (old "Checks") were the best group in that set (74%), so they are picked like any other line, with a "confirm role/injury news" note instead of a separate list.
- Week 12 under the final rules, one pick per player, each game scored without itself: 34–14, +12.0u. Same weeks the rules were built on, so expect less.

**Adopted** (`pipeline/lib/rules.mjs` choosePicks; the blend weight is refit from finished games on every build through `learn.mjs`): chance = book + w (model − book); minus prices only; yardage gap ≥12%; no rushing unders on a 3+ favorite's lead back; one pick per player; 3 per game by chance; Bet = blended EV ≥4% (1u), Lean = positive below that (½u); Top play = chance ≥68%. The page's header has a "Where it wins and misses" panel with every posted pick split by prop type, side, position, price and tier.

Re-test after week 13 on the locked picks: Top plays vs the rest, pick #3 vs #1–2, and whether big-gap picks keep winning once news is checked.

## Dec 10 (interactive): more picks per game, same-prop cap removed, per-prop weights tested

- Up to 6 picks per game: picks 4–6 only when they are Bets with a 62%+ blended chance. Walk-forward weeks 11–13 (31 games): extras 4–1 (+2.2u). At a 55–60% bar, weeks 11–12 extras were 20–19, so the bar stays at 62%.
- No cap on picks of the same stat and side (the user wants every solid line, even if several are receptions unders). One pick per player stays.
- **Tested, not adopted:** a separate blend weight per stat and side, to lean toward the props the model has read best. Walk-forward weeks 11–13 it did worse: 59–34 (+9.6u) against 61–32 (+15.9u) with one weight. Per kind of prop there are still only 12–266 graded lines, and the per-kind weights swing (receiving yards over 1.00 raw, rushing yards under 0.07). The code is in (`STAT_WEIGHTS` in rules.mjs); re-test each week and turn it on once it beats one weight walk-forward.

## Dec 19 (interactive): review of every posted pick, weeks 11–15

`pipeline/experiments/posted-review.mjs` grades every locked pick from the box scores (flat 1u so groups compare).
- All posted: 85–77 (52%, need 54%), −6.0u. Weeks 11–12 (old rules) 45–35, +5.6u; weeks 13–15 (Dec 1 rules) 40–42, −11.6u (week 13 +1.8u, week 14 −12.3u).
- Under the Dec 1 rules the bigger the claimed edge, the worse: chance-minus-need 6+ pts 5–9, 3–6 pts 10–17, under 3 pts 25–16. Top plays 2–4. Big-gap ("news") picks 32–37. TEs 10–3, WRs 7–14 (small groups).
- Every graded line, model's side: weeks 11–12 57% (+7% ROI), weeks 13–15 50% (−7% ROI, about the vig). Fitting the blend weight on weeks 13–15 alone gives w ≈ 0.00: in those weeks the model added nothing to Hard Rock's own price. The 71% back-test of Dec 1 did not hold up; it was fit and scored on weeks 11–12, whose stored projections may have been refreshed after the games (posted vs stored projections differ ~3%).
- Conclusion: so far the projections do not beat Hard Rock prop prices. Judge future changes on locked picks only.

**Changed** (rules.mjs): the blend weight refits from all graded lines each update (now ~0.22), so most lines no longer clear the price. Each game still shows 3 picks, but a pick that doesn't clear the price is a **Read** (no stake, graded as if 1u) instead of a Bet. Top play = a Bet with a 68%+ chance (rare now). Several picks per player allowed (never both sides of one line). Prices −101 to −250 only. New **parlay picker** on the board: the most likely 2- and 3-leg parlays across different games, with combined chance, price and expected return.

Next idea worth testing: line shopping. Pull the same props from several books and bet Hard Rock only where its line is off the consensus; that is a source of edge that doesn't depend on out-projecting the market.
