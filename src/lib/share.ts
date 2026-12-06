import { categoryLabel, money, monthLabel } from './format';
import { getRecapTotals } from './recap';
import { maskRecipientName, topRecipient } from './recipients';
import { categoryPlaylist, compactMoney, connectionSpend, moneyPersona, recapEdition, recapPeriod, STORY_COUNT } from './story';
import { getSharePolicy } from './share-policy';
import type { WrapResult } from './types';

export type StoryImageOptions = { acknowledgeSummaryDifference?: boolean; showRecipientName?: boolean };

const WIDTH = 1080, HEIGHT = 1528, LEFT = 76, RIGHT = 1004, CONTENT_WIDTH = RIGHT - LEFT;
const INK = '#211451', TEAL = '#12c7a1', LIME = '#caff55';
const THEMES = ['purple', 'mint', 'night', 'mint', 'purple', 'mint', 'peach', 'night'] as const;
const TAGS = ['YOUR MONEY, REPLAYED', 'THE MONEY WAS MOVING', 'YOU KEPT THE NETWORK BUSY', 'WHERE IT ALL WENT', 'THE PLOT TWIST', 'YOUR FAVOURITE MONEY MOVE', 'YOUR MONEY PERSONALITY', 'THAT’S A WRAP'];

/** The chosen account holder name, aggregate values, and optionally a recipient name enter the canvas. */
export function createStoryImage(report: WrapResult, index: number, demo = false, options: StoryImageOptions = {}): string {
  if (!Number.isInteger(index) || index < 0 || index >= STORY_COUNT || index >= THEMES.length) throw new Error('Choose a valid story to download.');
  const policy = getSharePolicy(report);
  if (policy === 'blocked') throw new Error('Choose an account with transactions before sharing.');
  if (policy === 'acknowledge_summary_difference' && !options.acknowledgeSummaryDifference) throw new Error('Acknowledge the printed summary difference before sharing.');
  const canvas = document.createElement('canvas'); canvas.width = WIDTH; canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser could not create the image.');
  const ctx: CanvasRenderingContext2D = context;

  const theme = THEMES[index], dark = theme === 'purple' || theme === 'night';
  const foreground = dark ? '#fff' : INK, muted = dark ? '#ddd7e9' : '#514a62';
  const totals = getRecapTotals(report), insights = report.insights;

  function text(value: string, x: number, y: number, size: number, color = foreground, weight = 'normal', maxWidth = CONTENT_WIDTH) {
    ctx.fillStyle = color; ctx.font = `${weight} ${size}px Arial, sans-serif`;
    while (ctx.measureText(value).width > maxWidth && size > 12) { size -= 1; ctx.font = `${weight} ${size}px Arial, sans-serif`; }
    ctx.fillText(value, x, y, maxWidth);
  }
  function lines(values: string[], y: number, size: number, color = foreground, leading = size * 1.14, weight = 'bold', x = LEFT, width = CONTENT_WIDTH) {
    values.forEach((value, row) => text(value, x, y + row * leading, size, color, weight, width));
  }
  function paragraph(value: string, y: number, width = CONTENT_WIDTH, size = 25, color = muted, x = LEFT) {
    ctx.font = `${size}px Arial, sans-serif`;
    let cursor = y;
    for (const segment of value.split('\n')) {
      let line = '';
      for (const word of segment.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(next).width > width) { text(line, x, cursor, size, color, 'normal', width); cursor += size * 1.5; line = word; }
        else line = next;
      }
      if (line) { text(line, x, cursor, size, color, 'normal', width); cursor += size * 1.5; }
    }
    return cursor;
  }
  function rule(y: number) {
    ctx.strokeStyle = dark ? '#ffffff33' : '#21145126'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(LEFT, y); ctx.lineTo(RIGHT, y); ctx.stroke();
  }
  function block(x: number, y: number, width: number, height: number, fill: string, radius = 28) {
    ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.fill();
  }
  function stat(value: string, label: string, y: number, color = dark ? LIME : INK, size = 112) {
    text(value, LEFT, y, size, color, 'bold'); text(label, LEFT + 4, y + 58, 24, foreground, 'bold');
  }

  ctx.fillStyle = theme === 'purple' ? '#21115f' : theme === 'night' ? '#11111d' : theme === 'peach' ? '#fff0e6' : '#e8f7f1';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const [x, y, radius, color] of [
    [-25, 570, 205, dark ? '#12c7a117' : '#ffb67f22'], [555, 145, 172, dark ? '#c6b8db24' : '#ffb67f20'],
    [260, 1090, 132, '#caff551c'], [965, 1205, 96, '#ff729326'], [670, 1350, 118, '#9ddbf426'],
  ] as const) { ctx.beginPath(); ctx.fillStyle = color; ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = dark ? '#ffffff20' : '#21145118'; ctx.lineWidth = 1;
  for (let line = 0; line < 7; line++) { ctx.beginPath(); ctx.moveTo(0, 1190 + line * 31); ctx.lineTo(WIDTH, 1110 + line * 31); ctx.stroke(); }

  ctx.strokeStyle = TEAL; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(99, 86, 22, Math.PI * .24, Math.PI * 1.76); ctx.stroke();
  text('opay', 134, 98, 34, foreground, 'bold');
  ctx.textAlign = 'right'; text(`${recapEdition(report)}  ·  ${String(index + 1).padStart(2, '0')}/${String(STORY_COUNT).padStart(2, '0')}`, RIGHT, 94, 15, foreground, 'bold'); ctx.textAlign = 'left';
  rule(143);
  if (report.account_holder_name) text(`THE MONEY STORY OF ${report.account_holder_name}`, LEFT, 177, 18, muted, 'bold');
  ctx.font = 'bold 16px Arial, sans-serif';
  block(LEFT, 195, Math.min(CONTENT_WIDTH, ctx.measureText(TAGS[index]).width + 38), 42, index === 2 ? LIME : index === 4 ? '#ffb67f' : TEAL, 21);
  text(TAGS[index], LEFT + 19, 222, 16, INK, 'bold');

  switch (index) {
    case 0:
      lines(['All those', 'little moves.'], 368, 91);
      lines(['One big', 'story.'], 580, 113, LIME, 126);
      paragraph('The transfers. The data. The everyday.\nLet’s see what your money got up to.', 860);
      rule(1008); text('YOUR RECAP COVERS', LEFT, 1064, 18, muted, 'bold');
      text(recapPeriod(report), LEFT, 1124, 30, foreground, 'bold');
      text(`${STORY_COUNT} chapters. Very you.`, LEFT, 1280, 27, foreground, 'bold');
      break;
    case 1:
      lines(['The money', 'was moving.'], 355, 76);
      block(LEFT, 531, CONTENT_WIDTH, 267, INK, 28);
      text(compactMoney(totals.money_out_minor), LEFT + 34, 662, 120, LIME, 'bold', CONTENT_WIDTH - 68);
      text('TOTAL MONEY OUT', LEFT + 38, 722, 24, '#fff', 'bold', CONTENT_WIDTH - 76);
      text(money(totals.money_out_minor), LEFT + 38, 767, 25, '#e2ddec', 'normal', CONTENT_WIDTH - 76);
      paragraph('Big transfers, little purchases, and all the life in between.', 864);
      rule(980); text('MONEY IN', LEFT, 1038, 20, muted, 'bold'); text('NET FLOW', 590, 1038, 20, muted, 'bold', 414);
      text(compactMoney(totals.money_in_minor), LEFT, 1110, 58, INK, 'bold', 460);
      text(compactMoney(totals.net_flow_minor), 590, 1110, 58, INK, 'bold', 414);
      text(money(totals.money_in_minor), LEFT, 1154, 22, muted, 'normal', 460);
      text(money(totals.net_flow_minor), 590, 1154, 22, muted, 'normal', 414);
      paragraph('Money out includes transfers, savings, and fees. Net flow is not your account balance.', 1250, CONTENT_WIDTH, 23);
      break;
    case 2: {
      text('Tap. Send. Repeat.', LEFT, 365, 75, foreground, 'bold');
      stat(insights.transaction_count.toLocaleString('en-NG'), 'TRANSACTIONS IN THIS PERIOD', 566, LIME, 124);
      paragraph('And the connection stayed connecting!', 720);
      const connection = connectionSpend(report);
      block(LEFT, 790, CONTENT_WIDTH, 350, TEAL, 32);
      text('DATA SPEND', LEFT + 35, 860, 22, INK, 'bold');
      text(money(connection.data), LEFT + 35, 930, 55, INK, 'bold', CONTENT_WIDTH - 70);
      text('AIRTIME SPEND', LEFT + 35, 1015, 22, INK, 'bold');
      text(money(connection.airtime), LEFT + 35, 1085, 55, INK, 'bold', CONTENT_WIDTH - 70);
      paragraph(`From explicitly identified purchases in listed transactions.${connection.unspecified ? ` ${money(connection.unspecified)} in ambiguous airtime/data purchases is excluded.` : ''}`, 1200, CONTENT_WIDTH, 23);
      break;
    }
    case 3: {
      lines(['Your spending', 'had a playlist.'], 365, 76);
      paragraph('The main characters in your listed money-out transactions.', 570);
      const playlist = categoryPlaylist(report);
      playlist.forEach((item, n) => {
        const y = 740 + n * 102;
        text(item.label, LEFT + 10, y, 24, INK, 'bold', 760);
        ctx.textAlign = 'right'; text(`${new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(item.percent)}%`, RIGHT - 10, y, 24, INK, 'bold', 150); ctx.textAlign = 'left';
        block(LEFT + 10, y + 24, CONTENT_WIDTH - 20, 22, '#21145116', 11);
        if (item.percent > 0) block(LEFT + 10, y + 24, Math.max(4, Math.min(100, item.percent) / 100 * (CONTENT_WIDTH - 20)), 22, item.color, 11);
      });
      paragraph(insights.top_category ? `${categoryLabel(insights.top_category.category)} took the top spot.` : 'No money out. A quiet playlist.', 1320, CONTENT_WIDTH, 26, INK);
      break;
    }
    case 4:
      lines(['One transaction', 'stood above the rest.'], 365, 67);
      stat(compactMoney(insights.biggest_expense?.amount_minor ?? 0), 'YOUR BIGGEST SINGLE DEBIT', 658, LIME, 110);
      rule(836); text('MOST ACTIVE MONTH', LEFT, 909, 20, '#ffb67f', 'bold');
      text(insights.busiest_month ? monthLabel(insights.busiest_month.month).toUpperCase() : 'A QUIET CHAPTER', LEFT, 1004, 74, foreground, 'bold');
      paragraph(insights.busiest_month ? `${insights.busiest_month.count.toLocaleString('en-NG')} transactions. This month had a lot going on.` : 'No transactions to compare.', 1085);
      break;
    case 5: {
      const recipient = topRecipient(report.transactions);
      lines(['Your money had', 'a familiar stop.'], 365, 68);
      block(LEFT, 535, CONTENT_WIDTH, 235, TEAL, 36);
      text('MOST MONEY SENT TO', LEFT + 35, 590, 21, INK, 'bold', CONTENT_WIDTH - 70);
      if (recipient) {
        // Keep account/phone numbers out even if a malformed adapter includes one.
        const safeName = recipient.name.replace(/\b\d[\d\s-]{7,}\d\b/g, '').replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Your top recipient';
        text(options.showRecipientName ? safeName : maskRecipientName(safeName), LEFT + 35, 693, 65, INK, 'bold', CONTENT_WIDTH - 70);
        stat(compactMoney(recipient.amount_minor), 'TOTAL SENT TO THIS RECIPIENT', 940, INK, 108);
        text(money(recipient.amount_minor), LEFT + 4, 1040, 25, muted);
        text(`${recipient.count.toLocaleString('en-NG')} ${recipient.count === 1 ? 'transfer' : 'transfers'}. One familiar name.`, LEFT, 1150, 29, INK, 'bold');
        paragraph(`Ranked by total money sent in the listed transfers. ${options.showRecipientName ? 'You chose to show this recipient’s name.' : 'Name masked for sharing.'}`, 1230, CONTENT_WIDTH, 23);
      } else {
        text('A mystery this time.', LEFT + 35, 693, 65, INK, 'bold', CONTENT_WIDTH - 70);
        paragraph('This statement didn’t include enough identifiable outgoing transfer details to name a top recipient. No names guessed.', 914, CONTENT_WIDTH, 29);
      }
      break;
    }
    case 6: {
      const persona = moneyPersona(report);
      text('You are…', LEFT, 365, 72, INK, 'bold');
      block(LEFT, 520, CONTENT_WIDTH, 380, TEAL, 36);
      lines(persona.title.split('\n'), 625, 68, INK, 85, 'bold', LEFT + 35, CONTENT_WIDTH - 70);
      const afterDescription = paragraph(persona.description, 978, CONTENT_WIDTH, 25);
      text('YOUR RECAP MOTTO:', LEFT, Math.max(1130, afterDescription + 30), 22, INK, 'bold');
      lines(persona.motto.split('\n'), Math.max(1192, afterDescription + 92), 33, INK, 44);
      break;
    }
    case 7:
      lines(['LOOK AT', 'YOU MOVE.'], 365, 85);
      stat(compactMoney(totals.money_out_minor), 'MONEY OUT IN THIS PERIOD', 664, LIME, 120);
      text(money(totals.money_out_minor), LEFT + 4, 775, 25, muted);
      paragraph('Whether it was bills, transfers, data, or the everyday little things, your money had a story.', 854);
      block(LEFT, 1072, CONTENT_WIDTH, 217, TEAL, 32);
      lines(['SEE YOU IN THE', 'NEXT MONEY ERA.'], 1144, 38, INK, 49, 'bold', LEFT + 34, CONTENT_WIDTH - 68);
      text(`${insights.transaction_count.toLocaleString('en-NG')} transactions. One personal recap.`, LEFT + 34, 1250, 22, INK, 'normal', CONTENT_WIDTH - 68);
      break;
  }

  const printedScope = totals.scope === 'wallet' ? 'WALLET ' : totals.scope === 'savings' ? 'SAVINGS ' : '';
  const source = totals.basis === 'printed' ? `TOTALS FROM THE PRINTED ${printedScope}SUMMARY` : 'TOTALS FROM LISTED TRANSACTIONS';
  text(source, LEFT, 1381, 16, muted, 'bold');
  if (policy === 'acknowledge_summary_difference' || (totals.basis === 'printed' && (policy === 'incomplete' || (index !== 1 && index !== 7)))) text('DETAILS BASED ON LISTED TRANSACTIONS', LEFT, 1412, 16, dark ? '#ffb67f' : INK, 'bold');
  text(demo ? 'FICTIONAL DEMO STATISTICS' : 'PERSONAL STATEMENT RECAP', LEFT, 1470, 14, muted, 'bold', 450);
  ctx.textAlign = 'right'; text('Built by jedi_dtechmaker', RIGHT, 1470, 14, muted, 'bold', 490); ctx.textAlign = 'left';
  return canvas.toDataURL('image/png');
}

/** The existing summary action keeps exporting the closing chapter. */
export function createShareImage(report: WrapResult, demo: boolean, options: StoryImageOptions = {}): string {
  return createStoryImage(report, STORY_COUNT - 1, demo, options);
}
