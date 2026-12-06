import { expect, test } from '@playwright/test';

const makerUrl = 'https://www.linkedin.com/in/blessingik';

test('shows personal-use provenance and a safe maker credit without sending data off-device', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const requests: { local: boolean; method: string }[] = [];
  context.on('request', request => requests.push({
    local: new URL(request.url()).origin === 'http://127.0.0.1:4173',
    method: request.method(),
  }));
  await context.route('**/*', route => new URL(route.request().url()).origin === 'http://127.0.0.1:4173' ? route.continue() : route.abort());
  await page.goto('/');

  const header = page.locator('.site-header');
  const maker = header.getByRole('link', { name: 'jedi_dtechmaker', exact: true });
  await expect(maker).toBeVisible();
  await expect(maker).toHaveAttribute('href', makerUrl);
  await expect(maker).toHaveAttribute('target', '_blank');
  const rel = (await maker.getAttribute('rel') ?? '').split(/\s+/);
  expect(rel).toContain('noopener');
  expect(rel).toContain('noreferrer');
  await expect(header.getByText('PRIVATE BY DESIGN', { exact: true })).toBeVisible();

  const note = page.locator('.creator-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText(/personal use|for myself/i);
  await expect(note).toContainText(/(?:PDF|statement).*(?:browser|device)/i);
  await expect(note).toContainText(/(?:no|don.t|cannot|can.t).*(?:access|backend)/i);
  const chooser = page.getByLabel('Choose your OPay PDF');
  await expect(chooser).toHaveValue('');
  expect(await note.evaluate((element, input) => Boolean(element.compareDocumentPosition(input as Node) & Node.DOCUMENT_POSITION_FOLLOWING), await chooser.elementHandle())).toBe(true);

  const headerFits = () => header.evaluate(element => {
    const viewport = document.documentElement.clientWidth;
    return element.scrollWidth <= element.clientWidth && [...element.querySelectorAll('a, button, .local-badge')].every(child => {
      const box = child.getBoundingClientRect();
      return box.left >= -1 && box.right <= viewport + 1;
    });
  });
  expect(await headerFits()).toBe(true);
  await page.getByRole('button', { name: /take a look with demo data/i }).click();
  await expect(page.getByRole('heading', { name: 'Your money story' })).toBeVisible();
  await expect(maker).toBeVisible();
  expect(await headerFits()).toBe(true);
  // A plain credit link never fetches its destination merely by being rendered.
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every(request => request.local && request.method === 'GET')).toBe(true);
});
