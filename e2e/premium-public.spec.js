import { test, expect } from '@playwright/test';
import { UX_EVENTS } from '../src/telemetry.js';

const PUBLIC = 'https://yulife1289-dev.github.io/blockgrid-web/';
const LOCAL = 'http://127.0.0.1:4189';

// The browser never reaches the real Pages service: every request to the public
// origin is served by the local preview build via route.fetch, so location stays on
// the public host (which gates the launch) while assets come from 127.0.0.1. Service
// workers are blocked so the offline cache can't shadow the forwarded assets.
test.use({ serviceWorkers: 'block', baseURL: PUBLIC });

test('public launch opens for a guest, previews on the 8x8 board, loads the ranking, emits no UX insights', async ({ page }) => {
  const rankingGets = [];
  const telemetryPosts = [];
  await page.route('**/*', route => route.abort());
  // Mock Supabase (the preserved production config points at blockgrid-test.invalid):
  // GET returns a ranking row; capture telemetry inserts to prove UX insights stay off.
  await page.route('https://blockgrid-test.invalid/**', (route) => {
    const req = route.request();
    if (req.method() === 'GET' && req.url().includes('leaderboard_entries')) {
      rankingGets.push(req.url());
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify([{ id: 1, player_name: 'Ace', score: 999, created_at: '2026-12-29T00:00:00Z' }]) });
    }
    if (req.method() === 'POST' && req.url().includes('telemetry_events')) {
      try { telemetryPosts.push(req.postDataJSON()); } catch { telemetryPosts.push({}); }
      return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  // Forward the public origin to the local preview server.
  await page.route('https://yulife1289-dev.github.io/**', async (route) => {
    const local = route.request().url().replace('https://yulife1289-dev.github.io', LOCAL);
    await route.fulfill({ response: await route.fetch({ url: local, maxRedirects: 0 }) });
  });

  await page.goto(PUBLIC);

  // Guest opening: the home screen is reachable with no name gate.
  await expect(page.getByRole('button', { name: '開始經典模式' })).toBeVisible();

  // A GET loads the ranking.
  await page.getByRole('button', { name: '排行榜' }).first().click();
  await expect.poll(() => rankingGets.length).toBeGreaterThan(0);
  await expect(page.locator('.leaderboard-list')).toBeVisible();
  await page.keyboard.press('Escape');

  // Live placement preview on the 8x8 board.
  await page.getByRole('button', { name: '開始經典模式' }).click();
  await expect(page.locator('.board')).toBeVisible();
  expect(await page.locator('.board-cell').count()).toBe(64);
  await page.locator('.tray-piece').first().click();
  await page.locator('[data-row="0"][data-col="0"]').focus();
  await expect(page.locator('.preview-valid')).not.toHaveCount(0);
  await expect(page.locator('.prediction')).toContainText('+');
  await page.locator('[data-row="0"][data-col="0"]').click();
  await expect.poll(() => telemetryPosts.some(event => event?.event_type === 'first_move')).toBe(true);

  // Public host is not loopback, so no gameplay insight ever leaves the browser.
  const uxTypes = telemetryPosts.map((e) => e?.event_type).filter((type) => UX_EVENTS.has(type));
  expect(uxTypes).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('blockgrid-telemetry-queue-ux'))).toBeNull();
});

// Same fake-Pages forwarding + network isolation as above, on a standard phone
// viewport so touch/scroll assertions are meaningful.
test.describe('falling blocks reachable from the guest homepage', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  const forwardPublic = async (page) => {
    await page.route('**/*', route => route.abort());
    await page.route('https://blockgrid-test.invalid/**', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await page.route('https://yulife1289-dev.github.io/**', async (route) => {
      const local = route.request().url().replace('https://yulife1289-dev.github.io', LOCAL);
      await route.fulfill({ response: await route.fetch({ url: local, maxRedirects: 0 }) });
    });
  };

  const expectFallingMode = async (page) => {
    await expect(page.getByTestId('falling-board')).toBeVisible();
    expect(await page.locator('.fp-cell').count()).toBe(128);
    await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible();
  };

  test('touch and keyboard both open the isolated falling mode, path preserved', async ({ page }) => {
    await forwardPublic(page);
    await page.goto(PUBLIC);

    const falling = page.getByRole('button', { name: '落下方塊' });
    await expect(falling).toBeVisible();
    // On a standard phone the new button sits above the fold — no scrolling needed.
    expect(await falling.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    })).toBe(true);

    // Touch activation; the relative nav keeps /blockgrid-web/ and only adds the query.
    await falling.tap();
    await expect(page).toHaveURL(/\/blockgrid-web\/\?preview=falling$/);
    await expectFallingMode(page);

    // Return to a visible Home mode list.
    await page.getByRole('button', { name: '返回首頁' }).click();
    await expect(page.getByRole('button', { name: '開始經典模式' })).toBeVisible();

    // Keyboard activation of the same button.
    const fallingAgain = page.getByRole('button', { name: '落下方塊' });
    await fallingAgain.focus();
    await page.keyboard.press('Enter');
    await expectFallingMode(page);
  });

  // The base URL auto-resumes a saved active game straight to the gameplay
  // screen, which had no falling entrance. Verify the in-game header control
  // reaches falling, returns to the Home mode list (no auto-resume), and leaves
  // the classic session intact and resumable.
  test('in-game falling entry clears resume yet keeps the classic session (320 wide)', async ({ page }) => {
    await forwardPublic(page);
    await page.goto(PUBLIC);

    // Start a classic game and place one piece so a real active game is saved.
    await page.getByRole('button', { name: '開始經典模式' }).click();
    await expect(page.locator('.board')).toBeVisible();
    await page.locator('.tray-piece').first().click();
    await page.locator('[data-row="0"][data-col="0"]').click();

    const saved = await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('blockgrid-progress-v2'));
      return { active: p.active, gameId: p.slots.classic.gameId, score: p.slots.classic.score };
    });
    expect(saved.active).toBe('classic');
    expect(saved.score).toBeGreaterThan(0);

    // Reload the base URL: the saved active game auto-opens the gameplay screen.
    await page.goto(PUBLIC);
    await page.setViewportSize({ width: 320, height: 568 }); // narrowest supported board width
    await expect(page.locator('.board')).toBeVisible();

    // The always-available header control is present and within the viewport.
    const falling = page.getByRole('button', { name: '落下方塊' });
    await expect(falling).toBeVisible();
    expect(await falling.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44
        && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
    })).toBe(true);

    // No overlap at 320: the logotype's right edge sits left of the entry, and the
    // entry's right edge sits left of (or at) the header action cluster.
    const edges = await page.evaluate(() => {
      const right = (sel) => document.querySelector(sel).getBoundingClientRect().right;
      const left = (sel) => document.querySelector(sel).getBoundingClientRect().left;
      return { brandRight: right('.brand-name'), entryLeft: left('.falling-entry'),
        entryRight: right('.falling-entry'), actionsLeft: left('.header-actions') };
    });
    expect(edges.brandRight).toBeLessThan(edges.entryLeft);
    expect(edges.entryRight).toBeLessThanOrEqual(edges.actionsLeft);
    await expect(page.getByRole('button', { name: '設定', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '暫停', exact: true })).toBeVisible();

    // Tap it: the active-slot pointer is dropped and we route to falling.
    await falling.tap();
    await expect(page).toHaveURL(/\/blockgrid-web\/\?preview=falling$/);
    await expectFallingMode(page);

    // Returning lands on the Home mode list, not back inside the game.
    await page.getByRole('button', { name: '返回首頁' }).click();
    await expect(page.locator('.home-screen')).toBeVisible();
    await expect(page.locator('.board')).toHaveCount(0);
    const resume = page.getByRole('button', { name: /繼續遊戲/ }).first();
    await expect(resume).toBeVisible();

    // The classic session survived: resume it with the same game id and score.
    await resume.click();
    await expect(page.locator('.board')).toBeVisible();
    const resumed = await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('blockgrid-progress-v2'));
      return { gameId: p.slots.classic.gameId, score: p.slots.classic.score };
    });
    expect(resumed.gameId).toBe(saved.gameId);
    expect(resumed.score).toBe(saved.score);
  });
});

test('the public flag applies only to the official origin and path', async ({ page }) => {
  const urls = [
    'https://yulife1289-dev.github.io:8443/blockgrid-web/',
    'https://yulife1289-dev.github.io/other/',
    'https://example.github.io/blockgrid-web/',
  ];
  const origins = new Set(urls.map(url => new URL(url).origin));
  // Keep one interceptor alive for the whole test. Requests from an outgoing
  // page can still be pending while the next navigation starts.
  await page.route('**/*', async route => {
    const request = route.request();
    const requested = new URL(request.url());
    if (request.method() !== 'GET' || !origins.has(requested.origin)) return route.abort();
    const pathname = request.isNavigationRequest() ? '/blockgrid-web/' : requested.pathname;
    if (!pathname.startsWith('/blockgrid-web/')) return route.abort();
    const response = await route.fetch({ url: LOCAL + pathname, maxRedirects: 0 });
    return route.fulfill({ response });
  });
  for (const url of urls) {
    await page.goto(url);
    await expect(page.locator('.name-form')).toBeVisible();
    await expect(page.locator('.premium')).toHaveCount(0);
  }
});
