import { useRef, useState } from 'react';

const prompts = {
  pickup: ['將方塊拖到棋盤，也可以點選放置。','Drag onto the board or tap to place.'],
  line: ['填滿一整行或一整列即可消除。','Fill a row or column to clear it.'],
  combo: ['連續消線能獲得額外分數。','Clear on consecutive moves for bonus points.'],
};
export function useCoach(enabled, savedHints, saveHints) {
  const [seen, setSeen] = useState(savedHints || {});
  const [active, setActive] = useState(null);
  const pending = useRef({});
  function remember(next) {
    setSeen(next);
    saveHints(next);
  }
  function show(key) {
    if (!enabled || seen[key] || seen.skip || active === key || active === 'combo') return;
    pending.current[key] = true;
    setActive(key);
  }
  function finish(combo) {
    if (!enabled) return;
    if (active) remember({ ...seen, ...pending.current, [active]:true });
    pending.current = {};
    setActive(null);
    if (combo === 2 && !seen.combo && !seen.skip) setActive('combo');
  }
  function skip() {
    remember({...seen,skip:true});
    setActive(null);
  }
  return { active, show, finish, skip };
}

export function Coach({coach,language}) {
  const en=language==='en';
  if (!coach.active) return null;
  return <div className="coach">
    <span>{prompts[coach.active][en?1:0]}</span>
    <button type="button" onClick={coach.skip}>{en?'Skip':'略過'}</button>
  </div>;
}
