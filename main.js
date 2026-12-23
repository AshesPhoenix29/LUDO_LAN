import { newGame, roll, move, pass, legalMoves, current, ranking, abs, COLORS, SEATS, START, SAFE, HOME } from './game.js';

// ---- Board geometry (15x15 grid, [row, col]) ----
const TRACK = [
  [6,1],[6,2],[6,3],[6,4],[6,5], [5,6],[4,6],[3,6],[2,6],[1,6],[0,6], [0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8], [6,9],[6,10],[6,11],[6,12],[6,13],[6,14], [7,14],[8,14],
  [8,13],[8,12],[8,11],[8,10],[8,9], [9,8],[10,8],[11,8],[12,8],[13,8],[14,8], [14,7],[14,6],
  [13,6],[12,6],[11,6],[10,6],[9,6], [8,5],[8,4],[8,3],[8,2],[8,1],[8,0], [7,0],[6,0],
];
const range5 = f => [0, 1, 2, 3, 4].map(f);
const HOME_COL = {
  red: range5(k => [7, 1 + k]), green: range5(k => [1 + k, 7]),
  yellow: range5(k => [7, 13 - k]), blue: range5(k => [13 - k, 7]),
};
const BASE = { red: [0, 0], green: [0, 9], yellow: [9, 9], blue: [9, 0] };
const SLOTS = [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]];
const FINISH = { red: [7, 6], green: [6, 7], yellow: [7, 8], blue: [8, 7] };

function cellOf(color, p, i) {
  if (p < 0) return [BASE[color][0] + SLOTS[i][0], BASE[color][1] + SLOTS[i][1]];
  if (p <= 50) return TRACK[abs(color, p)];
  if (p < HOME) return HOME_COL[color][p - 51];
  return FINISH[color];
}

// ---- Authentic 3D layered Ludo pawn SVG ----
function pawnSVG(color) {
  return `<svg class="pawn-svg" viewBox="0 0 40 50" aria-hidden="true">
    <ellipse cx="20" cy="45.5" rx="14.5" ry="3.8" fill="#0d1322" opacity="0.38"/>
    <ellipse cx="20" cy="42.5" rx="13.5" ry="4.8" fill="url(#grad-${color}-base)"/>
    <ellipse cx="20" cy="40.5" rx="13.2" ry="4.2" fill="url(#grad-${color}-body)"/>
    <path d="M9 39.5 C10 31, 14.5 27, 15.2 21.5 L24.8 21.5 C25.5 27, 30 31, 31 39.5 C27 42, 13 42, 9 39.5 Z" fill="url(#grad-${color}-body)"/>
    <ellipse cx="20" cy="21.5" rx="5.5" ry="2" fill="url(#grad-${color}-base)" opacity="0.55"/>
    <circle cx="20" cy="13.5" r="8.6" fill="url(#grad-${color}-body)"/>
    <circle cx="20" cy="13.5" r="8.6" fill="url(#pawn-sheen)"/>
    <ellipse cx="16.8" cy="9.8" rx="3.2" ry="2" transform="rotate(-24 16.8 9.8)" fill="#ffffff" opacity="0.48"/>
    <path d="M12.5 38.2 C15 39.8, 25 39.8, 27.5 38.2" stroke="#ffffff" stroke-opacity="0.28" stroke-width="1.2" fill="none" stroke-linecap="round"/>
  </svg>`;
}

// ---- DOM helpers ----
const $ = id => document.getElementById(id);
const div = cls => Object.assign(document.createElement('div'), { className: cls });
const cap = s => s[0].toUpperCase() + s.slice(1);
const initials = name => name.trim().slice(0, 2).toUpperCase();
const formatTime = ms => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const board = $('board'), diceBtn = $('dice-btn'), diceFace = $('dice-face');
const tokenEls = {};
let state, lastRollId = 0, timerId = null, resultShown = false;

// Render miniature decorative pawns on the setup screen
$('brand-pawns').innerHTML = COLORS.map(c => `<span class="mini-pawn">${pawnSVG(c)}</span>`).join('');

function place(el, r, c, w = 1, h = 1) {
  el.style.gridArea = `${r + 1} / ${c + 1} / span ${h} / span ${w}`;
  board.append(el);
  return el;
}

function drawBoard() {
  board.replaceChildren();
  board.dataset.players = state.players.join();

  for (const [color, [r, c]] of Object.entries(BASE)) {
    place(div(`base ${color}`), r, c, 6, 6);
    SLOTS.forEach(([dr, dc]) => setSlotPos(board.appendChild(div(`slot ${color}`)), r + dr, c + dc));
  }
  TRACK.forEach(([r, c], i) => {
    const start = Object.keys(START).find(k => START[k] === i);
    const el = place(div(`cell ${start ?? ''}${SAFE.has(i) ? ' safe' : ''}`), r, c);
    if (SAFE.has(i)) el.textContent = start ? '◎' : '★';
  });
  for (const [color, cells] of Object.entries(HOME_COL))
    cells.forEach(([r, c]) => place(div(`cell home-col ${color}`), r, c));

  const center = place(div('center'), 6, 6, 3, 3);
  center.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" class="center-svg" aria-hidden="true">
    <polygon points="0,0 100,0 50,50" fill="var(--green)"/>
    <polygon points="100,0 100,100 50,50" fill="var(--yellow)"/>
    <polygon points="0,100 100,100 50,50" fill="var(--blue)"/>
    <polygon points="0,0 0,100 50,50" fill="var(--red)"/>
    <line x1="0" y1="0" x2="100" y2="100" stroke="#222" stroke-width="1.6"/>
    <line x1="100" y1="0" x2="0" y2="100" stroke="#222" stroke-width="1.6"/>
  </svg>`;

  for (const k in tokenEls) delete tokenEls[k];
  for (const color of state.players) for (let i = 0; i < 4; i++) {
    const t = board.appendChild(div(`token ${color}`));
    t.innerHTML = pawnSVG(color);
    t.onclick = () => color === current(state) && userAction({ type: 'move', i });
    tokenEls[color + i] = t;
  }
}

function setSlotPos(el, r, c) {
  el.style.top = `${(r + 0.12) * 100 / 15}%`;
  el.style.left = `${(c + 0.12) * 100 / 15}%`;
  el.style.width = el.style.height = `${0.76 * 100 / 15}%`;
}

// Position a 3D pawn so its circular base sits naturally inside cell (r, c)
function setPawnPos(el, r, c, scale = 1, layer = 0) {
  const w = 0.92 * scale;
  const h = w * 1.25;
  el.style.left = `${(c + (1 - w) / 2) * 100 / 15}%`;
  el.style.top = `${(r + 0.92 - h) * 100 / 15}%`;
  el.style.width = `${w * 100 / 15}%`;
  el.style.height = `${h * 100 / 15}%`;
  el.style.zIndex = String(10 + Math.round(r * 2) + layer);
}

// ---- Player cards around the board ----
function renderPlayerCards() {
  const who = current(state), goneSet = new Set(state.gone ?? []), ended = !!(state.winner || state.calledOff);
  for (const color of COLORS) {
    const card = $('card-' + color);
    const idx = state.players.indexOf(color);
    if (idx === -1) {
      card.className = `player-card ${color} empty`;
      card.innerHTML = `<div class="avatar muted">–</div><div class="p-info"><span class="p-name">Open Seat</span><span class="p-sub">Not playing</span></div>`;
      continue;
    }
    const name = nameOf(idx);
    const isMe = mode !== 'local' && mySeat === idx;
    const isActive = !ended && color === who;
    const isGone = goneSet.has(idx);
    const homeCount = state.tokens[color].filter(p => p === HOME).length;
    const dots = Array.from({ length: 4 }, (_, k) => `<i class="${k < homeCount ? 'done' : ''}"></i>`).join('');

    card.className = `player-card ${color}${isActive ? ' active' : ''}${isGone ? ' offline' : ''}`;
    card.innerHTML = `
      <div class="avatar ${color}">${initials(name)}<span class="presence ${isGone ? 'off' : 'on'}"></span></div>
      <div class="p-info">
        <div class="p-name">${esc(name)}${isMe ? ' <small>(You)</small>' : ''}</div>
        <div class="p-meta"><span class="home-dots" title="${homeCount}/4 home">${dots}</span><span class="p-score">${homeCount}/4</span></div>
      </div>
      <span class="react-bubble" id="bubble-${color}"></span>
    `;
  }
}

function render() {
  if (board.dataset.players !== state.players.join()) drawBoard();
  const who = current(state);
  const myTurn = mode === 'local' || mySeat === state.turn;
  const movable = new Set(legalMoves(state));

  // Group tokens sharing a square so stacked pawns stay offset & layered
  const groups = {};
  for (const color of state.players) state.tokens[color].forEach((p, i) => {
    const [r, c] = cellOf(color, p, i);
    (groups[r + ',' + c] ??= []).push({ color, i, r, c });
  });
  for (const g of Object.values(groups)) g.forEach(({ color, i, r, c }, k) => {
    const el = tokenEls[color + i];
    const stacked = g.length > 1;
    const offX = stacked ? (k - (g.length - 1) / 2) * 0.24 : 0;
    const offY = stacked ? (k % 2 === 0 ? -0.06 : 0.08) : 0;
    setPawnPos(el, r + offY, c + offX, stacked ? 0.78 : 1, k);
    const canMove = myTurn && color === who && movable.has(i);
    el.classList.toggle('movable', canMove);
    if (canMove) el.style.zIndex = '60';
  });

  renderPlayerCards();

  // Animate 2D dice whenever a new roll happens
  if (state.rollId !== lastRollId) {
    lastRollId = state.rollId;
    if (state.lastRoll) {
      diceFace.classList.remove('rolling');
      void diceFace.offsetWidth;
      diceFace.className = `dice-face f${state.lastRoll} rolling`;
    }
  } else if (state.lastRoll) {
    diceFace.className = `dice-face f${state.lastRoll}`;
  }

  // Match status & dock
  const ended = !!(state.winner || state.calledOff);
  const activeCount = state.players.length - (state.gone?.length ?? 0);
  $('meta-room').textContent = mode === 'local' ? 'LOCAL' : `ROOM ${roomCode}`;
  $('meta-players').textContent = `● ${activeCount}/${state.players.length}`;

  const badge = $('status-badge');
  if (state.calledOff) {
    badge.textContent = 'Called Off';
    badge.className = 'status-pill over';
  } else if (state.winner) {
    badge.textContent = 'Game Over';
    badge.className = 'status-pill over';
  } else if (mode === 'local') {
    badge.textContent = `${cap(who)}'s Turn`;
    badge.className = `status-pill ${who}`;
  } else if (myTurn) {
    badge.textContent = 'Your Turn';
    badge.className = `status-pill ${who} yours`;
  } else {
    badge.textContent = `${nameOf(state.turn)}'s Turn`;
    badge.className = `status-pill ${who}`;
  }

  const action = state.dice == null ? 'Roll the dice' : 'Choose a pawn to move';
  $('status').textContent = state.calledOff ? 'Match called off'
    : state.winner ? `${nameOf(state.players.indexOf(state.winner))} wins!`
    : mode !== 'local' && myTurn ? `Your Turn · ${action}` : `${nameOf(state.turn)} · ${action}`;
  $('note').textContent = state.note || (state.dice ? `Rolled a ${state.dice}` : 'Waiting for roll');

  diceBtn.className = `dice-btn ${ended ? '' : who}${myTurn && state.dice == null && !ended ? ' ready' : ''}`;
  diceBtn.disabled = !myTurn || state.dice != null || ended;

  if (ended && !resultShown) {
    resultShown = true;
    setTimeout(renderResult, 900);
  }
}

function renderResult() {
  stopTimer();
  const order = ranking(state);
  const elapsed = (state.endedAt ?? Date.now()) - state.startedAt;
  const activeCount = state.players.length - (state.gone?.length ?? 0);

  if (state.calledOff) {
    $('result-icon').textContent = '🏳️';
    $('result-pill').textContent = 'Match Called Off';
    $('winner-title').textContent = 'Not Enough Players';
    $('result-meta').textContent = `All other players left · Duration ${formatTime(elapsed)}`;
  } else {
    const winIdx = state.players.indexOf(state.winner);
    $('result-icon').textContent = '🏆';
    $('result-pill').textContent = 'Match Complete';
    $('winner-title').textContent = `${nameOf(winIdx)} Wins!`;
    $('result-meta').textContent = `Match duration ${formatTime(elapsed)} · ${state.players.length} players`;
  }

  $('rankings').innerHTML = order.map((color, rank) => {
    const idx = state.players.indexOf(color);
    const home = state.tokens[color].filter(p => p === HOME).length;
    const st = state.stats?.[color] ?? { captures: 0, sixes: 0 };
    const leftTag = state.gone?.includes(idx) ? ' (left)' : '';
    return `<li class="rank-item ${color}">
      <span class="rank-pos">#${rank + 1}</span>
      <span class="mini-pawn">${pawnSVG(color)}</span>
      <div class="rank-info">
        <strong>${esc(nameOf(idx))}${leftTag}</strong>
        <span>${home}/4 home · ${st.captures} captures · ${st.sixes} sixes</span>
      </div>
    </li>`;
  }).join('');

  $('rematch').hidden = mode === 'guest' || (mode === 'host' && activeCount < 2);
  show('result');
}

function startTimer() {
  stopTimer();
  const tick = () => { if (state) $('timer').textContent = formatTime((state.endedAt ?? Date.now()) - state.startedAt); };
  tick();
  timerId = setInterval(tick, 1000);
}
const stopTimer = () => { clearInterval(timerId); timerId = null; };

const nameOf = i => state?.names?.[i] ?? cap(state.players[i]);
const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const show = id => ['setup', 'lobby', 'game', 'result'].forEach(s => $(s).hidden = s !== id);

// ---- Reactions ----
function showReaction(color, emoji) {
  const el = $('bubble-' + color);
  if (!el) return;
  el.textContent = emoji;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}

function sendReaction(emoji) {
  $('react-tray').hidden = true;
  if (!state) return;
  const color = mode === 'local' ? current(state) : state.players[mySeat];
  if (mode === 'guest') hostConn?.send({ type: 'react', emoji });
  else {
    showReaction(color, emoji);
    broadcast({ type: 'react', color, emoji });
  }
}

// ---- Game flow. Host (or local) owns the state; guests only send intents. ----
let mode = 'local', mySeat = null, peer = null, hostConn = null, conns = [], names = [], gone = new Set(), roomCode, joinTimer;
const PREFIX = 'ludolan-';
const PEER_OPTS = { config: { iceServers: [] } }; // no STUN/TURN: only devices on the same LAN can connect
const broadcast = msg => conns.forEach(c => c?.open && c.send(msg));

function act(next) {
  if (next === state) return;
  state = { ...next, gone: [...gone] };
  // ponytail: players who left are skipped forever, add rejoin-by-name if people drop often
  while (!state.winner && !state.calledOff && gone.size < state.players.length && gone.has(state.turn))
    state = { ...pass(state, `${nameOf(state.turn)} left, turn skipped`), gone: [...gone] };
  render();
  broadcast({ type: 'state', state });
  const moves = legalMoves(state), snap = state;
  if (!state.calledOff && moves.length === 1) setTimeout(() => state === snap && act(move(state, moves[0])), 550);
}

function doAction(msg) {
  act(msg.type === 'roll' ? roll(state) : msg.type === 'move' ? move(state, msg.i) : state);
}

function userAction(msg) {
  if (mode === 'guest') hostConn.send(msg);
  else if (mode === 'local' || mySeat === state.turn) doAction(msg);
}

function startLocal(n) {
  mode = 'local'; mySeat = null; state = undefined; lastRollId = 0; resultShown = false; gone.clear();
  show('game');
  act(newGame(n));
  startTimer();
}

// ---- Host ----
function createRoom() {
  roomCode = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.random() * 23 | 0]).join('');
  mode = 'host'; mySeat = 0; names = [myName()]; conns = [null]; gone.clear(); state = undefined;
  $('error').textContent = 'Creating room…';
  peer = new Peer(PREFIX + roomCode, PEER_OPTS);
  peer.on('open', renderLobby);
  peer.on('error', e => {
    if (e.type === 'unavailable-id') { peer.destroy(); createRoom(); }
    else if (!state) fail(errorText(e));
  });
  peer.on('connection', conn => {
    conn.on('data', msg => onHostMsg(conn, msg));
    conn.on('close', () => peer && onLeave(conn));
  });
}

function onHostMsg(conn, msg) {
  if (msg.type === 'join') {
    if (state || names.length === 4) return conn.send({ type: 'error', msg: state ? 'Game already started' : 'Room is full' });
    names.push(String(msg.name).slice(0, 12) || 'Player');
    conns.push(conn);
    return updateLobby();
  }
  if (msg.type === 'react' && state && conn.seat != null) {
    const color = state.players[conn.seat];
    const emoji = String(msg.emoji).slice(0, 4);
    showReaction(color, emoji);
    return broadcast({ type: 'react', color, emoji });
  }
  if (state && conn.seat === state.turn) doAction(msg);
}

function onLeave(conn) {
  if (conn.seat == null) return;
  if (!state) { conns.splice(conn.seat, 1); names.splice(conn.seat, 1); return updateLobby(); }
  gone.add(conn.seat);
  if (!state.winner && !state.calledOff && state.players.length - gone.size <= 1) {
    return act({ ...state, dice: null, calledOff: true, endedAt: Date.now(), note: 'All other players left — match called off' });
  }
  act({ ...state, note: `${nameOf(conn.seat)} left the game` });
}

function updateLobby() {
  conns.forEach((c, seat) => { if (c) { c.seat = seat; c.send({ type: 'lobby', names, seat, code: roomCode }); } });
  renderLobby();
}

function startGame() {
  state = undefined; lastRollId = 0; resultShown = false; gone.clear();
  show('game');
  act({ ...newGame(names.length), names });
  startTimer();
}

// ---- Guest ----
function joinRoom() {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) return fail('Enter the 4-letter room code');
  mode = 'guest'; roomCode = code; state = undefined;
  $('error').textContent = 'Connecting…';
  peer = new Peer(PEER_OPTS);
  peer.on('error', e => !state && fail(errorText(e)));
  peer.on('open', () => {
    hostConn = peer.connect(PREFIX + code, { reliable: true });
    joinTimer = setTimeout(() => fail("Couldn't connect. Are you on the same Wi-Fi as the host?"), 10000);
    hostConn.on('open', () => { clearTimeout(joinTimer); hostConn.send({ type: 'join', name: myName() }); });
    hostConn.on('data', msg => {
      if (msg.type === 'lobby') { names = msg.names; mySeat = msg.seat; renderLobby(); }
      else if (msg.type === 'state') {
        const isNew = !state || state.startedAt !== msg.state.startedAt;
        state = msg.state;
        if (isNew) { lastRollId = 0; resultShown = false; show('game'); startTimer(); }
        render();
      }
      else if (msg.type === 'react') showReaction(msg.color, msg.emoji);
      else if (msg.type === 'error') fail(msg.msg);
    });
    hostConn.on('close', () => peer && fail('The host left the room'));
  });
}

// ---- Lobby & Shared UI ----
function renderLobby() {
  show('lobby');
  $('roomCode').textContent = roomCode;
  $('lobby-count').textContent = `${names.length} / 4 Connected`;
  const seatColors = SEATS[Math.max(2, names.length)];
  $('lobby-seats').innerHTML = Array.from({ length: 4 }, (_, i) => {
    const n = names[i];
    const color = seatColors[i] ?? COLORS[i];
    if (!n) return `<div class="seat-card empty"><span class="avatar muted">+</span><div class="seat-info"><strong>Open Seat</strong><span>Waiting to join…</span></div></div>`;
    return `<div class="seat-card ${color}">
      <span class="mini-pawn">${pawnSVG(color)}</span>
      <div class="seat-info">
        <strong>${esc(n)}${i === mySeat ? ' (You)' : ''}</strong>
        <span>${i === 0 ? 'Host' : 'Ready'} · ${cap(color)}</span>
      </div>
    </div>`;
  }).join('');
  $('start').hidden = mode !== 'host';
  $('start').disabled = names.length < 2;
  $('wait').hidden = mode === 'host';
}

function fail(msg) {
  clearTimeout(joinTimer);
  stopTimer();
  const p = peer; peer = null; p?.destroy();
  mode = 'local'; mySeat = null; state = undefined;
  show('setup');
  $('error').textContent = msg;
}

const errorText = e => ({
  'peer-unavailable': 'Room not found. Check the code.',
  'network': 'Can’t reach the server. You need internet to create or join a room.',
  'server-error': 'Can’t reach the server. You need internet to create or join a room.',
  'browser-incompatible': 'This browser doesn’t support WebRTC.',
}[e.type] ?? e.message);

function myName() {
  const n = $('name').value.trim().slice(0, 12) || 'Player';
  localStorage.name = n;
  return n;
}

// ---- Events ----
$('name').value = localStorage.name ?? '';
$('create').onclick = createRoom;
$('join').onclick = joinRoom;
$('code').onkeydown = e => { if (e.key === 'Enter') joinRoom(); };
$('copy-code').onclick = () => {
  navigator.clipboard?.writeText(roomCode);
  $('copy-code').textContent = 'Copied';
  setTimeout(() => $('copy-code').textContent = 'Copy', 1400);
};
$('start').onclick = startGame;
$('lobby-leave').onclick = () => fail('');
document.querySelectorAll('#local button').forEach(b => b.onclick = () => startLocal(+b.dataset.n));
diceBtn.onclick = () => userAction({ type: 'roll' });
$('react-toggle').onclick = () => $('react-tray').hidden = !$('react-tray').hidden;
document.querySelectorAll('#react-tray button').forEach(b => b.onclick = () => sendReaction(b.dataset.e));
$('rematch').onclick = () => mode === 'host' ? startGame() : startLocal(state.players.length);
$('leave').onclick = () => location.reload();
$('result-leave').onclick = () => location.reload();
