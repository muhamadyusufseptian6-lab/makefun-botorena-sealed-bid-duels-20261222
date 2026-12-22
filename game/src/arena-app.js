// BotArena screens: arena, replay, league, version comparison, developer.
// Every screen renders from the real duel engine — no hard-coded results.

import { runDuel } from './duel-engine.js';
import { REFERENCE_BOTS, TAKTIK_V1, TAKTIK_V2, botById } from './reference-bots.js';
import { runRoundRobinLeague, compareBotVersions, exportDuelLogJson, importDuelLogJson } from './league-and-compare.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const state = {
  botA: botById(params.get('a') || 'marge'),
  botB: botById(params.get('b') || 'zufall-fix'),
  seed: Number(params.get('seed') || 42),
  log: null,
  cursor: 0, // orders revealed, 0..60 across both halves
  timer: null,
};

function flatRows(log) {
  return [...log.halves[0], ...log.halves[1]];
}
// Which bot sits in seat 0 for a given flat row index.
function seatZeroBot(log, flatIndex) {
  return flatIndex < 30 ? log.bots[0] : log.bots[1];
}
function botName(id) {
  return botById(id).name + (id.startsWith('taktik') ? ' ' + botById(id).version : '');
}

// Running totals per bot (not per seat) after `cursor` revealed orders.
function runningTotals(log, cursor) {
  const rows = flatRows(log);
  let a = 0, b = 0;
  for (let i = 0; i < cursor; i++) {
    const row = rows[i];
    if (row.winner === null) continue;
    const winnerId = row.winner === 0 ? seatZeroBot(log, i) : (seatZeroBot(log, i) === log.bots[0] ? log.bots[1] : log.bots[0]);
    if (winnerId === log.bots[0]) a += row.profit; else b += row.profit;
  }
  return [a, b];
}

function newDuel(botA, botB, seed, cursor) {
  state.botA = botA; state.botB = botB; state.seed = seed;
  state.log = runDuel(botA, botB, seed);
  state.cursor = cursor;
  stopPlay();
  $('head-seed').textContent = seed;
  $('head-hash').textContent = state.log.hash;
  renderArena();
  renderReplay();
}

function botCardHtml(bot, side, score, capacity, bid, bidState, seatNote) {
  const pct = Math.max(0, Math.min(100, (capacity / 24) * 100));
  const bidHtml = bidState === 'hidden'
    ? '<div class="bid-chip">SEALED BID<b>•••</b>hidden until both are in</div>'
    : '<div class="bid-chip ' + bidState + '">' + (bidState === 'won' ? 'WINNING BID' : bid === null ? 'NO BID' : 'BID') +
      '<b>' + (bid === null ? 'PASS' : bid) + '</b>' + seatNote + '</div>';
  return '<div class="bot-name">' + bot.name + (bot.id.startsWith('taktik') ? ' ' + bot.version : '') + '</div>' +
    '<div class="bot-blurb">' + bot.blurb + '</div>' +
    '<div class="bot-score">' + score + ' <small>points</small></div>' +
    '<div class="cap-bar"><div class="cap-fill" style="width:' + pct + '%"></div></div>' +
    '<div class="cap-label"><span>capacity left</span><span><b>' + capacity + '</b> / 24 units</span></div>' +
    bidHtml;
}

function orderCardHtml(log, cursor) {
  const rows = flatRows(log);
  if (cursor === 0) {
    return '<div class="order-kicker">SEALED-BID DELIVERY ORDERS</div>' +
      '<div class="order-title">Ready</div>' +
      '<p class="note">30 orders, then the same 30 with seats swapped.<br>Press Play or Step.</p>';
  }
  const row = rows[cursor - 1];
  const winnerId = row.winner === null ? null
    : row.winner === 0 ? seatZeroBot(log, cursor - 1)
    : (seatZeroBot(log, cursor - 1) === log.bots[0] ? log.bots[1] : log.bots[0]);
  const verdict = winnerId === null
    ? 'Nobody takes it — no valid bid'
    : botName(winnerId) + ' wins · <span class="profit">+' + row.profit + ' profit</span>';
  return '<div class="order-kicker">HALF ' + row.half + ' · ORDER ' + row.index + ' OF 30</div>' +
    '<div class="order-title">Delivery #' + row.index + '</div>' +
    '<div class="units">' + '▣'.repeat(row.size) + '</div>' +
    '<div class="order-facts">' +
    '<div class="fact"><b>' + row.size + '</b><span>UNITS</span></div>' +
    '<div class="fact"><b>' + row.ceiling + '</b><span>CEILING</span></div>' +
    '<div class="fact"><b>' + row.cost + '</b><span>COST 3×' + row.size + '</span></div>' +
    '</div><div class="order-verdict">' + verdict + '</div>';
}

function renderDuelInto(prefix) {
  const log = state.log;
  const rows = flatRows(log);
  const cursor = state.cursor;
  const [totalA, totalB] = runningTotals(log, cursor);
  let capA = 24, capB = 24, bidA = null, bidB = null, stateA = 'hidden', stateB = 'hidden';
  let noteA = 'left seat · wins ties', noteB = 'right seat';
  if (cursor > 0) {
    const row = rows[cursor - 1];
    const aIsSeat0 = seatZeroBot(log, cursor - 1) === log.bots[0];
    capA = row.capacityAfter[aIsSeat0 ? 0 : 1];
    capB = row.capacityAfter[aIsSeat0 ? 1 : 0];
    bidA = row.bids[aIsSeat0 ? 0 : 1];
    bidB = row.bids[aIsSeat0 ? 1 : 0];
    const winnerIsA = row.winner !== null && ((row.winner === 0) === aIsSeat0);
    stateA = row.winner === null ? 'lost' : winnerIsA ? 'won' : 'lost';
    stateB = row.winner === null ? 'lost' : winnerIsA ? 'lost' : 'won';
    noteA = aIsSeat0 ? 'left seat · wins ties' : 'right seat (swapped)';
    noteB = aIsSeat0 ? 'right seat' : 'left seat · wins ties (swapped)';
    if (row.problems[aIsSeat0 ? 0 : 1]) noteA += ' · ' + row.problems[aIsSeat0 ? 0 : 1];
    if (row.problems[aIsSeat0 ? 1 : 0]) noteB += ' · ' + row.problems[aIsSeat0 ? 1 : 0];
  }
  $(prefix + 'card-a').innerHTML = botCardHtml(state.botA, 'left', totalA, capA, bidA, stateA, noteA);
  $(prefix + 'card-b').innerHTML = botCardHtml(state.botB, 'right', totalB, capB, bidB, stateB, noteB);
  $(prefix + 'card-a').classList.toggle('winner', stateA === 'won');
  $(prefix + 'card-b').classList.toggle('winner', stateB === 'won');
  $(prefix + 'order-card').innerHTML = orderCardHtml(log, cursor);
  const why = cursor === 0
    ? '<b>How it works:</b> both bots bid blind on each order. Lowest valid bid (above cost, at or under the ceiling) wins, spends capacity, earns bid − cost.'
    : cursor >= 60
      ? '<b>Full time:</b> ' + botName(log.bots[0]) + ' ' + log.totals[0] + ' — ' + log.totals[1] + ' ' + botName(log.bots[1]) +
        (log.result === 'draw' ? ' · draw.' : ' · ' + botName(log.result) + ' wins the duel.') +
        ' Seed ' + log.seed + ' replays this exactly, hash ' + log.hash + '.'
      : '<b>Why:</b> ' + rows[cursor - 1].why;
  $(prefix === '' ? 'why-line' : prefix + 'why').innerHTML = why;
}

function renderArena() {
  renderDuelInto('');
  const log = state.log;
  const rows = flatRows(log);
  const half = state.cursor <= 30 ? 1 : 2;
  $('tape-title').textContent = 'Order tape — half ' + half + ' of 2 (amber = ' + state.botA.name + ', cyan = ' + state.botB.name + ', ✕ = nobody)';
  $('tape-progress').textContent = state.cursor + ' / 60 orders revealed';
  const start = half === 1 ? 0 : 30;
  $('tape-row').innerHTML = rows.slice(start, start + 30).map((row, k) => {
    const i = start + k;
    if (i >= state.cursor) return '<div class="tape-cell">' + row.index + '</div>';
    const winnerId = row.winner === null ? null
      : row.winner === 0 ? seatZeroBot(log, i)
      : (seatZeroBot(log, i) === log.bots[0] ? log.bots[1] : log.bots[0]);
    const cls = winnerId === null ? 'none' : winnerId === log.bots[0] ? 'a' : 'b';
    const label = winnerId === null ? '✕' : '+' + row.profit;
    return '<div class="tape-cell ' + cls + (i === state.cursor - 1 ? ' now' : '') + '" title="Order ' + row.index + '">' + label + '</div>';
  }).join('');
}

function renderReplay() {
  const log = state.log;
  $('replay-seed').textContent = log.seed;
  $('replay-hash').textContent = log.hash;
  $('replay-meta').innerHTML = '<b>' + botName(log.bots[0]) + ' ' + log.totals[0] + ' — ' + log.totals[1] + ' ' + botName(log.bots[1]) + '</b><br>' +
    'Same seed + same bots rebuild this log byte for byte. Step through all 60 orders; every row says why it went that way.';
  renderDuelInto('replay-');
  const rows = flatRows(log);
  const head = '<tr><th>HALF</th><th>#</th><th>SIZE</th><th>CEIL</th><th>' + state.botA.name.toUpperCase() + ' BID</th><th>' +
    state.botB.name.toUpperCase() + ' BID</th><th>WINNER</th><th>PROFIT</th><th>WHY</th></tr>';
  $('replay-table').innerHTML = head + rows.map((row, i) => {
    const aIsSeat0 = seatZeroBot(log, i) === log.bots[0];
    const winnerId = row.winner === null ? 'nobody'
      : botName(row.winner === 0 ? seatZeroBot(log, i) : (aIsSeat0 ? log.bots[1] : log.bots[0]));
    const cls = i === state.cursor - 1 ? 'now' : i >= state.cursor ? 'future' : '';
    const fmt = (bid) => bid === null ? 'pass' : bid;
    return '<tr class="' + cls + '"><td>' + row.half + '</td><td>' + row.index + '</td><td>' + row.size +
      '</td><td>' + row.ceiling + '</td><td>' + fmt(row.bids[aIsSeat0 ? 0 : 1]) + '</td><td>' +
      fmt(row.bids[aIsSeat0 ? 1 : 0]) + '</td><td>' + winnerId + '</td><td>' +
      (row.winner === null ? '—' : '+' + row.profit) + '</td><td>' + row.why + '</td></tr>';
  }).join('');
  const nowRow = $('replay-table').querySelector('tr.now');
  const wrap = document.querySelector('.log-wrap');
  if (nowRow && wrap) wrap.scrollTop += nowRow.getBoundingClientRect().top - wrap.getBoundingClientRect().top - 64;
}

function renderLeague() {
  const { rows, fixtures } = runRoundRobinLeague(REFERENCE_BOTS, [11, 42, 777]);
  $('league-table').innerHTML =
    '<tr><th>#</th><th>BOT</th><th>STRATEGY</th><th class="num">P</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">AVG SCORE</th><th class="num">POINTS</th></tr>' +
    rows.map((row, i) => '<tr><td><span class="rank-badge">' + (i + 1) + '</span></td><td><b>' + row.bot.name +
      '</b> <span class="note">' + row.bot.version + '</span></td><td class="note">' + row.bot.blurb + '</td>' +
      '<td class="num">' + row.played + '</td><td class="num">' + row.wins + '</td><td class="num">' + row.draws +
      '</td><td class="num">' + row.losses + '</td><td class="num">' + row.averageScore.toFixed(1) +
      '</td><td class="num pts">' + row.points + '</td></tr>').join('');
  $('league-note').textContent = fixtures.length + ' duels (15 pairs × 3 seeds), each duel 60 orders with seats swapped. ' +
    'Average score can mislead: a bot that feasts on weak rivals but loses the head-to-head still drops points — that is the league working as intended.';
}

function renderCompare() {
  const opponents = REFERENCE_BOTS.filter((bot) => ['sprint', 'marge', 'ledger'].includes(bot.id));
  const cmp = compareBotVersions(TAKTIK_V1, TAKTIK_V2, opponents, [11, 42, 777]);
  $('compare-title').innerHTML = 'Taktik v1 → v2 <span class="sub">same 3 opponents · same seeds 11 / 42 / 777 · only the version changes</span>';
  const max = Math.max(...cmp.perOpponent.flatMap((r) => [r.scoreX, r.scoreY]), 1);
  $('compare-body').innerHTML = cmp.perOpponent.map((r) =>
    '<div class="compare-row"><div><b>vs ' + r.opponent.name + '</b><br><span class="note">v1 ' + r.scoreX + ' · v2 ' + r.scoreY + '</span></div>' +
    '<div class="bar-track"><div class="bar-x" style="width:' + (r.scoreX / max * 100) + '%"></div>' +
    '<div class="bar-y" style="width:' + (r.scoreY / max * 100) + '%"></div></div>' +
    '<div class="' + (r.diff >= 0 ? 'diff-pos' : 'diff-neg') + '">' + (r.diff >= 0 ? '+' : '') + r.diff + ' pts</div></div>'
  ).join('') +
    '<p class="note">Grey bar = v1 total, green bar = v2 total. Total across 9 duels: v1 <b>' + cmp.totalX + '</b> → v2 <b>' + cmp.totalY + '</b> (' +
    (cmp.diff >= 0 ? '+' : '') + cmp.diff + '). v2 defends small late orders and refuses big ones it cannot carry; ' +
    cmp.flippedOrders.length + ' orders flipped winner because of it.</p>';
  $('compare-flips').innerHTML =
    '<tr><th>OPPONENT</th><th class="num">SEED</th><th class="num">HALF</th><th class="num">ORDER</th><th class="num">SIZE</th><th class="num">CEILING</th><th class="num">v1 BID</th><th class="num">v2 BID</th><th>CHANGE</th></tr>' +
    cmp.flippedOrders.slice(0, 7).map((f) => '<tr><td>' + f.opponent + '</td><td class="num">' + f.seed +
      '</td><td class="num">' + f.half + '</td><td class="num">#' + f.index + '</td><td class="num">' + f.size +
      '</td><td class="num">' + f.ceiling + '</td><td class="num">' + (f.bidX === null ? 'pass' : f.bidX) +
      '</td><td class="num">' + (f.bidY === null ? 'pass' : f.bidY) + '</td><td>' + f.change + '</td></tr>').join('') +
    (cmp.flippedOrders.length > 7 ? '<tr><td colspan="9" class="note">…and ' + (cmp.flippedOrders.length - 7) + ' more flipped orders in the full comparison.</td></tr>' : '');
}

// ---- controls ----
function stopPlay() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; $('btn-play').textContent = '▶ Play'; }
}
function setCursor(cursor) {
  state.cursor = Math.max(0, Math.min(60, cursor));
  renderArena();
  renderReplay();
}
$('btn-step').onclick = () => { stopPlay(); setCursor(state.cursor + 1); };
$('btn-back').onclick = () => { stopPlay(); setCursor(state.cursor - 1); };
$('btn-finish').onclick = () => { stopPlay(); setCursor(60); };
$('btn-replay-step').onclick = () => setCursor(state.cursor + 1);
$('btn-replay-back').onclick = () => setCursor(state.cursor - 1);
$('btn-play').onclick = () => {
  if (state.timer) { stopPlay(); return; }
  if (state.cursor >= 60) state.cursor = 0;
  $('btn-play').textContent = '⏸ Pause';
  state.timer = setInterval(() => {
    setCursor(state.cursor + 1);
    if (state.cursor >= 60) stopPlay();
  }, 650);
};

const pickOptions = [...REFERENCE_BOTS, TAKTIK_V2]
  .map((bot) => '<option value="' + bot.id + '">' + bot.name + ' ' + bot.version + '</option>').join('');
$('pick-a').innerHTML = pickOptions;
$('pick-b').innerHTML = pickOptions;
$('pick-a').value = state.botA.id;
$('pick-b').value = state.botB.id;
$('pick-seed').value = state.seed;
$('btn-new-duel').onclick = () => newDuel(botById($('pick-a').value), botById($('pick-b').value), Number($('pick-seed').value || 0), 0);
$('btn-replay-open').onclick = () => newDuel(state.botA, state.botB, Number($('replay-seed-input').value || 0), 0);

function showScreen(name) {
  document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === 'screen-' + name));
  document.querySelectorAll('#tabs button').forEach((el) => el.classList.toggle('active', el.dataset.screen === name));
  if (name === 'replay') renderReplay();
}
$('tabs').addEventListener('click', (event) => {
  if (event.target.dataset.screen) showScreen(event.target.dataset.screen);
});
$('btn-goto-dev').onclick = () => showScreen('dev');

function exportCurrentDuel() {
  const text = exportDuelLogJson(state.log);
  $('log-json').value = text;
  const blob = new Blob([text], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'botarena-seed-' + state.log.seed + '-' + state.log.hash + '.json';
  link.click();
  URL.revokeObjectURL(link.href);
}
$('btn-export').onclick = exportCurrentDuel;
$('btn-export-2').onclick = exportCurrentDuel;
$('btn-import').onclick = () => {
  const result = importDuelLogJson($('log-json').value);
  if (!result.ok) {
    $('import-result').textContent = '✕ Import rejected: ' + result.error;
    return;
  }
  $('import-result').textContent = '✓ Log verified: hash ' + result.log.hash + ' matches and the engine rebuilds the identical duel from seed ' + result.log.seed + '. Loaded into the arena.';
  $('pick-a').value = result.log.bots[0];
  $('pick-b').value = result.log.bots[1];
  $('pick-seed').value = result.log.seed;
  newDuel(botById(result.log.bots[0]), botById(result.log.bots[1]), result.log.seed, 60);
};

// ---- boot (screenshot states: ?shot=arena|replay|league|compare) ----
renderLeague();
renderCompare();
const shot = params.get('shot');
const startCursor = shot === 'replay' ? 41 : shot === 'arena' ? 17 : 17;
newDuel(state.botA, state.botB, state.seed, startCursor);
if (shot && ['arena', 'replay', 'league', 'compare', 'dev'].includes(shot)) showScreen(shot);
