import React, { useState } from 'react';
import {
  isLeaderboardConfigured,
  isValidPlayerName,
  MAX_PLAYER_NAME_LENGTH,
  normalizePlayerName,
} from './leaderboard.js';
import { Icon, Modal } from './RetentionViews.jsx';
import './premiumResults.css';

// Local bilingual copy — not wired into main.jsx COPY by design.
const BIL = {
  stats:        { 'zh-Hant': '統計資料', en: 'Stats' },
  hideStats:    { 'zh-Hant': '收起', en: 'Hide' },
  lines:        { 'zh-Hant': '累計消線', en: 'Lines cleared' },
  maxCombo:     { 'zh-Hant': '最高連擊', en: 'Best combo' },
  maxClear:     { 'zh-Hant': '單次最多消線', en: 'Max single clear' },
  perfects:     { 'zh-Hant': '全消次數', en: 'Perfect clears' },
  partial:      { 'zh-Hant': '舊進度的連擊與全消統計從新版續玩時起算。', en: 'Combo, multi-line and perfect records start at upgrade.' },
  submitScore:  { 'zh-Hant': '提交分數', en: 'Submit score' },
  guestLabel:   { 'zh-Hant': '公開暱稱', en: 'Public name' },
  guestPrivacy: {
    'zh-Hant': '暱稱會公開顯示。之後這部裝置的經典模式會自動送分。',
    en: 'This name appears on the public leaderboard. Future classic scores on this device will submit automatically.',
  },
  guestConfirm: { 'zh-Hant': '提交', en: 'Submit' },
  guestSkip:    { 'zh-Hant': '略過', en: 'Skip' },
  guestDone:    { 'zh-Hant': '已提交', en: 'Submitted' },
  dailyRefresh: {
    'zh-Hant': '每日挑戰於台灣時間 08:00（UTC 00:00）重置',
    en: 'Daily resets at 08:00 Taiwan / 00:00 UTC',
  },
};

function bil(key, language) {
  return BIL[key]?.[language] ?? BIL[key]?.en ?? key;
}

export function PremiumResults({
  t,
  language,
  game,
  playerName,
  bestScore,
  leaderboardStatus,
  onRetryLeaderboard,
  onPlayAgain,
  onHome,
  onPractice,
  eligible,
  practiceUsed,
  clearSummary,
  onContinue,
  onFinish,
  onGuestSubmit,
}) {
  const isDaily = game.mode === 'daily';
  const reached  = Boolean(game.goalReached);
  const over     = Boolean(game.over);
  const canContinue = isDaily && reached && !over;
  const newBest = game.stats?.record === true;
  const stats = game.stats || { partial:true };

  const [showStats,  setShowStats]  = useState(false);
  const [guestPhase, setGuestPhase] = useState('idle'); // idle | form | done | skipped
  const [guestName,  setGuestName]  = useState('');
  const [guestError, setGuestError] = useState('');

  const isGuestEligible =
    !isDaily &&
    isLeaderboardConfigured &&
    game.score > 0 &&
    !game.leaderboardSubmitted && !playerName;

  const handleGuestConfirm = () => {
    const normalized = normalizePlayerName(guestName);
    if (!isValidPlayerName(normalized)) {
      setGuestError(t('nameRequired'));
      return;
    }
    setGuestPhase('done');
    onGuestSubmit(normalized);
  };

  const goal = game.dailyGoal ? 5 : null;
  const progressValue = goal
    ? `${Math.min(goal, game.lines ?? 0)}/${goal}`
    : `${game.moves ?? 0}`;

  const title = isDaily
    ? (reached ? t('dailyComplete') : t('gameOver'))
    : t('gameOver');

  return (
    <Modal title={title} onClose={canContinue ? onFinish : onHome}>
      <div className="pr-body">

        {/* top context — daily goal badge sits above clearSummary to match DailyEndModal order */}
        {isDaily && reached && (
          <p className="pr-goal-badge">
            <Icon name="check" size={16} />{t('goalReachedMsg')}
          </p>
        )}
        {playerName && <p className="pr-player">{playerName}</p>}
        {clearSummary && (
          <p className="pr-clear" role="status">{clearSummary}</p>
        )}

        {/* score hero */}
        <strong className="pr-score">{game.score.toLocaleString()}</strong>
        {newBest && (
          <p className="pr-new-best">
            <Icon name="trophy" size={16} />{t('newBest')}
          </p>
        )}
        {bestScore > 0 && (
          <p className="pr-best-label">
            {t('best')} {bestScore.toLocaleString()}
          </p>
        )}

        {/* expandable stats */}
        {stats && (
          <div className="pr-stats">
            <button
              className="pr-stats-btn"
              onClick={() => setShowStats((v) => !v)}
              aria-expanded={showStats}
            >
              <span>{showStats ? bil('hideStats', language) : bil('stats', language)}</span>
              <span className="pr-caret" aria-hidden="true" />
            </button>
            {showStats && stats.partial && <p className="pr-stats-note">{bil('partial', language)}</p>}
            {showStats && (
              <dl className="pr-stats-dl">
                <div className="pr-stat-row">
                  <dt>{bil('lines', language)}</dt>
                  <dd>{game.lines ?? '—'}</dd>
                </div>
                <div className="pr-stat-row">
                  <dt>{bil('maxCombo', language)}</dt>
                  <dd>{stats.maxCombo ?? '—'}</dd>
                </div>
                <div className="pr-stat-row">
                  <dt>{bil('maxClear', language)}</dt>
                  <dd>{stats.maxClear ?? '—'}</dd>
                </div>
                <div className="pr-stat-row">
                  <dt>{bil('perfects', language)}</dt>
                  <dd>{stats.perfects ?? '—'}</dd>
                </div>
              </dl>
            )}
          </div>
        )}

        {/* leaderboard status — classic named player only, no daily */}
        {!isDaily && leaderboardStatus && playerName && (
          <div className={`pr-lb-status pr-lb-${leaderboardStatus.status}`}>
            <span>
              {leaderboardStatus.status === 'submitting'
                ? t('submitting')
                : leaderboardStatus.status === 'submitted'
                ? t('submitted')
                : leaderboardStatus.status === 'error'
                ? t('submitFailed')
                : t('leaderboard')}
            </span>
            {leaderboardStatus.status === 'error' && (
              <button className="ghost-action pr-lb-retry" onClick={onRetryLeaderboard}>
                <Icon name="refresh" size={15} />{t('submitRetry')}
              </button>
            )}
            {leaderboardStatus.status === 'offline' && (
              <small>{t('leaderboardOffline')}</small>
            )}
          </div>
        )}

        {/* guest submit — classic no-name, configured, score > 0 */}
        {isGuestEligible && guestPhase === 'idle' && (
          <div className="pr-guest-idle">
            <button
              className="ghost-action pr-guest-trigger"
              onClick={() => setGuestPhase('form')}
            >
              <Icon name="trophy" size={16} />
              {bil('submitScore', language)}
            </button>
          </div>
        )}
        {isGuestEligible && guestPhase === 'form' && (
          <div className="pr-guest-form">
            <label className="pr-guest-lbl" htmlFor="pr-gname">
              {bil('guestLabel', language)}
            </label>
            <input
              id="pr-gname"
              autoFocus className="pr-guest-input" aria-describedby="guest-privacy"
              type="text"
              value={guestName}
              maxLength={MAX_PLAYER_NAME_LENGTH}
              autoComplete="nickname"
              onChange={(e) => { setGuestName(e.target.value); setGuestError(''); }}
              onKeyDown={(e) => { if (!e.nativeEvent.isComposing && e.key === 'Enter') handleGuestConfirm(); }}
            />
            {guestError && <p role="alert" className="form-error pr-guest-err">{guestError}</p>}
            <p id="guest-privacy" className="pr-guest-privacy">{bil('guestPrivacy', language)}</p>
            <div className="pr-guest-btns">
              <button className="primary-action" onClick={handleGuestConfirm}>
                {bil('guestConfirm', language)}
              </button>
              <button className="ghost-action" onClick={() => setGuestPhase('skipped')}>
                {bil('guestSkip', language)}
              </button>
            </div>
          </div>
        )}
        {isGuestEligible && guestPhase === 'done' && (
          <p className="pr-guest-done">
            <Icon name="check" size={16} />{bil('guestDone', language)}
          </p>
        )}

        {/* practice — classic eligible + replayEnabled */}
        {!isDaily && eligible && game.replayEnabled && (
          <button className="replay-action" onClick={onPractice} disabled={practiceUsed}>
            <Icon name="bulb" />
            {practiceUsed ? t('practiceUsedNote') : t('practice')}
          </button>
        )}

        {/* daily progress + refresh */}
        {isDaily && (
          <div className="pr-daily-info">
            <p className="pr-daily-progress">
              {goal ? t('dailyGoalLabel') : t('dailyProgress')} · {progressValue}
            </p>
            <p className="pr-daily-refresh">
              <Icon name="calendar" size={15} />
              {bil('dailyRefresh', language)}
            </p>
          </div>
        )}

        {/* action buttons */}
        <div className="pr-actions">
          {canContinue ? (
            <>
              <button className="primary-action" onClick={onContinue}>
                <Icon name="play" />{t('keepPlaying')}
              </button>
              <button className="secondary-action" onClick={onFinish}>
                <Icon name="check" />{t('finish')}
              </button>
            </>
          ) : (
            <>
              <button className="primary-action" onClick={onPlayAgain}>
                <Icon name="refresh" />
                {isDaily ? t('retryDaily') : t('playAgain')}
              </button>
              <button className="secondary-action" onClick={onHome}>
                <Icon name="home" />{t('home')}
              </button>
            </>
          )}
        </div>

      </div>
    </Modal>
  );
}
