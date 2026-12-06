# OPay Wrapped

I originally built OPay Wrapped for my own personal money recap. You’re welcome to try it too. Built by [jedi_dtechmaker](https://www.linkedin.com/in/blessingik).

The app turns a selectable-text OPay PDF statement into eight animated portrait stories. Preview the stories, choose a screen, and download that screen as a PNG. I have no access to your OPay account, PDF, or transactions. Choosing a file reads it locally in your browser; the PDF is not uploaded. There is no backend, document upload endpoint, database, account connection, analytics, CDN fonts, or remote categorization service.

**Status:** working browser app with synthetic PDF tests and an OPay wallet/savings layout adapter checked against a real statement locally. The private statement is not included in the project. Other export versions still need validation. Wallet is the default recap; savings can be selected separately. Headline money totals use the selected account's printed summary when available, while transaction insights use its listed rows. Summary discrepancies stay visible and require explicit acknowledgement before sharing when the quality checks allow it.

## Run locally

Use Node.js 24.15 or newer within the 24.x release line, matching the build and test dependencies and the Vercel/CI configuration.

```sh
npm ci
npm run dev
```

Open the loopback URL printed by Vite, usually `http://127.0.0.1:5173`. Choose a PDF or try the synthetic demo. The Node process serves application files; it does not receive statement contents. Node is only needed for development/building, not for a deployed static site.

The story player includes an optional original soundtrack and short slide/preview cues. Click **Sound off** to turn it on, then use the same control to mute it. All audio is synthesized on your device with no music downloads or microphone access. Audio pauses in a hidden tab and stops when the statement is cleared. PNG downloads remain images.

```sh
npm test
npm run build
npm run test:e2e
npm run preview
```

Browser tests use Chromium if `/usr/bin/chromium` exists. Otherwise run `npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an existing browser. `test:e2e` starts the production preview on port 4173 and expects a completed build. Current Chrome/Edge/Firefox are the intended browsers; only Chromium is exercised by the included end-to-end suite.

The private-statement browser test is skipped by default. To check a PDF on your device, set `OPAY_TEST_STATEMENT` to its absolute path when running `npm run test:e2e -- --output=/tmp/opay-local-check`. Optional `OPAY_EXPECTED_ROWS` and `OPAY_EXPECT_RECONCILIATION` assert independently checked results. The file is read locally, and this test allows only local static GET requests. Keep test output outside the repository when using personal data.

## Architecture and trade-offs

The chosen architecture follows your preference for a fully browser-based app. [PDF.js](https://mozilla.github.io/pdf.js/examples/) provides local text extraction; the table semantics are our own code. [Motion for React](https://motion.dev/docs/react-animate-presence) supplies transitions using `AnimatePresence` and the `motion/react` import. React, TypeScript, and Vite provide the UI and build system.

```mermaid
flowchart LR
    A[Local PDF File] --> B[PDF.js Web Worker]
    B --> C[Text spans with coordinates]
    C --> D[Normalization Web Worker]
    D --> E[Transactions + diagnostics + insights]
    E --> F[Select wallet or savings + review]
    F --> G[Choose and preview a story PNG]
    G --> H[Local download]
```

All statement processing stays within the browser. The main thread orchestrates one page at a time; PDF decoding and normalization run in separate dedicated workers. Clear/cancel terminates workers and drops application references. The server delivers static application/support assets only.

| Option | Benefits | Costs / decision |
| --- | --- | --- |
| **Browser + PDF.js, chosen** | No financial-data service to operate; static hosting; easy testing by friends | PDF text coordinates need a custom table adapter; browser memory varies; Python libraries do not run directly |
| Local FastAPI + Python + React | Reuse Python parsers, CLI, and PDF tooling | Requires two runtimes and a local HTTP service; unnecessary for your selected MVP |
| Tauri desktop | Installer, file integration, controlled local runtime | Cross-platform releases and Python sidecar distribution add work |
| Python Dash | Quick Python data prototype | Adds Python runtime/server and offers less direct control of this story UI |

Keep extraction, financial rules, and presentation independent. Start with deterministic rules, not an LLM. Use Recharts if later visualizations need axes/tooltips or complex compositions. Category percentages use CSS bars with readable labels. The activity equalizer is decorative and based on day-of-month transaction activity. No chart dependency is needed for these story templates. Dash and desktop packaging can wait.

## Code map

```text
src/
  lib/
    parser.ts             File checks, PDF.js worker, cancellation/deadline, page loop
    extraction.ts         Coordinate lines, header mapping, row validation, diagnostics
    domain.ts             Exact kobo/date parsing, categories, deterministic aggregates
    recap.ts              Select one account; resolve printed headline totals
    recipients.ts         Explicit outgoing person recipients; ranking and initials
    types.ts              Versioned transaction/result contract
    demo.ts               Synthetic rows; all demo metrics calculated from those rows
    share.ts              Selected story PNG from an explicit field allowlist
    share-policy.ts       Shared export gate and printed-summary acknowledgement rules
    format.ts             Nigerian currency and date presentation
  workers/
    extraction.worker.ts  Stateful page normalization off the UI thread
  components/
    WrappedContainer.tsx  Eight chapters, screen selection, navigation and reduced motion
    StoryPoster.tsx       Portrait templates, chapter themes, and background motifs
    Landing.tsx           Recap previews and local statement drop area
    InsightCard.tsx       Reusable standalone sample insight card
    TransactionReview.tsx Paginated source-row review
  App.tsx                 File selection, processing, warnings, review and export
e2e/wrapped.spec.ts        Generated multi-page PDFs through the real browser workers
docs/transaction.schema.json
docs/implementation-plan.md
docs/python-reference.md   Optional developer comparison using bankstract/pdfplumber
```

## Output contract and financial definitions

The structured result lives in browser memory; the product exports only PNGs. The TypeScript contract is in `src/lib/types.ts`, and a JSON Schema for each transaction is in `docs/transaction.schema.json`.

```json
{
  "date": "2026-12-05",
  "description": "MTN airtime",
  "amount_minor": -150000,
  "category": "airtime_data",
  "type": "debit",
  "source_page": 2,
  "source_row": 14,
  "account_section": "wallet"
}
```

`amount_minor` deliberately replaces a floating-point `amount`: `-150000` kobo means a ₦1,500 debit. Numeric text is parsed using `BigInt`, validated against JavaScript's safe-integer limit, then stored as an integer. Sums also enforce that limit. Division by 100 occurs only for display. Dates enter as `DD/MM/YYYY` or `DD Mon YYYY` with English month abbreviations (optional valid time) and leave as ISO calendar dates. No timezone conversion is involved in normalization. `type` must agree with the amount's sign; zero-value transactions are excluded with a warning. Optional `account_section` is `wallet` or `savings` when the adapter can identify the account; generic layouts can leave it absent.

The result contains `schema_version`, `transactions`, `insights`, and `quality`. Quality includes warnings with page/line provenance, pages read, printed-total reconciliation status, and structured `summary_checks` comparing printed/extracted money and debit/credit counts for each recognized account section. Warnings exclude descriptions, account numbers, and raw exception text. `ok` means supported rows were parsed without warnings and both printed totals matched; it is not bank authentication or proof that categories are correct.

| Metric | Exact meaning |
| --- | --- |
| Headline money out / money in | The selected account's printed Total Debit / Total Credit when both are readable; otherwise its listed debit / credit sums. Printed and listed totals are never added together. Credits are never labelled salary. |
| Headline net flow | Headline money in minus headline money out; not the account balance or a savings rate |
| Listed sums (`total_spent_minor`, `total_received_minor`) | Gross debit / credit sums from selected transaction rows, including transfers, savings movements, fees, refunds and reversals; retained for reconciliation and derived insights |
| Top category and category percentages | Gross debits in each heuristic category divided by the selected account's listed debit sum |
| Busiest month | Most selected transactions, both credits and debits; ties choose the earliest month |
| Largest debit (`biggest_expense`) | Largest single selected gross debit, possibly a transfer; tied values keep source order |
| Top recipient | Person identified in explicit outgoing transfer descriptions, ranked by total money sent; ties use transfer count, then name. Unknown recipients are omitted. |
| Activity dates | Earliest/latest parsed transaction; not guaranteed statement coverage or a full year |

The eight stories cover the opening, money moves, transaction activity, category playlist, largest debit/busiest month, top recipient, personality, and closing recap. Every derived insight uses only the selected account's listed rows. The personality chapter is playful presentation: a supported top category must represent at least 30% of listed gross money out to select a category-specific title; otherwise it uses “The Money Mover.” It does not infer generosity, discipline, or financial health.

Rules prioritize fees and explicit transfers/savings before merchant keywords, and unknown debits become Other. The internal `income` category is displayed as **Money in**. No credit is inferred to be earned income. Refunds remain credits; no automatic netting or refund matching. Monthly/category sums must equal listed gross debit totals. Recipient recognition accepts explicit outgoing labels such as `Transfer to NAME | BANK | ACCOUNT`, removes bank/account/reference fields, and excludes known service/business descriptions. It groups normalized names without fuzzy matching or account-number identity matching, so aliases, name order changes, and different people with the same name can affect the ranking. Recipient initials appear by default; showing the full recipient name requires an explicit opt-in before previewing or downloading it.

## Supported extraction and honest limitations

The OPay adapter recognizes the `Trans. Time`, `Value Date`, `Description`, `Debit`, `Credit`, `Balance After`, `Channel`, and `Transaction Reference` columns. It supports named-month dates, split currency labels, `--` empty amount cells, vertically centered wrapped descriptions, and description continuations across page breaks. Only this recognized profile reuses its columns on headerless continuation pages. Wallet rows above a mid-page Savings Account summary are preserved and tagged with their account section. The sections reconcile independently. `selectRecapReport` selects wallet by default and allows savings as a separate recap; wallet and savings totals are never combined. Internal savings transfers can still appear within the selected account's gross flows.

The generic fallback requires a horizontal header on each transaction page: Date / Transaction Date, Description / Narration / Details, and either Amount or both Debit and Credit. Balance/reference/status columns are mapped separately. It supports repeated headers and immediately following description continuations on the same page. Both adapters preserve legitimate duplicate payments and accept signed amounts, currency prefixes, commas, Unicode minus, and accounting parentheses. Unknown pages, malformed rows, unmatched description blocks, count discrepancies, and invalid summaries produce warnings and block PNG export. Scanned PDFs, rotated/complex layouts, and other column geometries still require another adapter or local OCR.

OPay summaries are read from their aligned label/value rows: Total Debit, Total Credit, Debit Count, and Credit Count. Section headings distinguish wallet and savings even if their summary numbers are identical. The generic fallback recognizes same-line `Total Money In: …` and `Total Money Out: …` labels. The review panel shows printed/extracted comparisons so users can examine differences against the original PDF.

The export gate has three paths:

- Matching printed totals, or unavailable printed totals without parsing warnings, require the usual user review before previewing a PNG.
- A monetary summary mismatch requires complete checks for the selected account: both printed debit/credit counts must match extracted counts, both monetary totals must be readable, and the checks must cover all selected rows and listed sums. Only monetary-summary warnings may remain. The user must explicitly acknowledge that headline totals use the printed summary while derived transaction insights use listed rows that differ from it. Reconciliation stays `failed`, and the exported image visibly discloses the different bases. No balancing rows are invented, and the stored listed sums remain intact.
- Row/page/layout failures, count discrepancies, invalid summary values, unknown warnings, or missing section evidence for a mismatch keep export blocked. The acknowledgement cannot override these conditions. The same policy is checked inside PNG creation as well as in the UI.

Matching counts does not prove that every extracted amount is correct or explain a printed-total difference. Review the comparison and original statement before sharing. OPay running balances should not be assumed to chain through OWealth movements ([bankstract's documented reconciliation behavior](https://github.com/logickoder/bankstract#reconciliation-invariant)).

## Security and performance

- File contents enter through `File.arrayBuffer()` and go directly to browser workers. There is no POST, remote document URL, analytics, crash reporting, localStorage, IndexedDB, or service worker. No original PDF is rendered or embedded. React escapes transaction text.
- PDF.js workers, CMaps, standard fonts, and WASM support files are bundled locally. `predev`/`prebuild` copy support files from the installed package. No runtime CDN dependency exists. Normal static asset GET requests still occur; those do not contain the PDF.
- A PNG contains the chosen story's previewed fields, including its aggregate metrics and, where relevant, the largest debit or top-recipient insight. Recipient initials are the default; a full recipient name requires explicit opt-in. Account numbers, references, and full transaction narrations are never drawn. Choose any of the eight screens in the story preview, inspect that screen's image, then download it. Downloading does not publish it. Amounts, dates, and names remain personal, so review the preview.
- Clear/cancel terminates workers, resets file input, removes previews/results, and ignores stale async results. JavaScript garbage collection and browser/OS memory handling prevent a promise of cryptographic memory erasure. The downloaded PNG is intentionally a persistent local file.
- There is no fixed page or transaction-count cap. PDFs can be up to 100 MiB; pages are decoded and normalized sequentially, with page caches released after use. A two-minute inactivity watchdog terminates stalled workers and resets as processing advances, so a progressing import can take longer than two minutes. The per-page text complexity limit (50,000 spans) and capped warning list still apply. These controls do not provide a hard browser memory quota or prevent every decompression spike. All normalized transactions remain in memory for review, so very large statements still depend on the device. Progress shows pages read and can be cancelled at the file picker.
- Transaction review renders 50 rows at a time. No PDF page images or DOM screenshots are retained for export. Only the current slide is mounted. Test 5-, 100-, and 500-page statements on an ordinary laptop and phone before promising a speed target.
- Commit synthetic fixtures only. `.gitignore` excludes PDFs, spreadsheets, and a private-data directory. Redact by removing underlying PDF text, not drawing black boxes. Never attach real statements or extracted rows to public bug reports.
- Use HTTPS and a restrictive Content Security Policy when hosting. `public/_headers` is supplied for hosts that recognize that format; other hosts must configure equivalent response headers. Avoid third-party scripts: a static host compromise or browser extension can still observe data in the page. Pin dependencies, use `npm ci`, review updates, and audit before releases.

## Testing and next steps

Unit tests exercise date validity, exact kobo arithmetic, sign/type consistency, transfers/receipts, duplicate preservation, repeated headers, malformed rows, cross-page descriptions, wallet/savings tags and selection, printed headline selection, reconciliation, recipient recognition/ranking/privacy, safe diagnostics, and the shared export policy. UI tests cover demo/reset, cancellation and late results, focused keyboard navigation, account selection, per-story preview/download, recipient-name opt-in, export blocking, explicit acknowledgement of eligible summary differences, and a small deterministic card snapshot. Browser tests generate PDFs in memory, use real PDF.js and normalization workers, check local-only GET traffic, download selected story PNGs, reject scanned inputs, import a 500-page statement through its last row, and exercise a phone viewport. An opt-in test checks private statements locally without committing them. Never generate public fixtures or snapshots from personal statements. See `docs/implementation-plan.md` for the prioritized build and release plan.

**Build first:** validate additional OPay exports; expand synthetic regression fixtures; investigate any summary mismatches without inventing balancing rows; review categories; profile large-statement performance. **Then:** corrections/exclusions, more layouts, accessibility and visual regression baselines, and public static hosting. **Defer:** OCR, automatic refund matching, merchant enrichment, advanced personas, accounts/cloud sync, video export, and desktop packaging.

For sharing the project, build once and serve `dist/` from any static host that supports module workers and `.mjs` JavaScript MIME types. No backend is deployed. [Deployment instructions](docs/deployment.md) cover the checked-in Vercel configuration and GitHub CI. Use `base` in Vite config if deploying under a subpath; asset URLs derive from Vite's base.

Primary references: [PDF.js examples](https://mozilla.github.io/pdf.js/examples/), [PDF document cleanup API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib-PDFDocumentProxy.html), [Motion AnimatePresence](https://motion.dev/docs/react-animate-presence), [Vite guide](https://vite.dev/guide/), [bankstract](https://github.com/logickoder/bankstract), [pdfplumber](https://github.com/jsvine/pdfplumber).
