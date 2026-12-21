import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY } from './gameLogic.js';
import { SCENARIOS, createScenarioRun, applyMove, scenarioById } from './effectsScenarios.js';

// Drive a scenario end-to-end exactly like the demo: place each scripted piece at
// its target, carrying the game forward and swapping in the next scripted rack.
function playThrough(scenario) {
  const run = createScenarioRun(scenario);
  let game = run.game;
  const feedbacks = [];
  run.racks.forEach((rack, i) => {
    game = { ...game, tray: rack, over: false };
    const [row, col] = run.targets[i];
    const moved = applyMove(game, rack[0], row, col);
    assert.ok(moved.ok, `step ${i} of ${scenario.id} must be a legal placement`);
    feedbacks.push(moved.feedback);
    game = moved.game;
  });
  return { game, feedbacks };
}

// The exact tier the overlay presents, mirroring clearDescriptor's documented rule
// (perfect > triple(3+) > double(2) > single). null when nothing cleared.
const tierOf = (fb) => {
  if (!fb) return null;
  if (fb.perfect) return 'perfect';
  return fb.lines >= 3 ? 'triple' : fb.lines === 2 ? 'double' : 'single';
};
const isCross = (fb) => Boolean(fb && !fb.perfect && fb.lines === 2 && fb.rows.length >= 1 && fb.columns.length >= 1);
const filledCount = (board) => board.filter((cell) => cell !== EMPTY).length;

test('perfect: single step presents the perfect tier and empties the board', () => {
  const { game, feedbacks } = playThrough(scenarioById('perfect'));
  const fb = feedbacks[0];
  assert.equal(tierOf(fb), 'perfect');
  assert.equal(fb.perfect, true);
  assert.equal(fb.lines, 2);
  assert.equal(fb.cells.length, 15);
  assert.deepEqual(fb.rows, [7]);
  assert.deepEqual(fb.columns, [7]);
  assert.equal(filledCount(game.board), 0); // only the perfect scenario empties the board
});

test('single: single tier, 1 line / 8 cells, residue survives', () => {
  const { game, feedbacks } = playThrough(scenarioById('single'));
  const fb = feedbacks[0];
  assert.equal(tierOf(fb), 'single');
  assert.equal(fb.perfect, false);
  assert.equal(fb.lines, 1);
  assert.deepEqual(fb.rows, [7]);
  assert.deepEqual(fb.columns, []);
  assert.equal(fb.cells.length, 8);
  assert.equal(filledCount(game.board), 1); // stray [0,0] residue
});

test('parallel: double tier (not cross), two rows / 16 cells, residue survives', () => {
  const { game, feedbacks } = playThrough(scenarioById('parallel'));
  const fb = feedbacks[0];
  assert.equal(tierOf(fb), 'double');
  assert.equal(isCross(fb), false);
  assert.equal(fb.perfect, false); // regression: used to wrongly report perfect
  assert.deepEqual(fb.rows, [6, 7]);
  assert.deepEqual(fb.columns, []);
  assert.equal(fb.cells.length, 16);
  assert.equal(fb.combo, 1);
  assert.equal(filledCount(game.board), 1);
});

test('crossing: double tier (cross), row + column / 15 cells, residue survives', () => {
  const { game, feedbacks } = playThrough(scenarioById('crossing'));
  const fb = feedbacks[0];
  assert.equal(tierOf(fb), 'double');
  assert.equal(isCross(fb), true);
  assert.equal(fb.perfect, false);
  assert.deepEqual(fb.rows, [7]);
  assert.deepEqual(fb.columns, [7]);
  assert.equal(fb.cells.length, 15);
  assert.equal(filledCount(game.board), 1); // stray [3,3] residue
});

test('triple: triple tier, three rows / 24 cells, residue survives', () => {
  const { game, feedbacks } = playThrough(scenarioById('triple'));
  const fb = feedbacks[0];
  assert.equal(tierOf(fb), 'triple');
  assert.equal(fb.perfect, false); // regression: used to wrongly report perfect
  assert.deepEqual(fb.rows, [5, 6, 7]);
  assert.deepEqual(fb.columns, []);
  assert.equal(fb.cells.length, 24);
  assert.equal(filledCount(game.board), 1);
});

test('combo: every step is a single tier, combo climbs 1→5, never perfect', () => {
  const { game, feedbacks } = playThrough(scenarioById('combo'));
  assert.deepEqual(feedbacks.map(tierOf), ['single', 'single', 'single', 'single', 'single']);
  assert.deepEqual(feedbacks.map((fb) => fb.combo), [1, 2, 3, 4, 5]);
  assert.deepEqual(feedbacks.map((fb) => fb.rows), [[7], [6], [5], [4], [3]]);
  assert.ok(feedbacks.every((fb) => fb.lines === 1 && fb.cells.length === 8 && fb.perfect === false));
  assert.equal(filledCount(game.board), 1); // residue after the final clear — not a perfect
});

test('interruption: single, single, then a non-clearing move resets the combo', () => {
  const { game, feedbacks } = playThrough(scenarioById('interruption'));
  assert.deepEqual(feedbacks.map(tierOf), ['single', 'single', null]);
  assert.equal(feedbacks[0].combo, 1);
  assert.equal(feedbacks[1].combo, 2);
  assert.equal(feedbacks[1].perfect, false); // regression: step 2 used to empty the board
  assert.equal(feedbacks[2], null); // no clear => play(null) cancels, combo resets
  assert.ok(filledCount(game.board) >= 1); // residue + the dropped non-clearing dot
});

test('every scenario exposes a label for both locales', () => {
  for (const scenario of SCENARIOS) {
    assert.equal(typeof scenario.label['zh-Hant'], 'string');
    assert.equal(typeof scenario.label.en, 'string');
  }
});
