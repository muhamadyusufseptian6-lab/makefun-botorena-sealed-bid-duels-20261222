# BotArena — Sealed-Bid Delivery Duels

[![make.fun competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/muhamadyusufseptian6-lab/makefun-botorena-sealed-bid-duels-20261222/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/muhamadyusufseptian6-lab/makefun-botorena-sealed-bid-duels-20261222/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bots duel over 30 sealed-bid delivery orders, then the same 30
again with seats swapped. Watch it live, replay a loss order by order, run the
round-robin league, and compare two versions of your bot on identical tasks.

Seed 42, Marge vs Zufall-fix, ends **104–105** — open it and step to the end.

## Open the app

No build step, no network, no dependencies. Serve the folder and open it:

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

Any static file server works too (`python3 -m http.server -d game`).

## The duel

- 30 delivery orders per half, each 1–5 capacity units, price ceiling 8–28.
- Each bot starts each half with 24 capacity units. Cost is 3 points per unit.
- Both bots bid blind: a whole number above cost and at or under the ceiling,
  or pass. Lowest valid bid wins; the left seat wins equal bids (shown in the
  app). No valid bid means the order goes to nobody.
- The winner spends the capacity and earns bid − cost. The same orders are
  then played again with seats swapped and capacity reset. Higher total wins.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play, pause, step forward and
   back. Both bids, the winner, capacity left, running score, an order tape
   and a plain-language "why" line for every order.
2. **Replay** — reopen any finished duel from its seed and step through all
   60 orders, with the seed and the duel-log hash set large and the full
   audit table underneath.
3. **Leaderboard** — round-robin of all six reference bots (every pair,
   seeds 11/42/777), wins/draws/losses, league points (3/1/0), average score.
4. **Version comparison** — Taktik v1 vs v2 against the same three opponents
   on the same seeds: score difference per opponent and every order whose
   winner flipped.
5. **Developer** — the bot interface, how to add a bot, and JSON export /
   import of a full duel log. Import verifies the hash and rebuilds the duel
   from its seed, rejecting edited logs.

## Determinism

The same seed and the same two bots always produce exactly the same duel log.
Orders come from a seeded PRNG (`game/src/duel-engine.js`), every reference
bot is a pure function of the visible state, and even Zufall-fix derives its
"random" bid from the duel seed and order index. The log carries an FNV-1a
hash shown in the header and on the replay screen.

## Bot interface

A bot is a JavaScript object with one method. It receives the visible state
and returns a whole-number bid, or `null` to pass:

```js
const myBot = {
  id: 'my-bot', name: 'MyBot', version: '1.0',
  blurb: 'What this strategy does, in one line.',
  bid(view) {
    // view: { orderIndex, ordersLeft, size, ceiling, cost,
    //         capacityLeft, scoreSoFar, seat, half, seed }
    if (view.capacityLeft < view.size) return null;
    return view.cost + 2;
  },
};
```

## Add a bot

Add the object to `game/src/reference-bots.js` and include it in
`REFERENCE_BOTS`. It then appears in the arena pickers, the round-robin
league and version comparison. Keep it deterministic: derive any randomness
from `view.seed` and `view.orderIndex`, or replays will not reproduce.

Reference bots: **Sprint** (cost + 1 volume), **Marge** (margin holder),
**Taktik v1/v2** (capacity-scarcity pricing), **Zufall-fix** (seeded
pseudo-random), **Sniper** (big/rich orders only), **Ledger** (profit-per-unit
accountant, current league leader).

## Layout

- `game/index.html` — the app shell and its five screens
- `game/src/duel-engine.js` — orders, sealed-bid rules, log hash, why-lines
- `game/src/reference-bots.js` — the six deterministic bots + Taktik v2
- `game/src/league-and-compare.js` — round-robin, version comparison, JSON log export/import
- `game/src/arena-app.js` — screen rendering and controls
- `main.ts` — hands `game/`, `screenshots/` and `dossier.json` to the output directory

MIT licensed. Built for make.fun — referral code `515temp1`.
