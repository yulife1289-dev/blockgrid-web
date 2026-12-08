import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BOARD_SIZE, COLORS, canPlace, cellsFor, createGame, isDragGesture, nearestCell, placeTurn, todayKey } from './gameLogic.js';
import { fetchLeaderboard, isLeaderboardConfigured, isValidPlayerName, MAX_PLAYER_NAME_LENGTH, normalizePlayerName, submitLeaderboardScore } from './leaderboard.js';
import './styles.css';

const COPY = {
  'zh-Hant': {
    appTitle: '方塊網格',
    tagline: '放置・消除・再連線',
    classic: '經典模式',
    daily: '每日挑戰',
    dailyDone: '今日已完成',
    score: '分數',
    best: '最高分',
    streak: '連續天數',
    play: '開始經典模式',
    continue: '繼續遊戲',
    newGame: '開新局',
    howToPlay: '玩法說明',
    settings: '設定',
    sound: '音效',
    haptics: '觸覺回饋',
    on: '開啟',
    off: '關閉',
    language: '語言',
    done: '完成',
    placeHint: '拖曳方塊到棋盤，或先選取再點選放置。方塊不可旋轉。',
    dragHint: '拖曳方塊到棋盤，預示位置後放開。',
    yourTurn: '輪到你了',
    dailyDescription: '每天一個新局面，維持你的連勝。',
    gameOver: '遊戲結束',
    newBest: '新紀錄！',
    playAgain: '再玩一次',
    home: '回主畫面',
    pause: '暫停',
    resume: '繼續遊戲',
    restart: '重新開始',
    cancel: '取消',
    close: '關閉',
    howTitle: '玩法說明',
    how1: '棋盤為 8×8，每回合從下方選取一個方塊。',
    how2: '點選方塊，再點棋盤放置；方塊不可旋轉。',
    how3: '填滿一整列或一整行即可消除並得分。',
    how4: '同時消除多線，或連續回合消除，都有額外加分。',
    how5: '當所有方塊都無法放入棋盤時，遊戲結束。',
    invalid: '這個位置放不下，換個位置試試。',
    placed: '已放置',
    clear: '消除',
    confirmRestart: '確定要重新開始嗎？目前進度會被清除。',
    desktopHint: '桌面與行動裝置皆可遊玩，進度只保存在此瀏覽器。',
    dailyToday: '今天的挑戰',
    next: '下一步',
    enterName: '先告訴我們你的名字',
    nameLabel: '玩家名稱',
    namePlaceholder: '輸入暱稱',
    nameRequired: '請輸入玩家名稱。',
    namePrivacy: '排行榜會公開顯示這個暱稱，請不要填寫敏感個資。',
    leaderboard: '排行榜',
    leaderboardTitle: '經典排行榜',
    leaderboardDescription: '所有玩家共享的最高分排名。',
    leaderboardRank: '名次',
    leaderboardPlayer: '玩家',
    leaderboardScore: '分數',
    leaderboardDate: '日期',
    loading: '載入中…',
    retry: '重新載入',
    noScores: '還沒有分數，成為第一名吧。',
    leaderboardOffline: '排行榜尚未連線，遊戲仍可正常遊玩。',
    leaderboardError: '排行榜暫時無法載入。',
    submitting: '正在送出分數…',
    submitted: '已送出排行榜',
    submitFailed: '分數送出失敗',
    submitRetry: '重新送出',
    editName: '修改名稱',
  },
  en: {
    appTitle: 'BlockGrid',
    tagline: 'Place. Clear. Repeat.',
    classic: 'CLASSIC',
    daily: 'Daily challenge',
    dailyDone: 'Daily complete',
    score: 'Score',
    best: 'Best',
    streak: 'Streak',
    play: 'Play classic',
    continue: 'Continue',
    newGame: 'New game',
    howToPlay: 'How to play',
    settings: 'Settings',
    sound: 'Sound',
    haptics: 'Haptics',
    on: 'On',
    off: 'Off',
    language: 'Language',
    done: 'Done',
    placeHint: 'Drag a piece to the board, or select it and click to place. Pieces cannot rotate.',
    dragHint: 'Drag a piece to the board, then release on the preview.',
    yourTurn: 'YOUR TURN',
    dailyDescription: 'A fresh board every day. Keep your streak alive.',
    gameOver: 'Game over',
    newBest: 'New best!',
    playAgain: 'Play again',
    home: 'Home',
    pause: 'Pause',
    resume: 'Resume',
    restart: 'Restart',
    cancel: 'Cancel',
    close: 'Close',
    howTitle: 'How to play',
    how1: 'The board is 8×8. Each turn, pick one of the three pieces below.',
    how2: 'Select a piece, then click the board to place it. Pieces cannot rotate.',
    how3: 'Fill a complete row or column to clear it and score.',
    how4: 'Clear multiple lines at once, or on consecutive turns, to earn bonus points.',
    how5: 'The game ends when none of your pieces can fit on the board.',
    invalid: 'That piece does not fit there. Try another position.',
    placed: 'Placed',
    clear: 'Clear',
    confirmRestart: 'Restart this game? Your current progress will be cleared.',
    desktopHint: 'Play on desktop or mobile. Progress stays in this browser.',
    dailyToday: "Today's challenge",
    next: 'Next',
    enterName: 'Tell us your name first',
    nameLabel: 'Player name',
    namePlaceholder: 'Enter a nickname',
    nameRequired: 'Please enter a player name.',
    namePrivacy: 'This nickname appears on the public leaderboard. Do not use sensitive information.',
    leaderboard: 'Leaderboard',
    leaderboardTitle: 'Classic leaderboard',
    leaderboardDescription: 'The highest scores shared by every player.',
    leaderboardRank: 'Rank',
    leaderboardPlayer: 'Player',
    leaderboardScore: 'Score',
    leaderboardDate: 'Date',
    loading: 'Loading…',
    retry: 'Reload',
    noScores: 'No scores yet. Be the first.',
    leaderboardOffline: 'The leaderboard is not connected yet. You can still play.',
    leaderboardError: 'The leaderboard is temporarily unavailable.',
    submitting: 'Submitting score…',
    submitted: 'Score submitted',
    submitFailed: 'Score submission failed',
    submitRetry: 'Try again',
    editName: 'Edit name',
  },
};

function loadSavedState() {
  try {
    return JSON.parse(localStorage.getItem('blockgrid-settings') || '{}');
  } catch {
    return {};
  }
}

function saveSetting(key, value) {
  const current = loadSavedState();
  localStorage.setItem('blockgrid-settings', JSON.stringify({ ...current, [key]: value }));
}

function Icon({ name, size = 20 }) {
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
  };
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function Logo({ onClick }) {
  return (
    <button className="brand" onClick={onClick} aria-label="回到 BlockGrid 首頁">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
      <span className="brand-name"><strong>Block</strong>Grid</span>
    </button>
  );
}

function PieceShape({ piece, small = false }) {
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

function Board({ game, selectedPiece, previewOrigin, onHover, onPlace, flashCells, invalid, boardRef, isDragging }) {
  const [active, setActive] = useState([0, 0]); // roving tabindex: only this cell is tabbable
  const preview = useMemo(() => {
    if (!selectedPiece || !previewOrigin) return { state: null, cells: new Set() };
    const valid = canPlace(game.board, selectedPiece, previewOrigin[0], previewOrigin[1]);
    const cells = new Set(cellsFor(selectedPiece, previewOrigin[0], previewOrigin[1])
      .filter(([row, col]) => row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE)
      .map(([row, col]) => `${row}-${col}`));
    return { state: valid ? 'valid' : 'invalid', cells };
  }, [game.board, previewOrigin, selectedPiece]);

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
    <div className={`board-shell ${invalid ? 'board-shake' : ''} ${isDragging ? 'board-active' : ''}`}>
      <div ref={boardRef} className="board" role="grid" aria-label="遊戲棋盤" onKeyDown={moveFocus}>
        {game.board.map((value, index) => {
          const row = Math.floor(index / BOARD_SIZE);
          const col = index % BOARD_SIZE;
          const key = `${row}-${col}`;
          const isPreview = preview.cells.has(key);
          const isFlash = flashCells.has(key);
          const previewStatus = isPreview ? (preview.state === 'valid' ? '，可放置' : '，無法放置') : '';
          return (
            <button
              data-board-cell
              data-row={row}
              data-col={col}
              className={`board-cell ${value >= 0 ? `filled ${COLORS[value]}` : ''} ${isPreview ? `preview preview-${preview.state}${value >= 0 ? ' preview-occupied' : ''}` : ''} ${isFlash ? 'clear-flash' : ''}`}
              key={key}
              role="gridcell"
              tabIndex={row === active[0] && col === active[1] ? 0 : -1}
              aria-label={`${row + 1} 列 ${col + 1} 行${value >= 0 ? '，已填滿' : '，空白'}${previewStatus}`}
              onMouseEnter={() => onHover(row, col)}
              onFocus={() => { setActive([row, col]); onHover(row, col); }}
              onClick={() => { if (!isDragging) onPlace(row, col); }}
            />
          );
        })}
      </div>
    </div>
  );
}

function PieceTray({ tray, selectedPieceId, draggingPieceId, onSelect, onDragStart }) {
  return (
    <div className="tray" aria-label="可用方塊">
      {tray.map((piece) => {
        const selected = selectedPieceId === piece.id;
        return (
          <button
            key={piece.id}
            className={`tray-piece ${selected ? 'selected' : ''} ${draggingPieceId === piece.id ? 'dragging' : ''}`}
            onClick={() => onSelect(piece)}
            onPointerDown={(event) => {
              if (event.pointerType === 'mouse' && event.button !== 0) return;
              event.preventDefault();
              onDragStart(piece, event);
            }}
            aria-pressed={selected}
            aria-grabbed={draggingPieceId === piece.id}
            aria-label={`選取 ${piece.shape.id} 方塊`}
          >
            <PieceShape piece={piece} />
          </button>
        );
      })}
    </div>
  );
}

function Modal({ children, title, onClose, wide = false }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-heading"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="關閉"><Icon name="close" /></button></div>
        {children}
      </section>
    </div>
  );
}

function NameGate({ t, initialName, onSubmit }) {
  const [value, setValue] = useState(initialName || '');
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => inputRef.current?.focus(), []);

  const submit = (event) => {
    event.preventDefault();
    const nextName = normalizePlayerName(value);
    if (!isValidPlayerName(nextName)) {
      setError(t('nameRequired'));
      inputRef.current?.focus();
      return;
    }
    onSubmit(nextName);
  };

  return (
    <main className="name-screen page-wrap">
      <div className="name-card">
        <div className="home-mark"><span className="brand-mark large" aria-hidden="true"><i /><i /><i /><i /></span></div>
        <h1>{t('enterName')}</h1>
        <p>{t('tagline')}</p>
        <form className="name-form" onSubmit={submit} noValidate>
          <label htmlFor="player-name">{t('nameLabel')}</label>
          <input
            ref={inputRef}
            id="player-name"
            value={value}
            maxLength={MAX_PLAYER_NAME_LENGTH}
            onChange={(event) => { setValue(event.target.value); setError(''); }}
            placeholder={t('namePlaceholder')}
            autoComplete="nickname"
            aria-invalid={Boolean(error)}
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-action" type="submit"><Icon name="play" />{t('continue')}</button>
        </form>
        <p className="name-privacy">{t('namePrivacy')}</p>
      </div>
    </main>
  );
}

function LeaderboardModal({ t, language, onClose }) {
  const [status, setStatus] = useState(isLeaderboardConfigured ? 'loading' : 'offline');
  const [entries, setEntries] = useState([]);

  const load = async () => {
    if (!isLeaderboardConfigured) {
      setStatus('offline');
      return;
    }
    setStatus('loading');
    try {
      setEntries(await fetchLeaderboard());
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => { load(); }, []);

  const formattedDate = (value) => {
    if (!value) return '—';
    return new Intl.DateTimeFormat(language === 'zh-Hant' ? 'zh-TW' : 'en-US', { month: 'short', day: 'numeric' }).format(new Date(value));
  };

  return (
    <Modal title={t('leaderboardTitle')} onClose={onClose} wide>
      <div className="leaderboard-content">
        <p className="leaderboard-description"><Icon name="trophy" size={19} />{t('leaderboardDescription')}</p>
        {status === 'offline' && <div className="leaderboard-state"><Icon name="settings" size={22} /><p>{t('leaderboardOffline')}</p></div>}
        {status === 'loading' && <div className="leaderboard-state"><span className="loading-dot" /><p>{t('loading')}</p></div>}
        {status === 'error' && <div className="leaderboard-state"><p>{t('leaderboardError')}</p><button className="secondary-action" onClick={load}><Icon name="refresh" />{t('retry')}</button></div>}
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

function SettingsModal({ t, language, playerName, soundOn, hapticsOn, onToggleSound, onToggleHaptics, onToggleLanguage, onSaveName, onClose }) {
  const [draftName, setDraftName] = useState(playerName);
  const [nameError, setNameError] = useState('');

  const saveName = (event) => {
    event.preventDefault();
    const nextName = normalizePlayerName(draftName);
    if (!isValidPlayerName(nextName)) {
      setNameError(t('nameRequired'));
      return;
    }
    onSaveName(nextName);
    setDraftName(nextName);
    setNameError('');
  };

  return (
    <Modal title={t('settings')} onClose={onClose}>
      <form className="settings-name-form" onSubmit={saveName}>
        <label htmlFor="settings-player-name">{t('editName')}</label>
        <div className="settings-name-row"><input id="settings-player-name" value={draftName} maxLength={MAX_PLAYER_NAME_LENGTH} onChange={(event) => { setDraftName(event.target.value); setNameError(''); }} /><button className="secondary-action" type="submit">{t('done')}</button></div>
        {nameError && <p className="form-error" role="alert">{nameError}</p>}
      </form>
      <div className="settings-list">
        <button onClick={onToggleSound}><span><Icon name={soundOn ? 'volume' : 'volumeOff'} />{t('sound')}</span><b>{soundOn ? t('on') : t('off')}</b></button>
        <button onClick={onToggleHaptics}><span><Icon name="play" />{t('haptics')}</span><b>{hapticsOn ? t('on') : t('off')}</b></button>
        <button onClick={onToggleLanguage}><span><Icon name="globe" />{t('language')}</span><b>{language === 'zh-Hant' ? '繁中' : 'EN'}</b></button>
      </div>
      <button className="primary-action modal-close" onClick={onClose}>{t('done')}</button>
    </Modal>
  );
}

function HomeScreen({ t, bestScore, streak, hasSavedGame, dailyDone, onStart, onDaily, onHowTo, onSettings, onLeaderboard }) {
  return (
    <main className="home-screen page-wrap">
      <div className="home-intro">
        <div className="home-mark"><span className="brand-mark large" aria-hidden="true"><i /><i /><i /><i /></span></div>
        <h1>{t('appTitle')}</h1>
        <p>{t('tagline')}</p>
      </div>
      <div className="home-stats">
        <div><strong>{bestScore.toLocaleString()}</strong><span>{t('best')}</span></div>
        <div><strong>{streak}</strong><span>{t('streak')}</span></div>
      </div>
      <div className="home-actions">
        {hasSavedGame ? <button className="primary-action" onClick={() => onStart(true)}><Icon name="play" />{t('continue')}</button> : <button className="primary-action" onClick={() => onStart(false)}><Icon name="play" />{t('play')}</button>}
        {hasSavedGame && <button className="secondary-action" onClick={() => onStart(false)}><Icon name="refresh" />{t('newGame')}</button>}
        <button className="daily-action" onClick={onDaily}><Icon name="calendar" /><span><strong>{dailyDone ? t('dailyDone') : t('daily')}</strong><small>{t('dailyDescription')}</small></span><Icon name="arrow" size={18} /></button>
        <div className="home-sub-actions"><button className="ghost-action" onClick={onHowTo}><Icon name="help" />{t('howToPlay')}</button><button className="ghost-action" onClick={onLeaderboard}><Icon name="trophy" />{t('leaderboard')}</button><button className="ghost-action" onClick={onSettings}><Icon name="settings" />{t('settings')}</button></div>
      </div>
      <p className="home-footnote">{t('desktopHint')}</p>
    </main>
  );
}

function GameScreen({ t, game, playerName, bestScore, onHome, onRestart, onPause, onHowTo, onSettings, onOpenLeaderboard, soundOn, onToggleSound, leaderboardStatus, onRetryLeaderboard }) {
  const DRAG_TOUCH_LIFT = 46; // px the ghost floats above a finger so the shape stays visible
  const [selectedPieceId, setSelectedPieceId] = useState(null);
  const [dragState, setDragState] = useState(null); // { pieceId, pointerType } once past the move threshold
  const [dragPosition, setDragPosition] = useState(null); // effective ghost point { x, y }
  const [previewOrigin, setPreviewOrigin] = useState(null);
  const [tracking, setTracking] = useState(false);
  const [flashCells, setFlashCells] = useState(new Set());
  const [invalid, setInvalid] = useState(false);
  const [notice, setNotice] = useState('');
  const boardRef = useRef(null);
  const noticeTimer = useRef(null);
  const suppressClickRef = useRef(false);
  const dragRef = useRef(null); // { pointerId, piece, pointerType, dragging, start }
  const selectedPiece = game.tray.find((piece) => piece.id === selectedPieceId) || null;
  const draggingPiece = dragState ? game.tray.find((piece) => piece.id === dragState.pieceId) || null : null;
  const activePiece = draggingPiece || selectedPiece;
  const shownBest = Math.max(bestScore, game.score);

  useEffect(() => {
    if (selectedPieceId && !game.tray.some((piece) => piece.id === selectedPieceId)) setSelectedPieceId(null);
  }, [game.tray, selectedPieceId]);

  const announce = (message) => {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 1800);
  };

  // Touch lifts the effective point above the finger so the ghost and the landing
  // cell agree; mouse stays under the cursor.
  const effectivePoint = (event, pointerType) => (
    pointerType === 'touch'
      ? { x: event.clientX, y: event.clientY - DRAG_TOUCH_LIFT }
      : { x: event.clientX, y: event.clientY }
  );

  // Nearest board cell for a drag point: clamps to the edge while within one cell
  // of the board, returns null once further out so a drop there falls to the tray.
  const dragCell = (point) => {
    const board = boardRef.current;
    const rect = board?.getBoundingClientRect();
    if (!rect) return null;
    const styles = window.getComputedStyle(board);
    const gap = Math.max(parseFloat(styles.columnGap) || 0, parseFloat(styles.rowGap) || 0);
    const padding = parseFloat(styles.paddingLeft) || 0;
    const cellPitch = (rect.width - padding * 2 + gap) / BOARD_SIZE;
    const tolerance = cellPitch;
    const near = point.x >= rect.left - tolerance && point.x <= rect.right + tolerance
      && point.y >= rect.top - tolerance && point.y <= rect.bottom + tolerance;
    if (!near) return null;
    return nearestCell(point, rect, { clamp: true, gap, padding });
  };

  const tryPlace = (row, col, pieceOverride = selectedPiece) => {
    const piece = pieceOverride;
    if (!piece) {
      announce(t('placeHint'));
      return;
    }
    const result = placeTurn(game, piece, row, col);
    if (!result) {
      setInvalid(true);
      announce(t('invalid'));
      window.setTimeout(() => setInvalid(false), 420);
      return;
    }
    setFlashCells(result.cleared);
    setSelectedPieceId(null);
    setPreviewOrigin(null);
    window.setTimeout(() => setFlashCells(new Set()), 480);
    onRestart(result.game, true);
    if (result.linesCleared) announce(`${t('clear')} ${result.linesCleared} · +${result.game.score - game.score}`);
    else announce(`${t('placed')} · +${result.game.score - game.score}`);
  };

  const cleanupDrag = () => {
    dragRef.current = null;
    setTracking(false);
    setDragState(null);
    setDragPosition(null);
    setPreviewOrigin(null);
  };

  const endDrag = (event) => {
    const info = dragRef.current;
    if (!info) return;
    if (info.dragging) {
      const origin = dragCell(effectivePoint(event, info.pointerType));
      if (origin) {
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 220);
        tryPlace(origin[0], origin[1], info.piece); // runs exactly once per legal drop
      } else {
        setSelectedPieceId(info.piece.id); // dropped away from the board: keep it selected
      }
    }
    cleanupDrag();
  };

  const cancelDrag = () => {
    const info = dragRef.current;
    if (info?.dragging) setSelectedPieceId(info.piece.id);
    cleanupDrag();
  };

  useEffect(() => {
    if (!tracking) return undefined;
    const handleMove = (event) => {
      const info = dragRef.current;
      if (!info || event.pointerId !== info.pointerId) return;
      if (!info.dragging) {
        if (!isDragGesture(info.start, { x: event.clientX, y: event.clientY })) return;
        info.dragging = true;
        setDragState({ pieceId: info.piece.id, pointerType: info.pointerType });
      }
      const point = effectivePoint(event, info.pointerType);
      setDragPosition(point);
      setPreviewOrigin(dragCell(point));
    };
    const handleUp = (event) => {
      const info = dragRef.current;
      if (!info || event.pointerId !== info.pointerId) return;
      endDrag(event);
    };
    const handleCancel = (event) => {
      const info = dragRef.current;
      if (info && event.pointerId !== info.pointerId) return;
      cancelDrag();
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
    };
  }, [tracking]);

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key !== 'Escape') return;
      if (dragRef.current) { cancelDrag(); return; }
      setSelectedPieceId(null);
      setPreviewOrigin(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const startDrag = (piece, event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    setSelectedPieceId(piece.id); // a pure tap selects once; no ghost until the threshold is crossed
    setPreviewOrigin(null);
    dragRef.current = {
      pointerId: event.pointerId,
      piece,
      pointerType: event.pointerType,
      dragging: false,
      start: { x: event.clientX, y: event.clientY },
    };
    setTracking(true);
  };

  const selectPiece = (piece) => {
    if (suppressClickRef.current) return;
    setSelectedPieceId(piece.id);
    setPreviewOrigin(null);
  };

  return (
    <main className="game-page page-wrap">
      <div className="game-header">
        <Logo onClick={onHome} />
        <span className="mode-tag">{game.mode === 'daily' ? t('daily') : t('classic')}</span>
        <span className="player-name" title={playerName}>{playerName}</span>
        <div className="header-actions">
          <button className="outline-action hide-mobile" onClick={onHowTo}><Icon name="help" />{t('howToPlay')}</button>
          <button className="outline-action hide-mobile" onClick={onOpenLeaderboard}><Icon name="trophy" />{t('leaderboard')}</button>
          <button className="outline-icon" onClick={onToggleSound} aria-label={t('sound')} aria-pressed={soundOn}><Icon name={soundOn ? 'volume' : 'volumeOff'} /></button>
          <button className="outline-action hide-mobile" onClick={onSettings}><Icon name="settings" />{t('settings')}</button>
          <button className="outline-icon show-mobile" onClick={onSettings} aria-label={t('settings')}><Icon name="settings" /></button>
        </div>
      </div>
      <div className="game-layout">
        <section className="play-column">
          <div className="mobile-scorebar"><div><span>{t('score')}</span><strong>{game.score.toLocaleString()}</strong></div><div><span>{t('best')}</span><strong>{shownBest.toLocaleString()}</strong></div>{game.combo > 1 && <b>連擊 {game.combo}</b>}</div>
          <Board game={game} selectedPiece={activePiece} previewOrigin={previewOrigin} onHover={(row, col) => { if (!dragState) setPreviewOrigin([row, col]); }} onPlace={(row, col) => { if (!suppressClickRef.current) tryPlace(row, col); }} flashCells={flashCells} invalid={invalid} boardRef={boardRef} isDragging={Boolean(dragState)} />
          <div className="turn-hint"><span className="turn-dot" />{game.over ? t('gameOver') : (dragState ? t('dragHint') : t('placeHint'))}</div>
          <PieceTray tray={game.tray} selectedPieceId={selectedPieceId} draggingPieceId={dragState?.pieceId} onSelect={selectPiece} onDragStart={startDrag} />
        </section>
        <aside className="score-rail">
          <div className="score-block"><span>{t('score')}</span><strong>{game.score.toLocaleString()}</strong><span>{t('best')}</span><b>{shownBest.toLocaleString()}</b>{game.combo > 1 && <em>連擊 {game.combo}</em>}</div>
          <div className="rail-rule" />
          <div className="daily-card"><Icon name="calendar" size={26} /><div><h2>{game.mode === 'daily' ? t('dailyToday') : t('daily')}</h2><p>{t('dailyDescription')}</p></div></div>
          <div className="rail-rule" />
          <button className="turn-button" onClick={() => selectedPiece ? announce(t('placeHint')) : setSelectedPieceId(game.tray[0]?.id || null)}>{t('yourTurn')} <Icon name="arrow" size={19} /></button>
          <button className="rail-home" onClick={onHome}><Icon name="home" size={18} />{t('home')}</button>
        </aside>
      </div>
      {dragState && dragPosition && draggingPiece && <div className={`drag-ghost ghost-${dragState.pointerType} ${previewOrigin !== null ? 'ghost-over-board' : ''}`} style={{ left: dragPosition.x, top: dragPosition.y }} aria-hidden="true"><PieceShape piece={draggingPiece} /></div>}
      <div className={`toast ${notice ? 'visible' : ''}`} role="status">{notice}</div>
      {game.over && <Modal title={t('gameOver')} onClose={onHome}><div className="gameover-content"><p className="modal-kicker">{playerName}</p><strong className="gameover-score">{game.score.toLocaleString()}</strong>{game.mode === 'classic' && <div className={`leaderboard-submit status-${leaderboardStatus.status}`}><span>{leaderboardStatus.status === 'submitting' ? t('submitting') : leaderboardStatus.status === 'submitted' ? t('submitted') : leaderboardStatus.status === 'error' ? t('submitFailed') : t('leaderboard')}</span>{leaderboardStatus.status === 'error' && <button className="ghost-action" onClick={onRetryLeaderboard}><Icon name="refresh" />{t('submitRetry')}</button>}{leaderboardStatus.status === 'offline' && <small>{t('leaderboardOffline')}</small>}</div>}<div className="modal-buttons"><button className="primary-action" onClick={() => onRestart(createGame(game.mode), false)}><Icon name="refresh" />{t('playAgain')}</button><button className="secondary-action" onClick={onHome}><Icon name="home" />{t('home')}</button></div></div></Modal>}
      {!game.over && <button className="pause-fab" onClick={onPause} aria-label={t('pause')}><Icon name="pause" /></button>}
    </main>
  );
}

function App() {
  const saved = useMemo(loadSavedState, []);
  const restoredGame = saved.game ? {
    ...saved.game,
    gameId: saved.game.gameId || `legacy-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    leaderboardSubmitted: saved.game.leaderboardSubmitted === true,
  } : null;
  const [language, setLanguage] = useState(saved.language || 'zh-Hant');
  const [playerName, setPlayerName] = useState(normalizePlayerName(saved.playerName || ''));
  const [soundOn, setSoundOn] = useState(saved.soundOn !== false);
  const [hapticsOn, setHapticsOn] = useState(saved.hapticsOn !== false);
  const [bestScore, setBestScore] = useState(saved.bestScore || 0);
  const [streak, setStreak] = useState(saved.streak || 0);
  const [dailyDone, setDailyDone] = useState(saved.dailyDone === todayKey());
  const [screen, setScreen] = useState(playerName ? (restoredGame ? 'game' : 'home') : 'name');
  const [game, setGame] = useState(restoredGame);
  const [modal, setModal] = useState(null);
  const [paused, setPaused] = useState(false);
  const [leaderboardStatus, setLeaderboardStatus] = useState({ status: isLeaderboardConfigured ? 'idle' : 'offline', gameId: null });
  const leaderboardAttemptRef = useRef(null);
  const t = (key) => COPY[language][key] || COPY.en[key] || key;

  useEffect(() => {
    saveSetting('language', language);
    document.documentElement.lang = language === 'zh-Hant' ? 'zh-Hant' : 'en';
  }, [language]);
  useEffect(() => saveSetting('playerName', playerName), [playerName]);
  useEffect(() => saveSetting('soundOn', soundOn), [soundOn]);
  useEffect(() => saveSetting('hapticsOn', hapticsOn), [hapticsOn]);
  useEffect(() => saveSetting('bestScore', bestScore), [bestScore]);
  useEffect(() => saveSetting('streak', streak), [streak]);
  useEffect(() => saveSetting('dailyDone', dailyDone ? todayKey() : ''), [dailyDone]);
  useEffect(() => {
    if (game && screen === 'game') saveSetting('game', game);
  }, [game, screen]);

  const submitGameScore = async (finishedGame) => {
    if (!isLeaderboardConfigured) {
      setLeaderboardStatus({ status: 'offline', gameId: finishedGame.gameId });
      return;
    }
    setLeaderboardStatus({ status: 'submitting', gameId: finishedGame.gameId });
    try {
      await submitLeaderboardScore({ playerName, score: finishedGame.score, gameId: finishedGame.gameId });
      setLeaderboardStatus({ status: 'submitted', gameId: finishedGame.gameId });
      setGame((current) => current?.gameId === finishedGame.gameId ? { ...current, leaderboardSubmitted: true } : current);
    } catch {
      setLeaderboardStatus({ status: 'error', gameId: finishedGame.gameId });
    }
  };

  useEffect(() => {
    if (!game || !game.over || game.mode !== 'classic' || game.score <= 0 || game.leaderboardSubmitted) return;
    if (leaderboardAttemptRef.current === game.gameId) return;
    leaderboardAttemptRef.current = game.gameId;
    void submitGameScore(game);
  }, [game, playerName]);

  const startGame = (mode, restore = false) => {
    if (!playerName) {
      setScreen('name');
      return;
    }
    const next = restore && game?.mode === mode ? game : createGame(mode);
    setGame(next);
    setScreen('game');
    setPaused(false);
    setLeaderboardStatus({ status: isLeaderboardConfigured ? 'idle' : 'offline', gameId: next.gameId });
  };

  const updateGame = (nextGame, keepSaved = false) => {
    if (nextGame.gameId !== game?.gameId) {
      leaderboardAttemptRef.current = null;
      setLeaderboardStatus({ status: isLeaderboardConfigured ? 'idle' : 'offline', gameId: nextGame.gameId });
    }
    setGame(nextGame);
    if (!keepSaved) setScreen('game');
    if (nextGame.score > bestScore) setBestScore(nextGame.score);
    if (nextGame.mode === 'daily' && nextGame.over && !dailyDone) {
      setDailyDone(true);
      setStreak((value) => value + 1);
    }
  };

  const completeName = (nextName) => {
    setPlayerName(nextName);
    saveSetting('playerName', nextName);
    setScreen('home');
  };

  const saveName = (nextName) => {
    setPlayerName(nextName);
    saveSetting('playerName', nextName);
  };

  const retryLeaderboard = () => {
    if (!game) return;
    leaderboardAttemptRef.current = null;
    void submitGameScore(game);
  };

  const home = () => { setScreen('home'); setPaused(false); setModal(null); };

  return (
    <div className="app-shell">
      {screen === 'name' && <NameGate t={t} initialName={playerName} onSubmit={completeName} />}
      {screen === 'home' && <HomeScreen t={t} bestScore={bestScore} streak={streak} hasSavedGame={Boolean(game && !game.over)} dailyDone={dailyDone} onStart={(restore) => startGame('classic', restore)} onDaily={() => startGame('daily')} onHowTo={() => setModal('how')} onSettings={() => setModal('settings')} onLeaderboard={() => setModal('leaderboard')} />}
      {screen === 'game' && game && <GameScreen t={t} game={game} playerName={playerName} bestScore={bestScore} onHome={home} onRestart={updateGame} onPause={() => setPaused(true)} onHowTo={() => setModal('how')} onSettings={() => setModal('settings')} onOpenLeaderboard={() => setModal('leaderboard')} soundOn={soundOn} onToggleSound={() => setSoundOn((value) => !value)} leaderboardStatus={leaderboardStatus} onRetryLeaderboard={retryLeaderboard} />}
      {paused && game && <Modal title={t('pause')} onClose={() => setPaused(false)}><div className="modal-buttons"><button className="primary-action" onClick={() => setPaused(false)}><Icon name="play" />{t('resume')}</button><button className="secondary-action" onClick={() => { if (window.confirm(t('confirmRestart'))) { startGame(game.mode); } }}><Icon name="refresh" />{t('restart')}</button><button className="ghost-action" onClick={home}><Icon name="home" />{t('home')}</button></div></Modal>}
      {modal === 'how' && <Modal title={t('howTitle')} onClose={() => setModal(null)} wide><ol className="how-list">{[t('how1'), t('how2'), t('how3'), t('how4'), t('how5')].map((item, index) => <li key={item}><span>{index + 1}</span><p>{item}</p></li>)}</ol><button className="primary-action modal-close" onClick={() => setModal(null)}>{t('done')}</button></Modal>}
      {modal === 'leaderboard' && <LeaderboardModal t={t} language={language} onClose={() => setModal(null)} />}
      {modal === 'settings' && <SettingsModal t={t} language={language} playerName={playerName} soundOn={soundOn} hapticsOn={hapticsOn} onToggleSound={() => setSoundOn((value) => !value)} onToggleHaptics={() => setHapticsOn((value) => !value)} onToggleLanguage={() => setLanguage((value) => value === 'zh-Hant' ? 'en' : 'zh-Hant')} onSaveName={saveName} onClose={() => setModal(null)} />}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
