// Additive save metadata only. Never infer unobserved achievements in old runs.
export function beginStats(game, best) {
  const partial = !!(game.moves || game.score || game.lines);
  return {
    partial, startBest: best, record: false, maxCombo: game.combo || 0,
    maxClear: 0, perfects: 0,
  };
}

export function recordTurn(previous, next, best) {
  const old = previous.stats ?? beginStats(previous, best);
  const lines = next.lines - (previous.lines || 0);
  const perfect = lines > 0 && next.board.every(cell => cell === -1);
  const record = old.record || (next.score > Math.max(best, old.startBest) && next.score > previous.score);
  return { ...next, stats: { ...old, record,
    maxCombo: Math.max(old.maxCombo, next.combo),
    maxClear: Math.max(old.maxClear, lines),
    perfects: old.perfects + Number(perfect) } };
}

export function earnedText(feedback, points, language, record) {
  const en = language === 'en';
  const lines = feedback?.lines || 0;
  const combo = feedback?.combo || 0;
  const parts = [];
  if (feedback?.perfect) parts.push(en ? 'Perfect clear' : '全消');
  else if (record) parts.push(en ? 'New best' : '新紀錄');
  if (lines) parts.push(lines === 2 ? (en ? 'Double' : '雙線') : en ? lines + (lines === 1 ? ' line' : ' lines') : lines + ' 線');
  if (combo > 1) parts.push((en ? 'Combo ×' : '連擊 ×') + combo);
  parts.push('+' + points);
  return parts.join(' · ');
}
