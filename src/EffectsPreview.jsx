import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Board, Icon, PieceTray } from './RetentionViews.jsx';
import { ClearEffectOverlay, useClearEffects } from './ClearEffects.jsx';
import { feedbackText } from './clearEffectsCore.js';
import { cellsFor } from './gameLogic.js';
import { SCENARIOS, applyMove, createScenarioRun, defaultScenario, scenarioById } from './effectsScenarios.js';
import './effectsPreview.css';

// Opt-in demo of the clear effects. Runs isolated in-memory games through the real
// placeTurn; never calls tracking, storage, leaderboards, or the main App state.

const UI = {
  'zh-Hant': {
    lang: 'zh-Hant',
    title: '消除特效預覽',
    subtitle: '點選方塊，再點選有虛線框的起始格。',
    demoTitle: '試一次全消',
    pick: '先選取下方的方塊',
    cell: (r, c) => `選取虛線框的起始格：第 ${r} 列第 ${c} 行`,
    invalid: '放到高亮的格子才會觸發',
    placed: '已放置，這一步沒有消除',
    replay: '重新演示',
    sound: '音效', haptics: '觸覺', language: '語言',
    on: '開', off: '關', langZh: '中文', langEn: 'English',
  },
  en: {
    lang: 'en',
    title: 'Clear effects preview',
    subtitle: 'Select a piece, then select the starting square with the dashed outline.',
    demoTitle: 'Try an all clear',
    pick: 'Select a piece below',
    cell: (r, c) => `Select the outlined starting square: row ${r}, column ${c}`,
    invalid: 'Place it on the highlighted cell to trigger it',
    placed: 'Placed — no clear this move',
    replay: 'Replay',
    sound: 'Sound', haptics: 'Haptics', language: 'Language',
    on: 'On', off: 'Off', langZh: '中文', langEn: 'English',
  },
};
const copy = (language) => UI[language] || UI['zh-Hant'];
const EMPTY_SET = new Set(); // Board needs a flashCells set; the demo guides via the target marker instead.

// The interactive board. Auto-selects each step's piece, always marks the intended
// landing cell, and only advances on the correct square so wrong taps can be retried.
function ScenarioStage({ scenario, language, soundOn, hapticsOn }) {
  const t = copy(language);
  const [resetKey, setResetKey] = useState(0);
  const run = useMemo(() => createScenarioRun(scenario), [scenario, resetKey]);
  const [game, setGame] = useState(run.game);
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedId, setSelectedId] = useState(run.game.tray[0]?.id ?? null);
  const [hover, setHover] = useState(null);
  const [result, setResult] = useState(null); // null=intro, { feedback } | { placed:true }
  const [invalid, setInvalid] = useState(false);
  const boardRef = useRef(null);
  const invalidTimer = useRef(null);
  const { effect, play, cancel } = useClearEffects({ soundOn, hapticsOn });

  const done = stepIndex >= run.racks.length;

  // Fresh run (scenario switch or replay). Language changes do NOT reset — the run
  // is preserved and every string is re-derived from the current language instead.
  useEffect(() => {
    cancel();
    setGame(run.game);
    setStepIndex(0);
    setSelectedId(run.game.tray[0]?.id ?? null);
    setHover(null);
    setResult(null);
    setInvalid(false);
    return () => window.clearTimeout(invalidTimer.current);
  }, [run, cancel]);
  // Hidden-tab and unmount cancellation are handled inside useClearEffects; replay() covers restart.

  const selectedPiece = game.tray.find((piece) => piece.id === selectedId) || null;
  const target = done ? null : run.targets[stepIndex];
  // The preview follows the pointer; the target marker below is always on.
  const previewOrigin = hover || target;
  const targetCells = selectedPiece && target
    ? new Set(cellsFor(selectedPiece, target[0], target[1]).map(([row, col]) => `${row}-${col}`))
    : null;

  const flashInvalid = () => {
    setInvalid(true);
    window.clearTimeout(invalidTimer.current);
    invalidTimer.current = window.setTimeout(() => setInvalid(false), 480);
  };

  const place = (row, col) => {
    if (done || !selectedPiece) return;
    const [tr, tc] = target;
    // Only the scripted target advances the demo; a wrong (even legal) square is a
    // retry, so the turn count is respected and the hint nudges back to the marker.
    if (row !== tr || col !== tc) { flashInvalid(); return; }
    const moved = applyMove(game, selectedPiece, row, col);
    if (!moved.ok) { flashInvalid(); return; }
    window.clearTimeout(invalidTimer.current);
    setInvalid(false);
    play(moved.feedback);
    setHover(null);
    setResult(moved.feedback ? { feedback: moved.feedback } : { placed: true });
    const next = stepIndex + 1;
    if (next >= run.racks.length) {
      setGame(moved.game);
      setStepIndex(next);
      setSelectedId(null);
    } else {
      setGame({ ...moved.game, tray: run.racks[next], over: false });
      setStepIndex(next);
      setSelectedId(run.racks[next][0]?.id ?? null);
    }
  };

  const replay = () => { cancel(); setResetKey((key) => key + 1); };

  // One accurate line; the final clear's result stays visible after the demo ends.
  const liveResult = result
    ? (result.feedback ? feedbackText(result.feedback, language) : t.placed)
    : scenario.label[language];
  const statusText = invalid ? t.invalid : liveResult;
  const instruction = done ? '' : (!selectedPiece ? t.pick : t.cell(target[0] + 1, target[1] + 1));

  return (
    <div className="effects-stage">
      <Board
        game={game}
        language={language}
        selectedPiece={selectedPiece}
        previewOrigin={previewOrigin}
        onHover={(row, col) => { if (!done) setHover([row, col]); }}
        onPlace={place}
        flashCells={EMPTY_SET}
        invalid={invalid}
        boardRef={boardRef}
        isDragging={false}
        targetCells={targetCells}
        targetOrigin={target}
        overlay={effect && <ClearEffectOverlay effect={effect} language={language} />}
      />
      {instruction && <p className="effects-instruction">{instruction}</p>}
      <p className="effects-status" role="status" aria-live="polite">{statusText}</p>
      <PieceTray
        language={language}
        tray={game.tray}
        selectedPieceId={selectedId}
        draggingPieceId={null}
        onSelect={(piece) => setSelectedId(piece.id)}
        onDragStart={(piece) => setSelectedId(piece.id)}
      />
      <button type="button" className="secondary-action effects-replay" onClick={replay}>
        <Icon name="refresh" />{t.replay}
      </button>
    </div>
  );
}

// Pill toggle built from the app's existing lb-tab styling (scenario tabs only).
function Pill({ label, active, onClick }) {
  return (
    <button type="button" role="tab" aria-selected={active} className={`lb-tab ${active ? 'active' : ''}`} onClick={onClick}>
      {label}
    </button>
  );
}

// Real on/off switch with an unambiguous name and spoken state.
function Switch({ name, on, onToggle, onText, offText }) {
  return (
    <label className="effects-switch">
      <span className="effects-switch-label">{name}</span>
      <button
        type="button"
        role="switch"
        aria-label={name}
        aria-checked={on}
        className={`effects-switch-toggle ${on ? 'on' : ''}`}
        onClick={onToggle}
      >
        <span className="effects-switch-state">{on ? onText : offText}</span>
      </button>
    </label>
  );
}

// Compact single-scenario demo for the How-to-play modal (interactive all clear).
export function AllClearDemo({ language = 'zh-Hant', soundOn = true, hapticsOn = true }) {
  const t = copy(language);
  return (
    <section className="effects-demo" aria-label={t.demoTitle} lang={t.lang}>
      <h3 className="effects-demo-title">{t.demoTitle}</h3>
      <p className="effects-demo-hint">{t.subtitle}</p>
      <ScenarioStage scenario={defaultScenario()} language={language} soundOn={soundOn} hapticsOn={hapticsOn} />
    </section>
  );
}

// Standalone opt-in preview (?preview=effects). Owns its own locale + sound/haptics
// switches and a scenario picker; starts on the interactive all-clear scenario.
export function EffectsPreview({ language = 'zh-Hant', soundOn = true, hapticsOn = true }) {
  const [lang, setLang] = useState(language === 'en' ? 'en' : 'zh-Hant');
  const [sound, setSound] = useState(soundOn);
  const [haptics, setHaptics] = useState(hapticsOn);
  const [scenarioId, setScenarioId] = useState(defaultScenario().id);
  const t = copy(lang);
  const scenario = scenarioById(scenarioId);

  return (
    <main className="effects-preview page-wrap" lang={t.lang}>
      <header className="effects-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <div className="effects-switches">
          <fieldset className="effects-lang">
            <legend className="effects-switch-label">{t.language}</legend>
            <label className={`effects-radio ${lang === 'zh-Hant' ? 'on' : ''}`}>
              <input type="radio" name="effects-lang" checked={lang === 'zh-Hant'} onChange={() => setLang('zh-Hant')} />
              {t.langZh}
            </label>
            <label className={`effects-radio ${lang === 'en' ? 'on' : ''}`}>
              <input type="radio" name="effects-lang" checked={lang === 'en'} onChange={() => setLang('en')} />
              {t.langEn}
            </label>
          </fieldset>
          <Switch name={t.sound} on={sound} onToggle={() => setSound((v) => !v)} onText={t.on} offText={t.off} />
          <Switch name={t.haptics} on={haptics} onToggle={() => setHaptics((v) => !v)} onText={t.on} offText={t.off} />
        </div>
      </header>

      <nav className="effects-tabs" role="tablist" aria-label={t.title}>
        {SCENARIOS.map((item) => (
          <Pill key={item.id} label={item.label[lang]} active={item.id === scenarioId} onClick={() => setScenarioId(item.id)} />
        ))}
      </nav>

      <ScenarioStage
        key={scenarioId}
        scenario={scenario}
        language={lang}
        soundOn={sound}
        hapticsOn={haptics}
      />
    </main>
  );
}

export default EffectsPreview;
