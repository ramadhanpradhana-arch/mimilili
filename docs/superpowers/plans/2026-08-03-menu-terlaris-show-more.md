# Menu Terlaris: Lihat Semua Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tampilkan lima menu terlaris yang benar-benar terjual secara default dan izinkan pengguna membuka seluruh daftar pada periode laporan aktif.

**Architecture:** Pindahkan agregasi, pengurutan, dan pemilihan daftar menu terlaris ke fungsi murni di `pos-core.js` supaya perilaku data dapat diuji dengan Node. `app.js` menyimpan status ekspansi sementara, merender hasil, dan mereset status itu ketika periode laporan berubah; `index.html` dan `styles.css` menyediakan tombol yang aksesibel dan sesuai gaya aplikasi.

**Tech Stack:** JavaScript ES2021, DOM browser tanpa framework, Node.js built-in test runner, HTML5, CSS.

**Status:** Selesai dan aktif di production pada commit `9120589`. Verifikasi akhir mencakup 23 pengujian otomatis serta pemeriksaan browser production dengan 5 dari 11 menu pada kondisi ringkas dan seluruh 11 menu setelah ekspansi.

## Global Constraints

- Hanya menu dengan jumlah terjual lebih dari 0 pada periode terpilih yang masuk daftar.
- Transaksi berstatus `cancelled` tidak dihitung.
- Urutan: jumlah terjual menurun, pendapatan menurun, lalu nama secara alfabetis.
- Tampilan ringkas berisi paling banyak 5 menu.
- Tombol tidak tampil ketika jumlah menu 5 atau kurang.
- Status ekspansi kembali tertutup ketika periode laporan berubah.
- Tidak ada perubahan Google Sheets, Apps Script, atau penyimpanan browser.

---

### Task 1: Logika murni menu terlaris

**Files:**
- Modify: `test/pos-core.test.js`
- Modify: `pos-core.js`

**Interfaces:**
- Consumes: Array transaksi dengan bentuk `{ status, items: [{ id, name, qty, subtotal }] }`.
- Produces: `rankBestSellers(orders): Array<{ id, name, qty, revenue }>` dan `bestSellerView(products, expanded, limit = 5): { items, total, canToggle }`.

- [ ] **Step 1: Tambahkan pengujian agregasi, filter, dan urutan yang gagal**

```js
test('best sellers include only sold items from active orders in stable rank order', () => {
  const orders = [
    { status: 'done', items: [
      { id: 'M02', name: 'Berry Tea', qty: 2, subtotal: 20000 },
      { id: 'M01', name: 'Apple Tea', qty: 2, subtotal: 22000 },
      { id: 'M03', name: 'Zero Tea', qty: 0, subtotal: 0 }
    ] },
    { status: 'cancelled', items: [{ id: 'M04', name: 'Cancelled Tea', qty: 9, subtotal: 90000 }] },
    { status: 'done', items: [{ id: 'M05', name: 'Archived Tea', qty: 1, subtotal: 10000 }] }
  ];

  assert.deepEqual(core.rankBestSellers(orders), [
    { id: 'M01', name: 'Apple Tea', qty: 2, revenue: 22000 },
    { id: 'M02', name: 'Berry Tea', qty: 2, revenue: 20000 },
    { id: 'M05', name: 'Archived Tea', qty: 1, revenue: 10000 }
  ]);
});
```

- [ ] **Step 2: Jalankan pengujian dan pastikan gagal karena fungsi belum tersedia**

Run: `node --test test/pos-core.test.js`

Expected: FAIL dengan `core.rankBestSellers is not a function`.

- [ ] **Step 3: Implementasikan agregasi minimal dan export fungsi**

```js
function rankBestSellers(orders) {
  const products = new Map();
  (Array.isArray(orders) ? orders : [])
    .filter((order) => order.status !== 'cancelled')
    .forEach((order) => (Array.isArray(order.items) ? order.items : []).forEach((item) => {
      const id = String(item.id || item.name || '');
      if (!products.has(id)) products.set(id, { id, name: String(item.name || ''), qty: 0, revenue: 0 });
      const product = products.get(id);
      product.qty += Number(item.qty || 0);
      product.revenue += Number(item.subtotal || 0);
    }));
  return [...products.values()]
    .filter((product) => product.qty > 0)
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue || a.name.localeCompare(b.name, 'id'));
}
```

Tambahkan `rankBestSellers` ke object `return` publik `pos-core.js`.

- [ ] **Step 4: Jalankan pengujian dan pastikan lulus**

Run: `node --test test/pos-core.test.js`

Expected: PASS seluruh pengujian.

- [ ] **Step 5: Tambahkan pengujian pemilihan 5 item yang gagal**

```js
test('best seller view limits collapsed results and exposes all expanded results', () => {
  const products = Array.from({ length: 7 }, (_, index) => ({ id: `M${index}`, name: `Menu ${index}`, qty: 7 - index, revenue: 1000 }));
  assert.deepEqual(core.bestSellerView(products, false), { items: products.slice(0, 5), total: 7, canToggle: true });
  assert.deepEqual(core.bestSellerView(products, true), { items: products, total: 7, canToggle: true });
  assert.equal(core.bestSellerView(products.slice(0, 5), false).canToggle, false);
});
```

- [ ] **Step 6: Jalankan pengujian dan pastikan gagal karena fungsi belum tersedia**

Run: `node --test test/pos-core.test.js`

Expected: FAIL dengan `core.bestSellerView is not a function`.

- [ ] **Step 7: Implementasikan pemilihan daftar minimal dan export fungsi**

```js
function bestSellerView(products, expanded, limit = 5) {
  const ranked = Array.isArray(products) ? products : [];
  return {
    items: expanded ? ranked : ranked.slice(0, limit),
    total: ranked.length,
    canToggle: ranked.length > limit
  };
}
```

Tambahkan `bestSellerView` ke object `return` publik `pos-core.js`.

- [ ] **Step 8: Jalankan pengujian dan commit**

Run: `npm test`

Expected: PASS seluruh pengujian.

```bash
git add test/pos-core.test.js pos-core.js
git commit -m "feat: rank and limit best-selling menus"
```

---

### Task 2: Tombol ekspansi pada laporan

**Files:**
- Modify: `app.js:9-29,326-343,425`
- Modify: `index.html:58-60,175-176`
- Modify: `styles.css:94-100`

**Interfaces:**
- Consumes: `rankBestSellers(orders)` dan `bestSellerView(products, expanded, 5)` dari Task 1.
- Produces: Elemen `#best-sellers-toggle` dengan `aria-expanded`, daftar `#best-sellers`, dan state browser `bestSellersExpanded`.

- [ ] **Step 1: Tambahkan struktur tombol tersembunyi dan cache-bust aset**

```html
<div id="best-sellers" class="best-sellers"></div>
<button id="best-sellers-toggle" class="best-sellers-toggle" type="button" aria-expanded="false" aria-controls="best-sellers" hidden></button>
```

Naikkan query string `pos-core.js?v=6` dan `app.js?v=6` agar service worker/browser mengambil perilaku baru.

- [ ] **Step 2: Hubungkan fungsi core dan state ekspansi**

Tambahkan `let bestSellersExpanded = false;` di dekat `reportPeriod`, lalu destructure `rankBestSellers` dan `bestSellerView` dari `window.MimililiCore`.

- [ ] **Step 3: Ganti agregasi inline dengan hasil fungsi murni dan render tombol**

```js
const products = rankBestSellers(orders);
const view = bestSellerView(products, bestSellersExpanded);
const max = products[0]?.qty || 1;
$('best-sellers').innerHTML = view.items.length
  ? view.items.map((product) => `<div class="best-row"><div><strong>${escapeHtml(product.name)}</strong><span>${product.qty} item · ${rupiah(product.revenue)}</span></div><strong>${product.qty}</strong><div class="bar-track"><div class="bar-fill" style="width:${product.qty / max * 100}%"></div></div></div>`).join('')
  : '<div class="empty-state">Belum ada data penjualan pada periode ini.</div>';
const toggle = $('best-sellers-toggle');
toggle.hidden = !view.canToggle;
toggle.setAttribute('aria-expanded', String(bestSellersExpanded));
toggle.textContent = bestSellersExpanded ? 'Tampilkan lebih sedikit' : `Lihat semua (${view.total} menu)`;
```

- [ ] **Step 4: Tambahkan interaksi toggle dan reset periode**

```js
$('best-sellers-toggle').onclick = () => {
  bestSellersExpanded = !bestSellersExpanded;
  renderReports();
};
```

Di handler `#period-tabs button`, set `bestSellersExpanded = false` sebelum `renderReports()`.

- [ ] **Step 5: Tambahkan gaya tombol yang aksesibel**

```css
.best-sellers-toggle { width: 100%; min-height: 44px; margin-top: 14px; border: 1px solid rgba(251,92,92,.35); border-radius: 14px; background: #fff7f5; color: var(--coral-dark); font-weight: 850; }
.best-sellers-toggle:hover { background: #ffefec; }
.best-sellers-toggle:focus-visible { outline: 3px solid rgba(251,92,92,.25); outline-offset: 2px; }
.best-sellers-toggle[hidden] { display: none; }
```

- [ ] **Step 6: Jalankan pemeriksaan otomatis lengkap**

Run: `npm run check`

Expected: Semua test PASS dan pemeriksaan sintaks `pos-core.js`, `app.js`, serta `api/sheets.js` selesai tanpa error.

- [ ] **Step 7: Verifikasi browser secara manual**

Gunakan data periode dengan lebih dari 5 menu terjual dan pastikan:

- Kondisi awal menampilkan tepat 5 baris.
- `Lihat semua (N menu)` membuka seluruh item dan `aria-expanded="true"`.
- `Tampilkan lebih sedikit` kembali ke 5 item.
- Perubahan periode mengembalikan kondisi ringkas.
- Periode dengan 5 menu atau kurang tidak menampilkan tombol.
- Menu dengan kuantitas 0 dan transaksi `cancelled` tidak muncul.
- Nama menu dengan karakter `<`, `>`, `&`, atau tanda kutip tampil sebagai teks, bukan HTML.

- [ ] **Step 8: Commit perubahan UI**

```bash
git add app.js index.html styles.css
git commit -m "feat: expand complete best-seller list"
```

---

### Task 3: Verifikasi akhir

**Files:**
- Verify only: `test/pos-core.test.js`, `pos-core.js`, `app.js`, `index.html`, `styles.css`

**Interfaces:**
- Consumes: Implementasi Task 1 dan Task 2.
- Produces: Bukti bahwa seluruh fitur dan regresi terverifikasi.

- [ ] **Step 1: Jalankan suite final**

Run: `npm run check`

Expected: Semua test PASS; semua pemeriksaan sintaks selesai tanpa error atau warning aplikasi.

- [ ] **Step 2: Periksa scope perubahan**

Run: `git status --short` dan `git diff HEAD~2 -- test/pos-core.test.js pos-core.js app.js index.html styles.css`

Expected: Hanya file fitur yang direncanakan berubah; tidak ada file sementara atau perubahan yang tidak berkaitan.
