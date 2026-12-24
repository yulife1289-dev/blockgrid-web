// Isolated persistence for the falling-blocks preview. Its own versioned key, so
// it never touches the official blockgrid-progress/settings stores.

export const FALLING_STORAGE_KEY = 'blockgrid-falling-v1';

const isScore = (value) => Number.isSafeInteger(value) && value >= 0;
const setting = (value) => typeof value === 'boolean' ? value : undefined;

// One valid shape: { version:1, game, best, startBest, settings:{language,soundOn,hapticsOn} }.
export function loadFalling() {
  try {
    const raw = globalThis.localStorage?.getItem(FALLING_STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (data?.version !== 1) return null;
    const best = isScore(data.best) ? data.best : 0;
    const language = data.settings?.language;
    return {
      game: data.game,
      best,
      startBest: isScore(data.startBest) ? data.startBest : best,
      settings: {
        language: language === 'zh-Hant' || language === 'en' ? language : undefined,
        soundOn: setting(data.settings?.soundOn),
        hapticsOn: setting(data.settings?.hapticsOn),
      },
    };
  } catch {
    return null; // denied/corrupt storage -> treat as no save
  }
}

export function saveFalling(snapshot) {
  try {
    globalThis.localStorage?.setItem(FALLING_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false; // storage full/denied — the run stays playable in memory
  }
}
