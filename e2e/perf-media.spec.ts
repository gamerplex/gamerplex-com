import { test, expect } from '@playwright/test';

// Home banners ship as small WebP <img> (LCP-preloadable); the shop must not jump when the offer loads.

test('home game cards load WebP banners, first one high priority', async ({ page }) => {
  await page.goto('/');
  const first = page.locator('.gl-card-img img').first();
  await expect(first).toHaveAttribute('src', /\/games\/[^/]+\/banner\.webp$/);
  await expect(first).toHaveAttribute('fetchpriority', 'high');
  await expect.poll(() => first.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBeTruthy();
  for (const g of ['cyber-snake', 'magic-chess', 'blockwords', 'flipball']) {
    const r = await page.request.get(`/games/${g}/banner.webp`);
    expect(r.status(), g).toBe(200);
    expect((await r.body()).length, `${g} under 60 KB`).toBeLessThan(60_000);
  }
});

test('shop layout shift stays small while the offer loads', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as any) if (!e.hadRecentInput) (window as any).__cls += e.value; })
      .observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/shop', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as any).__cls)).toBeLessThan(0.1);
});
