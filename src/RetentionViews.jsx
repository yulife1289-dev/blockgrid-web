import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BOARD_SIZE, COLORS, canPlace, cellsFor, createPracticeGame, placeTurn, solveRack } from './gameLogic.js';
import { fetchLeaderboard, isLeaderboardConfigured } from './leaderboard.js';
import { usePlacement } from './usePlacement.js';
import { features } from './premium.js';
import { trackEvent } from './telemetry.js';

// Shared UI primitives live here so the dependency runs one way (main.jsx -> RetentionViews).

export function Icon({ name, size = 20 }) {
  const paths = {
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.8 9a2.3 2.3 0 1 1 3.75 1.8c-.9.7-1.55 1.1-1.55 2.35" /><path d="M12 16.3h.01" /></>,
    settings: <><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z" /><path d="m19.4 15 .9 1.55-1.9 1.9-1.55-.9a7.3 7.3 0 0 1-1.45.6l-.45 1.75h-2.7l-.45-1.75a7.3 7.3 0 0 1-1.45-.6l-1.55.9-1.9-1.9.9-1.55a7.3 7.3 0 0 1-.6-1.45L5.45 13.1v-2.7l1.75-.45c.16-.5.36-.98.6-1.45l-.9-1.55 1.9-1.9 1.55.9c.46-.24.95-.44 1.45-.6l.45-1.75h2.7l.45 1.75c.5.16.98.36 1.45.6l1.55-.9 1.9 1.9-.9 1.55c.24.47.44.95.6 1.45l1.75.45v2.7l-1.75.45a7.3 7.3 0 0 1-.6 1.45Z" /></>,
    volume: <><path d="M5 10v4h3l4 3V7l-4 3H5Z" /><path d="M16 9.2a4 4 0 0 1 0 5.6M18.5 6.8a7.4 7.4 0 0 1 0 10.4" /></>,
    volumeOff: <><path d="M5 10v4h3l4 3V7l-4 3H5Z" /><path d="m17 10 4 4m0-4-4 4" /></>,
    pause: <><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></>,
    play: <><circle cx="12" cy="12" r="9" /><path d="m10.5 8.8 5.2 3.2-5.2 3.2V8.8Z" /></>,
    arrow: <><path d="M5 12h13M13 7l5 5-5 5" /></>,
    refresh: <><path d="M19 8V4m0 0h-4m4 0-3.2 3.2A7 7 0 1 0 19 14" /></>,
    home: <><path d="m4 11 8-7 8 7" /><path d="M6.5 10v9h11v-9M10 19v-5h4v5" /></>,
    calendar: <><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M8 3.8v3.4M16 3.8v3.4M4 9.5h16M8 13h.01M12 13h.01M16 13h.01M8 16.5h.01M12 16.5h.01" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3.5 12h17M12 3c2.2 2.4 3.2 5.4 3.2 9s-1 6.6-3.2 9c-2.2-2.4-3.2-5.4-3.2-9S9.8 5.4 12 3Z" /></>,
    trophy: <><path d="M8 4h8v4.4a4 4 0 0 1-8 0V4Z" /><path d="M8 6H5.5v1.4A3.6 3.6 0 0 0 9 11M16 6h2.5v1.4A3.6 3.6 0 0 1 15 11M12 12.5V17M8.5 20h7M10 17h4" /></>,
    check: <><path d="m5 12.5 4.5 4.5L19 7" /></>,
    bulb: <><path d="M9 18h6M10 21h4M12 3a6 6 0 0 1 3.8 10.7c-.5.4-.8 1-.8 1.6V16H9v-.7c0-.6-.3-1.2-.8-1.6A6 6 0 0 1 12 3Z" /></>,
  };
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function PieceShape({ piece, small = false }) {
  const maxRow = Math.max(...piece.shape.offsets.map(([row]) => row));
  const maxCol = Math.max(...piece.shape.offsets.map(([, col]) => col));
  const cells = new Set(piece.shape.offsets.map(([row, col]) => `${row}-${col}`));
  return (
    <span className={`piece-shape ${small ? 'piece-shape-small' : ''}`} style={{ '--piece-rows': maxRow + 1, '--piece-cols': maxCol + 1 }}>
      {Array.from({ length: (maxRow + 1) * (maxCol + 1) }, (_, index) => {
        const row = Math.floor(index / (maxCol + 1));
        const col = index % (maxCol + 1);
        return <span key={`${row}-${col}`} className={cells.has(`${row}-${col}`) ? `piece-block ${piece.color}` : 'piece-gap'} />;
      })}
    </span>
  );
}

export function Board({ game, selectedPiece, previewOrigin, onHover, onPlace, flashCells, invalid, boardRef, isDragging, overlay, prediction, landed, state, targetCells, targetOrigin, language = 'zh-Hant' }) {
  const [active, setActive] = useState([0, 0]); // roving tabindex: only this cell is tabbable
  const preview = useMemo(() => {
    if (!selectedPiece || !previewOrigin) return { state: null, cells: new Set() };
    const valid = prediction?.valid ?? canPlace(game.board, selectedPiece, previewOrigin[0], previewOrigin[1]);
    const cells = new Set((prediction?.placementCells ?? cellsFor(selectedPiece, previewOrigin[0], previewOrigin[1]))
      .filter(([row, col]) => row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE)
      .map(([row, col]) => `${row}-${col}`));
    return { state: valid ? 'valid' : 'invalid', cells };
  }, [game.board, previewOrigin, selectedPiece, prediction]);

  const moveFocus = (event) => {
    const deltas = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault(); // stop the page from scrolling on arrow keys
    const nextRow = Math.min(BOARD_SIZE - 1, Math.max(0, active[0] + delta[0]));
    const nextCol = Math.min(BOARD_SIZE - 1, Math.max(0, active[1] + delta[1]));
    if (nextRow === active[0] && nextCol === active[1]) return;
    setActive([nextRow, nextCol]);
    boardRef.current?.querySelector(`[data-row="${nextRow}"][data-col="${nextCol}"]`)?.focus();
  };

  return (
    <div data-input={state} onMouseLeave={state ? () => onHover(null) : undefined} className={`board-shell ${prediction?.isPerfectClear ? "perfect-target" : ""} ${invalid ? 'board-shake' : ''} ${isDragging ? 'board-active' : ''}`}>
      <div ref={boardRef} className="board" role="grid" aria-label={language === 'en' ? 'Game board' : '遊戲棋盤'} onKeyDown={moveFocus}>
        {game.board.map((value, index) => {
          const row = Math.floor(index / BOARD_SIZE);
          const col = index % BOARD_SIZE;
          const key = `${row}-${col}`;
          const isPreview = preview.cells.has(key);
          const isFlash = flashCells.has(key);
          const horizontal = prediction?.completedRows.includes(row);
          const vertical = prediction?.completedColumns.includes(col);
          const line = horizontal && vertical ? 'clear-target cross-target' : horizontal || vertical ? 'clear-target' : '';
          const contact = landed?.some(([r,c]) => row === r && col === c);
          const targetStart = row === targetOrigin?.[0] && col === targetOrigin?.[1];
          const cellLabel = language === 'en'
            ? `Row ${row + 1}, column ${col + 1}, ${value >= 0 ? 'occupied' : 'empty'}`
            : `${row + 1} 列 ${col + 1} 行${value >= 0 ? '，已填滿' : '，空白'}`;
          const placement = language === 'en' ? [', fits', ', blocked'] : ['，可放置', '，無法放置'];
          const previewStatus = isPreview ? placement[preview.state === 'valid' ? 0 : 1] : '';
          return (
            <button
              data-board-cell
              data-row={row}
              data-col={col}
              style={isPreview && prediction?.valid ? {"--tint":"var(--" + (selectedPiece.color === "forest" && features.layout ? "pine" : selectedPiece.color) + ")"} : undefined}
              className={`board-cell ${line} ${contact ? "landed" : ""} ${value >= 0 ? `filled ${COLORS[value]}` : ''} ${isPreview ? `preview preview-${preview.state}${value >= 0 ? ' preview-occupied' : ''}` : ''} ${isFlash ? 'clear-flash' : ''}`}
              key={key}
              role="gridcell"
              tabIndex={row === active[0] && col === active[1] ? 0 : -1}
              aria-label={cellLabel + previewStatus + (targetStart ? (language === 'en' ? ', starting square' : '，起始格') : '')}
              onMouseEnter={() => onHover(row, col)}
              onFocus={() => { setActive([row, col]); onHover(row, col); }}
              onClick={() => { if (!isDragging) onPlace(row, col); }}
            >{targetCells?.has(key) && <span className={targetStart ? 'effects-target effects-start' : 'effects-target'} aria-hidden="true" />}</button>
          );
        })}
        {overlay}
      </div>
    </div>
  );
}

export function PieceTray({ tray, selectedPieceId, draggingPieceId, onSelect, onDragStart, handlers, phase, language = 'zh-Hant' }) {
  return (
    <div className="tray" data-phase={phase} aria-label={language === 'en' ? 'Available pieces' : '可用方塊'}>
      {tray.map((piece) => {
        const selected = selectedPieceId === piece.id;
        return (
          <button
            key={piece.id}
            className={`tray-piece ${selected ? 'selected' : ''} ${draggingPieceId === piece.id ? 'dragging' : ''}`}
            {...handlers}
            style={handlers && /-[012]-\d+$/.test(piece.id) ? {gridColumn:1+Number(piece.id.split('-').at(-2))} : undefined}
            onClick={(event) => onSelect(piece,event)}
            onPointerDown={(event) => {
              if (event.pointerType === 'mouse' && event.button !== 0) return;
              event.preventDefault();
              onDragStart(piece, event);
            }}
            aria-pressed={selected}
            aria-grabbed={draggingPieceId === piece.id}
            aria-label={language === 'en' ? `Select ${piece.shape.id} piece` : `選取 ${piece.shape.id} 方塊`}
          >
            <PieceShape piece={piece} />
          </button>
        );
      })}
    </div>
  );
}

function predictionText(p, language, practice) {
  if (!p) return '';
  const en = language === 'en';
  if (!p.valid) return en ? 'Cannot place here' : '這裡放不下';
  const parts = practice ? [] : ['+' + p.expectedPoints.toLocaleString()];
  if (p.isPerfectClear) parts.push(en ? 'Perfect clear' : '全消');
  if (p.isCrossClear) parts.push(en ? 'Cross clear' : '交叉消除');
  else if (p.linesCleared === 2) parts.push(en ? 'Double clear' : '雙線消除');
  else if (p.linesCleared) parts.push(en ? p.linesCleared + (p.linesCleared === 1 ? ' line' : ' lines') : p.linesCleared + ' 線');
  if (p.linesCleared && p.nextCombo > 1 && !practice) parts.push((en ? 'Combo ×' : '連擊 ×') + p.nextCombo);
  return parts.join(' · ');
}

export function PlacementSurface({game,language,children,...props}) {
  const input = usePlacement({game,...props});
  const {selected,geometry,dragging,phase,state,prediction} = input;
  const returning = phase === 'Returning';
  return <>
    <div className="prediction" role="status" aria-atomic="true">
      {predictionText(input.stable,language,game.mode === 'practice')}
    </div>
    <Board {...props} game={game} language={language} selectedPiece={selected} previewOrigin={input.origin}
      prediction={prediction} onHover={input.hover} onPlace={input.tap} isDragging={dragging} state={state}/>
    {children}
    <PieceTray {...input.tray} language={language} tray={game.tray} phase={phase}/>
    {selected && <div aria-hidden="true" ref={input.ghost} className={'carried-piece'+(returning?' returning':'')+(prediction?' outlined':'')}
      hidden={!dragging && !returning} style={geometry && {'--cell':geometry.size+'px','--gap':(geometry.pitch-geometry.size)+'px'}}>
      <PieceShape piece={selected}/>
    </div>}
  </>;
}

export function Modal({ children, title, onClose, wide = false }) {
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.querySelector('button')?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  const handleKey = (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); return; }
    if (event.key !== 'Tab') return;
    const controls = [...dialog.current.querySelectorAll('button:not(:disabled), input, [tabindex="0"]')].filter(node => node.tabIndex >= 0 && node.getClientRects().length);
    const edge = event.shiftKey ? controls[0] : controls.at(-1);
    if (edge && document.activeElement === edge) {
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0]).focus();
    }
  };
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialog} onKeyDown={handleKey} className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-heading"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label={document.documentElement.lang === 'en' ? 'Close' : '關閉'}><Icon name="close" /></button></div>
        {children}
      </section>
    </div>
  );
}

// Daily resets at UTC 00:00, which is 08:00 Taiwan time.
export function dailyRefreshText(language) {
  return language === 'zh-Hant'
    ? '每日挑戰於台灣時間 08:00（UTC 00:00）重置'
    : 'Daily resets at 08:00 Taiwan / 00:00 UTC';
}

function posText(language, row, col) {
  return language === 'zh-Hant' ? `第 ${row + 1} 列第 ${col + 1} 行` : `row ${row + 1}, col ${col + 1}`;
}

// Classic leaderboard with a v1/v2 rule-set switch. Each swap bumps a request id
// so a slow earlier fetch can never overwrite the newer selection.
export function LeaderboardModal({ t, language, onClose, ruleVersion = 'v1' }) {
  const [version, setVersion] = useState(ruleVersion);
  const [status, setStatus] = useState(isLeaderboardConfigured ? 'loading' : 'offline');
  const [entries, setEntries] = useState([]);
  const reqRef = useRef(0);

  const load = async (nextVersion) => {
    if (!isLeaderboardConfigured) { setStatus('offline'); return; }
    const id = (reqRef.current += 1);
    setStatus('loading');
    try {
      const data = await fetchLeaderboard(50, nextVersion);
      if (id !== reqRef.current) return; // stale result from a previous version
      setEntries(data);
      setStatus('ready');
    } catch {
      if (id === reqRef.current) setStatus('error');
    }
  };

  useEffect(() => { load(version); }, [version]);

  const formattedDate = (value) => {
    if (!value) return '—';
    return new Intl.DateTimeFormat(language === 'zh-Hant' ? 'zh-TW' : 'en-US', { month: 'short', day: 'numeric' }).format(new Date(value));
  };

  return (
    <Modal title={t('leaderboardTitle')} onClose={onClose} wide>
      <div className="leaderboard-content">
        <p className="leaderboard-description"><Icon name="trophy" size={19} />{t('leaderboardDescription')}</p>
        <div className="lb-version" role="tablist" aria-label={t('leaderboardVersion')}>
          <span className="lb-version-label">{t('leaderboardVersion')}</span>
          {['v1', 'v2'].map((value) => (
            <button key={value} role="tab" aria-selected={version === value} className={`lb-tab ${version === value ? 'active' : ''}`} onClick={() => setVersion(value)}>{t(`${value}Label`)}</button>
          ))}
        </div>
        {status === 'offline' && <div className="leaderboard-state"><Icon name="settings" size={22} /><p>{t('leaderboardOffline')}</p></div>}
        {status === 'loading' && <div className="leaderboard-state"><span className="loading-dot" /><p>{t('loading')}</p></div>}
        {status === 'error' && <div className="leaderboard-state"><p>{t('leaderboardError')}</p><button className="secondary-action" onClick={() => load(version)}><Icon name="refresh" />{t('retry')}</button></div>}
        {status === 'ready' && entries.length === 0 && <div className="leaderboard-state"><p>{t('noScores')}</p></div>}
        {status === 'ready' && entries.length > 0 && (
          <>
            <div className="leaderboard-head"><span>{t('leaderboardRank')}</span><span>{t('leaderboardPlayer')}</span><span>{t('leaderboardScore')}</span><span>{t('leaderboardDate')}</span></div>
            <ol className="leaderboard-list">
              {entries.map((entry, index) => (
                <li key={entry.id || `${entry.playerName}-${entry.score}-${index}`}>
                  <span className={`leaderboard-rank rank-${index + 1}`}>{index + 1}</span>
                  <strong>{entry.playerName}</strong>
                  <b>{entry.score.toLocaleString()}</b>
                  <time dateTime={entry.createdAt}>{formattedDate(entry.createdAt)}</time>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </Modal>
  );
}

function LeaderboardSubmit({ t, status, onRetry }) {
  return (
    <div className={`leaderboard-submit status-${status.status}`}>
      <span>{status.status === 'submitting' ? t('submitting') : status.status === 'submitted' ? t('submitted') : status.status === 'error' ? t('submitFailed') : t('leaderboard')}</span>
      {status.status === 'error' && <button className="ghost-action" onClick={onRetry}><Icon name="refresh" />{t('submitRetry')}</button>}
      {status.status === 'offline' && <small>{t('leaderboardOffline')}</small>}
    </div>
  );
}

export function ClassicEndModal({ t, game, playerName, bestScore, leaderboardStatus, onRetryLeaderboard, onPlayAgain, onHome, onPractice, eligible, practiceUsed, clearSummary }) {
  const newBest = game.score > 0 && game.score >= bestScore;
  return (
    <Modal title={t('gameOver')} onClose={onHome}>
      <div className="gameover-content">
        <p className="modal-kicker">{playerName}</p>
        {clearSummary && <p className="end-clear" role="status">{clearSummary}</p>}
        <strong className="gameover-score">{game.score.toLocaleString()}</strong>
        {newBest && <p className="new-best"><Icon name="trophy" size={18} />{t('newBest')}</p>}
        <LeaderboardSubmit t={t} status={leaderboardStatus} onRetry={onRetryLeaderboard} />
        {eligible && game.replayEnabled && (
          <button className="replay-action" onClick={onPractice} disabled={practiceUsed}>
            <Icon name="bulb" />{practiceUsed ? t('practiceUsedNote') : t('practice')}
          </button>
        )}
        <div className="modal-buttons">
          <button className="primary-action" onClick={onPlayAgain}><Icon name="refresh" />{t('playAgain')}</button>
          <button className="secondary-action" onClick={onHome}><Icon name="home" />{t('home')}</button>
        </div>
      </div>
    </Modal>
  );
}

export function DailyEndModal({ t, language, game, onContinue, onFinish, onRetry, onHome, clearSummary }) {
  const goal = game.dailyGoal ? 5 : null;
  const reached = Boolean(game.goalReached);
  const over = Boolean(game.over);
  const canContinue = reached && !over;
  const progressValue = goal ? `${Math.min(goal, game.lines ?? 0)}/${goal}` : `${game.moves ?? 0}`;
  return (
    <Modal title={reached ? t('dailyComplete') : t('gameOver')} onClose={canContinue ? onFinish : onHome}>
      <div className="gameover-content">
        {reached && <p className="new-best"><Icon name="check" size={18} />{t('goalReachedMsg')}</p>}
        {clearSummary && <p className="end-clear" role="status">{clearSummary}</p>}
        <strong className="gameover-score">{game.score.toLocaleString()}</strong>
        <p className="daily-progress">{goal ? t('dailyGoalLabel') : t('dailyProgress')} · {progressValue}</p>
        <p className="daily-refresh"><Icon name="calendar" size={16} />{dailyRefreshText(language)}</p>
        <div className="modal-buttons">
          {canContinue ? (
            <>
              <button className="primary-action" onClick={onContinue}><Icon name="play" />{t('keepPlaying')}</button>
              <button className="secondary-action" onClick={onFinish}><Icon name="check" />{t('finish')}</button>
            </>
          ) : (
            <>
              <button className="primary-action" onClick={onRetry}><Icon name="refresh" />{t('retryDaily')}</button>
              <button className="secondary-action" onClick={onHome}><Icon name="home" />{t('home')}</button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

// One isolated retry of the terminal rack. Never saved to a slot, never scored,
// never submitted. The attempt ends when all three fit or no piece can fit.
export function ReplayPractice({ t, language, parent, onClose }) {
  const [practice, setPractice] = useState(() => createPracticeGame(parent));
  const [selectedId, setSelectedId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null); // { success } after the lone attempt
  const [shownHint, setShownHint] = useState(null);
  const showHint = !!shownHint;
  const boardRef = useRef(null);

  const hint = useMemo(() => practice.over ? null : solveRack(practice)?.[0], [practice]); // { pieceId, row, col }

  useEffect(() => { trackEvent('practice_start', practice); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedPiece = practice.tray.find((piece) => piece.id === selectedId) || null;
  const hintPiece = hint ? practice.tray.find((piece) => piece.id === hint.pieceId) || null : null;

  const attempt = (row, col, piece = selectedPiece) => {
    if (result || !piece) return;
    const outcome = placeTurn(practice, piece, row, col);
    if (!outcome) return;
    const next = outcome.game;
    setPractice(next);
    setSelectedId(null);
    setShownHint(null);
    setPreview(null);
    if (next.over) {
      const success = next.tray.length === 0;
      setResult({ success });
      trackEvent('practice_end', next, { success });
    }
  };

  const revealHint = () => {
    if (!hintPiece) return;
    if (!features.preview) setSelectedId(hintPiece.id);
    setShownHint({ ...hint });
  };

  const flashCells = useMemo(() => {
    if (!showHint || !hint || !hintPiece) return new Set();
    return new Set(cellsFor(hintPiece, hint.row, hint.col)
      .filter(([row, col]) => row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE)
      .map(([row, col]) => `${row}-${col}`));
  }, [showHint, hint, hintPiece]);

  return (
    <Modal title={t('practiceTitle')} onClose={onClose}>
      <div className="practice-content">
        <p className="practice-intro">{t('practiceIntro')}</p>
        {features.preview ? <PlacementSurface game={practice} blocked={!!result} hint={shownHint}
          onInteraction={type => { if (type !== 'potential_clear') setShownHint(null); }}
          boardRef={boardRef} language={language} onCommit={attempt} flashCells={flashCells} /> : <>
        <Board
          game={practice}
          language={language} selectedPiece={selectedPiece}
          previewOrigin={preview}
          onHover={(row, col) => { if (!result) setPreview([row, col]); }}
          onPlace={attempt}
          flashCells={flashCells}
          invalid={false}
          boardRef={boardRef}
          isDragging={false}
        />
        <PieceTray tray={practice.tray} selectedPieceId={selectedId} draggingPieceId={null} onSelect={(piece) => { if (!result) setSelectedId(piece.id); }} onDragStart={piece => { if (!result) setSelectedId(piece.id); }} />
        </>}
        {!result && hint && <button className="ghost-action" onClick={revealHint}><Icon name="bulb" />{t('hint')}</button>}
        {result && (
          <p className={`practice-result ${result.success ? 'ok' : 'miss'}`}>
            <Icon name={result.success ? 'check' : 'bulb'} size={18} />
            {result.success ? t('practiceSuccess') : t('practiceFail')}
          </p>
        )}
        {(features.preview || showHint) && hint && (
          <p className="practice-hint" aria-live="polite">
            {showHint && <>{t('correctMove')} · {hintPiece?.shape.id} · {posText(language, hint.row, hint.col)}</>}
          </p>
        )}
        <button className="primary-action modal-close" onClick={onClose}>{t('close')}</button>
      </div>
    </Modal>
  );
}
