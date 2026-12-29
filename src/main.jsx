import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BOARD_SIZE, createGame, isDragGesture, nearestCell, placeTurn, solveRack, todayKey } from './gameLogic.js';
import { isLeaderboardConfigured, isValidPlayerName, MAX_PLAYER_NAME_LENGTH, normalizePlayerName } from './leaderboard.js';
import { activeGame, loadProgress, recordCredit, saveGame, setActive } from './retentionState.js';
import { newOptions, retryOptions } from './rollout.js';
import { flushEvents, trackEvent } from './telemetry.js';
import { flushScores, queueScore } from './scoreQueue.js';
import { ClearEffectOverlay, useClearEffects } from './ClearEffects.jsx';
// a11y announcement text comes from the pure core (the '全消！/All clear!' wording
// authored for screen readers), not the renderer's visual label.
import { feedbackText } from './clearEffectsCore.js';
import { AllClearDemo, EffectsPreview } from './EffectsPreview.jsx';
import { FallingPreview } from './FallingPreview.jsx';
import {
  Board, PlacementSurface, ClassicEndModal, DailyEndModal, Icon, LeaderboardModal, Modal, PieceShape, PieceTray, ReplayPractice, dailyRefreshText,
} from './RetentionViews.jsx';
import './styles.css';
import { premium, features } from './premium.js';
import { beginStats, recordTurn } from './sessionStats.js';
import { insight, flushInsights, trackTurn } from './insights.js';
import { PremiumResults } from './PremiumResults.jsx';
import { AnimatedScore, ComboBadge } from './PremiumFeedback.jsx';
import { Contact, useTurnFeedback } from './TurnFeedback.jsx';
import { Coach, useCoach } from './Coach.jsx';
import './premium.css';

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
    falling: '落下方塊',
    fallingDesc: '方塊自動落下，用 A 旋轉、填滿整行即可消除。',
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
    how1: '新局有 27 種固定形狀。在 8×8 棋盤上放完手中的三塊，就會發下一組。',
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
    leaderboardVersion: '規則版本',
    v1Label: '原始規則',
    v2Label: '新規則',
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
    // retention views
    practice: '重試最後三塊',
    practiceUsedNote: '已使用練習',
    practiceTitle: '重玩這手牌',
    practiceIntro: '用相同的方塊再試一次，不計分、不上傳排行榜。',
    hint: '顯示提示',
    practiceSuccess: '成功放入！這手牌是能解的。',
    practiceFail: '剩餘方塊已無處可放。',
    correctMove: '正確解法',
    dailyComplete: '每日挑戰完成',
    goalReachedMsg: '已達成今日目標！',
    dailyGoalLabel: '目標',
    dailyProgress: '進度',
    keepPlaying: '繼續挑戰',
    finish: '完成',
    retryDaily: '重試挑戰',
    legacyDaily: '先前的每日挑戰',
    previousDays: '先前的挑戰',
    resumeDay: '繼續',
    metricsNotice: '我們只收集匿名的遊玩統計（不含名稱或棋盤內容），用來改善遊戲。',
    gotIt: '知道了',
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
    falling: 'Falling Blocks',
    fallingDesc: 'Pieces fall on their own — rotate with A and fill a row to clear it.',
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
    how1: 'A new game has 27 fixed shapes. Place all three pieces in your hand on the 8×8 board to be dealt the next set.',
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
    leaderboardVersion: 'Rule set',
    v1Label: 'Original',
    v2Label: 'New rules',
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
    // retention views
    practice: 'Retry the last three pieces',
    practiceUsedNote: 'Practice used',
    practiceTitle: 'Replay this rack',
    practiceIntro: 'Try the same pieces again. Not scored, never submitted.',
    hint: 'Show hint',
    practiceSuccess: 'Placed it! This rack was solvable.',
    practiceFail: 'The remaining pieces no longer fit.',
    correctMove: 'Correct move',
    dailyComplete: 'Daily complete',
    goalReachedMsg: "Today's goal reached!",
    dailyGoalLabel: 'Goal',
    dailyProgress: 'Progress',
    keepPlaying: 'Keep playing',
    finish: 'Finish',
    retryDaily: 'Retry challenge',
    legacyDaily: 'Earlier daily challenge',
    previousDays: 'Earlier challenges',
    resumeDay: 'Resume',
    metricsNotice: 'We collect only anonymous play stats (no names or board contents) to improve the game.',
    gotIt: 'Got it',
  },
};

const SETTINGS_KEY = 'blockgrid-settings';

function loadSavedState() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveSetting(key, value) {
  const current = loadSavedState();
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...current, [key]: value }));
  } catch { /* storage full/disabled — session stays playable */ }
}

// Which best-score bucket a game counts toward (mirrors retentionState).
function bucketOf(game) {
  return game.mode === 'daily' ? 'daily' : game.ruleVersion === 'v2' ? 'v2' : 'v1';
}

// Build an official game with the current experiment arm/stage, seed and rule.
// createGame consumes the option bag directly; classic carries a null seedKey,
// so each new classic run is fresh.
function buildGame(mode, challengeDate) {
  return createGame(mode, newOptions(mode, challengeDate));
}

function Logo({ onClick }) {
  return (
    <button className="brand" onClick={onClick} aria-label="回到 BlockGrid 首頁">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
      <span className="brand-name"><strong>Block</strong>Grid</span>
    </button>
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

// Daily hub: resume/retry today plus any earlier unfinished days (kept in their
// own slots so a new day never clears them). Legacy date-less dailies show too.
function DailyModal({ t, language, progress, onPlay, onResume, onRetry, onClose }) {
  const today = todayKey();
  const slots = progress.slots.daily || {};
  const todayGame = slots[today];
  const todayUnfinished = todayGame && !todayGame.over;
  const todayDone = progress.completedDates.includes(today);

  const dayLabel = (key) => {
    if (key === 'legacy') return t('legacyDaily');
    return new Intl.DateTimeFormat(language === 'zh-Hant' ? 'zh-TW' : 'en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(key+'T12:00:00Z'));
  };

  const earlier = Object.entries(slots)
    .filter(([key]) => key !== today)
    .sort((a, b) => (a[0] < b[0] ? 1 : -1)); // most recent first; 'legacy' sinks last

  return (
    <Modal title={t('daily')} onClose={onClose} wide>
      <div className="daily-hub">
        <p className="leaderboard-description"><Icon name="calendar" size={19} />{t('dailyDescription')}</p>
        <button className="daily-action" onClick={() => (todayUnfinished ? onResume(todayGame) : onPlay(today))}>
          <Icon name="calendar" />
          <span>
            <strong>{todayDone ? t('dailyDone') : t('dailyToday')}</strong>
            <small>{dailyRefreshText(language)}</small>
          </span>
          <Icon name={todayUnfinished ? 'play' : 'arrow'} size={18} />
        </button>
        {earlier.length > 0 && (
          <div className="daily-earlier">
            <span className="daily-earlier-label">{t('previousDays')}</span>
            {earlier.map(([key, g]) => {
              const finished = g.over;
              const canRetry = finished && key !== 'legacy'; // legacy has no seed to replay
              return (
                <button
                  key={key}
                  className="daily-row"
                  onClick={() => (finished ? (canRetry ? onRetry(key) : onClose()) : onResume(g))}
                  disabled={finished && !canRetry}
                >
                  <span className="daily-row-name">{dayLabel(key)}</span>
                  <b>{g.score.toLocaleString()}</b>
                  <span className="daily-row-cta">{finished ? (canRetry ? t('retryDaily') : t('dailyDone')) : t('resumeDay')}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

function HomeScreen({ t, bestScore, streak, progress, dailyDone, onContinue, onNewClassic, onDaily, onHowTo, onSettings, onLeaderboard, onFalling }) {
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
        {progress.slots.classic && !progress.slots.classic.over ? <>
          <button className="primary-action" onClick={() => onContinue(progress.slots.classic)}><Icon name="play" />{t('classic')} · {t('continue')} · {progress.slots.classic.score.toLocaleString()}</button>
          <button className="secondary-action" onClick={onNewClassic}><Icon name="refresh" />{t('newGame')}</button>
        </> : <button className="primary-action" onClick={onNewClassic}><Icon name="play" />{t('play')}</button>}
        {Object.entries(progress.slots.daily).filter(([,g]) => !g.over).sort(([a],[b]) => b.localeCompare(a)).map(([key,g]) =>
          <button key={key} className="secondary-action" onClick={() => onContinue(g)}><Icon name="play" />{t('daily')} · {t('continue')} · {g.score.toLocaleString()} <small>{key === 'legacy' ? t('legacyDaily') : key}</small></button>)}
        <button className="daily-action" onClick={onDaily}><Icon name="calendar" /><span><strong>{dailyDone ? t('dailyDone') : t('daily')}</strong><small>{t('dailyDescription')}</small></span><Icon name="arrow" size={18} /></button>
        {/* Relative same-path navigation preserves /blockgrid-web/ and hands off to the isolated ?preview=falling mode. */}
        <button className="daily-action" onClick={onFalling}><Icon name="play" /><span><strong>{t('falling')}</strong><small>{t('fallingDesc')}</small></span><Icon name="arrow" size={18} /></button>
        <div className="home-sub-actions"><button className="ghost-action" onClick={onHowTo}><Icon name="help" />{t('howToPlay')}</button><button className="ghost-action" onClick={onLeaderboard}><Icon name="trophy" />{t('leaderboard')}</button><button className="ghost-action" onClick={onSettings}><Icon name="settings" />{t('settings')}</button></div>
      </div>
      <p className="home-footnote">{t('desktopHint')}</p>
    </main>
  );
}

function GameScreen({
  t, language, game, playerName, bestScore, onHome, onFalling, onUpdate, onRestartGame, onPause, onHowTo, onSettings,
  onOpenLeaderboard, soundOn, hapticsOn, obscured, onToggleSound, leaderboardStatus, onRetryLeaderboard,
  onPractice, autoSubmit, onGuestSubmit, onContinueDaily, onFinishDaily, dailyContinued,
}) {
  const DRAG_TOUCH_LIFT = 46; // px the ghost floats above a finger so the shape stays visible
  const [selectedPieceId, setSelectedPieceId] = useState(null);
  const [dragState, setDragState] = useState(null); // { pieceId, pointerType } once past the move threshold
  const [dragPosition, setDragPosition] = useState(null); // effective ghost point { x, y }
  const [previewOrigin, setPreviewOrigin] = useState(null);
  const [tracking, setTracking] = useState(false);
  const [flashCells, setFlashCells] = useState(new Set());
  const [invalid, setInvalid] = useState(false);
  const [notice, setNotice] = useState({ text: '', seq: 0 }); // seq keys the live-region child
  const [endMove, setEndMove] = useState(null);
  const { effect, play, cancel, signal } = useClearEffects({ soundOn, hapticsOn });
  const savedHints = useMemo(() => features.guest ? loadSavedState().hints : null, []);
  const coach = useCoach(features.guest, savedHints, next => saveSetting('hints',next));
  const feedbackEnabled = features.feedback && (game.effectsEnabled || game.experiment?.stage !== 'effects');
  const rewards = useTurnFeedback({ signal, cancel, language, enabled:feedbackEnabled, blocked:obscured });
  const onInteraction = type => {
    if (obscured || game.over) return;
    if (type === 'selection_cancelled') return;
    if (type === 'invalid_tap') { rewards.handleInteraction('invalid_drop'); return; }
    if (type === 'first_pickup') {
      if (!feedbackEnabled) cancel();
      if (notice.text) announce('');
    }
    if (type === 'invalid_drop') announce(t('invalid'));
    rewards.handleInteraction(type);
    if (type === 'potential_clear') { coach.show('line'); return; }
    if (type === 'first_pickup') coach.show('pickup');
    insight(type, game);
  };
  const boardRef = useRef(null);
  const noticeTimer = useRef(null);
  const flashTimer = useRef(null);
  const invalidTimer = useRef(null);
  const suppressClickRef = useRef(false);
  const dragRef = useRef(null); // { pointerId, piece, pointerType, dragging, start }
  const selectedPiece = game.tray.find((piece) => piece.id === selectedPieceId) || null;
  const draggingPiece = dragState ? game.tray.find((piece) => piece.id === dragState.pieceId) || null : null;
  const activePiece = draggingPiece || selectedPiece;
  const shownBest = Math.max(bestScore, game.score);

  useEffect(() => {
    if (obscured) cancel();
  }, [obscured, cancel]);

  useEffect(() => () => {
    window.clearTimeout(noticeTimer.current);
    window.clearTimeout(flashTimer.current);
    window.clearTimeout(invalidTimer.current);
  }, []);

  useEffect(() => {
    if (selectedPieceId && !game.tray.some((piece) => piece.id === selectedPieceId)) setSelectedPieceId(null);
  }, [game.tray, selectedPieceId]);

  const announce = (message) => {
    // Bump seq so a repeated identical message still remounts the keyed child
    // and screen readers re-announce it.
    setNotice((prev) => ({ text: message, seq: prev.seq + 1 }));
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice((prev) => ({ ...prev, text: '' })), 1800);
  };

  // Daily runs fold goal progress into the one official announcement instead of
  // a second live region. Reads post-move state (lines / moves).
  const dailyTail = (g) => (g.mode === 'daily' && g.dailyGoal
    ? (language === 'zh-Hant'
      ? ` · 消線 ${Math.min(g.lines || 0, 5)}/5 · 剩餘 ${Math.max(0, 20 - (g.moves || 0))} 手`
      : ` · Lines ${Math.min(g.lines || 0, 5)}/5 · ${Math.max(0, 20 - (g.moves || 0))} moves left`)
    : '');

  const effectivePoint = (event, pointerType) => (
    pointerType === 'touch'
      ? { x: event.clientX, y: event.clientY - DRAG_TOUCH_LIFT }
      : { x: event.clientX, y: event.clientY }
  );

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
    if (obscured || game.over) return;
    const result = placeTurn(game, piece, row, col);
    if (!result) {
      setInvalid(true);
      announce(t('invalid'));
      window.clearTimeout(invalidTimer.current);
      invalidTimer.current = window.setTimeout(() => setInvalid(false), 420);
      return;
    }
    setSelectedPieceId(null);
    setPreviewOrigin(null);
    const nextGame = premium ? recordTurn(game,result.game,bestScore) : result.game;
    onUpdate(nextGame);
    if (premium) coach.finish(nextGame.combo);
    if (feedbackEnabled) {
      const ends = nextGame.over || (nextGame.mode === 'daily' && nextGame.goalReached && !dailyContinued);
      const points = nextGame.score - game.score;
      const record = !game.stats?.record && nextGame.stats.record;
      const text = rewards.placed(result,piece,row,col,points,record,ends);
      setEndMove(ends ? { feedback:result.feedback, points } : null);
      announce(ends ? '' : text + dailyTail(nextGame));
      return;
    }

    // Treatment moves that end the run are read by the result modal's own live
    // region; keep the toast silent so the move is never announced twice.
    const ends = game.effectsEnabled
      && (result.game.over || (result.game.mode === 'daily' && result.game.goalReached && !dailyContinued));
    if (game.effectsEnabled) {
      play(result.feedback);
      setEndMove(ends ? { feedback: result.feedback, points: result.game.score - game.score } : null);
    } else {
      window.clearTimeout(flashTimer.current);
      setFlashCells(result.cleared);
      flashTimer.current = window.setTimeout(() => setFlashCells(new Set()), 480);
    }
    if (ends) { announce(''); return; }

    // One accessible announcement per move: the clear summary for treatment, or
    // the plain placement line, plus the daily goal tail when relevant.
    const gained = result.game.score - game.score;
    const summary = game.effectsEnabled && result.feedback
      ? feedbackText(result.feedback, language)
      : result.linesCleared
        ? `${t('clear')} ${result.linesCleared} · +${gained}`
        : `${t('placed')} · +${gained}`;
    announce(summary + (game.effectsEnabled ? dailyTail(result.game) : ''));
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
    if (features.preview) return;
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
    if (game.effectsEnabled) cancel();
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
    if (game.effectsEnabled) cancel();
    setSelectedPieceId(piece.id);
    setPreviewOrigin(null);
  };

  const classicEnd = game.over && game.mode === 'classic';
  const dailyEnd = game.mode === 'daily' && (game.over || (game.goalReached && !dailyContinued));
  const clearSummary = endMove
    ? (endMove.feedback ? feedbackText(endMove.feedback, language) : `${t('placed')} · +${endMove.points}`) + dailyTail(game)
    : '';
  const eligible = useMemo(() => classicEnd && !!game.lastRack?.tray?.length && !!solveRack(game.lastRack), [classicEnd, game.lastRack]);
  useEffect(() => {
    if (eligible && game.replayEnabled && !game.practiceUsed && !obscured) insight('practice_offered',game);
  }, [eligible, game, obscured]);
  const comboLabel = language === 'en' ? `Combo ×${game.combo}` : `連擊 ×${game.combo}`;
  const comboLevel = game.combo >= 5 ? 5 : game.combo >= 3 ? 3 : 2;
  const turnHint = premium ? <div className="turn-hint">
            {notice.text && (!feedbackEnabled || notice.text === t('invalid') || notice.text === t('placeHint'))
              ? <span aria-hidden="true" className={notice.text === t('invalid') ? 'invalid-note' : ''}>{notice.text}</span>
              : rewards.turn ? <span key={rewards.turn.key} aria-hidden="true" className={'turn-reward'+(rewards.turn.prominent?' major':'')}>{rewards.turn.text}</span>
              : <Coach coach={coach} language={language} />}
          </div> : <div className="turn-hint"><span className="turn-dot" />{game.over ? t('gameOver') : (dragState ? t('dragHint') : t('placeHint'))}</div>;
  const comboBadge = feedbackEnabled
    ? <ComboBadge combo={game.combo} moves={game.moves} language={language} />
    : game.combo > 1 && <span key={game.moves} className={effect && !obscured && !dailyEnd && !classicEnd ? 'combo-badge clear-combo' : 'combo-badge'} data-level={comboLevel}>{comboLabel}</span>;

  return (
    <main className="game-page page-wrap">
      <div className="game-header">
        <Logo onClick={onHome} />
        {features.layout && (
          <button type="button" className="ghost-action" onClick={onFalling} style={{ paddingInline: 6, whiteSpace: 'nowrap' }}>
            {t('falling')}
          </button>
        )}
        <span className="mode-tag">{game.mode === 'daily' ? t('daily') : t('classic')}</span>
        <span className="player-name" title={playerName}>{playerName}</span>
        <div className="header-actions">
          <button className="outline-action hide-mobile" onClick={onHowTo}><Icon name="help" />{t('howToPlay')}</button>
          <button className="outline-action hide-mobile" onClick={onOpenLeaderboard}><Icon name="trophy" />{t('leaderboard')}</button>
          <button className="outline-icon" onClick={onToggleSound} aria-label={t('sound')} aria-pressed={soundOn}><Icon name={soundOn ? 'volume' : 'volumeOff'} /></button>
          <button className="outline-action hide-mobile" onClick={onSettings}><Icon name="settings" />{t('settings')}</button>
          <button className="outline-icon show-mobile" onClick={onSettings} aria-label={t('settings')}><Icon name="settings" /></button>
          {features.layout && !game.over && <button className="outline-icon" onClick={onPause} aria-label={t('pause')}><Icon name="pause" /></button>}
        </div>
      </div>
      <div className="game-layout">
        <section className={premium && game.tray.length === 3 ? 'play-column fresh-rack' : 'play-column'}>
          <div className="mobile-scorebar">
            <div><span>{t('score')}</span><strong data-long={game.score >= 100000 ? true : undefined}>{feedbackEnabled ? <AnimatedScore value={game.score} /> : game.score.toLocaleString()}</strong></div>
            <div><span>{t('best')}</span><strong data-long={shownBest >= 100000 ? true : undefined}>{shownBest.toLocaleString()}</strong>
              {premium && game.stats?.startBest > 0 && <progress className="best-progress" aria-label={t('best')} max={game.stats.startBest} value={Math.min(game.stats.startBest,game.score)} />}
            </div>
            {comboBadge}
          </div>
          {game.mode === 'daily' && game.dailyGoal && <div className="turn-hint daily-meter" role={game.effectsEnabled || feedbackEnabled ? undefined : 'status'}>{language === 'zh-Hant' ? `消線 ${Math.min(game.lines || 0,5)}/5 · 剩餘 ${Math.max(0,20-(game.moves || 0))} 手` : `Lines ${Math.min(game.lines || 0,5)}/5 · ${Math.max(0,20-(game.moves || 0))} moves left`}</div>}
          {features.preview ? <PlacementSurface game={game} language={language} blocked={obscured || classicEnd || dailyEnd}
            boardRef={boardRef} flashCells={flashCells} invalid={invalid} onCommit={tryPlace}
            onInteraction={onInteraction} landed={rewards.turn?.cells} overlay={<><Contact turn={rewards.turn}/>{effect && !dailyEnd && !classicEnd && !obscured && <ClearEffectOverlay premium={feedbackEnabled} effect={effect} language={language} />}</>}>
            {turnHint}
          </PlacementSurface> : <>
          <Board game={game} language={language} selectedPiece={activePiece} previewOrigin={previewOrigin} onHover={(row, col) => { if (!dragState) setPreviewOrigin([row, col]); }} onPlace={(row, col) => { if (!suppressClickRef.current) tryPlace(row, col); }} flashCells={flashCells} invalid={invalid} boardRef={boardRef} isDragging={Boolean(dragState)} landed={rewards.turn?.cells} overlay={<><Contact turn={rewards.turn}/>{effect && !dailyEnd && !classicEnd && !obscured && <ClearEffectOverlay premium={feedbackEnabled} effect={effect} language={language} />}</>} />
          {turnHint}
          <PieceTray language={language} tray={game.tray} selectedPieceId={selectedPieceId} draggingPieceId={dragState?.pieceId} onSelect={selectPiece} onDragStart={startDrag} />
          </>}
        </section>
        <aside className="score-rail">
          <div className="score-block"><span>{t('score')}</span><strong>{game.score.toLocaleString()}</strong><span>{t('best')}</span><b>{shownBest.toLocaleString()}</b>{comboBadge}</div>
          <div className="rail-rule" />
          <div className="daily-card"><Icon name="calendar" size={26} /><div><h2>{game.mode === 'daily' ? t('dailyToday') : t('daily')}</h2><p>{t('dailyDescription')}</p></div></div>
          <div className="rail-rule" />
          <button className="turn-button" onClick={() => features.preview ? boardRef.current?.closest(".play-column")?.querySelector(".tray-piece")?.click() : selectedPiece ? announce(t('placeHint')) : setSelectedPieceId(game.tray[0]?.id || null)}>{t('yourTurn')} <Icon name="arrow" size={19} /></button>
          <button className="rail-home" onClick={onHome}><Icon name="home" size={18} />{t('home')}</button>
        </aside>
      </div>
      {dragState && dragPosition && draggingPiece && <div className={`drag-ghost ghost-${dragState.pointerType} ${previewOrigin !== null ? 'ghost-over-board' : ''}`} style={{ left: dragPosition.x, top: dragPosition.y }} aria-hidden="true"><PieceShape piece={draggingPiece} /></div>}
      <div className={premium ? 'ux-sr-only' : `toast ${notice.text ? 'visible' : ''}`} role="status">{notice.text && <span key={notice.seq} data-seq={notice.seq}>{notice.text}</span>}</div>
      {premium && !obscured && (classicEnd || dailyEnd) &&
        <PremiumResults t={t} language={language} game={game} bestScore={bestScore}
          playerName={autoSubmit ? playerName : ''} leaderboardStatus={game.leaderboardSubmitted ? { status:'submitted' } : leaderboardStatus}
          onRetryLeaderboard={onRetryLeaderboard} onGuestSubmit={onGuestSubmit}
          onPlayAgain={onRestartGame} onHome={onHome} onPractice={onPractice}
          eligible={eligible} practiceUsed={!!game.practiceUsed} clearSummary={clearSummary}
          onContinue={() => { cancel(); setEndMove(null); onContinueDaily(); }} onFinish={onFinishDaily} />}
      {!premium && classicEnd && (
        <ClassicEndModal
          clearSummary={clearSummary}
          t={t}
          game={game}
          playerName={playerName}
          bestScore={bestScore}
          leaderboardStatus={leaderboardStatus}
          onRetryLeaderboard={onRetryLeaderboard}
          onPlayAgain={onRestartGame}
          onHome={onHome}
          onPractice={onPractice}
          eligible={eligible}
          arm={game.replayEnabled ? 'B' : 'A'}
          practiceUsed={Boolean(game.practiceUsed)}
        />
      )}
      {!premium && dailyEnd && (
        <DailyEndModal
          clearSummary={clearSummary}
          t={t}
          language={language}
          game={game}
          onContinue={() => { cancel(); setEndMove(null); onContinueDaily(); }}
          onFinish={onFinishDaily}
          onRetry={onRestartGame}
          onHome={onHome}
        />
      )}
      {!features.layout && !game.over && <button className="pause-fab" onClick={onPause} aria-label={t('pause')}><Icon name="pause" /></button>}
    </main>
  );
}

function App() {
  const saved = useMemo(loadSavedState, []);
  const classicOptions = useMemo(() => newOptions('classic'), []);
  const [progress, setProgress] = useState(loadProgress);
  const [language, setLanguage] = useState(saved.language || 'zh-Hant');
  const [playerName, setPlayerName] = useState(normalizePlayerName(saved.playerName || ''));
  const [soundOn, setSoundOn] = useState(saved.soundOn !== false);
  const [hapticsOn, setHapticsOn] = useState(saved.hapticsOn !== false);
  const [game, setGame] = useState(() => activeGame(progress));
  const [screen, setScreen] = useState(playerName || features.guest ? (activeGame(progress) ? 'game' : 'home') : 'name');
  const [modal, setModal] = useState(null);
  const [paused, setPaused] = useState(false);
  const [showPractice, setShowPractice] = useState(false);

  const [autoSubmit, setAutoSubmit] = useState(saved.autoSubmit ?? !!playerName);
  const [metricsAck, setMetricsAck] = useState(saved.metricsAck === true);
  const [leaderboardStatus, setLeaderboardStatus] = useState({ status: isLeaderboardConfigured ? 'idle' : 'offline', gameId: game?.gameId || null });
  const leaderboardAttemptRef = useRef(null);
  const t = (key) => COPY[language][key] || COPY.en[key] || key;

  const pinnedRule = classicOptions.ruleVersion;
  const homeBest = progress.best[pinnedRule] || 0;
  const dailyDone = progress.completedDates.includes(todayKey());

  useEffect(() => {
    saveSetting('language', language);
    document.documentElement.lang = language === 'zh-Hant' ? 'zh-Hant' : 'en';
  }, [language]);
  useEffect(() => saveSetting('playerName', playerName), [playerName]);
  useEffect(() => saveSetting('soundOn', soundOn), [soundOn]);
  useEffect(() => saveSetting('hapticsOn', hapticsOn), [hapticsOn]);

  // Reset per-game ephemeral UI when the active game changes.
  useEffect(() => { setShowPractice(false); }, [game?.gameId]);

  // Deliver any queued official scores returned by the queue; clear the local
  // retry flag so a finished game stops re-submitting once it lands.
  const markDelivered = (gameIds) => {
    if (!gameIds || !gameIds.length) return;
    const savedProgress = loadProgress();
    const official = savedProgress.slots.classic;
    if (official && gameIds.includes(official.gameId) && !official.leaderboardSubmitted) {
      setProgress(saveGame(savedProgress, { ...official, leaderboardSubmitted:true }, {activate:false}));
    }
    setGame(current => current && gameIds.includes(current.gameId) ? { ...current, leaderboardSubmitted:true } : current);
    setLeaderboardStatus(current => gameIds.includes(current.gameId) ? { ...current, status:'submitted' } : current);
  };

  // Flush telemetry + queued scores on load and whenever we come back online.
  useEffect(() => {
    trackEvent('visit', { experiment: classicOptions.experiment });
    const active = activeGame(progress);
    if (active && !active.over) trackEvent('resume', active);
    flushEvents(); flushInsights();
    flushScores().then(markDelivered).catch(() => {});
    const onOnline = () => { flushEvents(); flushInsights(); flushScores().then(markDelivered).catch(() => {}); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Official classic submission: queue durably (survives a new game before
  // reconnect), then flush. Idempotent per gameId at the queue and the table.
  const submitClassic = async (finishedGame, name = playerName) => {
    if (finishedGame?.mode !== 'classic' || !finishedGame.over || !isValidPlayerName(name)) return;
    if (!isLeaderboardConfigured) { setLeaderboardStatus({ status: 'offline', gameId: finishedGame.gameId }); return; }
    if (!(finishedGame.score > 0)) { setLeaderboardStatus({ status: 'idle', gameId: finishedGame.gameId }); return; }
    setLeaderboardStatus({ status: 'submitting', gameId: finishedGame.gameId });
    queueScore({ playerName:name, score: finishedGame.score, gameId: finishedGame.gameId, ruleVersion: finishedGame.ruleVersion || 'v1' });
    try {
      const delivered = await flushScores();
      if (delivered.includes(finishedGame.gameId)) markDelivered([finishedGame.gameId]);
      else setLeaderboardStatus(s => s.gameId === finishedGame.gameId ? { ...s, status:'error' } : s); // stays queued for reconnect
    } catch {
      setLeaderboardStatus(s => s.gameId === finishedGame.gameId ? { ...s, status:'error' } : s);
    }
  };

  useEffect(() => {
    if (!playerName || !autoSubmit) return;
    if (!game || !game.over || game.mode !== 'classic' || game.leaderboardSubmitted || !(game.score > 0)) return;
    if (leaderboardAttemptRef.current === game.gameId) return;
    leaderboardAttemptRef.current = game.gameId;
    void submitClassic(game);
  }, [game]); // eslint-disable-line react-hooks/exhaustive-deps

  const guestSubmit = input => {
    const name = normalizePlayerName(input);
    if (!isValidPlayerName(name) || !game?.over || game.mode !== 'classic' || game.leaderboardSubmitted ||
        game.score <= 0 || leaderboardAttemptRef.current === game.gameId) return;
    leaderboardAttemptRef.current = game.gameId;
    setAutoSubmit(true);
    saveSetting('autoSubmit',true);
    setPlayerName(name);
    saveSetting('playerName',name);
    void submitClassic(game,name);
  };

  const retryLeaderboard = () => {
    if (!game) return;
    leaderboardAttemptRef.current = null;
    void submitClassic(game);
  };

  // Award a daily date once, even on a terminal win; recordCredit is idempotent.
  const awardDaily = (date, dailyGame) => {
    if (!date) return;
    const already = progress.completedDates.includes(date);
    const next = recordCredit(progress, date);
    setProgress(next);
    if (!already && next.completedDates.includes(date)) trackEvent('daily_credit', dailyGame);
  };

  // Persist + advance a placement, firing lifecycle telemetry on transitions.
  const updateGame = (nextGame) => {
    const previous = game;
    trackTurn(previous,nextGame);
    setGame(nextGame);
    setProgress(saveGame(progress, nextGame, { activate: true }));
    if (nextGame.moves === 1) trackEvent('first_move', nextGame);
    trackEvent('active_day', nextGame);
    if (previous?.dailyContinued) trackEvent('daily_continue', nextGame);
    if (nextGame.mode === 'daily' && (nextGame.dailyGoal ? nextGame.goalReached && !previous?.goalReached : nextGame.over)) awardDaily(nextGame.challengeDate, nextGame);
    if (nextGame.over && !previous?.over) {
      const success = nextGame.mode === 'daily' ? Boolean(nextGame.goalReached) : undefined;
      trackEvent('end', nextGame, success === undefined ? {} : { success });
      if (nextGame.mode === 'classic' && nextGame.lastRack?.tray?.length && solveRack(nextGame.lastRack)) trackEvent('eligible', nextGame);
    }
  };

  // Start/resume an official game: persist to its slot, activate, emit start/resume.
  const playGame = (nextGame, { resumed = false } = {}) => {
    if (premium && !resumed) nextGame = { ...nextGame, stats: beginStats(nextGame, progress.best[bucketOf(nextGame)] || 0) };
    setProgress(saveGame(progress, nextGame, { activate: true }));
    setGame(nextGame);
    setScreen('game');
    setPaused(false);
    setModal(null);
    setShowPractice(false);
    leaderboardAttemptRef.current = null;
    setLeaderboardStatus({ status: isLeaderboardConfigured ? 'idle' : 'offline', gameId: nextGame.gameId });
    trackEvent(resumed ? 'resume' : 'start', nextGame);
  };

  const newClassic = () => { if (!features.guest && !playerName) { setScreen('name'); return; } playGame(buildGame('classic', null)); };
  const newDaily = (date) => {
    if (!features.guest && !playerName) { setScreen('name'); return; }
    const previous = progress.slots.daily[date];
    // Retry replays the earlier board/goal but re-reads the live effects rollout
    // and experiment tag; resume (resumeGame) keeps the saved game pinned.
    playGame(previous ? createGame('daily', retryOptions(previous, date)) : buildGame('daily', date));
  };
  const resumeGame = (slotGame) => { if (!slotGame) return; playGame(slotGame, { resumed: true }); };
  const restartGame = () => {
    if (game?.over) insight('replay_started',game);
    if (game?.mode === 'daily') newDaily(game.challengeDate || todayKey()); else newClassic(); };

  // Practice: persist practiceUsed once (durable, one per game) before opening.
  const openPractice = () => {
    if (!game?.over || game.mode !== 'classic' || !game.replayEnabled || game.practiceUsed || !game.lastRack?.tray?.length || !solveRack(game.lastRack)) return;
    const next = { ...game, practiceUsed: true };
    setProgress(saveGame(progress, next, { activate: true }));
    setGame(next);
    setShowPractice(true);
  };

  const completeName = (nextName) => {
    setPlayerName(nextName);
    setAutoSubmit(true);
    saveSetting('playerName',nextName);
    saveSetting('autoSubmit',true);
    setScreen('home');
  };
  const saveName = (nextName) => {
    if (features.guest && !autoSubmit) saveSetting('autoSubmit',false);
    setPlayerName(nextName); saveSetting('playerName', nextName); };
  const dismissMetrics = () => { setMetricsAck(true); saveSetting('metricsAck', true); };
  const continueDaily = () => {
    const next = {...game, dailyContinued:true};
    setGame(next);
    setProgress(saveGame(progress, next));
  };
  const finishDaily = () => {
    const next = {...game, over:true};
    setGame(next);
    setProgress(saveGame(progress,next));
    trackEvent('end',next,{success:true});
    insight('session_summary',next);
    home();
  };
  const home = () => { setProgress(setActive(progress, null)); setScreen('home'); setPaused(false); setModal(null); setShowPractice(false); };
  // Reach the isolated falling mode from anywhere, including the auto-resumed
  // game screen. home() drops only the active-slot pointer (slot data stays
  // resumable) and setActive persists synchronously before we navigate away.
  const openFalling = () => { home(); window.location.assign('?preview=falling'); };

  return (
    <div className={features.layout ? 'app-shell premium' : 'app-shell'}>
      {screen === 'name' && <NameGate t={t} initialName={playerName} onSubmit={completeName} />}
      {screen === 'home' && (
        <HomeScreen
          t={t}
          bestScore={homeBest}
          streak={progress.streak}
          progress={progress}
          dailyDone={dailyDone}
          onContinue={resumeGame}
          onNewClassic={newClassic}
          onDaily={() => setModal('daily')}
          onHowTo={() => setModal('how')}
          onSettings={() => setModal('settings')}
          onLeaderboard={() => setModal('leaderboard')}
          onFalling={openFalling}
        />
      )}
      {screen === 'game' && game && (
        <GameScreen
          key={game.gameId}
          t={t}
          language={language}
          game={game}
          playerName={playerName}
          bestScore={progress.best[bucketOf(game)] || 0}
          onHome={home}
          onFalling={openFalling}
          onUpdate={updateGame}
          onRestartGame={restartGame}
          onPause={() => setPaused(true)}
          onHowTo={() => setModal('how')}
          onSettings={() => setModal('settings')}
          onOpenLeaderboard={() => setModal('leaderboard')}
          soundOn={soundOn}
          hapticsOn={hapticsOn}
          obscured={paused || Boolean(modal) || showPractice}
          onToggleSound={() => setSoundOn((value) => !value)}
          leaderboardStatus={leaderboardStatus}
          onRetryLeaderboard={retryLeaderboard}
          onGuestSubmit={guestSubmit}
          autoSubmit={autoSubmit}
          onPractice={openPractice}
          onContinueDaily={continueDaily}
          onFinishDaily={finishDaily}
          dailyContinued={game.dailyContinued}
        />
      )}
      {showPractice && game && <ReplayPractice t={t} language={language} parent={game} onClose={() => setShowPractice(false)} />}
      {paused && game && !modal && (
        <Modal title={t('pause')} onClose={() => setPaused(false)}>
          <div className="modal-buttons">
            <button className="primary-action" onClick={() => setPaused(false)}><Icon name="play" />{t('resume')}</button>
            {(game.effectsEnabled || features.layout) && <button className="secondary-action" onClick={() => setModal('how')}><Icon name="help" />{t('howToPlay')}</button>}
            {features.layout && <button className="secondary-action" onClick={() => setModal('leaderboard')}><Icon name="trophy" />{t('leaderboard')}</button>}
            <button className="secondary-action" onClick={() => { if (window.confirm(t('confirmRestart'))) restartGame(); }}><Icon name="refresh" />{t('restart')}</button>
            <button className="ghost-action" onClick={home}><Icon name="home" />{t('home')}</button>
          </div>
        </Modal>
      )}
      {modal === 'how' && <Modal title={t('howTitle')} onClose={() => setModal(null)} wide>
        <ol className="how-list">{[t('how1'), t('how2'), t('how3'), t('how4'), t('how5')].map((item, index) => <li key={item}><span>{index + 1}</span><p>{item}</p></li>)}</ol>
        {(screen === 'game' ? game?.effectsEnabled : classicOptions.effectsEnabled) && <AllClearDemo language={language} soundOn={soundOn} hapticsOn={hapticsOn} />}
        <button className="primary-action modal-close" onClick={() => setModal(null)}>{t('done')}</button>
      </Modal>}
      {modal === 'daily' && <DailyModal t={t} language={language} progress={progress} onPlay={newDaily} onResume={resumeGame} onRetry={newDaily} onClose={() => setModal(null)} />}
      {modal === 'leaderboard' && <LeaderboardModal t={t} language={language} ruleVersion={screen === 'game' && game?.mode === 'classic' ? game.ruleVersion : classicOptions.ruleVersion} onClose={() => setModal(null)} />}
      {modal === 'settings' && <SettingsModal t={t} language={language} playerName={playerName} soundOn={soundOn} hapticsOn={hapticsOn} onToggleSound={() => setSoundOn((value) => !value)} onToggleHaptics={() => setHapticsOn((value) => !value)} onToggleLanguage={() => setLanguage((value) => value === 'zh-Hant' ? 'en' : 'zh-Hant')} onSaveName={saveName} onClose={() => setModal(null)} />}
      {!metricsAck && screen !== 'game' && (
        <div className="metrics-notice" role="note">
          <span>{t('metricsNotice')}</span>
          <button className="ghost-action" onClick={dismissMetrics}>{t('gotIt')}</button>
        </div>
      )}
    </div>
  );
}

const preview = new URLSearchParams(window.location.search).get('preview');
const root = createRoot(document.getElementById('root'));
// Isolated opt-in previews mount directly at the root; neither boots the app.
root.render(
  preview === 'falling' ? <FallingPreview />
    : preview === 'effects' ? <EffectsPreview />
    : <App />,
);
