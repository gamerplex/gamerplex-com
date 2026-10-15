import { test, expect, type Page } from '@playwright/test';

// Profile "Your devices": list, revoke one, revoke all, empty + error states. Identity API is mocked.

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

const LAUNCHER = {
  id: '0b6f9d0e-1111-4222-8333-444455556666',
  deviceName: 'Johnny Desktop',
  os: 'Windows 11',
  app: 'launcher',
  createdAt: '2026-10-01T03:00:00Z',
  lastSeenAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  lastIp: '203.0.113.7',
  city: 'Davao',
  country: 'PH',
};

const OMEGA = {
  id: '1c7fae1f-2222-4333-8444-555566667777',
  deviceName: 'Studio Mac',
  os: 'macOS 26',
  app: 'omega-3d',
  createdAt: '2026-10-10T03:00:00Z',
  lastSeenAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
  lastIp: '198.51.100.9',
  city: 'unknown',
  country: 'unknown',
};

const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockProfile(page: Page, devices: unknown[] | 'error') {
  const calls = { revoke: [] as string[], revokeAll: 0 };
  let list = devices === 'error' ? [] : [...(devices as Array<{ id: string }>)];
  await page.route('**/api/auth/me', (r) => r.fulfill(json({ user: USER })));
  await page.route('**/api/auth/credits', (r) => r.fulfill(json({ credits: { total: 0, lifetimeEarned: 0, perApp: [] } })));
  await page.route('**/api/scores/**', (r) => r.fulfill(json({ leaderboard: [], activity: [] })));
  await page.route('**/api/referrals/**', (r) => r.fulfill(json({ leaderboard: [] })));
  await page.route('**/oc/me', (r) => r.fulfill(json({ ok: false }, 401)));
  await page.route('**/api/auth/devices', (r) =>
    r.fulfill(devices === 'error' ? json({ error: 'boom' }, 500) : json({ devices: list })),
  );
  await page.route('**/api/auth/devices/revoke', (r) => {
    const { id } = r.request().postDataJSON() as { id: string };
    calls.revoke.push(id);
    list = list.filter((d) => d.id !== id);
    return r.fulfill(json({ ok: true }));
  });
  await page.route('**/api/auth/devices/revoke-all', (r) => {
    calls.revokeAll += 1;
    const n = list.length;
    list = [];
    return r.fulfill(json({ ok: true, revoked: n }));
  });
  return calls;
}

test.describe('/profile Your devices', () => {
  test('lists devices with app, OS, times and city, never the IP', async ({ page }) => {
    await mockProfile(page, [LAUNCHER, OMEGA]);
    await page.goto('/profile');

    const panel = page.getByTestId('devices');
    await expect(panel.getByTestId('device-row')).toHaveCount(2);
    const [first, second] = [panel.getByTestId('device-row').nth(0), panel.getByTestId('device-row').nth(1)];
    await expect(first).toContainText('Johnny Desktop');
    await expect(first).toContainText('Gamerplex Launcher');
    await expect(first).toContainText('Windows 11');
    await expect(first).toContainText('near Davao, PH');
    await expect(first).toContainText('Last seen 5 min ago');
    await expect(first).toContainText('Signed in');
    await expect(second).toContainText('Omega City');
    await expect(second).toContainText('macOS 26');
    await expect(second).not.toContainText('near');
    await expect(second).not.toContainText('unknown');

    const html = await page.content();
    expect(html).not.toContain('203.0.113.7');
    expect(html).not.toContain('198.51.100.9');
  });

  test('revoke one: confirm, cancel returns focus, then confirm removes it', async ({ page }) => {
    const calls = await mockProfile(page, [LAUNCHER, OMEGA]);
    await page.goto('/profile');
    const panel = page.getByTestId('devices');

    const revoke = panel.getByRole('button', { name: 'Revoke Johnny Desktop' });
    await revoke.click();
    const yes = panel.getByRole('button', { name: 'Yes, sign out' });
    await expect(yes).toBeFocused();
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await expect(panel.getByRole('button', { name: 'Revoke Johnny Desktop' })).toBeFocused();
    expect(calls.revoke).toHaveLength(0);

    await panel.getByRole('button', { name: 'Revoke Johnny Desktop' }).click();
    await panel.getByRole('button', { name: 'Yes, sign out' }).click();
    await expect(panel.getByTestId('devices-notice')).toHaveText('Johnny Desktop is signed out.');
    await expect(panel.getByTestId('device-row')).toHaveCount(1);
    await expect(panel.getByTestId('device-row')).toContainText('Studio Mac');
    expect(calls.revoke).toEqual([LAUNCHER.id]);
  });

  test('sign out all desktop devices, with confirm', async ({ page }) => {
    const calls = await mockProfile(page, [LAUNCHER, OMEGA]);
    await page.goto('/profile');
    const panel = page.getByTestId('devices');

    await panel.getByRole('button', { name: 'Sign out all desktop devices' }).click();
    await expect(panel).toContainText('Sign out all 2 desktop devices?');
    await panel.getByRole('button', { name: 'Yes, sign out all' }).click();
    await expect(panel.getByTestId('devices-notice')).toHaveText('All desktop devices are signed out.');
    await expect(panel.getByTestId('devices-empty')).toBeVisible();
    expect(calls.revokeAll).toBe(1);
  });

  test('empty state links to the launcher download', async ({ page }) => {
    await mockProfile(page, []);
    await page.goto('/profile');
    const empty = page.getByTestId('devices-empty');
    await expect(empty).toContainText('No desktop devices.');
    await expect(empty.getByRole('link', { name: 'Get the launcher →' })).toHaveAttribute('href', '/download');
    await expect(page.getByRole('button', { name: 'Sign out all desktop devices' })).toHaveCount(0);
  });

  test('an API error is shown honestly with a retry', async ({ page }) => {
    await mockProfile(page, 'error');
    await page.goto('/profile');
    const err = page.getByTestId('devices-error');
    await expect(err).toContainText('Could not load your devices.');
    await expect(err.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByTestId('devices-empty')).toHaveCount(0);
    await expect(page.getByTestId('device-row')).toHaveCount(0);
  });
});
