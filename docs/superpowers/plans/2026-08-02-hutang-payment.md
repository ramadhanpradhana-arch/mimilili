# Hutang Payment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Hutang checkout with one required free-text note, unpaid labeling, reporting, CSV data, and exact Google Apps Script storage changes while preserving Cash, QRIS, and Pintro.

**Architecture:** Keep the existing static application and Vercel proxy. Extract Hutang rules and report/CSV calculations into a small browser-and-Node-compatible `pos-core.js` module so behavior can be tested with Node's built-in test runner, then make `app.js` render those results. Google Apps Script remains externally deployed, so the repository will include an exact migration guide based on the current `Pesanan App` layout.

**Tech Stack:** Vanilla HTML/CSS/JavaScript, Node.js built-in `node:test`, Vercel Node function, Google Apps Script, Google Sheets.

## Global Constraints

- Payment choices are exactly `Cash`, `QRIS`, `Pintro`, and `Hutang`.
- Hutang requires one trimmed free-text `debtNote`; whitespace-only text is invalid.
- Cash, QRIS, and Pintro use an empty `debtNote` and preserve their existing flow.
- Every non-cancelled Hutang order remains included in revenue and is also totaled as unpaid debt.
- No debt-settlement or paid-status workflow is added.
- Existing Google Sheet rows and the existing general `note` column remain intact; `Catatan Hutang` is appended as column J.
- No third-party runtime or test dependency is added.

---

### Task 1: Testable Hutang domain rules

**Files:**
- Create: `pos-core.js`
- Create: `test/pos-core.test.js`
- Modify: `package.json`
- Modify: `index.html`

**Interfaces:**
- Produces: `MimililiCore.validateCheckout(items, payment, debtNote) -> { valid, message }`
- Produces: `MimililiCore.buildOrderPayload(items, payment, debtNote) -> { payment, debtNote, items }`
- Produces: `MimililiCore.debtDetails(order) -> { isDebt, paymentLabel, statusLabel, note }`
- Produces: `MimililiCore.calculateReportMetrics(orders) -> { revenue, orderCount, itemCount, average, debtTotal }`
- Produces: `MimililiCore.buildCsvRows(orders, formatDate, statusLabel) -> string[][]`
- Produces: `MimililiCore.escapeHtml(value) -> string`

- [ ] **Step 1: Add failing tests for checkout validation and payload normalization**

```javascript
test('Hutang requires a trimmed debt note', () => {
  assert.deepEqual(core.validateCheckout([{ id: 'M01' }], 'Hutang', '   '), {
    valid: false,
    message: 'Catatan hutang wajib diisi.'
  });
});

test('Hutang payload contains a trimmed note', () => {
  assert.deepEqual(core.buildOrderPayload([{ id: 'M01', qty: 2 }], 'Hutang', '  Budi - 7A  '), {
    payment: 'Hutang',
    debtNote: 'Budi - 7A',
    items: [{ id: 'M01', qty: 2 }]
  });
});

test('non-Hutang payload clears debt note', () => {
  assert.equal(core.buildOrderPayload([{ id: 'M01', qty: 1 }], 'Pintro', 'ignored').debtNote, '');
});
```

- [ ] **Step 2: Run `node --test test/pos-core.test.js` and verify it fails because `pos-core.js` does not exist**

- [ ] **Step 3: Implement the module wrapper, `validateCheckout`, and `buildOrderPayload` minimally**

```javascript
(function attachCore(root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  else root.MimililiCore = core;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createCore() {
  function normalizeDebtNote(payment, debtNote) {
    return payment === 'Hutang' ? String(debtNote || '').trim().slice(0, 250) : '';
  }
  function validateCheckout(items, payment, debtNote) {
    if (!items.length) return { valid: false, message: 'Pesanan masih kosong.' };
    if (payment === 'Hutang' && !normalizeDebtNote(payment, debtNote)) {
      return { valid: false, message: 'Catatan hutang wajib diisi.' };
    }
    return { valid: true, message: '' };
  }
  function buildOrderPayload(items, payment, debtNote) {
    const validation = validateCheckout(items, payment, debtNote);
    if (!validation.valid) throw new Error(validation.message);
    return {
      payment,
      debtNote: normalizeDebtNote(payment, debtNote),
      items: items.map((item) => ({ id: item.id, qty: item.qty }))
    };
  }
  return { validateCheckout, buildOrderPayload };
});
```

- [ ] **Step 4: Run the focused tests and verify they pass**

- [ ] **Step 5: Add failing tests for debt labels, safe note rendering, report totals, and CSV columns**

```javascript
test('Hutang is labeled unpaid and contributes to revenue and debt total', () => {
  const order = { payment: 'Hutang', debtNote: 'Budi <7A>', total: 20000, status: 'waiting', items: [{ qty: 1 }] };
  assert.deepEqual(core.debtDetails(order), {
    isDebt: true,
    paymentLabel: 'Hutang · Belum lunas',
    statusLabel: 'Belum lunas',
    note: 'Budi <7A>'
  });
  assert.deepEqual(core.calculateReportMetrics([order]), {
    revenue: 20000,
    orderCount: 1,
    itemCount: 1,
    average: 20000,
    debtTotal: 20000
  });
  assert.equal(core.escapeHtml(order.debtNote), 'Budi &lt;7A&gt;');
});
```

- [ ] **Step 6: Run the focused tests and verify the new assertions fail for missing functions**

- [ ] **Step 7: Implement `debtDetails`, `calculateReportMetrics`, `buildCsvRows`, and `escapeHtml`**

`buildCsvRows` must produce the header:

```javascript
['ID Transaksi', 'Nomor Antrean', 'Tanggal', 'Metode Bayar', 'Status Hutang', 'Catatan Hutang', 'Status Pesanan', 'Menu', 'Jumlah Item', 'Total']
```

For Hutang rows it emits `Belum lunas` and the note. For other payment methods both debt columns are empty.

- [ ] **Step 8: Update `package.json` scripts to run `node --test` before syntax checks and load `pos-core.js` before `app.js` in `index.html`**

```json
"scripts": {
  "test": "node --test",
  "check": "node --test && node --check pos-core.js && node --check app.js && node --check api/sheets.js"
}
```

- [ ] **Step 9: Run `npm test` and `npm run check`, then commit the task**

```text
git commit -m "test: define Hutang payment rules"
```

---

### Task 2: Hutang checkout interface and presentation

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `app.js`
- Modify: `service-worker.js`
- Test: `test/pos-core.test.js`

**Interfaces:**
- Consumes all `MimililiCore` functions from Task 1.
- Produces a checkout request whose body is `buildOrderPayload(cartDetails(), selectedPayment, debtNoteInput.value)`.

- [ ] **Step 1: Add failing source-contract tests for the Hutang button, one debt-note input, report metric, and core integration**

```javascript
test('checkout markup exposes one Hutang note field and an outstanding metric', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /data-payment="Hutang"/);
  assert.match(html, /id="debt-note"/);
  assert.match(html, /id="metric-debt"/);
});
```

- [ ] **Step 2: Run the focused test and verify it fails because the markup is absent**

- [ ] **Step 3: Add the Hutang payment button, a hidden `Catatan Hutang` field, and a `Hutang belum lunas` metric card**

The field wrapper uses `id="debt-note-field"`, the input uses `id="debt-note"`, `maxlength="250"`, and copy such as `Contoh: Budi - Kelas 7A`.

- [ ] **Step 4: Add focused CSS for the revealed field, inline error state, debt badge/note, and fifth responsive metric card**

- [ ] **Step 5: Wire selection, input, and checkout validity in `app.js`**

`renderCart()` calls `validateCheckout`. Selecting Hutang reveals the field and focuses it. Typing updates button validity. Switching away hides the field and clears any validation state. `checkout()` uses `buildOrderPayload`, and a successful checkout clears the input.

- [ ] **Step 6: Render debt information safely in queue cards and transaction history**

Use `debtDetails(order)` for labels and `escapeHtml(details.note)` before inserting the note into `innerHTML`. Orders without `debtNote` remain compatible.

- [ ] **Step 7: Use `calculateReportMetrics` and `buildCsvRows` for the report and export**

Set `metric-debt` from `debtTotal`. Preserve all existing best-seller behavior. Convert the returned rows to CSV with the existing UTF-8 BOM download flow.

- [ ] **Step 8: Bump static asset query versions and service-worker cache from v3 to v4**

This prevents installed iPads from mixing the old `app.js` with the new `pos-core.js` and markup.

- [ ] **Step 9: Run `npm test`, `npm run check`, and `git diff --check`, then commit the task**

```text
git commit -m "feat: add Hutang checkout and reporting"
```

---

### Task 3: Exact Google Apps Script migration guide

**Files:**
- Create: `docs/google-apps-script-hutang.md`

**Interfaces:**
- Consumes browser payload field `debtNote`.
- Produces order response field `debtNote` from column J (`Catatan Hutang`) in `Pesanan App`.

- [ ] **Step 1: Write the exact accepted-payment replacement**

```javascript
var allowedPayments = [
  'Cash',
  'QRIS',
  'Pintro',
  'Hutang'
];
```

Reject values outside this array rather than silently converting them to Cash.

- [ ] **Step 2: Document exact debt-note validation and normalization inside `createOrder_`**

```javascript
var debtNote = String(payload.debtNote || '').trim().substring(0, 250);

if (payment === 'Hutang' && !debtNote) {
  throw new Error('Catatan hutang wajib diisi.');
}

if (payment !== 'Hutang') {
  debtNote = '';
}
```

- [ ] **Step 3: Document the sheet write and response replacements**

Append `debtNote` after the existing `note` value in `orderSheet.appendRow`, return it in `createOrder_`, and map `debtNote: String(row[9] || '')` in `getOrders_`.

- [ ] **Step 4: Document the column and deployment procedure**

Set cell `J1` in `Pesanan App` to `Catatan Hutang`, save Apps Script, deploy a New version over the active Web App deployment, retain the same `/exec` URL, then redeploy Vercel only if the URL changed.

- [ ] **Step 5: Self-check the guide against the current nine-column row layout and commit it**

```text
git commit -m "docs: add Apps Script Hutang migration"
```

---

### Task 4: Final verification

**Files:**
- Verify all modified files.

**Interfaces:**
- Confirms the complete browser → Vercel proxy → Apps Script → Google Sheet contract.

- [ ] **Step 1: Run `npm test` and confirm all automated behavior tests pass**
- [ ] **Step 2: Run `npm run check` and confirm tests plus all JavaScript syntax checks pass**
- [ ] **Step 3: Run `git diff --check` and inspect `git status --short`**
- [ ] **Step 4: Review the final diff against every requirement in the approved design**
- [ ] **Step 5: Confirm no credentials, tokens, spreadsheet IDs, or deployment URLs were added**
- [ ] **Step 6: Report the manual Google Apps Script deployment step clearly; do not claim live Google Sheet storage until the user deploys the Apps Script update**
