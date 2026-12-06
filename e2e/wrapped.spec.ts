import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function statement(options: { badDate?: boolean; pages?: number; scanned?: boolean; recipientName?: string } = {}) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < (options.pages ?? 2); index++) {
    const page = pdf.addPage([595, 842]);
    if (options.scanned) { page.drawRectangle({ x: 40, y: 400, width: 400, height: 300 }); continue; }
    const draw = (value: string, x: number, y: number) => page.drawText(value, { x, y, size: 10, font });
    ['Date', 'Description', 'Amount', 'Balance'].forEach((value, i) => draw(value, [40, 145, 370, 490][i], 750));
    if (index === 0) {
      for (const y of [730, 710]) {
        draw(options.badDate && y === 710 ? '31/02/2026' : '01/01/2026', 40, y);
        const description = options.recipientName ? `Transfer to ${options.recipientName}` : 'Private recipient example';
        page.drawText(description, { x: 145, y, size: options.recipientName ? 4.5 : 10, font });
        draw('-0.10', 370, y); draw('999.90', 490, y);
      }
    } else { draw('02/02/2026', 40, 730); draw('Synthetic receipt', 145, 730); draw('+1.00', 370, 730); draw('1000.80', 490, 730); }
    if (index === (options.pages ?? 2) - 1) { draw(`Total Money In: ${Math.max(0, (options.pages ?? 2) - 1).toFixed(2)}`, 40, 650); draw('Total Money Out: 0.20', 40, 630); }
    draw(`Page ${index + 1} of ${options.pages ?? 2}`, 40, 40);
  }
  return Buffer.from(await pdf.save());
}

test('imports a PDF when newer iterator and promise APIs are unavailable', async ({ page }) => {
  let workerPatched = false;
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, 'Iterator', { value: undefined, configurable: true, writable: true });
    Object.defineProperty(Promise, 'withResolvers', { value: undefined, configurable: true, writable: true });
  });
  await page.route('**/assets/pdf.worker*', async route => {
    workerPatched = true;
    const response = await route.fetch();
    const code = await response.text();
    await route.fulfill({ response, body: `globalThis.Iterator = undefined; Promise.withResolvers = undefined;\n${code}` });
  });
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: await statement() });
  await expect(page.getByRole('heading', { name: 'Your money story' })).toBeVisible();
  await expect(page.getByText('2 pages read · Printed totals: passed')).toBeVisible();
  expect(workerPatched).toBe(true);
});

test('a multi-page PDF stays local, preserves duplicates, and downloads an individual PNG', async ({ page, context }) => {
  const requests: { url: string; method: string }[] = [];
  context.on('request', request => requests.push({ url: request.url(), method: request.method() }));
  await context.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:4173/') ? route.continue() : route.abort());
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.screenshot({ path: '/tmp/opay-wrapped-desktop.png', fullPage: true });
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: await statement() });
  await expect(page.getByRole('heading', { name: 'Your money story' })).toBeVisible();
  await expect(page.getByText('2 pages read · Printed totals: passed')).toBeVisible();
  await expect(page.locator('.review-totals dd').first()).toHaveText('₦0.2');
  await page.getByText('Review extracted transactions (3)').click();
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'See my stories ↗' }).click();
  await page.getByLabel('Choose a story').selectOption('7');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download this story ↓' }).click();
  const downloaded = await download;
  expect(downloaded.suggestedFilename()).toBe('opay-wrapped-story-8.png');
  await downloaded.saveAs('/tmp/opay-wrapped-share.png');
  await page.getByRole('button', { name: 'Clear statement' }).click();
  await expect(page.getByLabel('Choose your OPay PDF')).toHaveValue('');
  expect(requests.every(request => request.method === 'GET' && request.url.startsWith('http://127.0.0.1:4173/'))).toBe(true);
  expect(errors).toEqual([]);
});

test('malformed rows can be downloaded with an incomplete recap warning', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'malformed.pdf', mimeType: 'application/pdf', buffer: await statement({ badDate: true }) });
  await expect(page.getByRole('button', { name: /see my stories/i })).toBeEnabled();
  await page.getByRole('button', { name: /see my stories/i }).click();
  await expect(page.getByText(/some transactions may not have been detected/i)).toBeVisible();
  await expect(page.getByRole('article', { name: 'Recap chapter 1', exact: true })).not.toContainText('may not have been detected');
  for (let chapter = 0; chapter < 8; chapter++) {
    await page.getByLabel('Choose a story').selectOption(String(chapter));
    const content = page.getByRole('article', { name: `Recap chapter ${chapter + 1}`, exact: true }).locator('.poster-content');
    expect(await content.evaluate(element => element.scrollHeight <= element.clientHeight + 1), `Chapter ${chapter + 1} must fit in the portrait`).toBe(true);
  }
  await page.getByLabel('Choose a story').selectOption('0');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download this story ↓' }).click();
  expect((await download).suggestedFilename()).toBe('opay-wrapped-story-1.png');
});

test('rejects scanned PDFs with a useful error', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: await statement({ scanned: true, pages: 1 }) });
  await expect(page.getByRole('alert')).toContainText('No supported transactions');
});

test('imports all 500 pages and includes the last transaction in reconciled totals', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'long-statement.pdf', mimeType: 'application/pdf', buffer: await statement({ pages: 500 }) });
  await expect(page.getByRole('heading', { name: 'Your money story' })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('500 pages read · Printed totals: passed')).toBeVisible();
  await expect(page.locator('.review-totals dd').nth(1)).toHaveText('₦499');
  await expect(page.locator('.review-totals dd').nth(2)).toHaveText('501');
  await page.getByText('Review extracted transactions (501)').click();
  for (let tablePage = 0; tablePage < 10; tablePage++) await page.getByRole('button', { name: 'Next rows' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody tr').last()).toContainText('Page 500, line 2');
});

test('demo stories work on a phone and with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: /take a look with demo/i }).click();
  await page.locator('.review-checkbox input').check();
  await page.getByRole('button', { name: 'See my stories ↗' }).click();
  await page.getByRole('button', { name: 'Next story →' }).click();
  await expect(page.getByRole('heading', { name: /the money was moving/i })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: '/tmp/opay-wrapped-mobile.png', fullPage: true });
});

test('all eight portrait chapters fit narrow phones and can be selected and replayed', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await page.getByRole('button', { name: /take a look with demo/i }).click();
  await page.locator('.review-checkbox input').check();
  await page.getByRole('button', { name: 'See my stories ↗' }).click();
  for (let chapter = 1; chapter <= 8; chapter++) {
    await page.getByLabel('Choose a story').selectOption(String(chapter - 1));
    const poster = page.getByRole('article', { name: `Recap chapter ${chapter}`, exact: true });
    await expect(poster).toBeVisible();
    expect(await poster.locator('.poster-content').evaluate(element => element.scrollHeight <= element.clientHeight + 1), `Chapter ${chapter} must fit inside its portrait`).toBe(true);
    await poster.screenshot({ path: `/tmp/opay-wrapped-chapter-${chapter}.png` });
  }
  await page.getByRole('button', { name: 'Replay recap ↺' }).click();
  await expect(page.getByRole('article', { name: 'Recap chapter 1', exact: true })).toBeVisible();
});

test('an explicitly revealed 80-character recipient name fits a narrow portrait', async ({ page }) => {
  const name = [16, 15, 15, 15, 15].map(length => 'A'.repeat(length)).join(' ');
  expect(name).toHaveLength(80);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'long-name.pdf', mimeType: 'application/pdf', buffer: await statement({ recipientName: name }) });
  await page.locator('.review-checkbox input').check();
  await page.getByRole('button', { name: 'See my stories ↗' }).click();
  await page.getByLabel('Choose a story').selectOption('5');
  const poster = page.getByRole('article', { name: 'Recap chapter 6', exact: true });
  await expect(poster.locator('.recipient-name-block strong')).toHaveText('A. A. A. A. A.');
  await page.getByRole('checkbox', { name: 'Show recipient name in this story image' }).check();
  await expect(poster.locator('.recipient-name-block strong')).toHaveText(name.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase()));
  expect(await poster.locator('.poster-content').evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  expect(await poster.locator('.recipient-name-block').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
