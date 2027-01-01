import { test, expect } from '@playwright/test';
import { createGame } from '../src/gameLogic.js';
import { BOARD_WIDTH, BOARD_HEIGHT, fallingOffsets, newFallingGame } from '../src/fallingEngine.js';

const PREVIEW = './?preview=falling';
const FALLING_KEY = 'blockgrid-falling-v1';
const PROGRESS_KEY = 'blockgrid-progress-v2';
const SETTINGS_KEY = 'blockgrid-settings';
const preferences = { language: 'zh-Hant', soundOn: false, hapticsOn: false };

function opening(shapeId) {
  for (let seed = 1; seed < 512; seed += 1) {
    const game = newFallingGame(seed);
    if (game.piece.shapeId === shapeId) return game;
  }
  throw new Error(`No opening with ${shapeId} in the test seeds`);
}

function storedGame(game, best = 0) {
  return { version: 1, game, best, startBest: best, settings: preferences };
}

async function seedStorage(page, values) {
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('falling-e2e-seeded')) return;
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
    sessionStorage.setItem('falling-e2e-seeded', '1');
  }, values);
}

function button(page, name) {
  return page.getByRole('button', { name, exact: true });
}

async function activate(control, project) {
  if (project === 'touch') await control.tap();
  else await control.press('Enter');
}

async function command(page, project, key, label) {
  if (project === 'touch') await activate(button(page, label), project);
  else await page.getByTestId('falling-board').press(key);
}

const cellsIn = (page, state) => page.getByTestId('falling-board').locator(`[data-state="${state}"]`);
const coords = (page, state) => cellsIn(page, state).evaluateAll((cells) => cells.map(cell => [Number(cell.dataset.row), Number(cell.dataset.col)]));
const snapshot = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), FALLING_KEY);

test('the direction pad and A/B controls move, rotate and lock through keyboard or touch', async ({ page }, { project }) => {
  const game = opening('line3');
  await seedStorage(page, { [FALLING_KEY]: storedGame(game) });
  await page.goto(PREVIEW);
  const board = page.getByTestId('falling-board');
  await expect(board.locator('[data-row][data-col]')).toHaveCount(128);
  await expect(page.getByTestId('falling-next')).toBeVisible();
  await expect(cellsIn(page, 'ghost')).toHaveCount(3);
  await activate(button(page, '繼續遊戲'), project.name);
  await expect(button(page, '左移')).toHaveText('←');
  await expect(button(page, '加速下降')).toHaveText('↓');
  await expect(button(page, '右移')).toHaveText('→');
  await expect(button(page, '旋轉').getByText('A', { exact: true })).toBeVisible();
  await expect(button(page, '快速落下').getByText('B', { exact: true })).toBeVisible();

  const settings = page.locator('.fp-head summary');
  await expect(page.getByRole('switch', { name: '音效' })).toBeHidden();
  if (project.name === 'touch') await settings.tap();
  else await settings.press('Space');
  await expect(page.getByRole('switch', { name: '音效' })).toBeVisible();
  await expect(page.getByTestId('falling-score')).toHaveText('0');
  await activate(settings, project.name);
  await expect(page.getByRole('switch', { name: '音效' })).toBeHidden();

  const active = cellsIn(page, 'active');
  const firstColumn = async () => (await coords(page, 'active'))[0]?.[1];
  await expect(active).toHaveCount(3);
  expect(await firstColumn()).toBe(2);
  await command(page, project.name, 'ArrowLeft', '左移');
  expect(await firstColumn()).toBe(1);
  await command(page, project.name, 'ArrowRight', '右移');
  expect(await firstColumn()).toBe(2);
  await command(page, project.name, 'ArrowUp', '旋轉');
  const rotated = await coords(page, 'active');
  expect(rotated.map((cell) => cell[1])).toEqual([2, 2, 2]);
  const rowBeforeSoftDrop = rotated[0][0];
  await command(page, project.name, 'ArrowDown', '加速下降');
  await expect.poll(async () => (await coords(page, 'active'))[0][0]).toBeGreaterThan(rowBeforeSoftDrop);
  if (project.name === 'keyboard') {
    await board.press('Control+a');
    await board.press('Meta+b');
    expect((await coords(page, 'active')).map(([, col]) => col)).toEqual([2, 2, 2]);
    await expect(cellsIn(page, 'settled')).toHaveCount(0);
  }
  await command(page, project.name, 'a', '旋轉');
  expect((await coords(page, 'active')).map(([, col]) => col)).toEqual([2, 3, 4]);
  await command(page, project.name, 'b', '快速落下');
  await expect(cellsIn(page, 'settled')).toHaveCount(3);
  await expect(page.getByTestId('falling-score')).toContainText(/\b5\b/);
  await expect.poll(async () => (await snapshot(page)).game.lockCount).toBe(1);
});

test('blur pauses and an offline refresh restores the falling board without touching official data', async ({ page, context }, { project }) => {
  const classic = createGame('classic', { seedKey: 'unrelated-classic' });
  const daily = createGame('daily', { challengeDate: '2026-12-01' });
  const progress = { version: 2, slots: { classic, daily: { '2026-12-01': daily } }, active: 'classic',
    best: { v1: 0, v2: 0, daily: 0 }, completedDates: [], legacyStreak: { count: 0, day: null }, streak: 0 };
  const settings = { ...preferences, playerName: 'QA', metricsAck: true };
  const backend = [];
  page.on('request', request => {
    if (/blockgrid-test\.invalid|supabase/i.test(request.url())) backend.push(request.url());
  });
  await seedStorage(page, { [PROGRESS_KEY]: progress, [SETTINGS_KEY]: settings });
  await page.goto(PREVIEW);
  await activate(button(page, '開始遊戲'), project.name);
  await command(page, project.name, 'Space', '快速落下');
  await expect(page.getByTestId('falling-score')).toContainText(/\b5\b/);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(button(page, '繼續遊戲')).toBeVisible();
  const saved = (await snapshot(page)).game;
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.reload();
  await expect(button(page, '繼續遊戲')).toBeVisible();
  await expect(page.getByTestId('falling-score')).toContainText(/\b5\b/);
  expect((await snapshot(page)).game).toEqual(saved);
  const activeCells = fallingOffsets(saved.piece.shapeId, saved.piece.rotation)
    .map(([r, c]) => [r + saved.piece.row, c + saved.piece.col]);
  expect(await coords(page, 'active')).toEqual(activeCells.toSorted(([r, c], [rr, cc]) => r - rr || c - cc));
  await activate(button(page, '繼續遊戲'), project.name);
  await command(page, project.name, 'Space', '快速落下');
  await expect(page.getByTestId('falling-score')).toContainText(/\b10\b/);
  const official = await page.evaluate(({ progressKey, settingsKey }) => ({
    progress: JSON.parse(localStorage.getItem(progressKey)),
    settings: JSON.parse(localStorage.getItem(settingsKey)),
  }), { progressKey: PROGRESS_KEY, settingsKey: SETTINGS_KEY });
  expect(official).toEqual({ progress, settings });
  expect(backend).toEqual([]);
});

test('all-clear announces results and advances level with reduced motion enabled', async ({ page }, { project }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const game = opening('line2');
  game.piece = { ...game.piece, col: 0 };
  game.lines = 4;
  game.board.fill('square2', (BOARD_HEIGHT - 1) * BOARD_WIDTH + 2);
  await seedStorage(page, { [FALLING_KEY]: storedGame(game) });
  await page.goto(PREVIEW);
  await activate(button(page, '繼續遊戲'), project.name);
  await command(page, project.name, 'Space', '快速落下');
  await expect(page.getByRole('status').filter({ hasText: /全消/ })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('升到等級 2');
  await expect(page.locator('.fp-signal')).toHaveCSS('animation-name', 'none');
  await expect(page.getByTestId('falling-score')).toContainText(/\b505\b/);
  await expect(page.getByTestId('falling-lines')).toContainText(/\b5\b/);
  await expect(page.getByTestId('falling-level')).toContainText(/\b2\b/);
  await expect(cellsIn(page, 'settled')).toHaveCount(0);
});

test('blocked spawn shows a result, then a replay resets the run and preserves the personal best', async ({ page }, { project }) => {
  const game = opening('line2');
  game.piece = { ...game.piece, col: 0 };
  const nextOffsets = fallingOffsets(game.next[0]);
  const nextWidth = Math.max(...nextOffsets.map(([, col]) => col)) + 1;
  const [row, col] = nextOffsets[0];
  game.board[row * BOARD_WIDTH + col + Math.floor((BOARD_WIDTH - nextWidth) / 2)] = 'square2';
  await seedStorage(page, { [FALLING_KEY]: storedGame(game, 2) });
  await page.goto(PREVIEW);
  await activate(button(page, '繼續遊戲'), project.name);
  await command(page, project.name, 'Space', '快速落下');
  await expect(button(page, '再玩一次')).toBeVisible();
  await expect.poll(async () => (await snapshot(page)).game.status).toBe('over');
  expect((await snapshot(page)).best).toBe(5);
  await activate(button(page, '再玩一次'), project.name);
  await expect(page.getByTestId('falling-score')).toContainText(/\b0\b/);
  await expect(page.getByTestId('falling-best')).toContainText(/\b5\b/);
  await expect(cellsIn(page, 'settled')).toHaveCount(0);
});

test('a corrupt checkpoint can be replaced without breaking the compact mobile controls', async ({ page }, { project }) => {
  if (project.name === 'touch') await page.setViewportSize({ width: 320, height: 568 });
  await seedStorage(page, { [FALLING_KEY]: { version: 1, game: { board: [null] } } });
  await page.goto(PREVIEW);
  await activate(button(page, '開始遊戲'), project.name);
  const controls = ['左移', '右移', '旋轉', '加速下降', '快速落下', '暫停'].map(name => button(page, name));
  for (const control of [...controls, page.locator('.fp-head summary')]) {
    const box = await control.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    if (project.name === 'touch') expect(box.y + box.height).toBeLessThanOrEqual(568);
  }
  if (project.name === 'touch') {
    await expect(page.getByTestId('falling-board')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('falling-next')).toBeInViewport({ ratio: 1 });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
});

test('reading the preview keeps a fresh start and traps focus in the start dialog', async ({ page }) => {
  await page.goto(PREVIEW);
  const start = button(page, '開始遊戲');
  await expect(start).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button(page, '返回首頁')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(start).toBeFocused();
  await page.reload();
  await expect(start).toBeVisible();
  expect(await snapshot(page)).toBeNull();
});

// The worker is network-first for navigations and only falls back to its versioned
// shell cache when the network fails. Plant a synthetic shell in this scope's own
// cache, then prove an online reload stays fresh while an offline reload serves it.
test('offline navigation serves the version-cached shell while online reloads stay fresh', async ({ page, context }) => {
  await page.goto(PREVIEW);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

  // Overwrite the cached index.html in the single scoped cache this page owns.
  const MARKER = '<!doctype html><title>offline-marker</title><body data-offline-marker="1">cached shell</body>';
  await page.evaluate(async (html) => {
    const scope = (await navigator.serviceWorker.getRegistration()).scope;
    const key = (await caches.keys()).find((k) => k.startsWith('blockgrid-shell:' + scope + ':'));
    const cache = await caches.open(key);
    await cache.put(scope + 'index.html', new Response(html, { headers: { 'content-type': 'text/html' } }));
  }, MARKER);

  // Online: network-first returns the real app, not the planted marker.
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByTestId('falling-board')).toBeVisible();
  expect(await page.evaluate(() => document.body.dataset.offlineMarker)).toBeUndefined();

  // Offline: the fetch fails, so the worker falls back to the version-cached marker.
  await context.setOffline(true);
  await page.reload();
  await expect.poll(() => page.evaluate(() => document.body.dataset.offlineMarker)).toBe('1');
  await context.setOffline(false);
});

test('a denied preview storage key still allows a complete input and pause cycle', async ({ page }, { project }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript((key) => {
    for (const name of ['getItem', 'setItem']) {
      const original = Storage.prototype[name];
      Storage.prototype[name] = function (nameKey, ...args) {
        if (nameKey === key) throw new DOMException('Storage denied', 'SecurityError');
        return original.call(this, nameKey, ...args);
      };
    }
  }, FALLING_KEY);
  await page.goto(PREVIEW);
  await activate(button(page, '開始遊戲'), project.name);
  await command(page, project.name, 'Space', '快速落下');
  await expect(page.getByTestId('falling-score')).toContainText(/\b5\b/);
  await activate(button(page, '暫停'), project.name);
  await expect(button(page, '繼續遊戲')).toBeVisible();
  expect(errors).toEqual([]);
});

async function startWithManualClock(page, game) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await seedStorage(page, { [FALLING_KEY]: storedGame(game) });
  await page.goto(PREVIEW);
  const resume = button(page, '繼續遊戲');
  await expect(resume).toBeVisible();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 200));
  await resume.press('Enter');
  await page.clock.runFor(32);
}

async function center(control) {
  const rect = await control.boundingBox();
  if (!rect) throw new Error('The control is not visible');
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

const activeColumn = async (page) => Math.min(...(await coords(page, 'active')).map(([, col]) => col));

test('held direction repeats after a delay and stops on release', async ({ page }) => {
  await startWithManualClock(page, opening('line3'));
  const right = await center(button(page, '右移'));
  await page.mouse.move(right.x, right.y);
  await page.mouse.down();
  expect(await activeColumn(page)).toBe(3);
  await page.clock.runFor(150);
  expect(await activeColumn(page)).toBe(3);
  await page.clock.runFor(65);
  expect(await activeColumn(page)).toBe(4);
  await page.mouse.up();
  await page.clock.runFor(250);
  expect(await activeColumn(page)).toBe(4);

  // The ordinary click synthesized after pointerup never adds a bonus step.
  await button(page, '左移').press('Enter');
  expect(await activeColumn(page)).toBe(3);
});

test('B waits for release, cancels on slide-off and commits exactly once inside', async ({ page }) => {
  await startWithManualClock(page, opening('line3'));
  const drop = await center(button(page, '快速落下'));
  await page.mouse.move(drop.x, drop.y);
  await page.mouse.down();
  await page.clock.runFor(250);
  expect((await snapshot(page)).game.lockCount).toBe(0);
  await page.mouse.move(2, 2, { steps: 3 });
  await page.mouse.move(drop.x, drop.y);
  await page.mouse.up();
  expect((await snapshot(page)).game.lockCount).toBe(0);

  await page.mouse.down();
  expect((await snapshot(page)).game.lockCount).toBe(0);
  await page.mouse.up();
  expect((await snapshot(page)).game.lockCount).toBe(1);
});

test('releasing a B held across a natural lock leaves the next piece alone', async ({ page }) => {
  const game = opening('line3');
  game.piece = { ...game.piece, row: BOARD_HEIGHT - 1 };
  game.groundedMs = 550;
  await startWithManualClock(page, game);
  const drop = await center(button(page, '快速落下'));
  await page.mouse.move(drop.x, drop.y);
  await page.mouse.down();
  await page.clock.runFor(200);
  expect((await snapshot(page)).game.lockCount).toBe(1);
  await page.mouse.up();
  expect((await snapshot(page)).game.lockCount).toBe(1);
});

test('opening Settings or pausing ends a direction hold', async ({ page }) => {
  await startWithManualClock(page, opening('line3'));
  const right = await center(button(page, '右移'));
  await page.mouse.move(right.x, right.y);
  await page.mouse.down();
  expect(await activeColumn(page)).toBe(3);
  const settings = page.locator('.fp-settings-toggle');
  // Open and close in the same task, before an asynchronous toggle listener.
  const [opened, closed] = await settings.evaluate(summary => {
    const details = summary.closest('details');
    summary.click();
    const opened = details.open;
    summary.click();
    return [opened, !details.open];
  });
  expect([opened, closed]).toEqual([true, true]);
  await page.clock.runFor(300);
  expect(await activeColumn(page)).toBe(3);
  await page.mouse.up();

  await page.mouse.down();
  expect(await activeColumn(page)).toBe(4);
  await button(page, '暫停').press('Enter');
  await button(page, '繼續遊戲').press('Enter');
  await page.clock.runFor(300);
  expect(await activeColumn(page)).toBe(4);
  await page.mouse.up();
});

test('two real touch pointers can hold a direction and rotate together', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium CDP emits simultaneous trusted touch pointers.');
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithManualClock(page, opening('line3'));
  const client = await context.newCDPSession(page);
  try {
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const right = { ...(await center(button(page, '右移'))), id: 1 };
    const rotate = { ...(await center(button(page, '旋轉'))), id: 2 };
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] });
    expect(await activeColumn(page)).toBe(3);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right, rotate] });
    expect((await coords(page, 'active')).map(([, col]) => col)).toEqual([3, 3, 3]);
    await page.clock.runFor(225);
    expect((await coords(page, 'active')).map(([, col]) => col)).toEqual([4, 4, 4]);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.clock.runFor(250);
    expect((await coords(page, 'active')).map(([, col]) => col)).toEqual([4, 4, 4]);
  } finally {
    await client.detach();
  }
});

for (const language of ['zh-Hant', 'en']) {
  test(`dual-thumb controls and next pieces fit a phone in both orientations (${language})`, async ({ page }) => {
    const en = language === 'en';
    await seedStorage(page, { [SETTINGS_KEY]: { ...preferences, language } });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(PREVIEW);
    await button(page, en ? 'Start' : '開始遊戲').click();

    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [568, 320]]) {
      await page.setViewportSize({ width, height });
      const board = page.getByTestId('falling-board');
      const controls = page.locator('.fp-controls button');
      await expect(board).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('falling-next')).toBeInViewport({ ratio: 1 });
      await expect(controls).toHaveCount(5);
      for (const control of await controls.all()) {
        await expect(control).toBeInViewport({ ratio: 1 });
        const box = await control.boundingBox();
        expect(box.width).toBeGreaterThanOrEqual(48);
        expect(box.height).toBeGreaterThanOrEqual(48);
      }
      const boxes = await Promise.all([
        en ? 'Left' : '左移', en ? 'Right' : '右移', en ? 'Soft drop' : '加速下降',
        en ? 'Rotate' : '旋轉', en ? 'Hard drop' : '快速落下',
      ].map(label => button(page, label).boundingBox()));
      const [left, right, down, rotate, drop] = boxes;
      expect(left.x + left.width).toBeLessThan(right.x);
      expect(left.y + left.height).toBeLessThan(down.y);
      expect(down.x + down.width).toBeLessThan(rotate.x);
      expect(rotate.y + rotate.height).toBeLessThan(drop.y);
      if (width < height) {
        expect((await board.boundingBox()).y + (await board.boundingBox()).height).toBeLessThan(left.y);
      } else {
        expect((await board.boundingBox()).x + (await board.boundingBox()).width).toBeLessThan(left.x);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}
