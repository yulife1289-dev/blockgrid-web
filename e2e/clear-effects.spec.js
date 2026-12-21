import { test, expect } from '@playwright/test';
import { createGame, SHAPES } from '../src/gameLogic.js';

const key = 'blockgrid-progress-v2';
const day = '2026-12-21';
const dot = id => ({ id, shape: SHAPES[0], color: 'sky' });
const cell = (page, row, col) => page.locator(`[data-row="${row}"][data-col="${col}"]`);

async function press(locator, project) {
  if (project === 'touch') await locator.tap();
  else { await locator.focus(); await locator.press('Enter'); }
}

async function seedCustom(page, g, { daily = false, language = 'en' } = {}) {
  const slot = daily ? 'daily:' + day : 'classic';
  const p = { version: 2, active: slot, slots: { classic: daily ? null : g, daily: daily ? { [day]: g } : {} },
    best: { v1: 0, v2: 0, daily: 0 }, completedDates: [], streak: 0, legacyStreak: { day: null, count: 0 } };
  await page.addInitScript(({ key, p, language }) => {
    if (sessionStorage.getItem('effects-initialized')) return;
    sessionStorage.setItem('effects-initialized', '1');
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem('blockgrid-settings', JSON.stringify({ playerName: 'QA', language, soundOn: false, hapticsOn: false, metricsAck: true }));
    localStorage.setItem('blockgrid-telemetry-optout', '1');
  }, { key, p, language });
  await page.goto('./');
}

async function seedOfficial(page, { enabled, daily = false, language = 'en' }) {
  const mode = daily ? 'daily' : 'classic';
  const g = createGame(mode, { ruleVersion: 'v1', effectsEnabled: enabled, challengeDate: daily ? day : null, dailyGoal: daily });
  g.tray = [dot('first'), dot('second')];
  g.board.fill(0, 0, 7);
  g.lines = daily ? 4 : 0;
  g.combo = 1;
  await seedCustom(page, g, { daily, language });
}

async function saved(page, daily = false) {
  return page.evaluate(({ key, daily, day }) => {
    const data = JSON.parse(localStorage.getItem(key));
    return daily ? data.slots.daily[day] : data.slots.classic;
  }, { key, daily, day });
}

test('perfect clear scores immediately, accepts the next move and never replays on resume', async ({ page }, info) => {
  await seedOfficial(page, { enabled: true });
  await press(page.locator('.tray-piece').first(), info.project.name);
  await press(cell(page, 0, 7), info.project.name);
  await expect(page.locator('.toast')).toContainText(/all clear|perfect clear/i);
  expect(await saved(page)).toMatchObject({ score: 135, combo: 2, moves: 1, board: Array(64).fill(-1) });
  await press(page.locator('.tray-piece').first(), info.project.name);
  await press(cell(page, 3, 3), info.project.name);
  expect(await saved(page)).toMatchObject({ score: 145, combo: 0, moves: 2 });
  await page.reload();
  await expect(page.locator('.toast')).toBeEmpty();
  expect((await saved(page)).board[27]).toBe(2);
});

test('fifth daily line and perfect clear share the accessible end dialog; reduced motion keeps the result', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedOfficial(page, { enabled: true, daily: true, language: 'zh-Hant' });
  await press(page.locator('.tray-piece').first(), info.project.name);
  await press(cell(page, 0, 7), info.project.name);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('status')).toContainText('全消');
  await expect(dialog.getByRole('status')).toContainText('135');
  expect(await saved(page, true)).toMatchObject({ goalReached: true, lines: 5, score: 135 });
  await press(dialog.getByRole('button', { name: '繼續挑戰' }), info.project.name);
  await expect(dialog).toHaveCount(0);
  expect((await saved(page, true)).dailyContinued).toBe(true);
});

test('control games retain ordinary clear feedback and their original score', async ({ page }, info) => {
  await seedOfficial(page, { enabled: false });
  await press(page.locator('.tray-piece').first(), info.project.name);
  await press(cell(page, 0, 7), info.project.name);
  await expect(page.locator('.toast')).toHaveText('Clear 1 · +135');
  expect((await saved(page)).effectsEnabled).toBe(false);
});

test('two moves with identical point gains each produce a fresh keyed live-region announcement', async ({ page }, info) => {
  const g = createGame('classic', { ruleVersion: 'v1', effectsEnabled: true });
  g.tray = [dot('a'), dot('b')];
  g.combo = 0;
  await seedCustom(page, g); // empty board: two lone dots each score +10 with no line clear
  const node = page.locator('.toast span');
  await press(page.locator('.tray-piece').first(), info.project.name);
  await press(cell(page, 3, 3), info.project.name);
  await expect(node).toHaveText('Placed · +10');
  const first = Number(await node.getAttribute('data-seq'));
  await press(page.locator('.tray-piece').first(), info.project.name);
  await press(cell(page, 5, 5), info.project.name);
  await expect(node).toHaveText('Placed · +10'); // same text …
  expect(Number(await node.getAttribute('data-seq'))).toBeGreaterThan(first); // … but remounted, so it re-announces
});

test('a non-terminal daily clear folds goal progress into the one official announcement, no dialog', async ({ page }, info) => {
  const g = createGame('daily', { ruleVersion: 'v1', effectsEnabled: true, challengeDate: day, dailyGoal: true });
  g.tray = [dot('first'), dot('second')];
  g.board.fill(0, 0, 7); // row 0 lacks only the last cell
  g.board[63] = 2;        // stray cell keeps the clear from being a perfect/terminal all-clear
  g.lines = 2;
  g.combo = 0;
  await seedCustom(page, g, { daily: true });
  await press(page.locator('.tray-piece').first(), info.project.name);
  await press(cell(page, 0, 7), info.project.name);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const node = page.locator('.toast span');
  await expect(node).toContainText('Cleared 1 line');
  await expect(node).toContainText('Lines 3/5');
  await expect(node).toContainText('moves left');
  const result = await saved(page, true);
  expect(result.lines).toBe(3);
  expect(result.goalReached).toBeFalsy();
});
