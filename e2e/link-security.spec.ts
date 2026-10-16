import { test, expect, type Page } from '@playwright/test';

// /link + /profile attacks: framing (clickjacked Approve), code leaking via Referer, open redirect via ?then=.

const USER = {
  id: 'u-1',
  email: null,
  emailVerified: false,
  handle: 'player',
  bio: null,
  walletAddress: null,
  handleOnChain: false,
  createdAt: '2026-10-01T00:00:00Z',
};

async function signedIn(page: Page) {
  await page.route('**/api/auth/me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: USER }) }));
  await page.route('**/api/auth/device/lookup**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' }));
}

test.describe('link page hardening', () => {
  for (const path of ['/link?code=BCDF-GHJK', '/profile']) {
    test(`${path} cannot be framed and sends no Referer`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
      const h = res.headers();
      expect(h['x-frame-options']).toBe('DENY');
      expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(h['referrer-policy']).toBe('no-referrer');
    });
  }

  for (const then of ['https://evil.example/x', '//evil.example', 'javascript:alert(1)', 'desktop@evil.example', ' desktop']) {
    test(`?then=${then} never leaves gamerplex`, async ({ page }) => {
      await signedIn(page);
      const offsite: string[] = [];
      page.on('request', (r) => {
        if (r.isNavigationRequest() && new URL(r.url()).hostname !== 'localhost') offsite.push(r.url());
      });
      await page.goto(`/link?then=${encodeURIComponent(then)}`);
      await expect(page.getByTestId('link-code-input')).toBeVisible();
      expect(new URL(page.url()).pathname).toBe('/link');
      expect(offsite).toEqual([]);
    });
  }

  test('?then=desktop goes only to the fixed authorize URL, with no query', async ({ page }) => {
    await signedIn(page);
    let hit: string | null = null;
    await page.route('**/desktop/authorize**', (r) => {
      hit = r.request().url();
      return r.fulfill({ status: 200, contentType: 'text/html', body: '<p>authorize</p>' });
    });
    await page.goto('/link?then=desktop&code=BCDF-GHJK');
    await expect(page.getByText('authorize')).toBeVisible();
    expect(hit).not.toBeNull();
    const u = new URL(hit!);
    expect(u.pathname).toBe('/desktop/authorize');
    expect(u.search).toBe('');
    expect(u.hostname).toMatch(/^(auth\.gamerplex\.com|localhost|127\.0\.0\.1)$/);
  });
});
