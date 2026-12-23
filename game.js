// Pure Ludo rules. No DOM — so the room host can run this exact file later as the authority.
// Token progress: -1 = in base, 0..50 = main track (relative to own start), 51..55 = home column, 56 = finished.
export const COLORS = ['red', 'green', 'yellow', 'blue'];
export const START = { red: 0, green: 13, yellow: 26, blue: 39 }; // absolute track index of each start square
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);   // start squares + star squares
export const HOME = 56;
export const SEATS = { 2: ['red', 'yellow'], 3: ['red', 'green', 'yellow'], 4: COLORS };

export const abs = (color, p) => (START[color] + p) % 52;
export const current = s => s.players[s.turn];

export function newGame(n) {
  const players = SEATS[n];
  return {
    players,
    tokens: Object.fromEntries(players.map(c => [c, [-1, -1, -1, -1]])),
    turn: 0, dice: null, lastRoll: null, rollId: 0, sixes: 0, winner: null, note: '',
    stats: Object.fromEntries(players.map(c => [c, { sixes: 0, captures: 0 }])),
    startedAt: Date.now(), endedAt: null,
  };
}

// Standings: most progress first (finished tokens count most).
export const ranking = s => [...s.players].sort((a, b) => progress(s, b) - progress(s, a));
const progress = (s, c) => s.tokens[c].reduce((t, p) => t + p + 1, 0);

// Squares where an opponent has 2+ tokens: a block nobody else can land on or pass.
function blocks(s, color) {
  const count = {}, out = new Set();
  for (const o of s.players) if (o !== color)
    for (const p of s.tokens[o]) if (p >= 0 && p <= 50) {
      const key = o + abs(o, p);
      if ((count[key] = (count[key] ?? 0) + 1) === 2) out.add(abs(o, p));
    }
  return out;
}

export function legalMoves(s) {
  if (s.dice == null || s.winner) return [];
  const c = current(s), blocked = blocks(s, c);
  return s.tokens[c].flatMap((p, i) => {
    if (p < 0) return s.dice === 6 && !blocked.has(abs(c, 0)) ? [i] : [];
    if (p + s.dice > HOME) return [];
    for (let q = p + 1; q <= Math.min(p + s.dice, 50); q++) if (blocked.has(abs(c, q))) return [];
    return [i];
  });
}

export function roll(s, value = 1 + Math.floor(Math.random() * 6)) {
  if (s.dice != null || s.winner) return s;
  s = structuredClone(s);
  const c = current(s);
  s.dice = s.lastRoll = value;
  s.rollId++;
  s.note = '';
  s.sixes = value === 6 ? s.sixes + 1 : 0;
  if (value === 6) s.stats[c].sixes++;
  if (s.sixes === 3) { s.note = `${c} rolled three 6s, turn lost`; nextTurn(s); }
  else if (!legalMoves(s).length) { s.note = `${c} rolled ${value}, no moves`; nextTurn(s); }
  return s;
}

export function move(s, i) {
  if (!legalMoves(s).includes(i)) return s;
  s = structuredClone(s);
  const c = current(s), t = s.tokens[c];
  let again = s.dice === 6;
  t[i] = t[i] < 0 ? 0 : t[i] + s.dice;
  s.note = '';

  if (t[i] === HOME) { again = true; s.note = `${c} got a token home!`; }
  else if (t[i] <= 50 && !SAFE.has(abs(c, t[i]))) {
    const a = abs(c, t[i]);
    for (const o of s.players) if (o !== c)
      s.tokens[o].forEach((p, j) => {
        if (p >= 0 && p <= 50 && abs(o, p) === a) { s.tokens[o][j] = -1; again = true; s.stats[c].captures++; s.note = `${c} captured ${o}!`; }
      });
  }

  if (t.every(p => p === HOME)) { s.winner = c; s.endedAt = Date.now(); }
  s.dice = null;
  if (!again) nextTurn(s);
  return s;
}

export function pass(s, note) {
  s = structuredClone(s);
  s.note = note;
  nextTurn(s);
  return s;
}

function nextTurn(s) {
  s.dice = null;
  s.sixes = 0;
  s.turn = (s.turn + 1) % s.players.length;
}
