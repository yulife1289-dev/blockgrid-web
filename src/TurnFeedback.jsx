import { useEffect, useRef, useState } from 'react';
import { cellsFor } from './gameLogic.js';
import { earnedText } from './sessionStats.js';
import './turnFeedback.css';

// Isolated from game state. A fresh selection interrupts all visual work.
export function useTurnFeedback({ signal, cancel, language, blocked, enabled }) {
  const [turn, setTurn] = useState(null);
  const timer = useRef();
  function stop() {
    clearTimeout(timer.current);
    setTurn(null);
    cancel();
  }
  useEffect(() => {
    if (blocked) stop();
    const hide = () => { if (document.hidden) stop(); };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [blocked, cancel]);

  function handleInteraction(action) {
    if (!enabled || blocked) return;
    if (action === 'first_pickup' || action === 'invalid_drop') {
      stop();
      signal(action === 'first_pickup' ? 'PiecePickup' : 'InvalidPlacement');
    }
    if (action === 'placement_cancelled') stop();
  }

  function placed(result, piece, row, col, points, record, ends) {
    const { feedback: fb, game } = result;
    const milestone = fb && [5,10].includes(fb.combo);
    const event = fb?.perfect ? 'PerfectClear'
      : milestone ? 'ComboMilestone'
      : fb?.lines >= 3 ? 'MultiClear' : fb?.lines === 2 ? 'DoubleClear'
      : fb ? 'SingleClear' : record ? 'PersonalBest' : 'PiecePlaced';
    signal(event, fb);
    clearTimeout(timer.current);
    const text = earnedText(fb,points,language,record);
    if (ends) { setTurn(null); return text; }
    const cells = cellsFor(piece,row,col).filter(([r,c]) => !result.cleared.has(r+'-'+c));
    setTurn({ text, cells, key:game.moves, prominent:!!(record || milestone || fb?.perfect || fb?.lines >= 2) });
    timer.current = setTimeout(()=>setTurn(null), fb || record ? 1250 : 650);
    return text;
  }
  return { turn, placed, stop, handleInteraction };
}

export function Contact({turn}) {
  if (!turn?.cells.length) return null;
  return <div key={turn.key} className="contact-grid" aria-hidden="true">
    {turn.cells.map(([r,c])=><i key={r*8+c} style={{gridColumn:c+1,gridRow:r+1}}/>)}
  </div>;
}
