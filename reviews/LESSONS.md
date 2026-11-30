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
