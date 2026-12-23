import { newGame, roll, move, pass, legalMoves, current, abs, START, SAFE, HOME } from './game.js';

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

// ---- DOM ----
const $ = id => document.getElementById(id);
const board = $('board'), diceBtn = $('dice');
const tokenEls = {};
let state;

function place(el, r, c, w = 1, h = 1) {
  el.style.gridArea = `${r + 1} / ${c + 1} / span ${h} / span ${w}`;
  board.append(el);
  return el;
}
const div = cls => Object.assign(document.createElement('div'), { className: cls });

function drawBoard() {
  board.replaceChildren();
  board.dataset.players = state.players.join();
  for (const [color, [r, c]] of Object.entries(BASE)) {
    place(div(`base ${color}`), r, c, 6, 6);
    SLOTS.forEach(([dr, dc]) => setPos(board.appendChild(div(`slot ${color}`)), r + dr, c + dc));
  }
  TRACK.forEach(([r, c], i) => {
    const start = Object.keys(START).find(k => START[k] === i);
    const el = place(div(`cell ${start ?? ''}`), r, c);
    if (SAFE.has(i)) el.textContent = '★';
  });
  for (const [color, cells] of Object.entries(HOME_COL)) cells.forEach(([r, c]) => place(div(`cell ${color}`), r, c));
  place(div('center'), 6, 6, 3, 3);

  for (const k in tokenEls) delete tokenEls[k];
  for (const color of state.players) for (let i = 0; i < 4; i++) {
    const t = board.appendChild(div(`token ${color}`));
    t.onclick = () => color === current(state) && userAction({ type: 'move', i });
    tokenEls[color + i] = t;
  }
}

// position an absolutely-placed element whose top-left is at grid (r, c)
function setPos(el, r, c, scale = 1) {
  el.style.top = `${(r + (1 - 0.8 * scale) / 2) * 100 / 15}%`;
  el.style.left = `${(c + (1 - 0.8 * scale) / 2) * 100 / 15}%`;
  el.style.width = el.style.height = `${0.8 * scale * 100 / 15}%`;
}

function render() {
  if (board.dataset.players !== state.players.join()) drawBoard();
  const who = current(state);
  const myTurn = mode === 'local' || mySeat === state.turn;
  const movable = new Set(legalMoves(state));
  // group tokens sharing a square so stacked ones stay visible
  const groups = {};
  for (const color of state.players) state.tokens[color].forEach((p, i) => {
    const [r, c] = cellOf(color, p, i);
    (groups[r + ',' + c] ??= []).push({ color, i, r, c });
  });
  for (const g of Object.values(groups)) g.forEach(({ color, i, r, c }, k) => {
    const el = tokenEls[color + i];
    const off = g.length > 1 ? (k - (g.length - 1) / 2) * 0.22 : 0;
    setPos(el, r, c + off, g.length > 1 ? 0.7 : 1);
    el.classList.toggle('movable', myTurn && color === who && movable.has(i));
  });

  const action = state.dice == null ? 'roll the dice' : 'pick a token';
  $('status').textContent = state.winner ? `🏆 ${nameOf(state.players.indexOf(state.winner))} wins!`
    : mode !== 'local' && myTurn ? `Your turn: ${action}` : `${nameOf(state.turn)}: ${action}`;
  $('note').textContent = state.note;
  $('me').textContent = mySeat == null ? '' : `You are ${cap(state.players[mySeat])}`;
  diceBtn.textContent = state.lastRoll ? '⚀⚁⚂⚃⚄⚅'[state.lastRoll - 1] : '🎲';
  diceBtn.className = state.winner ? '' : who;
  diceBtn.disabled = !myTurn || state.dice != null || !!state.winner;
  $('restart').hidden = mode === 'guest';
}

const cap = s => s[0].toUpperCase() + s.slice(1);
const nameOf = i => state.names?.[i] ?? cap(state.players[i]);
const show = id => ['setup', 'lobby', 'game'].forEach(s => $(s).hidden = s !== id);

// ---- Game flow. Host (or local) owns the state; guests only send intents. ----
let mode = 'local', mySeat = null, peer = null, hostConn = null, conns = [], names = [], gone = new Set(), roomCode, joinTimer;
const PREFIX = 'ludolan-';
const PEER_OPTS = { config: { iceServers: [] } }; // no STUN/TURN: only devices on the same LAN can connect
const broadcast = msg => conns.forEach(c => c?.open && c.send(msg));

function act(next) {
  if (next === state) return;
  state = next;
  // ponytail: players who left are skipped forever, add rejoin-by-name if people drop often
  while (!state.winner && gone.has(state.turn)) state = pass(state, `${nameOf(state.turn)} left, turn skipped`);
  render();
  broadcast({ type: 'state', state });
  const moves = legalMoves(state), snap = state;
  if (moves.length === 1) setTimeout(() => state === snap && act(move(state, moves[0])), 500); // only one option: auto-move
}

function doAction(msg) {
  act(msg.type === 'roll' ? roll(state) : msg.type === 'move' ? move(state, msg.i) : state);
}

function userAction(msg) {
  if (mode === 'guest') hostConn.send(msg);
  else if (mode === 'local' || mySeat === state.turn) doAction(msg);
}

function startLocal(n) {
  mode = 'local'; mySeat = null; state = undefined;
  show('game');
  act(newGame(n));
}

// ---- Host ----
function createRoom() {
  roomCode = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.random() * 23 | 0]).join('');
  mode = 'host'; mySeat = 0; names = [myName()]; conns = [null]; gone.clear(); state = undefined;
  $('error').textContent = 'Creating room…';
  peer = new Peer(PREFIX + roomCode, PEER_OPTS);
  peer.on('open', renderLobby);
  peer.on('error', e => {
    if (e.type === 'unavailable-id') { peer.destroy(); createRoom(); } // code collision: pick another
    else if (!state) fail(errorText(e)); // after start, losing the signalling server doesn't matter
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
  if (state && conn.seat === state.turn) doAction(msg); // validate: only the player whose turn it is
}

function onLeave(conn) {
  if (conn.seat == null) return;
  if (!state) { conns.splice(conn.seat, 1); names.splice(conn.seat, 1); return updateLobby(); }
  gone.add(conn.seat);
  act({ ...state, note: `${nameOf(conn.seat)} left the game` });
}

function updateLobby() {
  conns.forEach((c, seat) => { if (c) { c.seat = seat; c.send({ type: 'lobby', names, seat, code: roomCode }); } });
  renderLobby();
}

function startGame() {
  state = undefined;
  show('game');
  act({ ...newGame(names.length), names });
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
      else if (msg.type === 'state') { state = msg.state; show('game'); render(); }
      else if (msg.type === 'error') fail(msg.msg);
    });
    hostConn.on('close', () => peer && fail('The host left the room'));
  });
}

// ---- Shared UI ----
function renderLobby() {
  show('lobby');
  $('roomCode').textContent = roomCode;
  $('names').replaceChildren(...names.map((n, i) =>
    Object.assign(document.createElement('li'), { textContent: n + (i === mySeat ? ' (you)' : '') + (i === 0 ? ' 👑' : '') })));
  $('start').hidden = mode !== 'host';
  $('start').disabled = names.length < 2;
  $('wait').hidden = mode === 'host';
}

function fail(msg) {
  clearTimeout(joinTimer);
  const p = peer; peer = null; p?.destroy(); // null first so close handlers don't re-enter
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

$('name').value = localStorage.name ?? '';
$('create').onclick = createRoom;
$('join').onclick = joinRoom;
$('code').onkeydown = e => { if (e.key === 'Enter') joinRoom(); }; // must not return false: that cancels the keypress
$('start').onclick = startGame;
document.querySelectorAll('#local button').forEach(b => b.onclick = () => startLocal(+b.dataset.n));
diceBtn.onclick = () => userAction({ type: 'roll' });
$('restart').onclick = () => mode === 'host' ? startGame() : startLocal(state.players.length);
$('leave').onclick = () => location.reload();
