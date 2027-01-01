import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFallingControls, REPEAT_INITIAL_MS, REPEAT_INTERVAL_MS } from '../src/fallingControls.js';

function harness() {
  let time = 0;
  let token = 1;
  let blocked = false;
  const sent = [];
  const captured = new Set();
  const button = {
    setPointerCapture: id => captured.add(id),
    releasePointerCapture: id => captured.delete(id),
    hasPointerCapture: id => captured.has(id),
    getBoundingClientRect: () => ({ left: 0, right: 48, top: 0, bottom: 48 }),
  };
  const controls = createFallingControls({
    dispatch: action => sent.push([time, action]),
    now: () => time,
    isBlocked: () => blocked,
    pieceToken: () => token,
  });
  const event = (action, handler, pointerId = 1, eventProps = {}) => {
    controls.handlers(action)[handler]({
      currentTarget: button, pointerId, clientX: 24, clientY: 24,
      pointerType: 'touch', detail: 0, button: 0, ...eventProps,
    });
  };
  return {
    controls, sent, captured, event,
    step(nextTime) { time = nextTime; controls.pump(time); },
    nextPiece() { token++; },
    block() { blocked = true; },
  };
}

test('direction fires immediately, then at 180 and 70 ms, without a backlog', () => {
  const { event, step, sent } = harness();
  assert.equal(REPEAT_INITIAL_MS, 180);
  assert.equal(REPEAT_INTERVAL_MS, 70);
  event('right', 'onPointerDown');
  step(179);
  assert.deepEqual(sent, [[0, 'right']]);
  step(180);
  step(249);
  step(250);
  step(990);
  step(1059);
  assert.deepEqual(sent, [[0, 'right'], [180, 'right'], [250, 'right'], [990, 'right']]);
  event('right', 'onPointerUp');
  step(1700);
  assert.equal(sent.length, 4);
});

test('most recent horizontal wins and the previous direction resumes after a fresh delay', () => {
  const { event, sent, step } = harness();
  event('left', 'onPointerDown', 1);
  step(50);
  event('right', 'onPointerDown', 2);
  step(230);
  event('right', 'onPointerUp', 2);
  step(409);
  assert.deepEqual(sent, [[0, 'left'], [50, 'right'], [230, 'right']]);
  step(410);
  assert.deepEqual(sent.at(-1), [410, 'left']);
});

test('independent pointers can hold Down and Right while A fires once', () => {
  const { event, sent, step, captured } = harness();
  event('softDrop', 'onPointerDown', 1);
  event('right', 'onPointerDown', 2, { isPrimary: false });
  event('rotate', 'onPointerDown', 3, { isPrimary: false });
  event('rotate', 'onPointerDown', 4, { isPrimary: false });
  step(180);
  assert.deepEqual(sent, [
    [0, 'softDrop'], [0, 'right'], [0, 'rotate'], [180, 'right'], [180, 'softDrop'],
  ]);
  event('rotate', 'onPointerUp', 3);
  assert.ok(captured.has(1) && captured.has(2));
});

test('the B arm is disarmed by slide, cancellation, a new piece or a different pointer', () => {
  const { event, sent, nextPiece } = harness();
  event('hardDrop', 'onPointerDown', 1);
  event('hardDrop', 'onPointerDown', 2, { isPrimary: false });
  event('hardDrop', 'onPointerUp', 2);
  assert.deepEqual(sent, []);
  event('hardDrop', 'onPointerMove', 1, { clientX: -1 });
  event('hardDrop', 'onPointerUp', 1);
  event('hardDrop', 'onPointerDown', 3);
  event('hardDrop', 'onPointerCancel', 3);
  event('hardDrop', 'onPointerUp', 3);
  event('hardDrop', 'onPointerDown', 4);
  nextPiece();
  event('hardDrop', 'onPointerUp', 4);
  assert.deepEqual(sent, []);
  event('hardDrop', 'onPointerDown', 5);
  event('hardDrop', 'onPointerUp', 5);
  event('hardDrop', 'onClick', 5, { detail: 1 });
  assert.deepEqual(sent, [[0, 'hardDrop']]);
});

test('context clicks and stale release events do not activate the pad', () => {
  const { event, sent, controls, step, captured } = harness();
  event('rotate', 'onPointerDown', 1, { pointerType: 'mouse', button: 2 });
  event('hardDrop', 'onPointerDown', 2);
  event('left', 'onPointerDown', 3);
  controls.releaseAll();
  event('hardDrop', 'onPointerUp', 2);
  step(1000);
  assert.deepEqual([...captured], []);
  assert.deepEqual(sent, [[0, 'left']]);
  event('hardDrop', 'onClick', 1, { pointerType: '', detail: 0 });
  assert.deepEqual(sent.at(-1), [1000, 'hardDrop']);
});

test('blocked input never starts or moves a piece', () => {
  const { block, event, sent, step } = harness();
  event('right', 'onPointerDown', 1);
  block();
  event('rotate', 'onPointerDown', 2);
  event('hardDrop', 'onClick', 0, { pointerType: '' });
  step(400);
  assert.deepEqual(sent, [[0, 'right']]);
});

test('pointerleave cancels an uncaptured hold and lost capture cancels an armed drop', () => {
  const { event, captured, sent, step } = harness();
  event('right', 'onPointerDown', 1);
  captured.delete(1);
  event('right', 'onPointerLeave', 1);
  step(500);
  event('hardDrop', 'onPointerDown', 2);
  captured.delete(2);
  event('hardDrop', 'onLostPointerCapture', 2);
  event('hardDrop', 'onPointerUp', 2);
  assert.deepEqual(sent, [[0, 'right']]);
});
