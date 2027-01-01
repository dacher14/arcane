export type AchievementRound = {
  bet: number;
  payout: number;
  multiplier: number;
};

export function unlockedAchievements(rounds: AchievementRound[], balance: number): string[] {
  const unlocked: string[] = [];
  const profits = rounds.map((round) => Number(round.payout) - Number(round.bet));
  if (profits.some((profit) => profit > 0)) unlocked.push("first_win");
  if (rounds.some((round) => Number(round.bet) >= 1000)) unlocked.push("high_roller");
  if (balance >= 1_000_000) unlocked.push("millionaire");
  if (rounds.some((round) => Number(round.payout) - Number(round.bet) > 10000)) unlocked.push("big_win");
  if (rounds.some((round) => Number(round.multiplier) > 100)) unlocked.push("jackpot_hunter");
  if (rounds.length >= 100) unlocked.push("survivor");
  if (rounds.length >= 500) unlocked.push("loyal_player");

  let winStreak = 0;
  let loseStreak = 0;
  let bestWin = 0;
  let bestLose = 0;
  for (const round of [...rounds].reverse()) {
    if (Number(round.payout) > Number(round.bet)) {
      winStreak += 1;
      loseStreak = 0;
    } else {
      loseStreak += 1;
      winStreak = 0;
    }
    bestWin = Math.max(bestWin, winStreak);
    bestLose = Math.max(bestLose, loseStreak);
  }
  if (bestWin >= 10) unlocked.push("streak_master");
  if (bestLose >= 10) unlocked.push("bad_luck_brian");
  return unlocked;
}
