# Cash Change Calculator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan input uang diterima dan perhitungan kembalian langsung pada pembayaran Cash tanpa mengubah backend atau skema Google Sheets.

**Architecture:** Perhitungan dan validasi tunai ditempatkan sebagai fungsi murni di `pos-core.js` agar dapat diuji dengan Node. `app.js` mengelola nilai input untuk transaksi aktif dan menghubungkan hasil perhitungan ke keranjang serta layar sukses, sedangkan `index.html` dan `styles.css` hanya menangani struktur serta presentasi.

**Tech Stack:** HTML5, CSS, JavaScript browser tanpa framework, Node.js built-in test runner.

## Global Constraints

- Panel hanya muncul ketika metode pembayaran `Cash` dipilih.
- Uang diterima wajib berupa bilangan rupiah bulat yang lebih besar dari nol.
- Checkout Cash hanya aktif ketika uang diterima sama dengan atau lebih besar dari total.
- Transaksi disimpan saat **Bayar & buat nomor antrean** ditekan; tombol **OK, pesanan berikutnya** hanya menutup layar sukses.
- Nominal tunai dipertahankan jika backend gagal dan dibersihkan setelah transaksi berhasil atau metode pembayaran diganti.
- Backend, payload transaksi, dan skema Google Sheets tidak berubah.

---

### Task 1: Logika Perhitungan dan Validasi Cash

**Files:**
- Modify: `pos-core.js`
- Test: `test/pos-core.test.js`

**Interfaces:**
- Produces: `cashPaymentDetails(total, received) -> { status, received, difference, valid, message }`
- Produces: `validateCheckout(items, payment, debtNote, total, cashReceived)`
- Produces: `buildOrderPayload(items, payment, debtNote, total, cashReceived)` dengan bentuk payload lama yang tidak memuat nominal tunai.
- Produces: `checkoutDisabled(items, payment, debtNote, checkoutInProgress, total, cashReceived)`

- [ ] **Step 1: Tulis tes gagal untuk seluruh keadaan pembayaran Cash**

Tambahkan tes berikut ke `test/pos-core.test.js`:

```js
test('cash payment details cover empty, short, exact, and change amounts', () => {
  assert.deepEqual(core.cashPaymentDetails(24000, ''), {
    status: 'empty', received: 0, difference: 0, valid: false,
    message: 'Masukkan uang diterima.'
  });
  assert.deepEqual(core.cashPaymentDetails(24000, 20000), {
    status: 'short', received: 20000, difference: 4000, valid: false,
    message: 'Masih kurang Rp4.000'
  });
  assert.deepEqual(core.cashPaymentDetails(24000, 24000), {
    status: 'exact', received: 24000, difference: 0, valid: true,
    message: 'Uang pas'
  });
  assert.deepEqual(core.cashPaymentDetails(24000, 30000), {
    status: 'change', received: 30000, difference: 6000, valid: true,
    message: 'Kembalian Rp6.000'
  });
});

test('cash payment rejects zero, negative, fractional, and non-numeric values', () => {
  for (const value of [0, -1000, 24000.5, 'abc']) {
    assert.equal(core.cashPaymentDetails(24000, value).valid, false);
  }
});

test('Cash checkout requires sufficient received money', () => {
  const items = [{ id: 'M01', qty: 1 }];
  assert.equal(core.validateCheckout(items, 'Cash', '', 24000, '').valid, false);
  assert.equal(core.validateCheckout(items, 'Cash', '', 24000, 20000).valid, false);
  assert.equal(core.validateCheckout(items, 'Cash', '', 24000, 24000).valid, true);
  assert.equal(core.validateCheckout(items, 'Cash', '', 24000, 30000).valid, true);
});

test('non-Cash checkout ignores received money', () => {
  const items = [{ id: 'M01', qty: 1 }];
  assert.equal(core.validateCheckout(items, 'QRIS', '', 24000, '').valid, true);
  assert.equal(core.validateCheckout(items, 'Pintro', '', 24000, '').valid, true);
});
```

Perbarui tes Cash lama agar memanggil `validateCheckout(items, 'Cash', '', 24000, 24000)`. Perbarui tes `checkoutDisabled` agar meneruskan total dan uang diterima untuk kasus Cash atau tetap memakai Hutang.

- [ ] **Step 2: Jalankan tes dan pastikan gagal karena fungsi belum tersedia**

Run: `npm test -- --test-name-pattern="cash payment|Cash checkout|non-Cash checkout"`

Expected: FAIL karena `core.cashPaymentDetails` belum didefinisikan dan validasi Cash lama belum memeriksa nominal.

- [ ] **Step 3: Implementasikan fungsi murni dan sambungkan ke validasi**

Tambahkan fungsi berikut ke `pos-core.js`, lalu ekspor lewat objek `return`:

```js
function formatRupiahNumber(value) {
  return `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value)}`;
}

function cashPaymentDetails(total, received) {
  const normalizedTotal = Number(total);
  const raw = String(received == null ? '' : received).trim();
  const amount = Number(raw);
  if (!raw || !Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0 || !Number.isFinite(normalizedTotal) || normalizedTotal < 0) {
    return { status: 'empty', received: 0, difference: 0, valid: false, message: 'Masukkan uang diterima.' };
  }
  const delta = amount - normalizedTotal;
  if (delta < 0) {
    return { status: 'short', received: amount, difference: Math.abs(delta), valid: false, message: `Masih kurang ${formatRupiahNumber(Math.abs(delta))}` };
  }
  if (delta === 0) {
    return { status: 'exact', received: amount, difference: 0, valid: true, message: 'Uang pas' };
  }
  return { status: 'change', received: amount, difference: delta, valid: true, message: `Kembalian ${formatRupiahNumber(delta)}` };
}
```

Ubah `validateCheckout`, `buildOrderPayload`, dan `checkoutDisabled` agar menerima `total` serta `cashReceived`. Di `validateCheckout`, setelah validasi keranjang dan Hutang, kembalikan `{ valid: false, message: cash.message }` jika metode `Cash` dan `cashPaymentDetails(total, cashReceived).valid` bernilai false. `buildOrderPayload` tetap mengembalikan hanya `payment`, `debtNote`, dan `items`.

- [ ] **Step 4: Jalankan seluruh tes**

Run: `npm test`

Expected: seluruh tes PASS.

- [ ] **Step 5: Commit logika dan tes**

```bash
git add pos-core.js test/pos-core.test.js
git commit -m "feat: calculate and validate cash change"
```

### Task 2: Struktur dan Presentasi Panel Cash

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `service-worker.js`

**Interfaces:**
- Consumes: status `empty`, `short`, `exact`, dan `change` dari `cashPaymentDetails`.
- Produces DOM IDs: `cash-payment-field`, `cash-received`, `cash-payment-result`, `success-cash-details`, `success-cash-received`, dan `success-cash-change`.

- [ ] **Step 1: Tambahkan markup panel tunai dan detail layar sukses**

Di dalam `.payment-block`, setelah `.payment-options` dan sebelum `.debt-note-field`, tambahkan:

```html
<div class="cash-payment-field" id="cash-payment-field">
  <label for="cash-received">Uang diterima <span>Wajib</span></label>
  <input id="cash-received" type="number" min="1" step="1" inputmode="numeric" autocomplete="off" placeholder="Contoh: 30000" aria-describedby="cash-payment-result" />
  <strong id="cash-payment-result" class="cash-payment-result empty" aria-live="polite">Masukkan uang diterima.</strong>
</div>
```

Di layar sukses, setelah `#success-total`, tambahkan:

```html
<div id="success-cash-details" class="success-cash-details" hidden>
  <div><span>Uang diterima</span><strong id="success-cash-received">Rp0</strong></div>
  <div class="success-change"><span>Kembalian</span><strong id="success-cash-change">Rp0</strong></div>
</div>
```

Ubah teks tombol `#new-order-btn` menjadi **OK, pesanan berikutnya**. Naikkan query version `styles.css`, `pos-core.js`, dan `app.js` menjadi `v=7` agar PWA mengambil aset terbaru.

- [ ] **Step 2: Tambahkan gaya untuk keadaan input, hasil, dan layar sukses**

Tambahkan aturan CSS terfokus:

```css
.cash-payment-field { margin-top: 11px; padding: 13px; border: 1px solid #b9d8ca; border-radius: 16px; background: #f2fbf7; animation: reveal-field .18s ease-out; }
.cash-payment-field[hidden] { display: none; }
.cash-payment-field label { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 8px; color: #245a43; font-size: 13px; font-weight: 850; }
.cash-payment-field label span { color: var(--green); font-size: 10px; text-transform: uppercase; letter-spacing: .08em; }
.cash-payment-field input { width: 100%; border: 1px solid #a9cdbd; border-radius: 12px; background: white; color: var(--ink); padding: 12px 13px; font-size: 18px; font-weight: 800; }
.cash-payment-result { display: block; margin-top: 9px; font-size: 15px; }
.cash-payment-result.empty { color: var(--muted); font-size: 12px; font-weight: 650; }
.cash-payment-result.short { color: #b42318; }
.cash-payment-result.exact, .cash-payment-result.change { color: var(--green); }
.success-cash-details { display: grid; gap: 9px; margin: -6px 0 20px; padding: 14px; border-radius: 16px; background: #f2fbf7; text-align: left; }
.success-cash-details[hidden] { display: none; }
.success-cash-details > div { display: flex; justify-content: space-between; gap: 12px; color: var(--muted); }
.success-change { padding-top: 9px; border-top: 1px solid #cfe7dc; }
.success-change strong { color: var(--green); font-size: 24px; }
```

- [ ] **Step 3: Periksa sintaks dan struktur statis**

Ubah `CACHE` di `service-worker.js` menjadi `mimilili-pos-v7` dan samakan ketiga URL aset versioned di `ASSETS` menjadi `v=7`.

Run: `npm run check`

Expected: seluruh tes PASS dan semua pemeriksaan sintaks selesai tanpa error.

- [ ] **Step 4: Commit markup dan styling**

```bash
git add index.html styles.css service-worker.js
git commit -m "feat: add cash payment interface"
```

### Task 3: Integrasi State, Checkout, dan Layar Sukses

**Files:**
- Modify: `app.js`

**Interfaces:**
- Consumes: `cashPaymentDetails`, `validateCheckout`, `buildOrderPayload`, dan `checkoutDisabled` dari `window.MimililiCore`.
- Consumes DOM IDs yang dibuat Task 2.
- Produces: alur Cash lengkap dari input hingga konfirmasi kembalian.

- [ ] **Step 1: Tambahkan state nominal dan impor helper**

Tambahkan `let cashReceived = '';` di dekat state checkout. Tambahkan `cashPaymentDetails` pada destructuring `window.MimililiCore`.

- [ ] **Step 2: Render panel Cash dan hasil perhitungan**

Di `renderCart()`, hitung `const isCash = selectedPayment === 'Cash';` dan `const cash = cashPaymentDetails(total, cashReceived);`. Tampilkan `#cash-payment-field` hanya untuk Cash, set `#cash-payment-result` ke `cash.message`, serta ganti class menjadi `cash-payment-result ${cash.status}`.

Panggil:

```js
$('checkout-btn').disabled = checkoutDisabled(
  items,
  selectedPayment,
  debtInput.value,
  checkoutInProgress,
  total,
  cashReceived
);
```

- [ ] **Step 3: Validasi dan pertahankan snapshot Cash selama checkout**

Di awal `checkout()`, hitung total dari item, lalu panggil:

```js
const validation = validateCheckout(items, selectedPayment, $('debt-note').value, total, cashReceived);
```

Jika Cash tidak valid, render ulang, fokuskan `#cash-received`, dan tampilkan `validation.message` lewat toast. Bangun payload dengan argumen total serta nominal yang sama. Sebelum request, simpan `const cashSnapshot = cashPaymentDetails(total, cashReceived);`.

Setelah backend berhasil dan sebelum membuka dialog, tampilkan `#success-cash-details` hanya jika `order.payment === 'Cash'`; isi `#success-cash-received` dari `cashSnapshot.received` dan `#success-cash-change` dari `cashSnapshot.difference`. Setelah informasi sukses terpasang, kosongkan `cashReceived` dan nilai input. Jangan membersihkan keduanya pada blok `catch`, sehingga percobaan ulang mempertahankan nominal.

- [ ] **Step 4: Hubungkan input dan pergantian metode pembayaran**

Di `init()`, tambahkan:

```js
$('cash-received').oninput = () => {
  cashReceived = $('cash-received').value;
  renderCart();
};
```

Pada handler `.payment-option`, jika metode baru bukan Cash, set `cashReceived = ''` dan kosongkan input. Setelah `renderCart()`, fokuskan `#cash-received` ketika Cash dipilih dan keranjang tidak kosong. Pertahankan perilaku fokus Hutang yang sudah ada.

- [ ] **Step 5: Jalankan pemeriksaan lengkap**

Run: `npm run check`

Expected: seluruh tes PASS; `pos-core.js`, `app.js`, dan `api/sheets.js` lolos pemeriksaan sintaks.

- [ ] **Step 6: Verifikasi manual di browser**

Jalankan static server, lalu verifikasi:

1. Cash dengan total Rp24.000 dan input kosong menonaktifkan checkout.
2. Input Rp20.000 menampilkan **Masih kurang Rp4.000** dan checkout tetap nonaktif.
3. Input Rp24.000 menampilkan **Uang pas** dan mengaktifkan checkout.
4. Input Rp30.000 menampilkan **Kembalian Rp6.000**.
5. Mengganti metode ke QRIS menyembunyikan panel, membersihkan nominal, dan mengaktifkan checkout sesuai aturan lama.
6. Kegagalan backend mempertahankan keranjang serta input tunai.
7. Keberhasilan backend menampilkan nomor antrean, uang diterima, dan kembalian; **OK, pesanan berikutnya** menutup dialog untuk transaksi berikutnya.

- [ ] **Step 7: Commit integrasi**

```bash
git add app.js
git commit -m "feat: integrate cash change checkout flow"
```

### Task 4: Dokumentasi Produk dan Verifikasi Akhir

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: perilaku final yang telah lolos Task 1–3.
- Produces: dokumentasi pengguna dan alur produk yang selaras dengan aplikasi.

- [ ] **Step 1: Dokumentasikan fitur di README aplikasi**

Tambahkan poin **Hitung uang diterima dan kembalian untuk pembayaran Cash** pada daftar fitur `README.md`.

- [ ] **Step 2: Dokumentasikan alur Cash**

Tambahkan bagian `## Alur Cash dan kembalian` ke `README.md` yang menyatakan: kasir memasukkan uang diterima, aplikasi menampilkan kurang/pas/kembalian, checkout aktif hanya saat cukup, transaksi disimpan saat tombol bayar ditekan, dan dialog sukses ditutup dengan **OK, pesanan berikutnya**.

- [ ] **Step 3: Jalankan verifikasi akhir dan tinjau diff**

Run: `npm run check`

Expected: seluruh tes dan pemeriksaan sintaks PASS.

Run: `git diff --check`

Expected: tidak ada whitespace error.

Run: `git status --short`

Expected: hanya `README.md` yang belum di-commit pada task ini.

- [ ] **Step 4: Commit dokumentasi**

```bash
git add README.md
git commit -m "docs: explain cash change flow"
```
