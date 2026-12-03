/** TC-21: zero axe-core violations, plus colour-independence and contrast checks. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { bookAsSomeoneElse, firstShowId, resetDemo, seat } from './helpers';

test.beforeEach(async ({ request }) => resetDemo(request));

test('show list has no accessibility violations', async ({ page }) => {
  await page.goto('/');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test('seat map has no accessibility violations, in every seat state', async ({ page, request }) => {
  const showId = await firstShowId(request);
  await bookAsSomeoneElse(request, showId, ['F1', 'F2']);
  await page.goto(`/show/${showId}`);
  await seat(page, 'G8').click();
  await seat(page, 'G9').click();

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
});

test('every seat state is distinguishable without colour', async ({ page, request }) => {
  const showId = await firstShowId(request);
  await bookAsSomeoneElse(request, showId, ['F1']);
  await page.goto(`/show/${showId}`);
  await seat(page, 'G8').click();

  // Each state must differ in glyph or border style, not just fill colour.
  const signature = (label: string) =>
    seat(page, label).evaluate((el) => {
      const cs = getComputedStyle(el);
      return `${el.textContent?.trim()}|${cs.borderTopStyle}|${cs.borderTopWidth}`;
    });
  const available = await signature('G10');
  const selected = await signature('G8');
  const booked = await signature('F1');
  expect(new Set([available.replace(/^\d+/, 'N'), selected, booked]).size).toBe(3);
});
