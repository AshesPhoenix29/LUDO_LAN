// Run: node test.js
import assert from 'node:assert/strict';
import { newGame, roll, move, legalMoves, current, ranking } from './game.js';

let s = newGame(2);
assert.deepEqual(s.players, ['red', 'yellow']);

// no 6 with everyone in base -> turn passes
s = roll(s, 3);
assert.equal(current(s), 'yellow'); assert.equal(s.dice, null);

// 6 opens a token and grants another turn
s = roll(s, 6);
assert.deepEqual(legalMoves(s), [0, 1, 2, 3]);
s = move(s, 0);
assert.equal(s.tokens.yellow[0], 0); assert.equal(current(s), 'yellow');

// capture: red on abs 10, yellow lands on abs 10 (yellow rel 36)
s = { ...newGame(2), turn: 1, tokens: { red: [10, -1, -1, -1], yellow: [34, -1, -1, -1] } };
s = move(roll(s, 2), 0);
assert.equal(s.tokens.red[0], -1); assert.equal(current(s), 'yellow'); // capture = extra turn
assert.equal(s.stats.yellow.captures, 1);
assert.deepEqual(ranking(s), ['yellow', 'red']);

// safe square: red on abs 8 (star), yellow lands there (rel 34) -> no capture
s = { ...newGame(2), turn: 1, tokens: { red: [8, -1, -1, -1], yellow: [32, -1, -1, -1] } };
s = move(roll(s, 2), 0);
assert.equal(s.tokens.red[0], 8); assert.equal(current(s), 'red');

// exact roll needed to finish; finishing all four wins
s = { ...newGame(2), tokens: { red: [53, 56, 56, 56], yellow: [-1, -1, -1, -1] } };
assert.equal(current(roll(s, 4)), 'yellow'); // overshoot -> no moves
s = move(roll(s, 3), 0);
assert.equal(s.winner, 'red');

// three 6s in a row forfeits the turn
s = { ...newGame(2), tokens: { red: [0, -1, -1, -1], yellow: [-1, -1, -1, -1] } };
s = move(roll(s, 6), 0); s = move(roll(s, 6), 0); s = roll(s, 6);
assert.equal(current(s), 'yellow');

// block: two red tokens on abs 10 stop yellow (rel 36) from landing on or passing it
s = { ...newGame(2), turn: 1, tokens: { red: [10, 10, -1, -1], yellow: [34, -1, -1, -1] } };
assert.deepEqual(legalMoves(roll(s, 2)), []); // landing
assert.deepEqual(legalMoves(roll(s, 5)), []); // passing
assert.deepEqual(legalMoves(roll(s, 1)), [0]); // stopping short is fine
// a single red token there is not a block
s.tokens.red = [10, -1, -1, -1];
assert.deepEqual(legalMoves(roll(s, 5)), [0]);

console.log('all tests passed');
