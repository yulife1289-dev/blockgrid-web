import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getPlacementPreview, isDragGesture } from './gameLogic.js';
import { dragTarget, measurePickup } from './placement.js';

const same = (a,b) => a?.[0] === b?.[0] && a?.[1] === b?.[1];
const point = event => ({ x:event.clientX, y:event.clientY });
const noop = () => {};

export function usePlacement({game,boardRef,blocked,onCommit,onInteraction=noop,hint}) {
  const [selection,select] = useState(null);
  const [origin,show] = useState(null);
  const [phase,setPhase] = useState('Idle');
  const ghost = useRef(null);
  const active = useRef(null);
  const geometryRef = useRef(null);
  const last = useRef({});
  const selected = game.tray.find(p => p.id === selection);
  const prediction = useMemo(() => selected && origin && !blocked
    ? getPlacementPreview(game.board, selected, ...origin, game.combo) : null,
    [game.board,game.combo,selected,origin,blocked]);
  const [stable,setStable] = useState(null);
  const dragging = phase === 'Dragging';
  const state = prediction ? !prediction.valid ? 'InvalidPreview'
    : prediction.linesCleared ? 'ClearPreview' : 'ValidPreview' : phase;

  useLayoutEffect(() => {
    last.current = {origin,prediction,onInteraction,blocked};
  });
  useEffect(() => {
    if (!prediction) return;
    const timer = setTimeout(() => {
      setStable(prediction);
      if (prediction.linesCleared) last.current.onInteraction('potential_clear');
    },80);
    return () => clearTimeout(timer);
  },[prediction]);
  useEffect(() => {
    if (!hint || blocked) return;
    select(hint.pieceId);
    show([hint.row,hint.col]);
    setPhase('PickedUp');
  },[hint,blocked]);

  function release() {
    const drag = active.current;
    active.current = null;
    if (!drag) return;
    cancelAnimationFrame(drag.raf);
    if (drag.source.hasPointerCapture(drag.id)) drag.source.releasePointerCapture(drag.id);
  }
  function reset(next='Idle') {
    release();
    geometryRef.current = null;
    select(null);
    show(null);
    setPhase(next);
  }
  function cancel() {
    if (active.current?.moving) last.current.onInteraction('placement_cancelled');
    else last.current.onInteraction('selection_cancelled');
    reset('Cancelled');
  }
  useLayoutEffect(() => {
    if (blocked || active.current) cancel();
  }, [blocked, game.gameId, game.board]);
  useEffect(() => {
    const key = event => {
      if (event.key !== 'Escape') return;
      if (active.current) event.stopPropagation();
      cancel();
    };
    const hide = () => { if (document.hidden) cancel(); };
    const scroll = () => { if (active.current) cancel(); };
    window.addEventListener('blur',cancel);
    window.addEventListener('resize',cancel);
    window.addEventListener('scroll',scroll,true);
    window.addEventListener('keydown',key,true);
    document.addEventListener('visibilitychange',hide);
    return () => {
      release();
      window.removeEventListener('blur',cancel);
      window.removeEventListener('resize',cancel);
      window.removeEventListener('scroll',scroll,true);
      window.removeEventListener('keydown',key,true);
      document.removeEventListener('visibilitychange',hide);
    };
  }, []);
  useEffect(() => {
    if (!['Returning','Cancelled','Placed'].includes(phase)) return;
    const timer = setTimeout(() => reset(), phase === 'Returning' ? 150 : 120);
    return () => clearTimeout(timer);
  },[phase]);

  function pick(piece) {
    onInteraction('first_pickup');
    show(null);
    select(piece.id);
    setPhase('PickedUp');
  }
  function down(piece,event) {
    if (!event.isPrimary || blocked || active.current || event.button !== 0) return;
    const source = event.currentTarget;
    const geometry = measurePickup(boardRef.current,source,event,piece);
    geometryRef.current = geometry;
    source.setPointerCapture(event.pointerId);
    active.current = { source, geometry, piece, start:point(event), id:event.pointerId, board:game.board };
    pick(piece);
    setPhase('Pressed');
  }
  function move(event) {
    const drag = active.current;
    if (!drag || drag.id !== event.pointerId || blocked) return;
    const next = point(event);
    if (!drag.moving) {
      if (!isDragGesture(drag.start,next)) return;
      drag.moving = true;
      setPhase('Dragging');
      onInteraction('drag_start');
    }
    const target = dragTarget(drag.geometry,next,drag.origin);
    if (!same(drag.origin,target.origin)) {
      drag.origin = target.origin;
      show(target.origin);
    }
    drag.target = target;
    if (!drag.raf) drag.raf = requestAnimationFrame(() => {
      drag.raf = 0;
      if (!ghost.current || active.current !== drag) return;
      const {left,top} = drag.target;
      ghost.current.style.transform = `translate3d(${left}px,${top}px,0)`;
    });
  }
  function up(event) {
    const drag = active.current;
    if (!drag || event.pointerId !== drag.id) return;
    if (blocked || drag.board !== game.board || drag.piece !== selected) return cancel();
    if (!drag.moving) {
      release();
      if (isDragGesture(drag.start,point(event))) return reset('Cancelled');
      setPhase('PickedUp');
      return;
    }
    const {origin:final} = dragTarget(drag.geometry,point(event),drag.origin);
    // Only commit a target that React has actually rendered for this gesture.
    const displayed = final && same(final,drag.origin) && same(final,last.current.origin);
    if (displayed && last.current.prediction?.valid) {
      reset('Placed');
      onInteraction('drop_valid');
      onCommit(...final,drag.piece);
      return;
    }
    onInteraction(!final || displayed ? 'invalid_drop' : 'placement_cancelled');
    release();
    show(null);
    setPhase('Returning');
    if (ghost.current) {
      const {homeX,homeY,scale} = drag.geometry;
      ghost.current.style.transform = `translate3d(${homeX}px,${homeY}px,0) scale(${scale})`;
    }
  }
  function abort(event) {
    if (event.pointerId === active.current?.id) cancel();
  }
  function tap(row,col) {
    if (blocked || active.current || phase === 'Returning') return;
    if (selected) {
      if (getPlacementPreview(game.board,selected,row,col,game.combo).valid) reset('Placed');
      else onInteraction('invalid_tap');
    }
    onCommit(row,col,selected ?? null);
  }
  return {
    selected, origin, prediction, state, phase, dragging, ghost, tap,
    geometry:geometryRef.current,
    stable:stable === prediction ? stable : null,
    hover:(row,col) => {
      if (selected && !active.current && !blocked && phase !== 'Returning') show(row == null ? null : [row,col]);
    },
    tray:{
      selectedPieceId:selection,draggingPieceId:dragging ? selection : null,onDragStart:down,
      onSelect:(piece,event) => { if (!event.detail && !blocked && !active.current) pick(piece); },
      handlers:{onPointerMove:move,onPointerUp:up,onLostPointerCapture:abort,onPointerCancel:abort},
    },
  };
}
