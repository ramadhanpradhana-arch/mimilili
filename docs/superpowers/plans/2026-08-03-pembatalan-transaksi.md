# Pembatalan Transaksi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a safe cancellation flow to transaction history that preserves Google Sheets rows while excluding cancelled orders from queues and sales calculations.

**Architecture:** Keep the existing static app and Vercel proxy. Put normalization and validation in the browser-and-Node-compatible `pos-core.js`, make `app.js` own dialog state and rendering, allow `cancelOrder` through the Vercel proxy, and document the exact Apps Script/Sheet migration because the deployed Apps Script source is external to this repository.

**Tech Stack:** Vanilla HTML/CSS/JavaScript, Node.js built-in `node:test`, Vercel Node function, Google Apps Script, Google Sheets.

## Global Constraints

- Every cashier can cancel orders in `waiting`, `processing`, or `done` status from transaction history.
- A `cancelled` order cannot be cancelled again from the UI.
- Reasons are exactly `Salah input`, `Pesanan tidak jadi`, and `Lainnya`.
- `Lainnya` requires a trimmed free-text detail of at most 250 characters.
- No application, proxy, Apps Script, or Sheet operation deletes transaction rows.
- Cancelled orders remain in history and CSV but are excluded from active queues and every sales aggregate.
- Existing `Catatan` and `Catatan Hutang` values remain intact.
- No login, PIN, cashier identity, third-party runtime dependency, or settlement workflow is added.

---

### Task 1: Testable cancellation rules and reporting

**Files:**
- Modify: `pos-core.js`
- Modify: `test/pos-core.test.js`

**Interfaces:**
- Produces: `MimililiCore.validateCancellation(reason, detail) -> { valid: boolean, message: string }`
- Produces: `MimililiCore.buildCancellationPayload(id, reason, detail) -> { id: string, cancelReason: string, cancelDetail: string }`
- Produces: `MimililiCore.cancellationDetails(order) -> { isCancelled: boolean, reason: string, detail: string, cancelledAt: string }`
- Extends: `MimililiCore.buildCsvRows(...)` with `Alasan Pembatalan`, `Detail Pembatalan`, and `Waktu Pembatalan` columns.

- [ ] **Step 1: Add failing tests for accepted reasons, required free text, and normalized payloads**

```javascript
test('predefined cancellation reasons are valid without detail', () => {
  assert.deepEqual(core.validateCancellation('Salah input', ''), { valid: true, message: '' });
  assert.deepEqual(core.validateCancellation('Pesanan tidak jadi', ''), { valid: true, message: '' });
});

test('Lainnya requires a non-whitespace detail', () => {
  assert.deepEqual(core.validateCancellation('Lainnya', '   '), {
    valid: false,
    message: 'Detail alasan pembatalan wajib diisi.'
  });
});

test('cancellation payload trims identifiers and free text', () => {
  assert.deepEqual(core.buildCancellationPayload(' TRX-1 ', 'Lainnya', '  Pembeli mengganti pesanan  '), {
    id: 'TRX-1',
    cancelReason: 'Lainnya',
    cancelDetail: 'Pembeli mengganti pesanan'
  });
});
```

- [ ] **Step 2: Run `node --test test/pos-core.test.js` and confirm failure because the three cancellation helpers are missing**

- [ ] **Step 3: Implement the reason allowlist, validation, payload builder, and display mapper**

```javascript
const CANCELLATION_REASONS = ['Salah input', 'Pesanan tidak jadi', 'Lainnya'];

function validateCancellation(reason, detail) {
  const normalizedReason = String(reason || '').trim();
  const normalizedDetail = String(detail || '').trim().slice(0, 250);
  if (!CANCELLATION_REASONS.includes(normalizedReason)) {
    return { valid: false, message: 'Pilih alasan pembatalan.' };
  }
  if (normalizedReason === 'Lainnya' && !normalizedDetail) {
    return { valid: false, message: 'Detail alasan pembatalan wajib diisi.' };
  }
  return { valid: true, message: '' };
}

function buildCancellationPayload(id, reason, detail) {
  const validation = validateCancellation(reason, detail);
  if (!String(id || '').trim()) throw new Error('ID transaksi tidak valid.');
  if (!validation.valid) throw new Error(validation.message);
  return {
    id: String(id).trim(),
    cancelReason: String(reason).trim(),
    cancelDetail: String(reason).trim() === 'Lainnya' ? String(detail || '').trim().slice(0, 250) : ''
  };
}

function cancellationDetails(order) {
  const isCancelled = Boolean(order && order.status === 'cancelled');
  return {
    isCancelled,
    reason: isCancelled ? String(order.cancelReason || '') : '',
    detail: isCancelled ? String(order.cancelDetail || '') : '',
    cancelledAt: isCancelled ? String(order.cancelledAt || '') : ''
  };
}
```

- [ ] **Step 4: Export the three helpers, run the focused tests, and confirm they pass**

- [ ] **Step 5: Add failing CSV tests that retain cancelled rows and include cancellation metadata**

```javascript
test('CSV includes cancellation metadata without dropping cancelled rows', () => {
  const rows = core.buildCsvRows([{
    id: 'TRX-9', queue: 'A009', createdAt: '2026-08-03T10:00:00.000Z', payment: 'Cash',
    status: 'cancelled', total: 12000, items: [{ name: 'Ramen', qty: 1 }],
    cancelReason: 'Lainnya', cancelDetail: 'Pesanan duplikat', cancelledAt: '2026-08-03T10:02:00.000Z'
  }], (value) => value, (value) => value);
  assert.deepEqual(rows[0].slice(-3), ['Alasan Pembatalan', 'Detail Pembatalan', 'Waktu Pembatalan']);
  assert.deepEqual(rows[1].slice(-3), ['Lainnya', 'Pesanan duplikat', '2026-08-03T10:02:00.000Z']);
});
```

- [ ] **Step 6: Extend `buildCsvRows` with the three exact columns and values from `cancellationDetails(order)`**

- [ ] **Step 7: Run `npm test` and `npm run check`, then commit**

```text
git commit -m "test: define transaction cancellation rules"
```

---

### Task 2: Vercel proxy contract for cancellation

**Files:**
- Modify: `api/sheets.js`
- Modify: `test/sheets-proxy.test.js`

**Interfaces:**
- Consumes POST `{ action: 'cancelOrder', id, cancelReason, cancelDetail }`.
- Produces an upstream POST with the same fields plus the server-side `token`.

- [ ] **Step 1: Add a failing proxy test for `cancelOrder`**

```javascript
test('Vercel proxy allows and forwards cancelOrder with the server token', async (context) => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.GOOGLE_SCRIPT_URL;
  const originalToken = process.env.GOOGLE_SCRIPT_TOKEN;
  context.after(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.GOOGLE_SCRIPT_URL;
    else process.env.GOOGLE_SCRIPT_URL = originalUrl;
    if (originalToken === undefined) delete process.env.GOOGLE_SCRIPT_TOKEN;
    else process.env.GOOGLE_SCRIPT_TOKEN = originalToken;
  });
  process.env.GOOGLE_SCRIPT_URL = 'https://script.example.test/exec';
  process.env.GOOGLE_SCRIPT_TOKEN = 'test-token';
  let forwardedBody;
  global.fetch = async (_url, options) => {
    forwardedBody = JSON.parse(options.body);
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, order: { id: 'TRX-1', status: 'cancelled' } }) };
  };
  const response = createResponse();
  await handler({ method: 'POST', query: {}, body: {
    action: 'cancelOrder', id: 'TRX-1', cancelReason: 'Salah input', cancelDetail: ''
  } }, response);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(forwardedBody, {
    action: 'cancelOrder', id: 'TRX-1', cancelReason: 'Salah input', cancelDetail: '', token: 'test-token'
  });
});
```

- [ ] **Step 2: Run `node --test test/sheets-proxy.test.js` and confirm a 400 response because `cancelOrder` is not allowed**

- [ ] **Step 3: Add `cancelOrder` to `ALLOWED_POST` without adding any delete action**

```javascript
const ALLOWED_POST = new Set(['createOrder', 'updateStatus', 'cancelOrder']);
```

- [ ] **Step 4: Run the focused proxy test and the complete test suite, then commit**

```text
git commit -m "feat: proxy transaction cancellation requests"
```

---

### Task 3: Cancellation dialog in transaction history

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `app.js`
- Modify: `service-worker.js`
- Test: `test/pos-core.test.js`

**Interfaces:**
- Consumes `buildCancellationPayload`, `validateCancellation`, `cancellationDetails`, and POST `cancelOrder`.
- Produces updated local order fields `status`, `cancelReason`, `cancelDetail`, and `cancelledAt` from the backend response.

- [ ] **Step 1: Add the cancellation dialog markup after `success-dialog`**

Use `id="cancel-dialog"`, a summary with `id="cancel-order-summary"`, radio inputs named `cancel-reason` with the three exact reason values, a hidden `id="cancel-detail-field"` containing `id="cancel-detail"` with `maxlength="250"`, an inline `id="cancel-error"`, `id="cancel-close-btn"`, and `id="cancel-submit-btn"` labeled **Ya, batalkan transaksi**.

- [ ] **Step 2: Add focused styles for the history action, cancelled badge/metadata, radio options, conditional detail field, error text, and mobile-safe dialog buttons**

The history button uses `.transaction-cancel-button`; the metadata uses `.cancellation-info`; the dialog reuses the existing rounded dialog language and `.danger-button` color tokens.

- [ ] **Step 3: Add UI state and dialog functions in `app.js`**

```javascript
let cancellationOrderId = '';
let cancellationInProgress = false;

function selectedCancellationReason() {
  return document.querySelector('input[name="cancel-reason"]:checked')?.value || '';
}

function closeCancelDialog() {
  if (cancellationInProgress) return;
  cancellationOrderId = '';
  $('cancel-dialog').close();
}
```

`openCancelDialog(id)` must find a non-cancelled order, reset all inputs and errors, show queue/total/items using text content, set `cancellationOrderId`, and call `showModal()`. `renderCancellationForm()` must show the free-text field only for `Lainnya` and disable submit until `validateCancellation(...)` passes.

- [ ] **Step 4: Implement failure-safe `submitCancellation()`**

Build the request with `buildCancellationPayload`, disable the submit button while in flight, call `api('cancelOrder', { method: 'POST', body })`, replace the matching local order with `result.order`, save the cache, rerender orders/reports, close the dialog, and show `Transaksi berhasil dibatalkan.`. On failure, keep the dialog and its values open and write the escaped server message through `textContent` into `cancel-error`.

- [ ] **Step 5: Split report inputs from history inputs**

Change `ordersForPeriod` to filter only by date. In `renderReports`, derive:

```javascript
const orders = ordersForPeriod(reportPeriod);
const activeOrders = orders.filter((order) => order.status !== 'cancelled');
const metrics = calculateReportMetrics(orders);
```

Use `activeOrders` only for best-seller aggregation. Render every `orders` entry in history. Non-cancelled rows get a **Batalkan transaksi** button with `data-cancel-id`; cancelled rows get the `Dibatalkan` pill plus escaped reason/detail and a localized cancellation time, with no action button.

- [ ] **Step 6: Keep queue and CSV behavior consistent**

Filter `cancelled` orders out of `renderOrders`. Keep `exportCsv()` on the unfiltered period list so cancelled transactions remain in CSV with the new columns.

- [ ] **Step 7: Wire dialog events in `init()` and use event listeners that preserve entered values on API failure**

Bind cancel buttons after each history render, bind reason changes and detail input to `renderCancellationForm`, bind close to `closeCancelDialog`, and bind submit to `submitCancellation`.

- [ ] **Step 8: Bump `styles.css`, `pos-core.js`, and `app.js` query versions and service-worker cache from v4 to v5**

- [ ] **Step 9: Run `npm test`, `npm run check`, and `git diff --check`; then verify the flow in a browser**

Verify one order from each active status, each predefined reason, required `Lainnya` detail, a simulated rejected API response that keeps the dialog open, absence of a cancel button after success, retention in history/CSV, and exclusion from queue and metrics.

- [ ] **Step 10: Commit**

```text
git commit -m "feat: cancel transactions from history"
```

---

### Task 4: Exact Google Apps Script and Sheet migration

**Files:**
- Create: `docs/google-apps-script-cancellation.md`
- Modify: `README.md`

**Interfaces:**
- Consumes `{ action: 'cancelOrder', id, cancelReason, cancelDetail, token }`.
- Produces order fields `status: 'cancelled'`, `cancelReason`, `cancelDetail`, and ISO `cancelledAt`.
- Stores `Alasan Pembatalan`, `Detail Pembatalan`, and `Waktu Pembatalan` in columns K, L, and M after the existing `Catatan Hutang` column J.

- [ ] **Step 1: Document and include `ensureCancellationColumns_`**

```javascript
function ensureCancellationColumns_(sheet) {
  var headers = ['Alasan Pembatalan', 'Detail Pembatalan', 'Waktu Pembatalan'];
  for (var index = 0; index < headers.length; index += 1) {
    var column = 11 + index;
    var current = String(sheet.getRange(1, column).getValue() || '').trim();
    if (!current) sheet.getRange(1, column).setValue(headers[index]);
    else if (current !== headers[index]) throw new Error('Header kolom pembatalan tidak sesuai pada kolom ' + column + '.');
  }
}
```

- [ ] **Step 2: Document exact server-side reason validation and safe idempotent cancellation**

`cancelOrder_` must acquire `LockService.getScriptLock()`, find the ID in `Pesanan App`, return the existing cancelled order without a second write when column G already equals `Dibatalkan`, validate the exact reason allowlist, require and cap `cancelDetail` for `Lainnya`, store safe text in K/L, store a server `Date` in M, update G/K/L/M together, and set column I of every matching `Detail Pesanan App` row to `Dibatalkan`.

- [ ] **Step 3: Document `doPost` routing and `getOrders_` mappings**

Route `action === 'cancelOrder'` to `cancelOrder_(payload)`. Extend order mapping with:

```javascript
cancelReason: String(row[10] || ''),
cancelDetail: String(row[11] || ''),
cancelledAt: row[12] ? new Date(row[12]).toISOString() : ''
```

- [ ] **Step 4: Add a manual verification checklist and README link**

The checklist covers a backup copy, K1:M1 header validation, cancellation of `Menunggu`/`Diproses`/`Selesai`, unchanged row counts, matching main/detail statuses, idempotent retry, API rejection for invalid reason or empty `Lainnya`, report exclusion, history/CSV retention, and deployment as a New version over the active `/exec` Web App.

- [ ] **Step 5: Run `npm test`, `npm run check`, `git diff --check`, inspect `git status --short`, and confirm no credentials or deployment URLs were added**

- [ ] **Step 6: Commit**

```text
git commit -m "docs: add transaction cancellation deployment guide"
```

---

### Task 5: Final end-to-end verification

**Files:**
- Verify all modified files.

**Interfaces:**
- Confirms the browser to Vercel proxy contract automatically and the external Apps Script/Sheets contract through the documented checklist.

- [ ] **Step 1: Run `npm test` and confirm every automated test passes**
- [ ] **Step 2: Run `npm run check` and confirm tests plus all syntax checks pass**
- [ ] **Step 3: Run `git diff --check` and inspect the complete diff against the approved design**
- [ ] **Step 4: Verify the cancellation dialog and report behavior in a local browser session**
- [ ] **Step 5: Report that repository implementation is complete but do not claim live cancellation until the Apps Script guide is applied and deployed**
