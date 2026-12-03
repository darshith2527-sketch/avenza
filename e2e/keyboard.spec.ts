/**
 * TC-18 / TC-19 / TC-20 in a real browser, keyboard only. No pointer events.
 */
import { expect, test } from '@playwright/test';
import { announced, bookAsSomeoneElse, firstShowId, focusedSeat, resetDemo, seat } from './helpers';

test.beforeEach(async ({ request }) => resetDemo(request));

test('the seat map is ONE tab stop, not 200', async ({ page, request }) => {
  await page.goto(`/show/${await firstShowId(request)}`);
  await expect(page.getByRole('grid')).toBeVisible();

  const tabbableSeats = await page.locator('[role="grid"] button[tabindex="0"]').count();
  expect(tabbableSeats).toBe(1);
  const allSeats = await page.locator('[role="grid"] button').count();
  expect(allSeats).toBe(197); // 200 minus 3 blocked, which are not buttons at all
});

test('TC-18: select seats, move, deselect and clear — keyboard only', async ({ page, request }) => {
  await page.goto(`/show/${await firstShowId(request)}`);

  // Tab from the top of the page until focus enters the grid.
  for (let i = 0; i < 15 && !(await focusedSeat(page)); i++) await page.keyboard.press('Tab');
  expect(await focusedSeat(page)).toBe('A1');

  await page.keyboard.press('ArrowDown'); // B1
  await page.keyboard.press('ArrowDown'); // C1 is blocked → nearest valid in row C
  expect(await focusedSeat(page)).toBe('C3');

  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); // to G3
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight'); // G8
  expect(await focusedSeat(page)).toBe('G8');

  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press(' '); // Space works too
  await expect(seat(page, 'G8')).toHaveAttribute('aria-pressed', 'true');
  await expect(seat(page, 'G9')).toHaveAttribute('aria-pressed', 'true');
  await expect(await announced(page)).toHaveText(/G9 selected\. 2 seats chosen, total \d+ rupees\./);
  await expect(page.getByRole('list', { name: 'Selected seats' }).getByRole('listitem')).toHaveCount(2);

  await page.keyboard.press('Enter'); // toggle G9 off again
  await expect(seat(page, 'G9')).toHaveAttribute('aria-pressed', 'false');
  await expect(await announced(page)).toHaveText(/G9 removed\. 1 seat chosen/);

  await page.keyboard.press('Escape');
  await expect(seat(page, 'G8')).toHaveAttribute('aria-pressed', 'false');
  await expect(await announced(page)).toHaveText('Selection cleared.');
});

test('Home, End and Ctrl+Home/End jump to row and hall edges', async ({ page, request }) => {
  await page.goto(`/show/${await firstShowId(request)}`);
  await seat(page, 'E10').focus();

  await page.keyboard.press('End');
  expect(await focusedSeat(page)).toBe('E20');
  await page.keyboard.press('Home');
  expect(await focusedSeat(page)).toBe('E1');
  await page.keyboard.press('Control+End');
  expect(await focusedSeat(page)).toBe('K19'); // K20 is blocked
  await page.keyboard.press('Control+Home');
  expect(await focusedSeat(page)).toBe('A1');
});

test('arrow keys do not scroll the page out from under the user', async ({ page, request }) => {
  await page.goto(`/show/${await firstShowId(request)}`);
  await seat(page, 'A1').focus();
  const before = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('a booked seat is reachable, cannot be selected, and says why', async ({ page, request }) => {
  const showId = await firstShowId(request);
  await bookAsSomeoneElse(request, showId, ['D5']);
  await page.goto(`/show/${showId}`);

  await seat(page, 'D4').focus();
  await page.keyboard.press('ArrowRight');
  expect(await focusedSeat(page)).toBe('D5');
  await expect(seat(page, 'D5')).toHaveAttribute('aria-disabled', 'true');
  await expect(seat(page, 'D5')).toHaveAccessibleName(/already booked$/);

  await page.keyboard.press('Enter');
  await expect(await announced(page)).toHaveText('Row D seat 5 is already booked.');
  await expect(page.getByRole('list', { name: 'Selected seats' })).toHaveCount(0);
});

test('the 9th seat is refused with an assertive announcement', async ({ page, request }) => {
  await page.goto(`/show/${await firstShowId(request)}`);
  await seat(page, 'A1').focus();
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.getByRole('list', { name: 'Selected seats' }).getByRole('listitem')).toHaveCount(8);
  await expect(await announced(page, 'assertive')).toHaveText('You can book up to 8 seats at a time.');
});
