import { Brand } from './Brand';
import { categoryLabel, money, monthLabel } from '../lib/format';
import { categoryPlaylist, compactMoney, connectionSpend, moneyPersona, recapEdition, recapPeriod, STORY_COUNT } from '../lib/story';
import { getRecapTotals } from '../lib/recap';
import { maskRecipientName, topRecipient } from '../lib/recipients';
import type { WrapResult } from '../lib/types';

export function PosterDecoration() {
  return <div className="poster-decoration" aria-hidden="true"><i /><i /><i /><i /><i /><i /><div className="ledger-lines" /></div>;
}
export function StoryPoster({ report, index, demo = false, showRecipientName = false }: { report: WrapResult; index: number; demo?: boolean; showRecipientName?: boolean }) {
  const i = report.insights, playlist = categoryPlaylist(report), persona = moneyPersona(report);
  const totals = getRecapTotals(report), recipient = topRecipient(report.transactions);
  const connection = connectionSpend(report);
  const themes = ['purple', 'mint', 'night', 'mint', 'purple', 'mint', 'peach', 'night'];
  const tags = ['YOUR MONEY, REPLAYED', 'THE MONEY WAS MOVING', 'YOU KEPT THE NETWORK BUSY', 'WHERE IT ALL WENT', 'THE PLOT TWIST', 'YOUR FAVOURITE MONEY MOVE', 'YOUR MONEY PERSONALITY', 'THAT’S A WRAP'];
  const month = i.busiest_month ? monthLabel(i.busiest_month.month) : 'A quiet chapter';
  const basisNote = totals.basis === 'printed' ? `Printed ${totals.scope === 'statement' ? 'statement' : totals.scope} totals from your PDF.` : 'Totals from listed transactions.';
  return <article className={`story-poster poster-${themes[index]} poster-chapter-${index + 1}`} aria-label={`Recap chapter ${index + 1}`}>
    <PosterDecoration />
    <div className="poster-layout">
      <header className="poster-header"><Brand compact /><span>{recapEdition(report)} <b>·</b> {String(index + 1).padStart(2, '0')}/{String(STORY_COUNT).padStart(2, '0')}</span></header>
      {report.account_holder_name && <p className="poster-owner">THE MONEY STORY OF {report.account_holder_name}</p>}
      <div className="poster-content">
        <p className="poster-tag">{tags[index]}</p>
        {index === 0 && <div className="poster-opening"><h2>All those <br />little moves. <br /><span>One big <br />story.</span></h2><p className="poster-intro">The transfers. The data. The everyday. <br />Let’s see what your money got up to.</p><div className="poster-opening-period"><span>YOUR RECAP COVERS</span><strong>{recapPeriod(report)}</strong></div><p className="poster-nudge">Eight chapters. Very you. <span aria-hidden="true">↗</span></p></div>}
        {index === 1 && <div className="poster-money"><h2>The money <br />was moving.</h2><div className="poster-stat"><strong title={money(totals.money_out_minor)}>{compactMoney(totals.money_out_minor)}</strong><span>TOTAL MONEY OUT</span></div><p>Big transfers, little purchases, and all the life in between.</p><div className="poster-flow"><div><span>MONEY IN</span><strong title={money(totals.money_in_minor)}>{compactMoney(totals.money_in_minor)}</strong></div><div><span>NET FLOW</span><strong title={money(totals.net_flow_minor)}>{compactMoney(totals.net_flow_minor)}</strong></div></div><p className="poster-note">Money out includes transfers, savings, and fees. Net flow is not your account balance.</p><p className="poster-basis-note">{basisNote}</p></div>}
        {index === 2 && <div className="poster-activity"><h2>Tap. Send. Repeat.</h2><div className="poster-stat"><strong>{i.transaction_count.toLocaleString('en-NG')}</strong><span>TRANSACTIONS IN THIS PERIOD</span></div><p>And the connection stayed connecting ✨</p><div className="connection-stats"><div><span>DATA SPEND</span><strong>{money(connection.data)}</strong></div><div><span>AIRTIME SPEND</span><strong>{money(connection.airtime)}</strong></div></div><p className="poster-note">From explicitly identified purchases in listed transactions.{connection.unspecified > 0 ? ` ${money(connection.unspecified)} in ambiguous airtime/data purchases is excluded.` : ''}</p></div>}
        {index === 3 && <div className="poster-categories"><h2>Your spending <br />had a playlist.</h2><p>The main characters in your listed money-out transactions.</p><ul className="poster-playlist">{playlist.map(item => <li key={item.label}><div><strong>{item.label}</strong><span>{new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(item.percent)}%</span></div><div className="playlist-track"><span style={{ width: `${item.percent}%`, background: item.color }} /></div></li>)}</ul><p className="poster-category-outro">{i.top_category ? `${categoryLabel(i.top_category.category)} took the top spot.` : 'No money out. A quiet playlist.'}</p></div>}
        {index === 4 && <div className="poster-plot"><h2>One transaction <br />stood above the rest.</h2><div className="poster-stat"><strong title={money(i.biggest_expense?.amount_minor ?? 0)}>{i.biggest_expense ? compactMoney(i.biggest_expense.amount_minor) : '₦0'}</strong><span>YOUR BIGGEST SINGLE DEBIT</span></div><div className="poster-plot-month"><span>MOST ACTIVE MONTH</span><h3>{month}</h3><p>{i.busiest_month ? `${i.busiest_month.count} transactions. This month had a lot going on.` : 'No transactions to compare.'}</p></div></div>}
        {index === 5 && <div className="poster-recipient"><h2>Your money had <br />a familiar stop.</h2>{recipient ? <><div className="recipient-name-block"><span>MOST MONEY SENT TO</span><strong>{showRecipientName ? recipient.name : maskRecipientName(recipient.name)}</strong></div><div className="poster-stat"><strong title={money(recipient.amount_minor)}>{compactMoney(recipient.amount_minor)}</strong><span>TOTAL SENT TO THIS RECIPIENT</span></div><p className="recipient-transfer-count">{recipient.count.toLocaleString('en-NG')} {recipient.count === 1 ? 'transfer' : 'transfers'}. One familiar name.</p><p className="poster-note">Ranked by total money sent in the listed transfers. {showRecipientName ? 'You chose to show this recipient’s name.' : 'Name masked for sharing.'}</p></> : <><div className="recipient-name-block"><span>MOST MONEY SENT TO</span><strong>A mystery <br />this time.</strong></div><p>This statement didn’t include enough identifiable outgoing transfer details to name a top recipient.</p></>}</div>}
        {index === 6 && <div className="poster-personality"><h2>You are…</h2><div className="persona-block"><strong>{persona.title}</strong></div><p>{persona.description}</p><div className="persona-motto"><span>YOUR RECAP MOTTO:</span><strong>{persona.motto}</strong></div><p className="poster-note">A playful take on this statement’s categories.</p></div>}
        {index === 7 && <div className="poster-finale"><h2>LOOK AT <br />YOU MOVE.</h2><div className="poster-stat"><strong title={money(totals.money_out_minor)}>{compactMoney(totals.money_out_minor)}</strong><span>MONEY OUT IN THIS PERIOD</span></div><p>Whether it was bills, transfers, data, or the everyday little things, your money had a story.</p><p className="poster-basis-note">{basisNote}</p><div className="poster-closing"><strong>SEE YOU IN THE <br />NEXT MONEY ERA.</strong><span>{i.transaction_count.toLocaleString('en-NG')} transactions. One personal recap.</span></div></div>}
      </div>
      <footer className="poster-footer"><span>{demo ? 'FICTIONAL DEMO STATISTICS' : 'YOUR PERSONAL STATEMENT RECAP'}</span><span>Built by jedi_dtechmaker</span></footer>
    </div>
  </article>;
}
