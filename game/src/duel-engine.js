// BotArena duel engine: sealed-bid delivery orders, played twice with seats swapped.
// Pure and deterministic: same seed + same two bots = byte-identical duel log.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 'Seat 1 (left) wins equal bids';

// mulberry32: tiny seeded PRNG, identical in every browser and in Node.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel come from the seed alone: size 1..5, ceiling 8..28.
export function ordersFromSeed(seed) {
  const rng = makeRng(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rng() * 5),
      ceiling: 8 + Math.floor(rng() * 21),
    });
  }
  return orders;
}

export function costOf(order) {
  return COST_PER_UNIT * order.size;
}

// A bid counts only above cost, at or under the ceiling, with capacity to spare.
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not a whole number';
  if (capacityLeft < order.size) return 'not enough capacity left';
  if (bid <= costOf(order)) return 'at or below cost ' + costOf(order);
  if (bid > order.ceiling) return 'above ceiling ' + order.ceiling;
  return null;
}

// One playing of the 30 orders. seatBots[0] sits left and holds tie priority.
export function playHalf(orders, seatBots, seed, half) {
  const state = seatBots.map(() => ({ capacity: START_CAPACITY, score: 0, won: 0 }));
  const rows = [];
  for (const order of orders) {
    const bids = seatBots.map((bot, seat) => {
      const view = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: costOf(order),
        capacityLeft: state[seat].capacity,
        scoreSoFar: state[seat].score,
        seat,
        half,
        seed,
      };
      const raw = bot.bid(view);
      return raw === null || raw === undefined ? null : Math.round(raw);
    });
    const problems = bids.map((bid, seat) => bidProblem(bid, order, state[seat].capacity));
    const valid = bids.map((bid, seat) => (problems[seat] === null ? bid : null));
    let winner = null;
    if (valid[0] !== null && valid[1] !== null) winner = valid[0] <= valid[1] ? 0 : 1;
    else if (valid[0] !== null) winner = 0;
    else if (valid[1] !== null) winner = 1;
    let profit = 0;
    if (winner !== null) {
      profit = valid[winner] - costOf(order);
      state[winner].capacity -= order.size;
      state[winner].score += profit;
      state[winner].won += 1;
    }
    rows.push({
      half,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: costOf(order),
      bids,
      problems,
      winner,
      profit,
      capacityAfter: [state[0].capacity, state[1].capacity],
      scoreAfter: [state[0].score, state[1].score],
      why: explainRow(order, bids, problems, winner, seatBots),
    });
  }
  return { rows, totals: [state[0].score, state[1].score], won: [state[0].won, state[1].won] };
}

// Plain-language reason an order went the way it did, shown in arena and replay.
export function explainRow(order, bids, problems, winner, seatBots) {
  const name = (seat) => seatBots[seat].name;
  if (winner === null) {
    const bits = [0, 1].map((s) => name(s) + ' ' + (bids[s] === null ? 'passed' : 'bid ' + bids[s] + ' (' + problems[s] + ')'));
    return 'No valid bid, order goes to nobody. ' + bits.join('; ') + '.';
  }
  const loser = 1 - winner;
  if (bids[loser] !== null && problems[loser] === null && bids[loser] === bids[winner]) {
    return 'Equal bids at ' + bids[winner] + ': seat priority gives it to ' + name(winner) + ' (left seat).';
  }
  if (problems[loser] !== null) {
    return name(winner) + ' takes it at ' + bids[winner] + '; ' + name(loser) + ' ' +
      (bids[loser] === null ? 'passed' : 'bid ' + bids[loser] + ', invalid: ' + problems[loser]) + '.';
  }
  return name(winner) + ' underbids ' + name(loser) + ' ' + bids[winner] + ' to ' + bids[loser] +
    ', profit ' + (bids[winner] - costOf(order)) + ' over cost ' + costOf(order) + '.';
}

// Full duel: same 30 orders twice, seats swapped, capacity reset to 24 each half.
export function runDuel(botA, botB, seed) {
  const orders = ordersFromSeed(seed);
  const first = playHalf(orders, [botA, botB], seed, 1);
  const second = playHalf(orders, [botB, botA], seed, 2);
  const totalA = first.totals[0] + second.totals[1];
  const totalB = first.totals[1] + second.totals[0];
  const log = {
    app: 'botarena-duel-log',
    version: 1,
    seed,
    bots: [botA.id, botB.id],
    seatPriority: SEAT_PRIORITY,
    orders,
    halves: [first.rows, second.rows],
    totals: [totalA, totalB],
    result: totalA > totalB ? botA.id : totalB > totalA ? botB.id : 'draw',
  };
  log.hash = duelLogHash(log);
  return log;
}

// FNV-1a over the canonical JSON of the log (hash field excluded).
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ('0000000' + (h >>> 0).toString(16)).slice(-8);
}

export function verifyDuelLog(log) {
  if (!log || log.app !== 'botarena-duel-log') return 'not a BotArena duel log';
  if (!Array.isArray(log.halves) || log.halves.length !== 2) return 'log must hold two halves';
  if (duelLogHash(log) !== log.hash) return 'hash mismatch: log was edited after the duel';
  return null;
}
