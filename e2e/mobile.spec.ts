/** TC-22 (layout half): the map stays usable at 360px. Phase 9 adds the full flow. */
import { expect, test } from '@playwright/test';
import { firstShowId, resetDemo, seat } from './helpers';

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
test.beforeEach(async ({ request }) => resetDemo(request));

test('seats keep 44px touch targets; the map scrolls, the page does not', async ({ page, request }) => {
  await page.goto(`/show/${await firstShowId(request)}`);

  const box = await seat(page, 'F8').boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);

  // The PAGE must not scroll sideways. Measured against the DEVICE width (360),
  // not window.innerWidth: on a phone, an overflowing page widens the layout
  // viewport itself, so innerWidth grows with the bug and the comparison passes
  // vacuously. That exact false pass happened before this check was fixed.
  const layout = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(layout.innerWidth).toBe(360);
  expect(layout.scrollWidth).toBeLessThanOrEqual(360);
  // …the MAP must.
  const scroller = page.getByTestId('map-scroller');
  const canScroll = await scroller.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(canScroll).toBe(true);
});

test('row labels stay visible while the map is scrolled sideways', async ({ page, request }) => {
  await page.goto(`/show/${await firstShowId(request)}`);
  const scroller = page.getByTestId('map-scroller');
  await scroller.evaluate((el) => el.scrollTo({ left: 600 }));
  const label = page.getByRole('rowheader', { name: 'F' });
  const box = await label.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x).toBeLessThan(40);
});

test('tapping a seat selects it', async ({ page, request }) => {
  await page.goto(`/show/${await firstShowId(request)}`);
  await seat(page, 'F3').tap();
  await expect(seat(page, 'F3')).toHaveAttribute('aria-pressed', 'true');
});

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false });

  test('the whole hall fits at laptop width without scrolling', async ({ page, request }) => {
    await page.goto(`/show/${await firstShowId(request)}`);
    const scroller = page.getByTestId('map-scroller');
    const overflow = await scroller.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(seat(page, 'A20')).toBeInViewport();
  });
});
