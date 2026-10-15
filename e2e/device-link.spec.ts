import { test, expect, type Page } from '@playwright/test';

// /link: approve a desktop app's device code. Identity API is mocked; asserts the UI contract.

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

const DEVICE = {
  deviceName: 'Johnny Desktop',
  os: 'Windows 11',
  client: 'gamerplex-launcher',
  clientName: 'Gamerplex Launcher',
  city: 'Davao',
  country: 'PH',
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
};

const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockIdentity(page: Page, signedIn: boolean) {
  await page.route('**/api/auth/me', (r) => r.fulfill(signedIn ? json({ user: USER }) : json({ error: 'unauthenticated' }, 401)));
  await page.route('**/api/flipcash/intent', (r) => r.fulfill(json({ payUrl: 'https://example.invalid/pay' })));
}

async function mockDevice(page: Page, validCode: string) {
  const decisions: Array<{ user_code: string; decision: string }> = [];
  await page.route('**/api/auth/device/lookup**', (r) => {
    const code = new URL(r.request().url()).searchParams.get('user_code');
    return r.fulfill(code === validCode ? json(DEVICE) : json({ error: 'not_found' }, 404));
  });
  await page.route('**/api/auth/device/approve', (r) => {
    const body = r.request().postDataJSON() as { user_code: string; decision: string };
    decisions.push(body);
    return r.fulfill(json({ ok: true, status: body.decision === 'approve' ? 'approved' : 'denied' }));
  });
  return decisions;
}

test.describe('/link device approval', () => {
  test('signed out: the three-door sign-in comes first', async ({ page }) => {
    await mockIdentity(page, false);
    const decisions = await mockDevice(page, 'BCDF-GHJK');
    await page.goto('/link?code=BCDF-GHJK');

    await expect(page.getByTestId('link-signin')).toBeVisible();
    await expect(page.getByTestId('signin-flipcash')).toBeVisible();
    await expect(page.getByTestId('signin-email')).toBeVisible();
    await expect(page.getByTestId('link-device')).toHaveCount(0);
    expect(decisions).toHaveLength(0);
  });

  test('signed in: shows the device and the warning, then approves', async ({ page }) => {
    await mockIdentity(page, true);
    const decisions = await mockDevice(page, 'BCDF-GHJK');
    await page.goto('/link?code=bcdf-ghjk');

    const dev = page.getByTestId('link-device');
    await expect(dev).toBeVisible();
    await expect(dev).toContainText('Johnny Desktop');
    await expect(dev).toContainText('Windows 11');
    await expect(dev).toContainText('Gamerplex Launcher');
    await expect(dev).toContainText('Davao, PH');
    await expect(dev).toContainText('just now');
    await expect(page.getByTestId('link-warning')).toHaveText(
      'Only approve if YOU just started this on your own computer. Never approve a code someone sent you.',
    );

    await page.getByTestId('link-approve').click();
    await expect(page.getByTestId('link-result')).toContainText('Device approved');
    expect(decisions).toEqual([{ user_code: 'BCDF-GHJK', decision: 'approve' }]);
  });

  test('typed code → deny', async ({ page }) => {
    await mockIdentity(page, true);
    const decisions = await mockDevice(page, 'BCDF-GHJK');
    await page.goto('/link');

    await page.getByTestId('link-code-input').fill('bcdfghjk');
    await expect(page.getByTestId('link-code-input')).toHaveValue('BCDF-GHJK');
    await page.getByTestId('link-lookup').click();
    await expect(page.getByTestId('link-device')).toBeVisible();
    await page.getByTestId('link-deny').click();
    await expect(page.getByTestId('link-result')).toContainText('Sign-in denied');
    expect(decisions).toEqual([{ user_code: 'BCDF-GHJK', decision: 'deny' }]);
  });

  test('an invalid code shows an error and no device', async ({ page }) => {
    await mockIdentity(page, true);
    const decisions = await mockDevice(page, 'BCDF-GHJK');
    await page.goto('/link?code=ZZZZ-ZZZZ');

    await expect(page.getByTestId('link-error')).toContainText('not valid or has expired');
    await expect(page.getByTestId('link-device')).toHaveCount(0);
    await expect(page.getByTestId('link-code-input')).toBeVisible();
    expect(decisions).toHaveLength(0);
  });
});
