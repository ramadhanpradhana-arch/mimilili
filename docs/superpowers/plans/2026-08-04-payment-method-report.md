# Payment Method Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan tiga tab laporan Cash, QRIS, dan Pintro yang menampilkan jumlah transaksi serta total nominal untuk periode hari, minggu, atau bulan yang aktif.

**Architecture:** Agregasi metode pembayaran ditempatkan sebagai fungsi murni di `pos-core.js` agar aturan bisnis dapat diuji tanpa DOM. `app.js` memakai transaksi yang sudah difilter oleh periode, menyimpan tab metode aktif, dan merender hasil agregasi ke panel baru yang strukturnya berada di `index.html` serta presentasinya di `styles.css`.

**Tech Stack:** HTML5, CSS, JavaScript browser tanpa framework, Node.js built-in test runner, service worker PWA.

## Global Constraints

- Metode yang ditampilkan hanya `Cash`, `QRIS`, dan `Pintro`.
- Setiap metode menampilkan jumlah transaksi dan total nominal.
- Filter `Hari ini`, `Minggu ini`, dan `Bulan ini` yang sudah ada mengendalikan hasil panel.
- Minggu dimulai hari Senin dan bulan dimulai tanggal 1 berdasarkan waktu lokal perangkat.
- Transaksi berstatus `cancelled` tidak dihitung.
- Kondisi tanpa transaksi menampilkan `0 transaksi` dan `Rp0`.
- Tidak mengubah Google Sheets, Apps Script, endpoint Vercel, payload, atau skema transaksi.

---

### Task 1: Agregasi Metode Pembayaran

**Files:**
- Modify: `pos-core.js`
- Test: `test/pos-core.test.js`

**Interfaces:**
- Consumes: `orders`, berupa array transaksi dengan properti `payment`, `status`, dan `total`.
- Produces: `calculatePaymentMethodSummary(orders) -> { Cash, QRIS, Pintro }` dengan setiap nilai berbentuk `{ transactionCount: number, totalAmount: number }`.

- [ ] **Step 1: Tulis tes gagal untuk perhitungan tiga metode**

Tambahkan ke `test/pos-core.test.js`:

```js
test('payment method summary counts transactions and totals for supported methods', () => {
  const orders = [
    { payment: 'Cash', status: 'done', total: 12000 },
    { payment: 'Cash', status: 'waiting', total: 8000 },
    { payment: 'QRIS', status: 'processing', total: 15000 },
    { payment: 'Pintro', status: 'done', total: 9000 }
  ];

  assert.deepEqual(core.calculatePaymentMethodSummary(orders), {
    Cash: { transactionCount: 2, totalAmount: 20000 },
    QRIS: { transactionCount: 1, totalAmount: 15000 },
    Pintro: { transactionCount: 1, totalAmount: 9000 }
  });
});

test('payment method summary excludes cancelled and unsupported methods', () => {
  const orders = [
    { payment: 'Cash', status: 'cancelled', total: 50000 },
    { payment: 'Hutang', status: 'done', total: 18000 },
    { payment: 'Transfer', status: 'done', total: 22000 }
  ];

  assert.deepEqual(core.calculatePaymentMethodSummary(orders), {
    Cash: { transactionCount: 0, totalAmount: 0 },
    QRIS: { transactionCount: 0, totalAmount: 0 },
    Pintro: { transactionCount: 0, totalAmount: 0 }
  });
});

test('payment method summary handles empty input and invalid totals safely', () => {
  assert.deepEqual(core.calculatePaymentMethodSummary(null), {
    Cash: { transactionCount: 0, totalAmount: 0 },
    QRIS: { transactionCount: 0, totalAmount: 0 },
    Pintro: { transactionCount: 0, totalAmount: 0 }
  });

  assert.deepEqual(core.calculatePaymentMethodSummary([
    { payment: 'QRIS', status: 'done', total: 'tidak valid' }
  ]).QRIS, { transactionCount: 1, totalAmount: 0 });
});
```

- [ ] **Step 2: Jalankan tes dan pastikan gagal karena fungsi belum tersedia**

Run: `npm test -- --test-name-pattern="payment method summary"`

Expected: FAIL dengan `core.calculatePaymentMethodSummary is not a function`.

- [ ] **Step 3: Implementasikan agregasi minimal dan ekspor fungsi**

Tambahkan sebelum `rankBestSellers()` pada `pos-core.js`:

```js
function calculatePaymentMethodSummary(orders) {
  const summary = {
    Cash: { transactionCount: 0, totalAmount: 0 },
    QRIS: { transactionCount: 0, totalAmount: 0 },
    Pintro: { transactionCount: 0, totalAmount: 0 }
  };

  (Array.isArray(orders) ? orders : [])
    .filter((order) => order && order.status !== 'cancelled' && Object.hasOwn(summary, order.payment))
    .forEach((order) => {
      const method = summary[order.payment];
      const total = Number(order.total);
      method.transactionCount += 1;
      method.totalAmount += Number.isFinite(total) ? total : 0;
    });

  return summary;
}
```

Tambahkan `calculatePaymentMethodSummary` ke objek ekspor `return` pada akhir `pos-core.js`.

- [ ] **Step 4: Jalankan seluruh tes**

Run: `npm test`

Expected: seluruh tes PASS.

- [ ] **Step 5: Commit logika dan tes**

```bash
git add pos-core.js test/pos-core.test.js
git commit -m "feat: aggregate payment method reports"
```

### Task 2: Panel Tab dan Tabel Metode Pembayaran

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `service-worker.js`

**Interfaces:**
- Produces DOM buttons: `[data-payment-report="Cash"]`, `[data-payment-report="QRIS"]`, dan `[data-payment-report="Pintro"]`.
- Produces DOM IDs: `payment-report-count` dan `payment-report-total`.
- Produces cache asset version `v9`.

- [ ] **Step 1: Tambahkan struktur panel laporan**

Di `index.html`, setelah `.metric-grid` dan sebelum `.report-grid`, tambahkan:

```html
<article class="panel payment-report-panel">
  <div class="panel-head payment-report-head">
    <div><p class="eyebrow">Pembayaran</p><h3>Metode pembayaran</h3></div>
    <span class="payment-report-period">Mengikuti periode di atas</span>
  </div>
  <div class="payment-report-tabs" role="tablist" aria-label="Pilih metode pembayaran">
    <button type="button" class="active" role="tab" aria-selected="true" data-payment-report="Cash">Cash</button>
    <button type="button" role="tab" aria-selected="false" data-payment-report="QRIS">QRIS</button>
    <button type="button" role="tab" aria-selected="false" data-payment-report="Pintro">Pintro</button>
  </div>
  <dl class="payment-report-table" aria-live="polite">
    <div><dt>Jumlah transaksi</dt><dd id="payment-report-count">0 transaksi</dd></div>
    <div><dt>Total nominal</dt><dd id="payment-report-total">Rp0</dd></div>
  </dl>
</article>
```

Naikkan query version `styles.css`, `pos-core.js`, dan `app.js` dari `v8` menjadi `v9`.

- [ ] **Step 2: Tambahkan styling responsif yang menyatu dengan laporan**

Tambahkan ke `styles.css` di dekat aturan laporan:

```css
.payment-report-panel { margin-bottom: 14px; overflow: hidden; }
.payment-report-head { align-items: flex-start; }
.payment-report-head h3 { margin-top: 2px; }
.payment-report-period { max-width: 130px; color: var(--muted); font-size: 11px; line-height: 1.35; text-align: right; }
.payment-report-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; padding: 5px; border-radius: 15px; background: #f3eee9; }
.payment-report-tabs button { min-height: 40px; border: 0; border-radius: 11px; background: transparent; color: var(--muted); font-weight: 850; transition: background .18s ease, color .18s ease, box-shadow .18s ease, transform .18s ease; }
.payment-report-tabs button.active { background: white; color: var(--coral-dark); box-shadow: 0 5px 16px rgba(70,47,38,.09); }
.payment-report-tabs button:active { transform: translateY(1px); }
.payment-report-tabs button:focus-visible { outline: 3px solid rgba(251,92,92,.25); outline-offset: 2px; }
.payment-report-table { margin: 14px 0 0; border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
.payment-report-table > div { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px; background: #fffdfa; }
.payment-report-table > div + div { border-top: 1px solid var(--line); }
.payment-report-table dt { color: var(--muted); font-size: 13px; }
.payment-report-table dd { margin: 0; color: var(--ink); font-size: 16px; font-weight: 900; text-align: right; }
.payment-report-table > div:last-child dd { color: var(--coral-dark); font-size: 20px; }
```

- [ ] **Step 3: Naikkan cache service worker**

Ubah `service-worker.js` menjadi:

```js
const CACHE = 'mimilili-pos-v9';
const ASSETS = ['./', './index.html', './styles.css?v=9', './pos-core.js?v=9', './app.js?v=9', './manifest.webmanifest', './icon.svg'];
```

- [ ] **Step 4: Jalankan pemeriksaan statis**

Run: `npm run check`

Expected: seluruh tes PASS dan semua pemeriksaan sintaks selesai tanpa error.

- [ ] **Step 5: Commit struktur dan styling**

```bash
git add index.html styles.css service-worker.js
git commit -m "feat: add payment report panel"
```

### Task 3: Integrasi Tab dengan Periode Laporan

**Files:**
- Modify: `app.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: `calculatePaymentMethodSummary(orders)` dari Task 1.
- Consumes: tombol dan DOM ID dari Task 2.
- Produces: state `selectedPaymentReport`, default `Cash`, yang dipertahankan ketika periode berubah.

- [ ] **Step 1: Tambahkan state dan impor helper**

Di dekat `reportPeriod`, tambahkan:

```js
let selectedPaymentReport = 'Cash';
```

Tambahkan `calculatePaymentMethodSummary` pada destructuring `window.MimililiCore`.

- [ ] **Step 2: Render ringkasan untuk metode aktif**

Di `renderReports()`, setelah `const metrics = calculateReportMetrics(orders);`, tambahkan:

```js
const paymentSummary = calculatePaymentMethodSummary(orders);
const selectedSummary = paymentSummary[selectedPaymentReport];
$('payment-report-count').textContent = `${selectedSummary.transactionCount} transaksi`;
$('payment-report-total').textContent = rupiah(selectedSummary.totalAmount);
document.querySelectorAll('[data-payment-report]').forEach((button) => {
  const isActive = button.dataset.paymentReport === selectedPaymentReport;
  button.classList.toggle('active', isActive);
  button.setAttribute('aria-selected', String(isActive));
});
```

- [ ] **Step 3: Hubungkan klik tab metode**

Di `init()`, setelah handler `#best-sellers-toggle`, tambahkan:

```js
document.querySelectorAll('[data-payment-report]').forEach((button) => {
  button.onclick = () => {
    selectedPaymentReport = button.dataset.paymentReport;
    renderReports();
  };
});
```

Handler periode yang sudah ada tetap memanggil `renderReports()` dan tidak mengubah `selectedPaymentReport`.

- [ ] **Step 4: Dokumentasikan hasil laporan**

Tambahkan ke daftar kemampuan laporan pada `README.md`:

```markdown
- Ringkasan Cash, QRIS, dan Pintro berupa jumlah transaksi serta total nominal untuk periode hari, minggu, atau bulan.
```

- [ ] **Step 5: Jalankan verifikasi otomatis lengkap**

Run: `npm run check`

Expected: seluruh tes PASS; `pos-core.js`, `app.js`, dan `api/sheets.js` lolos pemeriksaan sintaks.

Run: `git diff --check`

Expected: tidak ada whitespace error.

- [ ] **Step 6: Verifikasi antarmuka secara manual**

Jalankan server statis dan verifikasi pada viewport ponsel serta desktop:

1. Menu Laporan menampilkan panel metode setelah kartu metrik.
2. Cash aktif secara default dan memiliki `aria-selected="true"`.
3. Cash, QRIS, dan Pintro menampilkan jumlah serta nominal yang berbeda sesuai data.
4. Data kosong menampilkan `0 transaksi` dan `Rp0`.
5. Transaksi `cancelled` tidak menambah angka.
6. Mengganti Hari ini, Minggu ini, dan Bulan ini memperbarui angka tanpa mengubah tab metode aktif.
7. Panel tidak meluber atau menutupi navigasi pada layar kecil dan besar.

- [ ] **Step 7: Commit integrasi dan dokumentasi**

```bash
git add app.js README.md
git commit -m "feat: connect payment reports to periods"
```
