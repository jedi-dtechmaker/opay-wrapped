import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function opayStatement(walletDebitTotal = '10.00', recipientName?: string) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const first = pdf.addPage([612, 792]), second = pdf.addPage([612, 792]);
  const draw = (target: typeof first, text: string, x: number, y: number, size = 4.5) => target.drawText(text, { x, y, size, font });
  const summary = (target: typeof first, name: string, out: string, incoming: string, y: number) => {
    draw(target, name, 51, y + 20, 8);
    for (const [label, x, top, value] of [
      ['Total Debit', 219.3, y, out], ['Debit Count', 387.6, y, '1'],
      ['Total Credit', 219.3, y - 28, incoming], ['Credit Count', 387.6, y - 28, '1'],
    ] as const) { draw(target, label, x, top, 5.3); draw(target, value, x, top - 10.2, 6); }
  };
  const header = (target: typeof first, y: number) => {
    for (const [text, x] of [['Trans. Time', 56.3], ['Value Date', 123.1], ['Description', 164], ['Debit', 290.3], ['(NGN)', 303], ['Credit', 331.2], ['(NGN)', 345], ['Balance After', 372.1], ['(NGN)', 403], ['Channel', 420.5], ['Transaction Reference', 461.5]] as const) draw(target, text, x, y);
  };
  const row = (target: typeof first, y: number, day: string, debit: string, credit: string, description: string[]) => {
    for (const [text, x] of [[`${day} 12:34:56`, 56.3], [day, 123.1], [debit, 290.3], [credit, 331.2], ['999.99', 372.1], ['Wallet', 420.5], ['12345678901234567890', 461.5]] as const) draw(target, text, x, y);
    description.forEach((text, index) => draw(target, text, 164, y + (description.length - 1) * 4.5 - index * 9 - .2));
  };
  summary(first, 'Wallet Account', walletDebitTotal, '20.00', 680); header(first, 600);
  row(first, 560, '01 Dec 2026', '10.00', '--', recipientName ? [`Transfer to ${recipientName}`, '| OPay | 0123456789'] : ['MTN airtime', 'bundle']);
  row(second, 750, '02 Dec 2026', '--', '20.00', ['Received transfer']);
  summary(second, 'Savings Account', '5.00', '30.00', 670); header(second, 590);
  row(second, 560, '03 Dec 2026', '--', '30.00', ['Savings credit']);
  row(second, 540, '04 Dec 2026', '5.00', '--', ['Savings withdrawal']);
  return Buffer.from(await pdf.save());
}

async function captureCanvas(page: Page) {
  await page.addInitScript(() => {
    const texts: string[] = [];
    Object.defineProperty(window, '__shareCanvasTexts', { value: texts });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text: string, x: number, y: number, maxWidth?: number) {
      texts.push(text);
      if (maxWidth === undefined) original.call(this, text, x, y);
      else original.call(this, text, x, y, maxWidth);
    };
  });
}
async function canvasTexts(page: Page) {
  return page.evaluate(() => (window as unknown as { __shareCanvasTexts: string[] }).__shareCanvasTexts);
}

test('reads wallet and savings sections with OPay dates and continuation pages', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'opay-layout.pdf', mimeType: 'application/pdf', buffer: await opayStatement() });
  await expect(page.getByRole('heading', { name: 'Your money story' })).toBeVisible();
  await expect(page.getByText('2 pages read · Printed totals: passed')).toBeVisible();
  await expect(page.getByLabel('Account for this recap')).toHaveValue('wallet');
  await expect(page.locator('.review-totals dd').nth(0)).toHaveText('₦10');
  await expect(page.locator('.review-totals dd').nth(1)).toHaveText('₦20');
  await expect(page.locator('.review-totals dd').nth(2)).toHaveText('2');
  await page.getByText('Review extracted transactions (2)').click();
  await expect(page.getByRole('cell', { name: 'MTN airtime bundle' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '2 Dec 2026', exact: true })).toBeVisible();
  await page.locator('.review-checkbox input').check();
  await expect(page.getByRole('button', { name: 'Preview this story image ↗' })).toBeEnabled();
  await page.getByLabel('Account for this recap').selectOption('savings');
  await expect(page.locator('.review-totals dd').nth(0)).toHaveText('₦5');
  await expect(page.locator('.review-totals dd').nth(1)).toHaveText('₦30');
  await expect(page.locator('.review-totals dd').nth(2)).toHaveText('2');
  await expect(page.locator('.review-checkbox input')).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Preview this story image ↗' })).toBeDisabled();
  await expect(page.getByRole('cell', { name: '4 Dec 2026', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'MTN airtime bundle' })).toHaveCount(0);
});

test('shares printed wallet headline totals after acknowledging the row difference', async ({ page }) => {
  await captureCanvas(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'summary-difference.pdf', mimeType: 'application/pdf', buffer: await opayStatement('12.00') });
  await expect(page.getByRole('heading', { name: 'Review your recap source.' })).toBeVisible();
  await expect(page.locator('.quality-status')).toHaveAttribute('data-state', 'failed');
  await expect(page.locator('.review-totals dd').nth(0)).toHaveText('₦12');
  await expect(page.locator('.review-totals dd').nth(1)).toHaveText('₦20');
  await expect(page.locator('.review-totals dd').nth(2)).toHaveText('2');
  await expect(page.locator('.quality-details')).not.toHaveAttribute('open', '');
  await page.getByText('Compare with extracted rows', { exact: true }).click();
  const comparison = page.getByRole('region', { name: 'Printed summary differences' });
  await expect(comparison).toContainText('2 transactions');
  await expect(comparison.locator('.difference-total dd')).toHaveText('₦2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('.review-panel').screenshot({ path: '/tmp/opay-summary-review.png' });
  const acknowledge = page.getByRole('checkbox', { name: 'I understand headline totals use the printed summary and detailed insights use the listed transactions.' });
  const preview = page.getByRole('button', { name: 'Preview share image ↗' });
  await expect(acknowledge).toBeEnabled();
  await expect(preview).toBeDisabled();
  await acknowledge.check();
  await preview.click();
  await expect(page.getByRole('img', { name: /preview of .* story image/i })).toBeVisible();
  const texts = await canvasTexts(page);
  expect(texts).toContain('TOTALS FROM THE PRINTED WALLET SUMMARY');
  expect(texts).toContain('DETAILS BASED ON LISTED TRANSACTIONS');
  expect(texts).toContain('₦12');
  expect(texts).not.toContain('₦17');
  expect(texts.join(' ')).not.toContain('Savings withdrawal');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download PNG' }).click();
  await (await download).saveAs('/tmp/opay-wrapped-summary-difference.png');
  await acknowledge.uncheck();
  await expect(page.getByRole('region', { name: 'Share image preview' })).toHaveCount(0);
  await expect(preview).toBeDisabled();
});

test('previews the chosen story and reveals a recipient name only by explicit choice', async ({ page }) => {
  await captureCanvas(page);
  await page.goto('/');
  await page.getByLabel('Choose your OPay PDF').setInputFiles({ name: 'recipient-layout.pdf', mimeType: 'application/pdf', buffer: await opayStatement('10.00', 'Ada Okafor') });
  await page.getByLabel('Choose a story').selectOption('5');
  const poster = page.getByRole('article', { name: 'Recap chapter 6', exact: true });
  await expect(poster.locator('.recipient-name-block strong')).toHaveText('A. O.');
  await expect(poster).toContainText('1 transfer. One familiar name.');
  const reveal = page.getByRole('checkbox', { name: 'Show recipient name in this story image' });
  await expect(reveal).not.toBeChecked();
  const preview = page.getByRole('button', { name: 'Preview this story image ↗' });
  await expect(preview).toBeDisabled();
  await page.locator('.review-checkbox input').check();
  await preview.click();
  await expect(page.getByRole('img', { name: 'Preview of Your top recipient story image' })).toBeVisible();
  let texts = await canvasTexts(page);
  expect(texts).toContain('A. O.');
  expect(texts.join(' ')).not.toContain('Ada Okafor');
  expect(texts.join(' ')).not.toContain('0123456789');
  expect(texts.join(' ')).not.toContain('12345678901234567890');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download PNG' }).click();
  expect((await download).suggestedFilename()).toBe('opay-wrapped-story-6.png');

  await reveal.check();
  await expect(poster.locator('.recipient-name-block strong')).toHaveText('Ada Okafor');
  await page.evaluate(() => { (window as unknown as { __shareCanvasTexts: string[] }).__shareCanvasTexts.length = 0; });
  await preview.click();
  texts = await canvasTexts(page);
  expect(texts).toContain('Ada Okafor');
  expect(texts.join(' ')).not.toContain('Transfer to Ada Okafor');
  expect(texts.join(' ')).not.toContain('0123456789');
  expect(texts.join(' ')).not.toContain('12345678901234567890');
  await reveal.uncheck();
  await expect(page.getByRole('region', { name: 'Share image preview' })).toHaveCount(0);
  await expect(poster.locator('.recipient-name-block strong')).toHaveText('A. O.');
  await page.getByLabel('Choose a story').selectOption('1');
  await preview.click();
  await expect(page.getByRole('img', { name: 'Preview of The money moves story image' })).toBeVisible();
  const moneyDownload = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download PNG' }).click();
  expect((await moneyDownload).suggestedFilename()).toBe('opay-wrapped-story-2.png');
});
