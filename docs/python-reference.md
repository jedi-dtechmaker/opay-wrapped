# Optional Python extraction reference

The app uses PDF.js and TypeScript entirely in the browser. Python is useful as an **independent developer comparison** when calibrating your own PDF layout. None of the examples below is imported by the app, and no Python HTTP service is required. Keep resulting JSON/CSV private; those files can contain financial and identifying data.

[bankstract](https://github.com/logickoder/bankstract) currently documents OPay PDF/XLSX support as alpha. Its documented public API provides isolated parsing, reconciliation, and JSON conversion. Treat parser output as something to compare with the original statement; pin the installed version after validating it against your export. Do not infer reliability from the alpha adapter's existence.

```sh
python3 -m venv /tmp/opay-reference-venv
/tmp/opay-reference-venv/bin/pip install bankstract
# Keep the output outside this repository; the CLI writes financial data.
/tmp/opay-reference-venv/bin/bankstract opay /path/to/statement.pdf -f json -o /path/to/private/output.json --isolate
```

For a Python pipeline, use the public result model and normalize money with Decimal. This starter function returns transactions and diagnostics; categorization and the Wrapped insights remain in the TypeScript domain module. It intentionally refuses a row containing both debit and credit rather than netting it and changing the meaning. Provenance is unknown at this adapter boundary, so it is `None`, not a fabricated page/row number; map actual provenance before validating against the browser transaction schema.

```python
from datetime import datetime
from decimal import Decimal
from io import BytesIO

import bankstract


def to_kobo(value) -> int:
    amount = Decimal(str(value))
    scaled = amount * Decimal(100)
    if not amount.is_finite() or scaled != scaled.to_integral_value():
        raise ValueError("Invalid monetary precision")
    result = int(scaled)
    if abs(result) > 9_007_199_254_740_991:
        raise ValueError("Unsafe amount range")
    return result


def extract_reference(pdf_bytes: bytes) -> dict:
    if not pdf_bytes.startswith(b"%PDF-") or len(pdf_bytes) > 100 * 1024 * 1024:
        raise ValueError("Expected a PDF up to 100 MiB")

    # Put calls from a script under an if __name__ == '__main__' guard.
    # Isolation supplies a real timeout; Linux also supports its memory bound.
    parsed = bankstract.parse(
        BytesIO(pdf_bytes), bank="opay", isolate=True,
        timeout=90.0, memory_mb=1024,
    )
    # A parse alone does not reconcile. Never catch a mismatch and silently
    # substitute a more permissive parser.
    checked = bankstract.reconcile_result(parsed)
    transactions = []
    for tx in checked.transactions:
        if tx.currency != "NGN":
            raise ValueError("Expected NGN transactions")
        debit, credit = to_kobo(tx.debit), to_kobo(tx.credit)
        if debit < 0 or credit < 0 or (debit and credit):
            raise ValueError("Ambiguous debit/credit row")
        amount = credit if credit else -debit
        if not amount:
            raise ValueError("Unexpected zero-value row")
        day = tx.date.date() if isinstance(tx.date, datetime) else tx.date
        transactions.append({
            "date": day.isoformat(),
            "description": tx.narration,
            "amount_minor": amount,
            "category": "income" if amount > 0 else "other",
            "type": "credit" if amount > 0 else "debit",
            "source_page": None,
            "source_row": None,
        })
    return {"transactions": transactions,
            "reconciliation": {"totals": checked.report.totals,
                               "row_wise": checked.report.row_wise}}
```

Handle `EncryptedSourceError`, `LayoutDriftError`, `EmptyStatementError`, `ResourceLimitError`, and `ReconciliationError` as separate safe user errors at a CLI boundary. Avoid printing raw exception detail or metadata: they may contain statement text. A reconciliation error should block export, not trigger a fallback. The snippet above is a documented-API example; it was not exercised against an actual OPay PDF in this workspace.

For an unsupported layout, [pdfplumber](https://github.com/jsvine/pdfplumber) is the custom extraction option. It is strongest with machine-generated PDFs; it does not perform OCR. This diagnostic starter extracts candidate tables **once per page** and reports page-level failures without exposing contents:

```python
from io import BytesIO
import pdfplumber


def candidate_tables(pdf_bytes: bytes):
    if len(pdf_bytes) > 100 * 1024 * 1024:
        raise ValueError("PDF is too large")
    with pdfplumber.open(BytesIO(pdf_bytes)) as pdf:
        for number, page in enumerate(pdf.pages, start=1):
            try:
                if not page.chars:
                    yield {"page": number, "tables": [], "error": "no_text"}
                    continue
                tables = page.extract_tables({
                    "vertical_strategy": "lines",
                    "horizontal_strategy": "lines",
                })
                yield {"page": number, "tables": tables, "error": None}
            except Exception:
                yield {"page": number, "tables": [], "error": "page_failed"}
            finally:
                page.close()
```

Candidate tables are not validated transactions. Add explicit header-to-column mapping, repeated-header handling, same-page description continuation, strict day-first dates, Decimal-to-kobo conversion, and a rejected-row list before aggregating. If ruled tables contain no supported header, retry with the text table strategy and use only that result; never concatenate both strategies. Treat unsupported pages and malformed rows as incomplete, preserve legitimate duplicates, and compare gross sums with printed totals. Run custom parsing in a killable local process with a deadline for untrusted documents.

This reference gives you a local comparison path if browser text reconstruction becomes difficult. Port a tested layout rule into `src/lib/extraction.ts`; adding a Python runtime to every user's browser is a separate architecture decision with significant bundle and memory cost.
