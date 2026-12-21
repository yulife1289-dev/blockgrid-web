import { test, expect } from '@playwright/test';
import { createGame } from '../src/gameLogic.js';

// Focused E2E for the clear-effects preview surfaces. Runs via `npm run test:e2e`.
//
// Observe fast overlays at mount time so short animations are testable on slower devices.

const PROGRESS_KEY = 'blockgrid-progress-v2';

async function press(locator, project) {
  if (project === 'touch') await locator.tap();
  else { await locator.focus(); await locator.press('Enter'); }
}

// Record every overlay as it mounts: tier, reduced flag, perfect label, shard count.
async function installOverlayWatch(page) {
  await page.evaluate(() => {
    window.__fx = [];
    const cap = (el) => window.__fx.push({
      tier: el.getAttribute('data-tier'),
      reduced: el.hasAttribute('data-reduced'),
      label: el.querySelector('.ce-label')?.textContent || '',
      shards: el.querySelectorAll('.ce-shard').length,
      squares: el.querySelectorAll('.ce-palette').length,
    });
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        const el = n.matches?.('.clear-effect-overlay') ? n : n.querySelector?.('.clear-effect-overlay');
        if (el) cap(el);
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
}
const tiers = (page) => page.evaluate(() => window.__fx.map((f) => f.tier));

// Fail loudly if the preview ever reaches for the (invalid) Supabase backend.
function watchBackend(page) {
  const hits = [];
  page.on('request', (r) => { if (/blockgrid-test\.invalid|supabase/i.test(r.url())) hits.push(r.url()); });
  return () => hits;
}

async function placeIn(scope, [row, col], project) {
  await press(scope.locator('.tray-piece').first(), project);
  await press(scope.locator(`[data-row="${row}"][data-col="${col}"]`), project);
}

// Scenario → the origin cell that completes it and the tier it must fire.
const TIER_CASES = [
  { id: 'perfect', tab: '完美清盤', target: [7, 7], tier: 'perfect', perfect: true },
  { id: 'single', tab: '單線消除', target: [7, 7], tier: 'single' },
  { id: 'parallel', tab: '平行雙線', target: [6, 7], tier: 'double' },
  { id: 'crossing', tab: '交叉雙線', target: [7, 7], tier: 'double' },
  { id: 'triple', tab: '三線齊消', target: [5, 7], tier: 'triple' },
];

for (const c of TIER_CASES) {
  test(`${c.id} scenario fires the ${c.tier} overlay`, async ({ page }, info) => {
    const backend = watchBackend(page);
    await page.goto('./?preview=effects');
    await expect(page.locator('#player-name')).toHaveCount(0); // name gate bypassed
    await installOverlayWatch(page);
    await page.locator('.effects-tabs').getByRole('tab', { name: c.tab, exact: true }).click();
    const stage = page.locator('.effects-stage');
    const [row, col] = c.target;
    const marker = stage.locator(`[data-row="${row}"][data-col="${col}"] .effects-target`);
    await expect(marker).toBeVisible();
    expect(await stage.locator('[role="gridcell"]').evaluateAll(cells =>
      [new Set(cells.map(c => c.offsetLeft)).size, new Set(cells.map(c => c.offsetTop)).size]
    )).toEqual([8, 8]);
    await placeIn(stage, c.target, info.project.name);
    await expect.poll(() => tiers(page), { timeout: 4000 }).toContain(c.tier);
    if (c.perfect) {
      const fx = await page.evaluate(() => window.__fx.find((f) => f.tier === 'perfect'));
      expect(fx.label).toBe('全消！');
      expect(fx.squares).toBe(12);
      await expect(stage.getByRole('status')).toHaveText('全消！ · 清除 2 條線 · +260 分');
    }
    expect(backend()).toEqual([]); // no leaderboard/telemetry traffic
  });
}

test('standalone preview bypasses the name gate and never writes official storage', async ({ page }, info) => {
  const backend = watchBackend(page);
  await page.goto('./?preview=effects');
  await expect(page.locator('main.effects-preview')).toBeVisible();
  await expect(page.locator('#player-name')).toHaveCount(0);
  await installOverlayWatch(page);
  await placeIn(page.locator('.effects-stage'), [7, 7], info.project.name); // default perfect scenario
  await expect.poll(() => tiers(page)).toContain('perfect');
  const storage = await page.evaluate(() => ({
    progress: localStorage.getItem('blockgrid-progress-v2'),
    settings: localStorage.getItem('blockgrid-settings'),
  }));
  expect(storage).toEqual({ progress: null, settings: null });
  expect(backend()).toEqual([]);
});

test('five single clears reach combo ×5', async ({ page }, info) => {
  await page.goto('./?preview=effects');
  await installOverlayWatch(page);
  const stage = page.locator('.effects-stage');
  await page.locator('.effects-tabs').getByRole('tab', { name: '連擊 ×5', exact: true }).click();
  const status = stage.locator('.effects-status');
  const steps = [[7, 7], [6, 7], [5, 7], [4, 7], [3, 7]];
  for (const [i, target] of steps.entries()) {
    await placeIn(stage, target, info.project.name);
    if (i === 0) await expect(status).toContainText(/清除 1 條線.*\+\d+ 分/); // lines + points
    if (i === 2) await expect(status).toContainText('連擊 ×3'); // multiplier climbs
  }
  await expect(status).toContainText('連擊 ×5');
  expect(await tiers(page)).not.toContain('perfect');
  await expect(stage.locator('.board-cell.filled')).toHaveCount(1);
});

test('combo break resets the multiplier in the live region', async ({ page }, info) => {
  await page.goto('./?preview=effects');
  const stage = page.locator('.effects-stage');
  await page.locator('.effects-tabs').getByRole('tab', { name: '連擊中斷', exact: true }).click();
  const status = stage.locator('.effects-status');
  await placeIn(stage, [7, 7], info.project.name);
  await placeIn(stage, [6, 7], info.project.name);
  await expect(status).toContainText('連擊 ×2');
  await placeIn(stage, [0, 0], info.project.name); // lands on empty space → no clear
  await expect(status).not.toContainText('×');
});

test('language toggle switches labels and the summary to English', async ({ page }, info) => {
  await page.goto('./?preview=effects');
  await page.locator('.effects-switches').getByRole('radio', { name: 'English', exact: true }).check();
  await expect(page.getByRole('heading', { name: 'Clear effects preview' })).toBeVisible();
  const stage = page.locator('.effects-stage');
  await page.locator('.effects-tabs').getByRole('tab', { name: 'Combo ×5', exact: true }).click();
  const status = stage.locator('.effects-status');
  await placeIn(stage, [7, 7], info.project.name);
  await expect(status).toContainText(/Cleared 1 line · \+\d+ pts/);
  await placeIn(stage, [6, 7], info.project.name);
  await expect(status).toContainText('Combo ×2');
});

test('replay restores the scenario start', async ({ page }, info) => {
  await page.goto('./?preview=effects');
  const stage = page.locator('.effects-stage');
  const status = stage.locator('.effects-status');
  await placeIn(stage, [7, 7], info.project.name); // perfect, single step → completes
  await expect(status).toHaveText('全消！ · 清除 2 條線 · +260 分');
  await stage.locator('.effects-replay').click();
  await expect(status).toContainText('完美清盤'); // back to the scenario label
  await expect(stage.locator('[data-row="7"][data-col="0"]')).toHaveClass(/filled/); // board refilled
});

test('reduced motion marks the overlay and drops the triple shards', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?preview=effects');
  await installOverlayWatch(page);
  const stage = page.locator('.effects-stage');
  await page.locator('.effects-tabs').getByRole('tab', { name: '三線齊消', exact: true }).click();
  await placeIn(stage, [5, 7], info.project.name);
  await expect.poll(() => page.evaluate(() => window.__fx.find((f) => f.tier === 'triple')?.reduced)).toBe(true);
  const fx = await page.evaluate(() => window.__fx.find((f) => f.tier === 'triple'));
  expect(fx.shards).toBe(0);
});

// Seed an official classic game (effects treatment flagged) and skip the name gate.
async function seedOfficial(page) {
  const game = { ...createGame('classic', { ruleVersion: 'v1' }), effectsEnabled: true };
  const progress = {
    version: 2, active: 'classic', slots: { classic: game, daily: {} },
    best: { v1: 0, v2: 0, daily: 0 }, completedDates: [], streak: 0, legacyStreak: { day: null, count: 0 },
  };
  await page.addInitScript(({ key, progress }) => {
    localStorage.setItem(key, JSON.stringify(progress));
    localStorage.setItem('blockgrid-settings', JSON.stringify({ playerName: 'QA', language: 'zh-Hant', soundOn: false, hapticsOn: false, metricsAck: true }));
    localStorage.setItem('blockgrid-telemetry-optout', '1');
  }, { key: PROGRESS_KEY, progress });
  await page.goto('./');
}
const savedClassic = (page) => page.evaluate((k) => localStorage.getItem(k), PROGRESS_KEY);

test('embedded how-to demo plays without mutating the saved official game', async ({ page }, info) => {
  await seedOfficial(page);
  if (info.project.name === 'touch') {
    await page.getByRole('button', { name: '暫停', exact: true }).tap();
    await page.getByRole('dialog').getByRole('button', { name: '玩法說明' }).tap();
  } else {
    await press(page.getByRole('button', { name: '玩法說明' }), info.project.name);
  }
  const demo = page.locator('.effects-demo');
  await expect(demo.locator('.effects-stage')).toBeVisible(); // treatment flag shows the demo
  const before = await savedClassic(page);
  await press(demo.locator('.tray-piece').first(), info.project.name);
  await press(demo.locator('[data-row="7"][data-col="7"]'), info.project.name);
  await expect(demo.locator('.effects-status')).toHaveText('全消！ · 清除 2 條線 · +260 分');
  expect(await savedClassic(page)).toEqual(before); // official slot untouched
});

test('muting a pending audio unlock discards old notes and keeps haptics independent', async ({ page }, info) => {
  await page.addInitScript(() => {
    window.fxAudio = { notes: 0, pulses: [], unlock: null };
    const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    window.AudioContext = class {
      state = 'suspended';
      currentTime = 0;
      resume() {
        return new Promise(resolve => {
          window.fxAudio.unlock = () => { this.state = 'running'; resolve(); };
        });
      }
      close() { return Promise.resolve(); }
      createGain() { return { gain: param, connect() {}, disconnect() {} }; }
      createOscillator() {
        return { frequency: param, connect: node => node, start() { window.fxAudio.notes++; }, stop() {}, disconnect() {} };
      }
    };
    Object.defineProperty(navigator, 'vibrate', { value(pattern) { window.fxAudio.pulses.push(pattern); return true; } });
  });
  await page.goto('./?preview=effects');
  const stage = page.locator('.effects-stage');
  await placeIn(stage, [7, 7], info.project.name);
  const sound = page.getByRole('switch', { name: '音效' });
  await sound.click();
  await expect(sound).not.toBeChecked();
  await page.evaluate(() => window.fxAudio.unlock());
  expect(await page.evaluate(() => window.fxAudio.notes)).toBe(0);
  expect(await page.evaluate(() => window.fxAudio.pulses)).toEqual([[14, 40, 14]]);
  await page.getByRole('switch', { name: '觸覺' }).click();
  await stage.locator('.effects-replay').click();
  await sound.click();
  await placeIn(stage, [7, 7], info.project.name);
  expect(await page.evaluate(() => window.fxAudio.notes)).toBe(4);
  expect(await page.evaluate(() => window.fxAudio.pulses)).toEqual([[14, 40, 14], 0]);
});
