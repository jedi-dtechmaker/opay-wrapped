import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';

// Opt-in local check. No statement paths, account details, or fixtures are committed.
const statementPath = process.env.OPAY_TEST_STATEMENT;
test('opens a supplied private OPay statement without uploading it', async ({ page, context }) => {
  test.skip(!statementPath, 'Set OPAY_TEST_STATEMENT to an on-device PDF to run this check.');
  test.setTimeout(120_000);
  const bytes = await readFile(statementPath!);
  const pages = (await PDFDocument.load(bytes)).getPageCount();
  const requests: { method: string; local: boolean }[] = [];
  context.on('request', request => requests.push({ method: request.method(), local: request.url().startsWith('http://127.0.0.1:4173/') }));
  await context.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:4173/') ? route.continue() : route.abort());
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: bytes });
  await expect(page.getByRole('heading', { name: 'Your money story' })).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('.quality-status')).toContainText(`${pages} pages read`);
  if (process.env.OPAY_EXPECT_RECONCILIATION) await expect(page.locator('.quality-status')).toHaveAttribute('data-state', process.env.OPAY_EXPECT_RECONCILIATION);
  if (process.env.OPAY_EXPECTED_ROWS) await expect(page.getByText(`Review extracted transactions (${process.env.OPAY_EXPECTED_ROWS})`)).toBeVisible();
  if (process.env.OPAY_EXPECT_MONEY_OUT) await expect(page.locator('.review-totals dd').first()).toHaveText(process.env.OPAY_EXPECT_MONEY_OUT);
  if (process.env.OPAY_EXPECT_SUMMARY_REVIEW === '1') {
    await expect(page.getByRole('heading', { name: 'Review your recap source.' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'I understand headline totals use the printed summary and detailed insights use the listed transactions.' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'See my stories ↗' })).toBeDisabled();
  }
  if (process.env.OPAY_EXPECT_RECIPIENT === '1') {
    await page.locator('.review-checkbox input').check();
    await page.getByRole('button', { name: 'See my stories ↗' }).click();
    await page.getByLabel('Choose a story').selectOption('5');
    const poster = page.getByRole('article', { name: 'Recap chapter 6', exact: true });
    // Check recognition as a boolean; never read, snapshot, or log the private name.
    expect(await poster.locator('.recipient-transfer-count').count() === 1).toBe(true);
    await expect(page.getByRole('checkbox', { name: 'Show recipient name in this story image' })).not.toBeChecked();
  }
  expect(requests.every(request => request.local && request.method === 'GET')).toBe(true);
});
