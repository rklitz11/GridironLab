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
