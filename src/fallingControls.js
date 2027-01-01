// Pointer/touch controller for the Falling Blocks dual-thumb pad.
//
// Framework-agnostic on purpose: it only reads event-like objects (pointerId,
// clientX/Y, currentTarget, detail, nativeEvent.pointerType) and talks to the
// game through the injected `dispatch`. That lets it be unit-tested without a
// DOM or React — feed it synthetic events and call pump().
//
// Contract:
//  - Arrows + Down: one immediate press on pointerdown, then RAF-driven repeat
//    (REPEAT_INITIAL_MS, then REPEAT_INTERVAL_MS). Repeats fire from pump() only,
//    once per frame, on monotonic wall time with no catch-up.
//  - A (rotate): one press on pointerdown, never repeats.
//  - B (hard drop): arms on pointerdown, commits once on an *inside* pointerup of
//    the *same un-locked piece*. Never on down, leave or cancel.
//  - Each finger is its own captured pointer session. Secondary (non-primary)
//    touches are captured too. Most-recent Left/Right wins. When it ends, an
//    earlier direction still held can repeat after a fresh initial delay.
//  - A move outside the button permanently cancels that captured input until the
//    next press. Duplicate touches on one action never double-fire or arm a 2nd B.

export const REPEAT_INITIAL_MS = 180; // delay before a held arrow starts repeating
export const REPEAT_INTERVAL_MS = 70; // cadence once repeating

const HORIZONTAL = new Set(['left', 'right']);

export function createFallingControls({
  dispatch,
  now = () => performance.now(),
  isBlocked = () => false,      // settings open or not-playing → swallow every command
  pieceToken = () => 0,         // changes on any lock/replay; identifies "same falling piece"
  onPressedChange,              // optional: fired on down/up only, never on move (no rerender churn)
}) {
  const sessions = new Map(); // pointerId -> { action, el, seq }
  let seq = 0;
  let bArmed = null;          // { pointerId, token } — at most one armed B at a time
  // Repeat slots resolved from the held sessions. nextFire is a performance.now() ms.
  const horiz = { action: null, nextFire: 0 };
  const soft = { held: false, nextFire: 0 };

  const fire = (action) => { if (!isBlocked()) dispatch(action); };

  const insideRect = (el, x, y) => {
    const r = el?.getBoundingClientRect?.();
    if (!r) return false;
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };

  const emitPressed = () => {
    if (!onPressedChange) return;
    const pressed = new Set();
    for (const s of sessions.values()) pressed.add(s.action);
    onPressedChange(pressed);
  };

  const sync = (pressedAction) => {
    let winner = null;
    let winnerSeq = -1;
    let softHeld = false;
    for (const s of sessions.values()) {
      if (s.action === 'softDrop') softHeld = true;
      else if (HORIZONTAL.has(s.action) && s.seq > winnerSeq) { winner = s.action; winnerSeq = s.seq; }
    }
    if (winner !== horiz.action) {
      horiz.action = winner;
      if (winner) {
        horiz.nextFire = now() + REPEAT_INITIAL_MS;
        if (winner === pressedAction) fire(winner);
      }
    }
    if (softHeld && !soft.held) {
      soft.nextFire = now() + REPEAT_INITIAL_MS;
      if (pressedAction === 'softDrop') fire('softDrop');
    }
    soft.held = softHeld;
  };

  const captureRelease = (id, el) => {
    try { el?.releasePointerCapture?.(id); } catch { /* already released */ }
  };

  const sessionFor = (e) => {
    const session = sessions.get(e.pointerId);
    return session?.el === e.currentTarget ? session : undefined;
  };

  const endSession = (pointerId) => {
    const session = sessions.get(pointerId);
    if (!session) return;
    sessions.delete(pointerId);
    if (bArmed && bArmed.pointerId === pointerId) bArmed = null; // lost before an inside release
    sync();
    captureRelease(pointerId, session.el);
    emitPressed();
  };

  const onPointerDown = (action, e) => {
    if (isBlocked() || e.button !== 0 || sessions.has(e.pointerId)) return;
    // One finger owns each button until it leaves. A second finger can still
    // use a different control even when the browser marks it non-primary.
    for (const session of sessions.values()) if (session.action === action) return;
    try { e.currentTarget?.setPointerCapture?.(e.pointerId); } catch { /* capture may be unavailable */ }
    sessions.set(e.pointerId, { action, el: e.currentTarget, seq: seq++ });
    if (action === 'rotate') {
      fire('rotate');
    } else if (action === 'hardDrop') {
      if (!bArmed) bArmed = { pointerId: e.pointerId, token: pieceToken() }; // arm once, never on a 2nd touch
    } else {
      sync(action);
    }
    emitPressed();
  };

  const onPointerUp = (e) => {
    const s = sessionFor(e);
    if (!s) return;
    // Pointer capture retargets events, so verify the raw release coordinates.
    const drops = s.action === 'hardDrop' && bArmed?.pointerId === e.pointerId
      && pieceToken() === bArmed.token && insideRect(s.el, e.clientX, e.clientY);
    endSession(e.pointerId);
    if (drops) fire('hardDrop');
  };

  const onPointerMove = (e) => {
    const s = sessionFor(e);
    if (s && !insideRect(s.el, e.clientX, e.clientY)) endSession(e.pointerId);
  };

  const cancelPointer = (e) => {
    if (sessionFor(e)) endSession(e.pointerId);
  };

  const onClick = (action, e) => {
    const native = e?.nativeEvent || e;
    // Compatibility click synthesised after a pointer/touch we already handled — swallow it.
    if (e.detail > 0 || native?.pointerType) return;
    // Genuine keyboard / assistive activation (detail 0, no pointerType): one press.
    fire(action);
  };

  // Release every session + arm and reset repeat slots. Called on up/cancel/lost
  // capture, blur, hidden, pagehide, pause, settings-open, replay, any lock, unmount.
  const releaseAll = (notify = true) => {
    if (!sessions.size) return;
    const held = [...sessions];
    sessions.clear();
    bArmed = null;
    horiz.action = null; horiz.nextFire = 0;
    soft.held = false; soft.nextFire = 0;
    for (const [id, s] of held) captureRelease(id, s.el);
    if (notify) emitPressed();
  };

  // Follow the original cadence across normal frame jitter. After a missed
  // interval, schedule from the current frame without replaying missed input.
  const nextDeadline = (deadline, t) => t - deadline < REPEAT_INTERVAL_MS
    ? deadline + REPEAT_INTERVAL_MS : t + REPEAT_INTERVAL_MS;
  const pump = (t = now()) => {
    if (isBlocked()) { releaseAll(); return; }
    if (horiz.action && t >= horiz.nextFire) {
      horiz.nextFire = nextDeadline(horiz.nextFire, t);
      fire(horiz.action);
    }
    if (soft.held && t >= soft.nextFire) {
      soft.nextFire = nextDeadline(soft.nextFire, t);
      fire('softDrop');
    }
  };

  const handlers = (action) => ({
    onPointerDown: (e) => onPointerDown(action, e),
    onPointerMove,
    onPointerUp,
    onPointerCancel: cancelPointer,
    onLostPointerCapture: cancelPointer,
    onPointerLeave: (e) => {
      if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) cancelPointer(e);
    },
    onClick: (e) => onClick(action, e),
  });

  return { handlers, pump, releaseAll };
}

export default createFallingControls;
