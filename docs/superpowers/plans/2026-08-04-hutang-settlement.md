# Pelunasan Hutang Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memungkinkan kasir menandai seluruh nilai transaksi Hutang sebagai lunas dari Riwayat dengan konfirmasi, penyimpanan permanen di Google Sheets, dan pembaruan laporan.

**Architecture:** `pos-core.js` menjadi tempat aturan status hutang murni dan dapat diuji. `app.js` mengelola dialog serta sinkronisasi UI, proxy Vercel meneruskan action `settleDebt`, dan panduan Google Apps Script menyediakan migrasi kolom serta handler idempotent karena source backend tidak berada dalam repository.

**Tech Stack:** JavaScript browser tanpa framework, Node.js built-in test runner, Vercel Function, Google Apps Script, Google Sheets, HTML/CSS/PWA.

## Global Constraints

- Pelunasan selalu untuk seluruh nilai transaksi; tidak ada input nominal atau cicilan.
- Tidak menyimpan metode pembayaran pelunasan.
- Nilai `payment` asli tetap `Hutang` setelah pelunasan.
- Transaksi lama Hutang tanpa status diperlakukan sebagai `unpaid`.
- Transaksi batal dan non-Hutang tidak dapat dilunasi.
- Request ulang terhadap Hutang yang sudah lunas harus idempotent dan tidak mengganti timestamp.
- Google Sheets tetap menjadi sumber kebenaran.
- Kolom N adalah `Status Hutang`; kolom O adalah `Waktu Pelunasan`.
- Tidak menambah dependency runtime atau test baru.

## File map

- Modify `test/pos-core.test.js`: kontrak status, eligibility, payload, metrik, dan CSV pelunasan.
- Modify `pos-core.js`: aturan domain pelunasan yang bebas DOM/jaringan.
- Modify `test/sheets-proxy.test.js`: kontrak forwarding action `settleDebt`.
- Modify `api/sheets.js`: allowlist action proxy.
- Modify `index.html`: dialog konfirmasi dan cache-busting asset versi 8.
- Modify `styles.css`: badge lunas, tombol pelunasan, dan dialog.
- Modify `app.js`: state dialog, request, pembaruan cache, dan rendering status.
- Modify `service-worker.js`: cache PWA versi 8.
- Create `docs/google-apps-script-debt-settlement.md`: instruksi backend lengkap untuk kolom N–O dan action `settleDebt`.
- Modify `README.md`: dokumentasikan fitur dan tautkan panduan backend.

---

### Task 1: Debt settlement domain rules

**Files:**
- Modify: `test/pos-core.test.js`
- Modify: `pos-core.js`

**Interfaces:**
- Produces: `debtDetails(order) -> { isDebt, isUnpaid, isPaid, paymentLabel, statusLabel, note, settledAt }`
- Produces: `canSettleDebt(order) -> boolean`
- Produces: `buildDebtSettlementPayload(id) -> { id: string }`
- Updates: `calculateReportMetrics(orders)` so `debtTotal` includes only effective unpaid debt.
- Updates: `buildCsvRows(...)` with `Waktu Pelunasan` as the final column.

- [ ] **Step 1: Write failing normalization and eligibility tests**

Add these tests after the existing `Hutang is labeled unpaid` test:

```js
test('legacy Hutang without debtStatus is treated as unpaid', () => {
  assert.deepEqual(core.debtDetails({
    payment: 'Hutang', debtNote: 'Budi - 7A', status: 'done'
  }), {
    isDebt: true,
    isUnpaid: true,
    isPaid: false,
    paymentLabel: 'Hutang · Belum lunas',
    statusLabel: 'Belum lunas',
    note: 'Budi - 7A',
    settledAt: ''
  });
});

test('paid Hutang exposes its settlement and cannot be settled again from UI', () => {
  const order = {
    payment: 'Hutang', debtNote: 'Budi - 7A', status: 'done', debtStatus: 'paid',
    debtSettledAt: '2026-08-04T10:15:00.000Z'
  };
  assert.deepEqual(core.debtDetails(order), {
    isDebt: true,
    isUnpaid: false,
    isPaid: true,
    paymentLabel: 'Hutang · Lunas',
    statusLabel: 'Lunas',
    note: 'Budi - 7A',
    settledAt: '2026-08-04T10:15:00.000Z'
  });
  assert.equal(core.canSettleDebt(order), false);
});

test('only active unpaid Hutang can enter settlement flow', () => {
  assert.equal(core.canSettleDebt({ payment: 'Hutang', status: 'waiting' }), true);
  assert.equal(core.canSettleDebt({ payment: 'Hutang', status: 'done', debtStatus: 'unpaid' }), true);
  assert.equal(core.canSettleDebt({ payment: 'Hutang', status: 'done', debtStatus: 'paid' }), false);
  assert.equal(core.canSettleDebt({ payment: 'Hutang', status: 'cancelled' }), false);
  assert.equal(core.canSettleDebt({ payment: 'Cash', status: 'done' }), false);
  assert.equal(core.canSettleDebt(null), false);
});
```

Update existing `debtDetails` expectations to include `isUnpaid`, `isPaid`, and `settledAt`.

- [ ] **Step 2: Run focused tests and verify failure**

Run: `node --test --test-name-pattern="Hutang|settlement flow" test/pos-core.test.js`

Expected: FAIL because the new fields and `canSettleDebt` do not exist.

- [ ] **Step 3: Implement status normalization and eligibility**

Replace `debtDetails` and add `canSettleDebt` in `pos-core.js`:

```js
function debtDetails(order) {
  const isDebt = Boolean(order && order.payment === 'Hutang' && order.status !== 'cancelled');
  const isPaid = Boolean(isDebt && order.debtStatus === 'paid');
  const isUnpaid = Boolean(isDebt && !isPaid);
  return {
    isDebt,
    isUnpaid,
    isPaid,
    paymentLabel: isPaid ? 'Hutang · Lunas' : isUnpaid ? 'Hutang · Belum lunas' : String((order && order.payment) || ''),
    statusLabel: isPaid ? 'Lunas' : isUnpaid ? 'Belum lunas' : '',
    note: isDebt ? String(order.debtNote || '') : '',
    settledAt: isPaid ? String(order.debtSettledAt || '') : ''
  };
}

function canSettleDebt(order) {
  return debtDetails(order).isUnpaid;
}
```

Export `canSettleDebt` from the returned core object.

- [ ] **Step 4: Add failing payload, metric, and CSV tests**

Add:

```js
test('settlement payload trims and validates the transaction ID', () => {
  assert.deepEqual(core.buildDebtSettlementPayload(' TRX-1 '), { id: 'TRX-1' });
  assert.throws(() => core.buildDebtSettlementPayload('   '), /ID transaksi tidak valid/);
});

test('paid Hutang remains revenue but leaves outstanding debt', () => {
  const metrics = core.calculateReportMetrics([
    { payment: 'Hutang', debtStatus: 'unpaid', total: 20000, status: 'done', items: [{ qty: 2 }] },
    { payment: 'Hutang', debtStatus: 'paid', total: 15000, status: 'done', items: [{ qty: 1 }] },
    { payment: 'Cash', total: 10000, status: 'done', items: [{ qty: 1 }] }
  ]);
  assert.deepEqual(metrics, {
    revenue: 45000, orderCount: 3, itemCount: 4, average: 15000, debtTotal: 20000
  });
});

test('CSV exports paid debt status and settlement time', () => {
  const rows = core.buildCsvRows([{
    id: 'TRX-1', queue: 'A001', createdAt: '2026-08-04T10:00:00.000Z',
    payment: 'Hutang', debtNote: 'Budi - 7A', debtStatus: 'paid',
    debtSettledAt: '2026-08-04T10:15:00.000Z', status: 'done', total: 20000,
    items: [{ name: 'Peach Tea', qty: 2 }]
  }], (value) => value, (value) => value);
  assert.equal(rows[0].at(-1), 'Waktu Pelunasan');
  assert.equal(rows[1][4], 'Lunas');
  assert.equal(rows[1].at(-1), '2026-08-04T10:15:00.000Z');
});
```

- [ ] **Step 5: Run focused tests and verify failure**

Run: `node --test --test-name-pattern="settlement payload|paid Hutang|CSV exports paid" test/pos-core.test.js`

Expected: FAIL because payload creation, unpaid-only metrics, and settlement CSV column are absent.

- [ ] **Step 6: Implement payload, metrics, and CSV behavior**

Add:

```js
function buildDebtSettlementPayload(id) {
  const normalizedId = String(id || '').trim();
  if (!normalizedId) throw new Error('ID transaksi tidak valid.');
  return { id: normalizedId };
}
```

Change the `debtTotal` filter to `debtDetails(order).isUnpaid`. Append `Waktu Pelunasan` to the CSV header and `debt.settledAt` to every CSV row. Export `buildDebtSettlementPayload`.

- [ ] **Step 7: Run the domain suite**

Run: `node --test test/pos-core.test.js`

Expected: all tests PASS, including updated legacy expectations.

- [ ] **Step 8: Commit domain rules**

```bash
git add pos-core.js test/pos-core.test.js
git commit -m "feat: model debt settlement status"
```

---

### Task 2: Proxy support for settlement requests

**Files:**
- Modify: `test/sheets-proxy.test.js`
- Modify: `api/sheets.js`

**Interfaces:**
- Consumes: POST body `{ action: "settleDebt", id: string }`.
- Produces: forwarded body with server-owned `token` and unchanged upstream response.

- [ ] **Step 1: Write the failing proxy test**

Add:

```js
test('Vercel proxy allows and forwards settleDebt with the server token', async (context) => {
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
    return {
      ok: true, status: 200,
      text: async () => JSON.stringify({ ok: true, order: { id: 'TRX-1', debtStatus: 'paid' } })
    };
  };
  const response = createResponse();
  await handler({ method: 'POST', query: {}, body: { action: 'settleDebt', id: 'TRX-1' } }, response);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(forwardedBody, { action: 'settleDebt', id: 'TRX-1', token: 'test-token' });
});
```

- [ ] **Step 2: Run test and verify failure**

Run: `node --test --test-name-pattern="settleDebt" test/sheets-proxy.test.js`

Expected: FAIL with status 400 because `settleDebt` is not allowed.

- [ ] **Step 3: Allow the action**

Change the allowlist to:

```js
const ALLOWED_POST = new Set(['createOrder', 'updateStatus', 'cancelOrder', 'settleDebt']);
```

- [ ] **Step 4: Run proxy tests**

Run: `node --test test/sheets-proxy.test.js`

Expected: all tests PASS.

- [ ] **Step 5: Commit proxy support**

```bash
git add api/sheets.js test/sheets-proxy.test.js
git commit -m "feat: proxy debt settlement requests"
```

---

### Task 3: Settlement confirmation UI

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `app.js`
- Modify: `service-worker.js`

**Interfaces:**
- Consumes: `debtDetails`, `canSettleDebt`, and `buildDebtSettlementPayload` from `window.MimililiCore`.
- Calls: `api('settleDebt', { method: 'POST', body: { id } })`.
- Consumes response: `{ ok: true, order: Order }`.
- Produces DOM IDs: `settle-debt-dialog`, `settle-debt-close-btn`, `settle-debt-summary`, `settle-debt-error`, `settle-debt-back-btn`, and `settle-debt-submit-btn`.

- [ ] **Step 1: Add dialog markup**

Insert after `#cancel-dialog`:

```html
<dialog id="settle-debt-dialog" class="settle-debt-dialog" aria-labelledby="settle-debt-dialog-title">
  <div class="settle-debt-dialog-head">
    <div><p class="eyebrow">Riwayat transaksi</p><h2 id="settle-debt-dialog-title">Lunasi hutang?</h2></div>
    <button id="settle-debt-close-btn" class="icon-button" type="button" aria-label="Tutup dialog">×</button>
  </div>
  <p id="settle-debt-summary" class="settle-debt-summary"></p>
  <p class="muted">Seluruh nilai transaksi akan ditandai lunas. Nominal transaksi dan metode pembayaran awal tidak berubah.</p>
  <p id="settle-debt-error" class="settle-debt-error" role="alert" hidden></p>
  <div class="settle-debt-dialog-actions">
    <button id="settle-debt-back-btn" class="secondary-button" type="button">Kembali</button>
    <button id="settle-debt-submit-btn" class="checkout-button" type="button">Ya, tandai lunas</button>
  </div>
</dialog>
```

- [ ] **Step 2: Add focused styling**

Add styles for green `debt-badge paid`, `.transaction-settle-button`, `.debt-settled-at`, and the dialog classes. Reuse the sizing/backdrop/head/summary/action-grid patterns from `.cancel-dialog`, but use green borders/backgrounds for the settlement action. Ensure disabled confirmation state is visible and `[hidden]` error remains hidden.

- [ ] **Step 3: Add UI state and domain imports**

Near cancellation state add:

```js
let settlementOrderId = '';
let settlementInProgress = false;
```

Add `canSettleDebt` and `buildDebtSettlementPayload` to the `window.MimililiCore` destructuring.

- [ ] **Step 4: Implement dialog functions**

Add functions with these exact responsibilities:

```js
function settlementOrder() {
  return state.orders.find((order) => order.id === settlementOrderId);
}

function setSettlementError(message = '') {
  $('settle-debt-error').textContent = message;
  $('settle-debt-error').hidden = !message;
}

function openSettlementDialog(id) {
  const order = state.orders.find((item) => item.id === id);
  if (!canSettleDebt(order)) return showToast('Hutang ini tidak dapat dilunasi.');
  settlementOrderId = id;
  setSettlementError();
  $('settle-debt-summary').textContent = `${order.queue} · ${order.debtNote || 'Tanpa catatan'} · ${rupiah(order.total)}`;
  $('settle-debt-dialog').showModal();
}

function closeSettlementDialog() {
  if (settlementInProgress) return;
  settlementOrderId = '';
  setSettlementError();
  $('settle-debt-dialog').close();
}

async function submitDebtSettlement() {
  let body;
  try {
    body = buildDebtSettlementPayload(settlementOrderId);
  } catch (error) {
    return setSettlementError(error.message);
  }
  settlementInProgress = true;
  const button = $('settle-debt-submit-btn');
  button.disabled = true;
  button.textContent = 'Menyimpan…';
  setSettlementError();
  try {
    const result = await api('settleDebt', { method: 'POST', body });
    const index = state.orders.findIndex((order) => order.id === result.order.id);
    if (index >= 0) state.orders[index] = result.order;
    else state.orders.unshift(result.order);
    saveCache();
    settlementOrderId = '';
    $('settle-debt-dialog').close();
    renderOrders();
    renderReports();
    showToast('Hutang berhasil ditandai lunas.');
  } catch (error) {
    setSettlementError(error.message);
  } finally {
    settlementInProgress = false;
    button.disabled = false;
    button.textContent = 'Ya, tandai lunas';
  }
}
```

Remove `settlementOrder()` if it remains unused after integration.

- [ ] **Step 5: Render unpaid and paid debt states in Riwayat**

For each order in `renderReports()`:

- use `debt.isUnpaid` for the amber `Belum lunas` block;
- use `debt.isPaid` for a green `Lunas` badge plus formatted `debt.settledAt`;
- render `Lunasi hutang` with `data-settle-debt-id` only when `canSettleDebt(order)` is true;
- retain the independent cancellation button when `canCancelOrder(order)` is true;
- attach click handlers after assigning `transactions-list.innerHTML`.

Use `escapeHtml` for IDs, notes, labels, and timestamps placed in markup. Use `textContent` for dialog summary.

- [ ] **Step 6: Wire dialog controls**

In `init()`:

```js
$('settle-debt-close-btn').onclick = closeSettlementDialog;
$('settle-debt-back-btn').onclick = closeSettlementDialog;
$('settle-debt-submit-btn').onclick = submitDebtSettlement;
$('settle-debt-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  closeSettlementDialog();
});
```

- [ ] **Step 7: Bump PWA asset version**

Change asset query strings in `index.html` from `v=7` to `v=8`. Change `CACHE` to `mimilili-pos-v8` and cached asset query strings to `v=8` in `service-worker.js`.

- [ ] **Step 8: Run static verification**

Run: `npm run check`

Expected: all tests and syntax checks PASS.

- [ ] **Step 9: Manually verify the UI locally**

Serve `app/`, open the Laporan view, and use fixture/cache data or a test backend to verify:

- only active unpaid Hutang has `Lunasi hutang`;
- confirmation includes queue, note, and total;
- closing the dialog does not change data;
- the pending state disables the confirm button;
- backend error remains visible in the open dialog;
- success changes the badge to `Lunas`, shows the time, removes the button, and reduces `Hutang belum lunas`;
- layout works at mobile and desktop widths with no console errors.

- [ ] **Step 10: Commit UI integration**

```bash
git add index.html styles.css app.js service-worker.js
git commit -m "feat: add debt settlement confirmation"
```

---

### Task 4: Google Apps Script settlement backend guide

**Files:**
- Create: `docs/google-apps-script-debt-settlement.md`

**Interfaces:**
- Consumes: action `settleDebt` and payload `{ id: string }`.
- Produces: `{ ok: true, order: Order }` with `debtStatus` and `debtSettledAt`.
- Extends sheet `Pesanan App` with columns N–O without changing columns A–M.

- [ ] **Step 1: Document schema migration**

Put this exact function in the guide:

```javascript
function ensureDebtSettlementColumns_(sheet) {
  var headers = ['Status Hutang', 'Waktu Pelunasan'];
  for (var index = 0; index < headers.length; index += 1) {
    var column = 14 + index;
    var current = String(sheet.getRange(1, column).getValue() || '').trim();
    if (!current) {
      sheet.getRange(1, column).setValue(headers[index]);
    } else if (current !== headers[index]) {
      throw new Error('Header pelunasan hutang tidak sesuai pada kolom ' + column + '.');
    }
  }
}
```

State explicitly that it never clears existing cells and must run after `ensureCancellationColumns_`.

- [ ] **Step 2: Document read/write mapping**

Show these exact values at the end of each new `Pesanan App` row:

```javascript
payment === 'Hutang' ? 'Belum lunas' : '',
''
```

Show this exact mapping inside the existing order mapper, after cancellation fields:

```javascript
debtStatus: payment === 'Hutang' && status !== 'cancelled'
  ? (String(row[13] || '') === 'Lunas' ? 'paid' : 'unpaid')
  : '',
debtSettledAt: payment === 'Hutang' &&
  status !== 'cancelled' &&
  String(row[13] || '') === 'Lunas' &&
  row[14]
    ? new Date(row[14]).toISOString()
    : '',
```

Also instruct the reader to define the already-computed `payment` and normalized `status` variables before the returned object. Record these invariants alongside the snippets:

- Hutang create rows write `Belum lunas` to index 13 and an empty settlement time to index 14;
- non-Hutang rows write empty strings;
- order mapping returns `debtStatus: "paid"` only when column N equals `Lunas`, otherwise `unpaid` for active Hutang and `""` for non-Hutang/cancelled;
- `debtSettledAt` is an ISO string only for paid Hutang.

- [ ] **Step 3: Document the idempotent handler**

Include these complete response helpers:

```javascript
function posStatusCode_(value) {
  return {
    'Menunggu': 'waiting',
    'Diproses': 'processing',
    'Selesai': 'done',
    'Dibatalkan': 'cancelled'
  }[String(value || '')] || String(value || '');
}

function settlementOrderResponse_(orderRow, detailRows) {
  var transactionId = String(orderRow[0] || '');
  var createdAt = new Date(orderRow[1]);
  var status = posStatusCode_(orderRow[6]);
  var payment = String(orderRow[5] || '');
  var isActiveDebt = payment === 'Hutang' && status !== 'cancelled';
  var isPaid = isActiveDebt && String(orderRow[13] || '') === 'Lunas';
  var items = detailRows.filter(function(row) {
    return String(row[0] || '') === transactionId;
  }).map(function(row) {
    return {
      id: String(row[3] || ''),
      name: String(row[4] || ''),
      price: Number(row[5] || 0),
      qty: Number(row[6] || 0),
      subtotal: Number(row[7] || 0),
      status: posStatusCode_(row[8])
    };
  });
  return {
    id: transactionId,
    createdAt: createdAt.toISOString(),
    dateKey: Utilities.formatDate(createdAt, 'Asia/Jakarta', 'yyyy-MM-dd'),
    queue: String(orderRow[3] || ''),
    total: Number(orderRow[4] || 0),
    payment: payment,
    status: status,
    itemCount: Number(orderRow[7] || 0),
    note: String(orderRow[8] || ''),
    debtNote: isActiveDebt ? String(orderRow[9] || '') : '',
    cancelReason: status === 'cancelled' ? String(orderRow[10] || '') : '',
    cancelDetail: status === 'cancelled' ? String(orderRow[11] || '') : '',
    cancelledAt: status === 'cancelled' && orderRow[12]
      ? new Date(orderRow[12]).toISOString()
      : '',
    debtStatus: isActiveDebt ? (isPaid ? 'paid' : 'unpaid') : '',
    debtSettledAt: isPaid && orderRow[14]
      ? new Date(orderRow[14]).toISOString()
      : '',
    items: items
  };
}
```

Then include this complete handler:

```javascript
function settleDebt_(payload) {
  var transactionId = String(payload.id || '').trim();
  if (!transactionId) {
    throw new Error('ID transaksi tidak valid.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var spreadsheet = ss_();
    var orderSheet = spreadsheet.getSheetByName('Pesanan App');
    var detailSheet = spreadsheet.getSheetByName('Detail Pesanan App');
    if (!orderSheet || !detailSheet) {
      throw new Error('Tab aplikasi belum tersedia.');
    }

    ensureDebtNoteColumn_(orderSheet);
    ensureCancellationColumns_(orderSheet);
    ensureDebtSettlementColumns_(orderSheet);

    var orderRowCount = Math.max(orderSheet.getLastRow() - 1, 0);
    if (!orderRowCount) {
      throw new Error('Transaksi tidak ditemukan.');
    }
    var orderRows = orderSheet.getRange(2, 1, orderRowCount, 15).getValues();
    var detailRowCount = Math.max(detailSheet.getLastRow() - 1, 0);
    var detailRows = detailRowCount
      ? detailSheet.getRange(2, 1, detailRowCount, 9).getValues()
      : [];
    var orderIndex = -1;
    for (var index = 0; index < orderRows.length; index += 1) {
      if (String(orderRows[index][0] || '') === transactionId) {
        orderIndex = index;
        break;
      }
    }
    if (orderIndex === -1) {
      throw new Error('Transaksi tidak ditemukan.');
    }

    var orderRow = orderRows[orderIndex];
    if (String(orderRow[5] || '') !== 'Hutang') {
      throw new Error('Transaksi ini bukan Hutang.');
    }
    if (String(orderRow[6] || '') === 'Dibatalkan') {
      throw new Error('Transaksi yang dibatalkan tidak dapat dilunasi.');
    }
    if (String(orderRow[13] || '') === 'Lunas') {
      return { ok: true, order: settlementOrderResponse_(orderRow, detailRows) };
    }

    var settledAt = new Date().toISOString();
    var sheetRow = orderIndex + 2;
    orderSheet.getRange(sheetRow, 14, 1, 2).setValues([[
      'Lunas', settledAt
    ]]);
    SpreadsheetApp.flush();

    var stored = orderSheet.getRange(sheetRow, 14, 1, 2).getValues()[0];
    if (String(stored[0] || '') !== 'Lunas' || !stored[1]) {
      throw new Error('Verifikasi pelunasan gagal. Periksa transaksi di Google Sheet.');
    }
    orderRow[13] = 'Lunas';
    orderRow[14] = stored[1];
    return { ok: true, order: settlementOrderResponse_(orderRow, detailRows) };
  } finally {
    lock.releaseLock();
  }
}
```

- [ ] **Step 4: Document action routing and safe deployment**

Show the exact `doPost` branch and setup call:

```javascript
if (payload.action === 'settleDebt') {
  return json_(settleDebt_(payload));
}
```

```javascript
ensureDebtSettlementColumns_(ordersSheet);
```

Then include the production sequence: save, run `testSetup`, verify N1/O1, edit the active Web App deployment, choose New version, preserve its `/exec` URL, test `settleDebt`, and only then deploy the frontend. Manual checks must cover legacy Hutang, new Hutang, retry, cancelled order, and non-Hutang order.

- [ ] **Step 5: Self-check the guide**

Verify every array index against A–O, confirm the lock always releases, confirm timestamps are not replaced on retry, and scan for unfinished or pseudo-code placeholder markers.

- [ ] **Step 6: Commit the backend guide**

```bash
git add docs/google-apps-script-debt-settlement.md
git commit -m "docs: add debt settlement backend migration"
```

---

### Task 5: Product documentation and full verification

**Files:**
- Modify: `README.md`
- Verify: all changed files

**Interfaces:**
- Documents the visible behavior and links the operator to the backend deployment guide.

- [ ] **Step 1: Update README**

Add these facts without claiming production deployment has happened:

- Riwayat supports full Hutang settlement with confirmation;
- settlement does not change the original `Hutang` payment method;
- outstanding debt excludes paid and cancelled Hutang;
- backend requires columns N–O and the `settleDebt` Apps Script action;
- link `docs/google-apps-script-debt-settlement.md` under Panduan backend.

- [ ] **Step 2: Run the complete verification suite**

Run: `npm run check`

Expected: all Node tests PASS and `node --check` reports no syntax errors.

- [ ] **Step 3: Inspect the complete diff**

Run: `git diff --check` and `git status --short`.

Expected: no whitespace errors; only intended implementation and documentation files are modified.

- [ ] **Step 4: Commit product documentation**

```bash
git add README.md
git commit -m "docs: explain debt settlement workflow"
```

- [ ] **Step 5: Record deployment handoff**

Report that local implementation is complete, list test results, link the Apps Script guide, and state clearly that production pelunasan remains unavailable until the Apps Script version and frontend are deployed in the documented order.
