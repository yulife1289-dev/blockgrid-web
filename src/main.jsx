import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BOARD_SIZE, COLORS, canPlace, cellsFor, createGame, placeTurn, todayKey } from './gameLogic.js';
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
    placeHint: '選取下方方塊，再點選棋盤放置。方塊不可旋轉。',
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
    placeHint: 'Select a piece, then click the board to place it. Pieces cannot rotate.',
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

function Board({ game, selectedPiece, previewOrigin, onHover, onPlace, flashCells, invalid }) {
  const previewCells = useMemo(() => {
    if (!selectedPiece || !previewOrigin || !canPlace(game.board, selectedPiece, previewOrigin[0], previewOrigin[1])) return new Set();
    return new Set(cellsFor(selectedPiece, previewOrigin[0], previewOrigin[1]).map(([row, col]) => `${row}-${col}`));
  }, [game.board, previewOrigin, selectedPiece]);
  return (
    <div className={`board-shell ${invalid ? 'board-shake' : ''}`}>
      <div className="board" role="grid" aria-label="遊戲棋盤">
        {game.board.map((value, index) => {
          const row = Math.floor(index / BOARD_SIZE);
          const col = index % BOARD_SIZE;
          const key = `${row}-${col}`;
          const preview = previewCells.has(key);
          const isFlash = flashCells.has(key);
          return (
            <button
              className={`board-cell ${value >= 0 ? `filled ${COLORS[value]}` : ''} ${preview ? `preview ${selectedPiece.color}` : ''} ${isFlash ? 'clear-flash' : ''}`}
              key={key}
              role="gridcell"
              aria-label={`${row + 1} 列 ${col + 1} 行${value >= 0 ? '，已填滿' : '，空白'}`}
              onMouseEnter={() => onHover(row, col)}
              onFocus={() => onHover(row, col)}
              onClick={() => onPlace(row, col)}
            />
          );
        })}
      </div>
    </div>
  );
}

function PieceTray({ tray, selectedPieceId, onSelect }) {
  return (
    <div className="tray" aria-label="可用方塊">
      {tray.map((piece) => {
        const selected = selectedPieceId === piece.id;
        return (
          <button key={piece.id} className={`tray-piece ${selected ? 'selected' : ''}`} onClick={() => onSelect(piece)} aria-pressed={selected} aria-label={`選取 ${piece.shape.id} 方塊`}>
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

function HomeScreen({ t, bestScore, streak, hasSavedGame, dailyDone, onStart, onDaily, onHowTo, onSettings }) {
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
        <div className="home-sub-actions"><button className="ghost-action" onClick={onHowTo}><Icon name="help" />{t('howToPlay')}</button><button className="ghost-action" onClick={onSettings}><Icon name="settings" />{t('settings')}</button></div>
      </div>
      <p className="home-footnote">{t('desktopHint')}</p>
    </main>
  );
}

function GameScreen({ t, game, bestScore, onHome, onRestart, onPause, onHowTo, onSettings, soundOn, onToggleSound }) {
  const [selectedPieceId, setSelectedPieceId] = useState(null);
  const [previewOrigin, setPreviewOrigin] = useState(null);
  const [flashCells, setFlashCells] = useState(new Set());
  const [invalid, setInvalid] = useState(false);
  const [notice, setNotice] = useState('');
  const noticeTimer = useRef(null);
  const selectedPiece = game.tray.find((piece) => piece.id === selectedPieceId) || null;
  const shownBest = Math.max(bestScore, game.score);

  useEffect(() => {
    if (selectedPieceId && !game.tray.some((piece) => piece.id === selectedPieceId)) setSelectedPieceId(null);
  }, [game.tray, selectedPieceId]);

  const announce = (message) => {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 1800);
  };

  const tryPlace = (row, col) => {
    if (!selectedPiece) {
      announce(t('placeHint'));
      return;
    }
    const result = placeTurn(game, selectedPiece, row, col);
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

  return (
    <main className="game-page page-wrap">
      <div className="game-header">
        <Logo onClick={onHome} />
        <span className="mode-tag">{game.mode === 'daily' ? t('daily') : t('classic')}</span>
        <div className="header-actions">
          <button className="outline-action hide-mobile" onClick={onHowTo}><Icon name="help" />{t('howToPlay')}</button>
          <button className="outline-icon" onClick={onToggleSound} aria-label={t('sound')} aria-pressed={soundOn}><Icon name={soundOn ? 'volume' : 'volumeOff'} /></button>
          <button className="outline-action hide-mobile" onClick={onSettings}><Icon name="settings" />{t('settings')}</button>
          <button className="outline-icon show-mobile" onClick={onSettings} aria-label={t('settings')}><Icon name="settings" /></button>
        </div>
      </div>
      <div className="game-layout">
        <section className="play-column">
          <div className="mobile-scorebar"><div><span>{t('score')}</span><strong>{game.score.toLocaleString()}</strong></div><div><span>{t('best')}</span><strong>{shownBest.toLocaleString()}</strong></div>{game.combo > 1 && <b>連擊 {game.combo}</b>}</div>
          <Board game={game} selectedPiece={selectedPiece} previewOrigin={previewOrigin} onHover={(row, col) => setPreviewOrigin([row, col])} onPlace={tryPlace} flashCells={flashCells} invalid={invalid} />
          <div className="turn-hint"><span className="turn-dot" />{game.over ? t('gameOver') : t('placeHint')}</div>
          <PieceTray tray={game.tray} selectedPieceId={selectedPieceId} onSelect={(piece) => { setSelectedPieceId(piece.id); setPreviewOrigin(null); }} />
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
      <div className={`toast ${notice ? 'visible' : ''}`} role="status">{notice}</div>
      {game.over && <Modal title={t('gameOver')} onClose={onHome}><div className="gameover-content"><p className="modal-kicker">{game.score >= bestScore && game.score > 0 ? t('newBest') : t('score')}</p><strong className="gameover-score">{game.score.toLocaleString()}</strong><div className="modal-buttons"><button className="primary-action" onClick={() => onRestart(createGame(game.mode), false)}><Icon name="refresh" />{t('playAgain')}</button><button className="secondary-action" onClick={onHome}><Icon name="home" />{t('home')}</button></div></div></Modal>}
      {!game.over && <button className="pause-fab" onClick={onPause} aria-label={t('pause')}><Icon name="pause" /></button>}
    </main>
  );
}

function App() {
  const saved = useMemo(loadSavedState, []);
  const [language, setLanguage] = useState(saved.language || 'zh-Hant');
  const [soundOn, setSoundOn] = useState(saved.soundOn !== false);
  const [hapticsOn, setHapticsOn] = useState(saved.hapticsOn !== false);
  const [bestScore, setBestScore] = useState(saved.bestScore || 0);
  const [streak, setStreak] = useState(saved.streak || 0);
  const [dailyDone, setDailyDone] = useState(saved.dailyDone === todayKey());
  const [screen, setScreen] = useState(saved.game ? 'game' : 'home');
  const [game, setGame] = useState(saved.game || null);
  const [modal, setModal] = useState(null);
  const [paused, setPaused] = useState(false);
  const t = (key) => COPY[language][key] || COPY.en[key] || key;

  useEffect(() => {
    saveSetting('language', language);
    document.documentElement.lang = language === 'zh-Hant' ? 'zh-Hant' : 'en';
  }, [language]);
  useEffect(() => saveSetting('soundOn', soundOn), [soundOn]);
  useEffect(() => saveSetting('hapticsOn', hapticsOn), [hapticsOn]);
  useEffect(() => saveSetting('bestScore', bestScore), [bestScore]);
  useEffect(() => saveSetting('streak', streak), [streak]);
  useEffect(() => saveSetting('dailyDone', dailyDone ? todayKey() : ''), [dailyDone]);
  useEffect(() => {
    if (game && screen === 'game') saveSetting('game', game);
  }, [game, screen]);

  const startGame = (mode, restore = false) => {
    const next = restore && game?.mode === mode ? game : createGame(mode);
    setGame(next);
    setScreen('game');
    setPaused(false);
  };

  const updateGame = (nextGame, keepSaved = false) => {
    setGame(nextGame);
    if (!keepSaved) setScreen('game');
    if (nextGame.score > bestScore) setBestScore(nextGame.score);
    if (nextGame.mode === 'daily' && nextGame.over && !dailyDone) {
      setDailyDone(true);
      setStreak((value) => value + 1);
    }
  };

  const home = () => { setScreen('home'); setPaused(false); setModal(null); };

  return (
    <div className="app-shell">
      {screen === 'home' ? <HomeScreen t={t} bestScore={bestScore} streak={streak} hasSavedGame={Boolean(game && !game.over)} dailyDone={dailyDone} onStart={(restore) => startGame('classic', restore)} onDaily={() => startGame('daily')} onHowTo={() => setModal('how')} onSettings={() => setModal('settings')} /> : <GameScreen t={t} game={game} bestScore={bestScore} onHome={home} onRestart={updateGame} onPause={() => setPaused(true)} onHowTo={() => setModal('how')} onSettings={() => setModal('settings')} soundOn={soundOn} onToggleSound={() => setSoundOn((value) => !value)} />}
      {paused && <Modal title={t('pause')} onClose={() => setPaused(false)}><div className="modal-buttons"><button className="primary-action" onClick={() => setPaused(false)}><Icon name="play" />{t('resume')}</button><button className="secondary-action" onClick={() => { if (window.confirm(t('confirmRestart'))) { startGame(game.mode); } }}><Icon name="refresh" />{t('restart')}</button><button className="ghost-action" onClick={home}><Icon name="home" />{t('home')}</button></div></Modal>}
      {modal === 'how' && <Modal title={t('howTitle')} onClose={() => setModal(null)} wide><ol className="how-list">{[t('how1'), t('how2'), t('how3'), t('how4'), t('how5')].map((item, index) => <li key={item}><span>{index + 1}</span><p>{item}</p></li>)}</ol><button className="primary-action modal-close" onClick={() => setModal(null)}>{t('done')}</button></Modal>}
      {modal === 'settings' && <Modal title={t('settings')} onClose={() => setModal(null)}><div className="settings-list"><button onClick={() => setSoundOn((value) => !value)}><span><Icon name={soundOn ? 'volume' : 'volumeOff'} />{t('sound')}</span><b>{soundOn ? t('on') : t('off')}</b></button><button onClick={() => setHapticsOn((value) => !value)}><span><Icon name="play" />{t('haptics')}</span><b>{hapticsOn ? t('on') : t('off')}</b></button><button onClick={() => { const next = language === 'zh-Hant' ? 'en' : 'zh-Hant'; setLanguage(next); }}><span><Icon name="globe" />{t('language')}</span><b>{language === 'zh-Hant' ? '繁中' : 'EN'}</b></button></div><button className="primary-action modal-close" onClick={() => setModal(null)}>{t('done')}</button></Modal>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
