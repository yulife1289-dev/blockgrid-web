import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BOARD_WIDTH,
  BOARD_HEIGHT,
  FALLING_SHAPES,
  newFallingGame,
  stepFallingGame,
  fallingOffsets,
  ghostRow,
  isFallingGame,
} from './fallingEngine.js';
import { useClearEffects } from './ClearEffects.jsx';
import { feedbackText } from './clearEffectsCore.js';
import { loadFalling, saveFalling } from './fallingStorage.js';
import { createFallingControls } from './fallingControls.js';
import './fallingPreview.css';

// Opt-in original endless falling-blocks preview (?preview=falling). Runs its own
// isolated game via the engine contract — never calls the app, telemetry, Supabase
// or the official stores. Only an optional read of blockgrid-settings for defaults.

const LINES_PER_LEVEL = 5; // matches engine level = 1 + floor(lines/5); drives the "to next" hint
const TICK_CAP_MS = 50;     // monotonic delta ceiling; no hidden-tab catch-up
const FLASH_MS = 600;

const KEYMAP = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'softDrop',
  ArrowUp: 'rotate', x: 'rotate', X: 'rotate', a: 'rotate', A: 'rotate',
  ' ': 'hardDrop', Spacebar: 'hardDrop', b: 'hardDrop', B: 'hardDrop',
};
// Native key-repeat is honoured only for these; rotate / hard drop / pause fire once.
const REPEATABLE = new Set(['left', 'right', 'softDrop']);

const SHAPE_IDS = Object.keys(FALLING_SHAPES);
const COLOR_CYCLE = ['coral', 'mustard', 'sky', 'forest'];
const colorFor = (id) => COLOR_CYCLE[Math.max(0, SHAPE_IDS.indexOf(id)) % COLOR_CYCLE.length];

const UI = {
  'zh-Hant': {
    lang: 'zh-Hant',
    title: '落下方塊', subtitle: '無盡挑戰。填滿橫行，每消 5 行升一級。',
    start: '開始遊戲', resume: '繼續遊戲', pause: '暫停', replay: '再玩一次', home: '返回首頁',
    left: '左移', right: '右移', rotate: '旋轉', softDrop: '加速下降', hardDrop: '快速落下',
    score: '分數', best: '最佳', lines: '行數', level: '等級', next: '下一個', maxClear: '單次最多消除',
    toNext: (n) => `再 ${n} 行升級`, boardLabel: '落下方塊盤面，使用方向鍵操作',
    controlsHint: '← → ↓ · A 旋轉 · B 快速落下',
    touchHint: '按住方向鍵可連續移動，A 旋轉，B 放開才快速落下。',
    settings: '設定',
    pauseTitle: '已暫停', resultTitle: '遊戲結束', newBest: '新紀錄！',
    sound: '音效', haptics: '觸覺', language: '語言', on: '開', off: '關', langZh: '中文', langEn: 'English',
    levelUp: (n) => `升到等級 ${n}`, firstClear: '首次消行！', over: '遊戲結束',
    cell: (r, c, state) => `第 ${r + 1} 行第 ${c + 1} 欄，${{ active: '落下中', settled: '已放定', ghost: '預計落點', empty: '空格' }[state]}`,
    shapes: { line2: '2 格條', line3: '3 格條', corner: '短轉角', square2: '正方形', line4: '4 格條', L: 'L 形', J: 'J 形', T: 'T 形' },
  },
  en: {
    lang: 'en',
    title: 'Falling Blocks', subtitle: 'Endless challenge. Fill rows and level up every five clears.',
    start: 'Start', resume: 'Resume', pause: 'Pause', replay: 'Play again', home: 'Home',
    left: 'Left', right: 'Right', rotate: 'Rotate', softDrop: 'Soft drop', hardDrop: 'Hard drop',
    score: 'Score', best: 'Best', lines: 'Lines', level: 'Level', next: 'Next', maxClear: 'Best clear',
    toNext: (n) => `${n} to next level`, boardLabel: 'Falling blocks board, use arrow keys',
    controlsHint: '← → ↓ · A rotate · B hard drop',
    touchHint: 'Hold an arrow to repeat. A rotates. Release B to drop.',
    settings: 'Settings',
    pauseTitle: 'Paused', resultTitle: 'Game over', newBest: 'New best!',
    sound: 'Sound', haptics: 'Haptics', language: 'Language', on: 'On', off: 'Off', langZh: '中文', langEn: 'English',
    levelUp: (n) => `Level ${n}`, firstClear: 'First clear!', over: 'Game over',
    cell: (r, c, state) => `Row ${r + 1}, column ${c + 1}, ${{ active: 'falling', settled: 'settled', ghost: 'projected landing', empty: 'empty' }[state]}`,
    shapes: { line2: '2-cell bar', line3: '3-cell bar', corner: 'Corner', square2: 'Square', line4: '4-cell bar', L: 'L shape', J: 'J shape', T: 'T shape' },
  },
};
const copy = (lang) => UI[lang] || UI['zh-Hant'];

function makeSeed() {
  try {
    const buf = new Uint32Array(1);
    globalThis.crypto?.getRandomValues?.(buf);
    if (buf[0]) return buf[0];
  } catch { /* no crypto */ }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

function readOfficialPrefs() {
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem('blockgrid-settings') || '{}');
    return {
      language: s.language,
      soundOn: typeof s.soundOn === 'boolean' ? s.soundOn : undefined,
      hapticsOn: typeof s.hapticsOn === 'boolean' ? s.hapticsOn : undefined,
    };
  } catch {
    return {};
  }
}

function freshPausedGame() {
  // A fresh game starts paused so autorun only begins from an explicit Start.
  return stepFallingGame(newFallingGame(makeSeed()), { type: 'pause' });
}

// Resolve the first game + prefs once, from a valid save or a fresh run.
function initState() {
  const stored = loadFalling();
  const official = readOfficialPrefs();
  const settings = {
    language: stored?.settings?.language || official.language || 'zh-Hant',
    soundOn: stored?.settings?.soundOn ?? official.soundOn ?? true,
    hapticsOn: stored?.settings?.hapticsOn ?? official.hapticsOn ?? true,
  };
  if (stored && isFallingGame(stored.game)) {
    const loaded = { ...stored.game, lastLock: null }; // lastLock is ephemeral — never replayed
    return {
      game: loaded.status === 'playing' ? stepFallingGame(loaded, { type: 'pause' }) : loaded,
      best: Math.max(stored.best, loaded.score),
      startBest: stored.startBest,
      settings,
      everStarted: true,
    };
  }
  const best = stored?.best || 0;
  return { game: freshPausedGame(), best, startBest: best, settings, everStarted: false };
}

function MiniShape({ shapeId }) {
  const offsets = fallingOffsets(shapeId, 0) || [];
  const rows = Math.max(1, ...offsets.map(([r]) => r + 1));
  const cols = Math.max(1, ...offsets.map(([, c]) => c + 1));
  const filled = new Set(offsets.map(([r, c]) => `${r}-${c}`));
  return (
    <span className="fp-mini" style={{ '--mr': rows, '--mc': cols }} aria-hidden="true">
      {Array.from({ length: rows * cols }, (_, i) => {
        const r = Math.floor(i / cols); const c = i % cols;
        return <span key={i} className={filled.has(`${r}-${c}`) ? `fp-mini-cell ${colorFor(shapeId)}` : 'fp-mini-gap'} />;
      })}
    </span>
  );
}

function trapDialogTab(event) {
  if (event.key !== 'Tab') return;
  const buttons = event.currentTarget.querySelectorAll('button');
  const first = buttons[0];
  const last = buttons[buttons.length - 1];
  if (document.activeElement !== (event.shiftKey ? first : last)) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}

export function FallingPreview() {
  const [init] = useState(initState);
  const [game, setGame] = useState(init.game);
  const [language, setLanguage] = useState(init.settings.language === 'en' ? 'en' : 'zh-Hant');
  const [soundOn, setSoundOn] = useState(init.settings.soundOn);
  const [hapticsOn, setHapticsOn] = useState(init.settings.hapticsOn);
  const [everStarted, setEverStarted] = useState(init.everStarted);
  const [statusText, setStatusText] = useState('');
  const [flash, setFlash] = useState(null);
  const [pressed, setPressed] = useState(() => new Set()); // touch pad visual state (set on down/up only)

  const t = copy(language);
  const { play, cancel, unlockSound } = useClearEffects({ soundOn, hapticsOn });

  const gameRef = useRef(init.game);
  const bestRef = useRef(init.best);
  const startBestRef = useRef(init.startBest);
  const langRef = useRef(language);
  const soundRef = useRef(soundOn);
  const hapticsRef = useRef(hapticsOn);
  const startedRef = useRef(init.everStarted);
  const heldKeys = useRef(new Set());
  const flashTimerRef = useRef(0);
  const boardRef = useRef(null);
  const pauseBtnRef = useRef(null);
  const replayBtnRef = useRef(null);
  const settingsRef = useRef(null);
  const applyRef = useRef(null);         // latest apply() for the controller's dispatch
  const controlsRef = useRef(null);
  if (!controlsRef.current) {
    controlsRef.current = createFallingControls({
      dispatch: (action) => applyRef.current?.({ type: action }),
      // Commands are swallowed while settings are open or the game is not live —
      // checked synchronously at the moment the input is taken.
      isBlocked: () => settingsRef.current?.open || gameRef.current?.status !== 'playing',
      pieceToken: () => gameRef.current?.lockCount ?? 0,
      onPressedChange: setPressed,
    });
  }
  const controls = controlsRef.current;
  const releaseSettingsInput = () => {
    heldKeys.current.clear();
    controls.releaseAll();
  };

  // --- persistence -----------------------------------------------------------
  // Whole snapshot; best stays monotonic vs the latest stored value and the score.
  const persist = useCallback((g) => {
    const stored = loadFalling();
    const best = Math.max(stored?.best || 0, bestRef.current, startedRef.current ? g.score : 0);
    bestRef.current = best;
    saveFalling({
      version: 1,
      game: startedRef.current ? { ...g, lastLock: null } : null,
      best,
      startBest: startBestRef.current,
      settings: { language: langRef.current, soundOn: soundRef.current, hapticsOn: hapticsRef.current },
    });
  }, []);

  const resetFlash = useCallback(() => {
    clearTimeout(flashTimerRef.current);
    setFlash(null);
  }, []);

  const triggerFlash = useCallback((signal) => {
    setFlash(signal);
    clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlash(null), FLASH_MS);
  }, []);

  // --- core dispatch (always reads the latest snapshot) ----------------------
  const apply = useCallback((action) => {
    const cur = gameRef.current;
    const next = stepFallingGame(cur, action);
    if (next === cur) return cur;
    gameRef.current = next;

    if (next.lockCount > cur.lockCount) {
      const lock = next.lastLock;
      const labels = copy(langRef.current);
      const announcement = [];
      if (lock.lines > 0) {
        const fb = { rows: lock.rows || [], columns: [], lines: lock.lines, perfect: lock.perfect, points: lock.points, cells: [] };
        play(fb); // sound + haptics only; mode draws its own signal below
        const isFirst = cur.lines === 0;
        const kind = lock.perfect ? 'perfect'
          : lock.lines >= 4 ? 'four'
          : lock.lines === 3 ? 'triple'
          : lock.lines === 2 ? 'double'
          : isFirst ? 'first' : 'single';
        triggerFlash({ id: next.lockCount, kind, rows: lock.rows, levelUp: next.level > cur.level });
        if (isFirst) announcement.push(labels.firstClear);
        announcement.push(feedbackText(fb, langRef.current));
        if (next.level > cur.level) announcement.push(labels.levelUp(next.level));
      }
      if (next.status === 'over') announcement.push(labels.over);
      setStatusText(announcement.join(' · '));
      controlsRef.current?.releaseAll(); // a lock ends the piece — never let a held direction spill onto the next one
      persist(next); // every lock, clear or not
    }
    // Clocks live in the ref; React only paints a changed piece, lock, or phase.
    if (next.piece !== cur.piece || next.lockCount !== cur.lockCount || next.status !== cur.status) setGame(next);
    return next;
  }, [play, persist, triggerFlash]);
  applyRef.current = apply;

  const focusBoardSoon = useCallback(() => {
    requestAnimationFrame(() => boardRef.current?.focus());
  }, []);

  const doPause = useCallback(() => {
    if (gameRef.current?.status !== 'playing') return;
    heldKeys.current.clear();
    controlsRef.current?.releaseAll();
    cancel();
    resetFlash();
    apply({ type: 'pause' });
    persist(gameRef.current);
    setStatusText('');
  }, [apply, cancel, persist, resetFlash]);

  const doResume = useCallback(() => {
    if (gameRef.current?.status !== 'paused') return;
    unlockSound();
    startedRef.current = true;
    setEverStarted(true);
    setStatusText('');
    persist(apply({ type: 'resume' }));
    focusBoardSoon();
  }, [apply, focusBoardSoon, persist, unlockSound]);

  // New run (Replay / Restart): explicit, so it autostarts.
  const startFresh = useCallback(() => {
    heldKeys.current.clear();
    controlsRef.current?.releaseAll();
    cancel();
    resetFlash();
    unlockSound();
    startedRef.current = true;
    startBestRef.current = bestRef.current;
    const g = stepFallingGame(freshPausedGame(), { type: 'resume' });
    gameRef.current = g;
    setGame(g);
    setEverStarted(true);
    setStatusText('');
    persist(g);
    focusBoardSoon();
  }, [cancel, persist, focusBoardSoon, resetFlash, unlockSound]);

  const goHome = useCallback(() => {
    if (startedRef.current) persist(gameRef.current);
    window.location.href = window.location.pathname;
  }, [persist]);

  // --- gameplay loop: runs only while playing; monotonic, capped, no catch-up -
  useEffect(() => {
    if (game.status !== 'playing') return undefined;
    let raf = 0;
    let last = null;
    let cancelled = false;
    const frame = (now) => {
      if (cancelled || document.hidden || gameRef.current.status !== 'playing') return;
      if (last === null) last = now;
      let dt = now - last;
      last = now;
      if (dt > TICK_CAP_MS) dt = TICK_CAP_MS;
      if (dt > 0) apply({ type: 'tick', elapsedMs: dt });
      controlsRef.current?.pump(now); // held-arrow repeat, same clock as gravity
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelled = true; cancelAnimationFrame(raf); };
  }, [game.status, apply]);

  // --- window keyboard (gameplay only on the board / non-interactive body) ----
  useEffect(() => {
    const onKey = (e) => {
      const g = gameRef.current;
      if (!g) return;
      if (e.key === 'Escape') {
        if (g.status === 'playing' && !e.repeat) { e.preventDefault(); doPause(); }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const el = e.target;
      const tag = el?.tagName;
      const onControl = el !== boardRef.current
        && (el?.isContentEditable || tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'SUMMARY');
      if (onControl) return; // focused control keeps native Space/Enter
      if (g.status !== 'playing' || settingsRef.current?.open) return;
      const action = KEYMAP[e.key];
      if (!action) return;
      e.preventDefault();
      if (e.repeat && (!REPEATABLE.has(action) || !heldKeys.current.has(e.key))) return;
      heldKeys.current.add(e.key);
      apply({ type: action });
    };
    const onKeyUp = (e) => heldKeys.current.delete(e.key);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [apply, doPause]);

  // --- blur / hidden / pagehide: drop held inputs, cancel effects, pause, save -
  useEffect(() => {
    const onHide = () => {
      const g = gameRef.current;
      heldKeys.current.clear();
      controlsRef.current?.releaseAll();
      cancel();
      resetFlash();
      if (g?.status === 'playing') apply({ type: 'pause' });
      if (startedRef.current) persist(gameRef.current);
      setStatusText('');
    };
    const onVis = () => { if (document.hidden) onHide(); };
    window.addEventListener('blur', onHide);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('blur', onHide);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
  }, [apply, cancel, persist, resetFlash]);

  function savePreference(ref, setter, value) {
    ref.current = value;
    setter(value);
    persist(gameRef.current);
  }

  // Focus overlay actions when they appear; never steal focus mid-play.
  useEffect(() => {
    if (game.status === 'paused') pauseBtnRef.current?.focus();
    else if (game.status === 'over') replayBtnRef.current?.focus();
  }, [game.status]);

  useEffect(() => () => { clearTimeout(flashTimerRef.current); controlsRef.current?.releaseAll(false); }, []);

  const noRepeat = (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); };

  // --- board geometry ---------------------------------------------------------
  const piece = game.piece;
  const offsets = piece ? (fallingOffsets(piece.shapeId, piece.rotation) || []) : [];
  const activeSet = new Set(offsets.map(([r, c]) => `${piece.row + r}-${piece.col + c}`));
  const gRow = piece ? ghostRow(game) : null;
  const ghostSet = new Set(
    piece && gRow != null ? offsets.map(([r, c]) => `${gRow + r}-${piece.col + c}`) : [],
  );
  const cellColor = piece ? colorFor(piece.shapeId) : 'forest';

  const rows = [];
  for (let r = 0; r < BOARD_HEIGHT; r += 1) {
    const cells = [];
    for (let c = 0; c < BOARD_WIDTH; c += 1) {
      const key = `${r}-${c}`;
      const settled = game.board[r * BOARD_WIDTH + c];
      let state = 'empty';
      let color = '';
      if (activeSet.has(key)) { state = 'active'; color = cellColor; }
      else if (settled != null) { state = 'settled'; color = colorFor(settled); }
      else if (ghostSet.has(key)) { state = 'ghost'; color = cellColor; }
      cells.push(
        <div key={key} role="gridcell" aria-label={t.cell(r, c, state)} className={`fp-cell ${color}`} data-row={r} data-col={c} data-state={state} />,
      );
    }
    rows.push(<div key={r} role="row" className="fp-row">{cells}</div>);
  }

  const toNext = Math.max(1, game.level * LINES_PER_LEVEL - game.lines);
  const newBest = game.status === 'over' && game.score > startBestRef.current;
  const switchEl = (name, on, toggle) => (
    <label className="fp-switch">
      <span className="fp-switch-label">{name}</span>
      <button
        type="button" role="switch" aria-label={name} aria-checked={on}
        className={`fp-switch-toggle ${on ? 'on' : ''}`} onClick={toggle}
      >{on ? t.on : t.off}</button>
    </label>
  );

  return (
    <main className="fp-preview" lang={t.lang}>
      <div inert={game.status !== 'playing'}>
        <header className="fp-head">
          <div className="fp-titles">
            <h1>{t.title}</h1>
            <p>{t.subtitle}</p>
          </div>
          <div className="fp-head-controls">
            <button type="button" className="fp-pause-btn" onClick={doPause} aria-label={t.pause}>
              <span aria-hidden="true">⏸</span>
            </button>
            <details
              className="fp-settings"
              ref={settingsRef}
              onToggle={(e) => {
                if (e.currentTarget.open) releaseSettingsInput();
              }}
            >
              <summary className="fp-settings-toggle" onClick={() => {
                // The browser can coalesce toggle events during quick open/close.
                if (!settingsRef.current?.open) releaseSettingsInput();
              }}>{t.settings}</summary>
              <div className="fp-settings-panel">
                <fieldset className="fp-lang">
                  <legend className="fp-switch-label">{t.language}</legend>
                  <label className={`fp-radio ${language === 'zh-Hant' ? 'on' : ''}`}>
                    <input type="radio" name="fp-lang" checked={language === 'zh-Hant'} onChange={() => savePreference(langRef, setLanguage, 'zh-Hant')} />
                    {t.langZh}
                  </label>
                  <label className={`fp-radio ${language === 'en' ? 'on' : ''}`}>
                    <input type="radio" name="fp-lang" checked={language === 'en'} onChange={() => savePreference(langRef, setLanguage, 'en')} />
                    {t.langEn}
                  </label>
                </fieldset>
                {switchEl(t.sound, soundOn, () => savePreference(soundRef, setSoundOn, !soundOn))}
                {switchEl(t.haptics, hapticsOn, () => savePreference(hapticsRef, setHapticsOn, !hapticsOn))}
              </div>
            </details>
          </div>
        </header>

        <div className="fp-layout">
          <section className="fp-stage">
            <div className="fp-board-wrap">
              <div
                ref={boardRef}
                className="fp-board"
                data-testid="falling-board"
                tabIndex={0}
                role="grid"
                aria-label={t.boardLabel}
              >
                {rows}
                {flash && <div key={flash.id} aria-hidden="true" className="fp-signal" data-tier={flash.kind}>
                  {flash.rows.map(row => <span key={row} className="fp-clear-row" style={{ gridRow: row + 1 }} />)}
                </div>}
              </div>
            </div>
            <div className="fp-controls">
              {/* Left thumb: Left/Right apart on the top row, Down centred beneath. */}
              <div className="fp-dpad" role="group" aria-label={`${t.left} ${t.right} ${t.softDrop}`}>
                <div className="fp-dpad-row">
                  {[['left', '←'], ['right', '→']].map(([action, glyph]) => (
                    <button key={action} type="button" className="fp-dir-btn" aria-label={t[action]}
                      data-pressed={pressed.has(action) || undefined}
                      onKeyDown={noRepeat} {...controls.handlers(action)}>
                      <span aria-hidden="true">{glyph}</span>
                    </button>
                  ))}
                </div>
                <button type="button" className="fp-dir-btn fp-dir-down" aria-label={t.softDrop}
                  data-pressed={pressed.has('softDrop') || undefined}
                  onKeyDown={noRepeat} {...controls.handlers('softDrop')}>
                  <span aria-hidden="true">↓</span>
                </button>
              </div>
              {/* Right thumb: A (rotate) above B (hard drop) — distinct colour + shape. */}
              <div className="fp-actions" role="group" aria-label={`${t.rotate} ${t.hardDrop}`}>
                <button type="button" className="fp-action-a" aria-label={t.rotate} aria-keyshortcuts="A ArrowUp"
                  data-pressed={pressed.has('rotate') || undefined}
                  onKeyDown={noRepeat} {...controls.handlers('rotate')}>
                  <span aria-hidden="true" className="fp-action-glyph">A</span>
                  <span aria-hidden="true" className="fp-action-cap">{t.rotate}</span>
                </button>
                <button type="button" className="fp-action-b" aria-label={t.hardDrop} aria-keyshortcuts="B Space"
                  data-pressed={pressed.has('hardDrop') || undefined}
                  onKeyDown={noRepeat} {...controls.handlers('hardDrop')}>
                  <span aria-hidden="true" className="fp-action-glyph">B</span>
                  <span aria-hidden="true" className="fp-action-cap">{t.hardDrop}</span>
                </button>
              </div>
            </div>
            <p className="fp-kb-hint" aria-hidden="true">{t.controlsHint}</p>
            <p className="fp-status" role="status" aria-live="polite"><span key={game.lockCount}>{statusText}</span></p>
          </section>

          <aside className="fp-rail" aria-label={t.title}>
            <div className="fp-stat"><span>{t.score}</span><strong data-testid="falling-score">{game.score}</strong></div>
            <div className="fp-stat"><span>{t.best}</span><strong data-testid="falling-best">{bestRef.current}</strong></div>
            <div className="fp-stat">
              <span>{t.lines}</span>
              <strong data-testid="falling-lines">{game.lines}</strong>
              <small>{t.toNext(toNext)}</small>
            </div>
            <div className="fp-stat" data-level-up={flash?.levelUp || undefined}><span>{t.level}</span><strong data-testid="falling-level">{game.level}</strong></div>
            <div className="fp-stat fp-next">
              <span>{t.next}</span>
              <div className="fp-next-row" data-testid="falling-next" role="group" aria-label={[t.next, ...game.next.map(id => t.shapes[id])].join(' · ')}>
                {game.next.map((id, i) => <MiniShape key={`${id}-${i}`} shapeId={id} />)}
              </div>
            </div>
          </aside>
        </div>
      </div>

      {game.status === 'paused' && (
        <div className="fp-overlay" role="dialog" aria-modal="true" aria-label={everStarted ? t.pauseTitle : t.title} onKeyDown={trapDialogTab}>
          <div className="fp-panel">
            <h2>{everStarted ? t.pauseTitle : t.title}</h2>
            {!everStarted && <p>{t.subtitle}</p>}
            {!everStarted && <p className="fp-touch-hint">{t.touchHint}</p>}
            <button ref={pauseBtnRef} type="button" className="fp-primary" onClick={doResume}>{everStarted ? t.resume : t.start}</button>
            <button type="button" className="fp-ghost" onClick={goHome}>{t.home}</button>
          </div>
        </div>
      )}

      {game.status === 'over' && (
        <div className="fp-overlay" role="dialog" aria-modal="true" data-testid="falling-result" aria-label={t.resultTitle} onKeyDown={trapDialogTab}>
          <div className="fp-panel">
            <h2>{t.resultTitle}</h2>
            {newBest && <span className="fp-badge">{t.newBest}</span>}
            {statusText !== t.over && statusText && <p role="status">{statusText}</p>}
            <dl className="fp-result-stats">
              <div><dt>{t.score}</dt><dd>{game.score}</dd></div>
              <div><dt>{t.lines}</dt><dd>{game.lines}</dd></div>
              <div><dt>{t.level}</dt><dd>{game.level}</dd></div>
              <div><dt>{t.maxClear}</dt><dd>{game.maxClear}</dd></div>
            </dl>
            <button ref={replayBtnRef} type="button" className="fp-primary" onClick={startFresh}>{t.replay}</button>
            <button type="button" className="fp-ghost" onClick={goHome}>{t.home}</button>
          </div>
        </div>
      )}
    </main>
  );
}

export default FallingPreview;
