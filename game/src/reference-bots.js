// Reference bots. A bot is a plain object: { id, name, version, blurb, bid(view) }.
// view = { orderIndex, ordersLeft, size, ceiling, cost, capacityLeft, scoreSoFar, seat, half, seed }
// bid returns a whole-number bid, or null to pass. Every bot here is deterministic:
// the same view always earns the same bid, so a seed replays exactly.

function clampBid(want, view) {
  if (view.capacityLeft < view.size) return null;
  const bid = Math.min(view.ceiling, Math.max(view.cost + 1, Math.round(want)));
  return bid > view.cost && bid <= view.ceiling ? bid : null;
}

// Sprint: cost + 1, every time. Wins volume, earns almost nothing per order.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', version: '1.0',
  blurb: 'Bids cost + 1 on everything. Wins the most orders, starves on margin.',
  bid(view) { return clampBid(view.cost + 1, view); },
};

// Marge: holds out for a fat margin, passes on thin ceilings.
export const margeBot = {
  id: 'marge', name: 'Marge', version: '1.0',
  blurb: 'Bids halfway between cost and ceiling; passes when the margin is under 4.',
  bid(view) {
    if (view.ceiling - view.cost < 4) return null;
    return clampBid(view.cost + (view.ceiling - view.cost) * 0.55, view);
  },
};

// Taktik: prices capacity scarcity. Early and rich, it bids low; late or
// nearly full, it charges for the last units. Two versions ship for the
// version-comparison screen: v2 learned to defend small orders late.
export function makeTaktik(version) {
  return {
    id: 'taktik-' + version, name: 'Taktik', version,
    blurb: version === 'v2'
      ? 'v2: scarcity pricing, plus a late-game discount on small orders it can still carry.'
      : 'v1: scarcity pricing — bid rises as capacity and orders run out.',
    bid(view) {
      const scarcity = 1 - view.capacityLeft / 24;
      const urgency = view.ordersLeft <= 6 ? 0.25 : 0;
      let share = 0.18 + scarcity * 0.5 + urgency;
      if (version === 'v2' && view.ordersLeft <= 8 && view.size <= 2) share -= 0.22;
      if (version === 'v2' && view.size >= 4 && view.capacityLeft <= 8) return null;
      return clampBid(view.cost + (view.ceiling - view.cost) * share, view);
    },
  };
}

// Zufall-fix: seeded pseudo-random, but the seed is the duel seed and the
// order index, so the "random" bid replays identically forever.
export const zufallBot = {
  id: 'zufall-fix', name: 'Zufall-fix', version: '1.0',
  blurb: 'Seeded pseudo-random bid between cost + 1 and the ceiling. Same seed, same bids.',
  bid(view) {
    let h = (view.seed * 2654435761 + view.orderIndex * 40503 + view.half * 97 + view.seat * 13) >>> 0;
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    const roll = (h >>> 0) / 4294967296;
    if (roll < 0.12) return null;
    return clampBid(view.cost + 1 + roll * (view.ceiling - view.cost - 1), view);
  },
};

// Sniper: ignores small fry, pounces on big orders with high ceilings.
export const sniperBot = {
  id: 'sniper', name: 'Sniper', version: '1.0',
  blurb: 'Passes unless the order is big or the ceiling is rich, then bids to win it.',
  bid(view) {
    const rich = view.ceiling - view.cost >= 9;
    if (!rich && view.size < 4) return null;
    return clampBid(view.cost + Math.max(1, (view.ceiling - view.cost) * 0.3), view);
  },
};

// Ledger: expected-value accountant. Bids the price where profit per capacity
// unit beats the going rate for the orders still to come.
export const ledgerBot = {
  id: 'ledger', name: 'Ledger', version: '1.0',
  blurb: 'Bids only when profit per capacity unit beats the rate left in the duel.',
  bid(view) {
    const rate = view.ordersLeft > 15 ? 1.6 : view.ordersLeft > 6 ? 1.1 : 0.55;
    const want = view.cost + Math.ceil(rate * view.size);
    if (want > view.ceiling) return null;
    return clampBid(want, view);
  },
};

export const REFERENCE_BOTS = [sprintBot, margeBot, makeTaktik('v1'), zufallBot, sniperBot, ledgerBot];
export const TAKTIK_V1 = makeTaktik('v1');
export const TAKTIK_V2 = makeTaktik('v2');

export function botById(id) {
  if (id === 'taktik-v2') return TAKTIK_V2;
  return REFERENCE_BOTS.find((bot) => bot.id === id) || sprintBot;
}
