// League table, version comparison, and duel-log export / import.
// Everything here runs the real engine; nothing is hard-coded.

import { runDuel, verifyDuelLog } from './duel-engine.js';
import { botById } from './reference-bots.js';

// Round-robin: every pair duels once per seed (each duel already plays both
// seat orders). League points: 3 per win, 1 per draw.
export function runRoundRobinLeague(bots, seeds) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0,
  }]));
  const fixtures = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        fixtures.push({ a: bots[i].id, b: bots[j].id, seed, totals: log.totals, hash: log.hash });
        const rowA = table.get(bots[i].id);
        const rowB = table.get(bots[j].id);
        rowA.played++; rowB.played++;
        rowA.scoreFor += log.totals[0];
        rowB.scoreFor += log.totals[1];
        if (log.totals[0] > log.totals[1]) { rowA.wins++; rowB.losses++; rowA.points += 3; }
        else if (log.totals[1] > log.totals[0]) { rowB.wins++; rowA.losses++; rowB.points += 3; }
        else { rowA.draws++; rowB.draws++; rowA.points += 1; rowB.points += 1; }
      }
    }
  }
  const rows = [...table.values()].map((row) => ({
    ...row,
    averageScore: row.played ? row.scoreFor / row.played : 0,
  })).sort((x, y) => y.points - x.points || y.averageScore - x.averageScore);
  return { rows, fixtures };
}

// Version X vs version Y against the same opponents on the same seeds.
// Reports the score difference and every order whose winner flipped.
export function compareBotVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  const flippedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    for (const seed of seeds) {
      const logX = runDuel(botX, opponent, seed);
      const logY = runDuel(botY, opponent, seed);
      scoreX += logX.totals[0];
      scoreY += logY.totals[0];
      for (let half = 0; half < 2; half++) {
        for (let k = 0; k < logX.halves[half].length; k++) {
          const rx = logX.halves[half][k];
          const ry = logY.halves[half][k];
          // Seat of the compared bot: half 1 it sits left (0), half 2 right (1).
          const seat = half === 0 ? 0 : 1;
          const wonX = rx.winner === seat;
          const wonY = ry.winner === seat;
          if (wonX !== wonY) {
            flippedOrders.push({
              opponent: opponent.name, seed, half: half + 1, index: rx.index,
              size: rx.size, ceiling: rx.ceiling,
              bidX: rx.bids[seat], bidY: ry.bids[seat],
              change: wonY ? 'v2 now wins this order' : 'v2 now loses this order',
            });
          }
        }
      }
    }
    perOpponent.push({ opponent, scoreX, scoreY, diff: scoreY - scoreX });
    totalX += scoreX;
    totalY += scoreY;
  }
  return { botX, botY, perOpponent, totalX, totalY, diff: totalY - totalX, flippedOrders };
}

// Export: the full duel log as JSON text a developer can save or share.
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

// Import: parse, verify the hash, and rebuild the duel from seed + bot ids
// to prove the imported log is exactly what the engine produces.
export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That is not valid JSON.' };
  }
  const problem = verifyDuelLog(log);
  if (problem) return { ok: false, error: problem };
  const rebuilt = runDuel(botById(log.bots[0]), botById(log.bots[1]), log.seed);
  if (rebuilt.hash !== log.hash) {
    return { ok: false, error: 'Log hash is intact but the engine rebuilds a different duel (unknown bot version?).' };
  }
  return { ok: true, log, rebuilt };
}
