# Combo / Bundle v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan Combo berharga tetap dengan komponen wajib dan grup pilihan, penyimpanan parent/child, HPP aktual, dan reporting standalone-vs-combo pada POS, Apps Script, serta Google Sheets aktif.

**Architecture:** Frontend menyimpan cart sebagai line standalone atau konfigurasi Combo dan hanya mengirim ID serta pilihan. Apps Script menjadi sumber kebenaran: membaca katalog/HPP operasional, memvalidasi pilihan, membentuk baris transaksi flat dengan parent reference, lalu merekonstruksi bentuk nested untuk UI. Logika backend yang murni disimpan sebagai `ComboCore.gs` agar file yang sama dapat diuji dengan Node dan dipasang sebagai file Apps Script terpisah.

**Tech Stack:** JavaScript ES5/ES2022, Node.js built-in test runner, HTML/CSS PWA, Google Apps Script, Google Sheets, Vercel proxy.

## Global Constraints

- Harga jual hanya dihitung pada `standalone` dan `combo_parent`; `combo_child` mempunyai revenue nol.
- HPP hanya dihitung pada `standalone` dan `combo_child`; `combo_parent` mempunyai HPP nol.
- Backend tidak mempercayai nama, harga, subtotal, komponen wajib, atau HPP dari browser.
- Data transaksi lama dengan detail A-I harus tetap terbaca sebagai `standalone`.
- Action API tetap `menu`, `orders`, `createOrder`, `updateStatus`, `cancelOrder`, dan `settleDebt`.
- V1 tidak mencakup promo engine, modifier berbayar, diskon terjadwal, atau harga dinamis.
- Deployment Apps Script memakai deployment Web App yang sama agar URL Vercel tidak berubah.
- Semua perubahan produksi dilakukan pada project Apps Script `Mimilili POS API` dan workbook `Template Pembukuan Kantin` yang sudah diberikan pengguna.
- Karena eksekusi subagent tidak diizinkan oleh konfigurasi sesi, implementasi dilakukan inline dengan checkpoint per task.

---

### Task 1: Pure Apps Script Combo domain

**Files:**
- Create: `google-apps-script/ComboCore.gs`
- Create: `test/apps-script-combo.test.js`

**Interfaces:**
- Consumes: baris `Menu` A-E, `Combo` A-E, `Detail Combo` A-I, dan line cart dari payload `createOrder`.
- Produces: `buildComboCatalog_(comboRows, detailRows, menuList)`, `expandOrderItems_(payloadItems, menuList, comboList, idFactory)`, dan `nestOrderLines_(storedLines)`.

- [ ] **Step 1: Write failing catalog tests**

Tambahkan loader VM yang menjalankan file `.gs` asli dan test literal berikut:

```js
test('buildComboCatalog_ resolves required items and one-of choices by menu ID', () => {
  const menu = [
    { id: 'M01', name: 'Chicken Rice Karaage', price: 22000, hpp: 9558 },
    { id: 'M07', name: 'Peach tea jelly', price: 10000, hpp: 4339 },
    { id: 'M08', name: 'Strawberry tea jelly', price: 10000, hpp: 4559 },
    { id: 'M18', name: 'Milk Chocolate', price: 10000, hpp: 4387 }
  ];
  const combos = [['C01', 'Chicken Rice Combo', 30000, true, 'Combo']];
  const details = [
    ['C01', 'main', 'Makanan', 'Wajib', 'M01', 1, 1, 1, 1],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M07', 1, 1, 1, 2],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M08', 1, 1, 1, 3],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M18', 1, 1, 1, 4]
  ];

  assert.deepEqual(toPlain(core.buildComboCatalog_(combos, details, menu)), [{
    id: 'C01', name: 'Chicken Rice Combo', price: 30000, category: 'Combo',
    groups: [
      { id: 'main', name: 'Makanan', type: 'required', min: 1, max: 1,
        options: [{ id: 'M01', name: 'Chicken Rice Karaage', qty: 1 }] },
      { id: 'drink', name: 'Pilih minuman', type: 'choice', min: 1, max: 1,
        options: [
          { id: 'M07', name: 'Peach tea jelly', qty: 1 },
          { id: 'M08', name: 'Strawberry tea jelly', qty: 1 },
          { id: 'M18', name: 'Milk Chocolate', qty: 1 }
        ] }
    ]
  }]);
});
```

Tambahkan test terpisah yang menolak ID Combo duplikat, referensi Menu hilang, jenis grup selain `Wajib`/`Pilihan`, serta min/max yang tidak valid.

- [ ] **Step 2: Run the catalog tests and verify RED**

Run: `node --test test/apps-script-combo.test.js`

Expected: FAIL karena `google-apps-script/ComboCore.gs` atau `buildComboCatalog_` belum tersedia.

- [ ] **Step 3: Implement the catalog parser minimally**

Implementasikan fungsi global ES5 berikut pada `ComboCore.gs`:

```js
function buildComboCatalog_(comboRows, detailRows, menuList) {
  var menuMap = {};
  var comboMap = {};
  var combos = [];

  menuList.forEach(function(menu) {
    if (menuMap[menu.id]) throw new Error('ID Menu duplikat: ' + menu.id);
    menuMap[menu.id] = menu;
  });

  comboRows.forEach(function(row) {
    var active = row[3] === true || String(row[3]).toUpperCase() === 'TRUE';
    if (!active) return;
    var id = String(row[0] || '').trim();
    var name = String(row[1] || '').trim();
    var price = Number(row[2]);
    if (!id || !name || !Number.isFinite(price) || price < 0) {
      throw new Error('Data Combo tidak valid: ' + id);
    }
    if (comboMap[id]) throw new Error('ID Combo duplikat: ' + id);
    var combo = {
      id: id,
      name: name,
      price: price,
      category: String(row[4] || 'Combo').trim() || 'Combo',
      groups: [],
      _groups: {}
    };
    comboMap[id] = combo;
    combos.push(combo);
  });

  detailRows.forEach(function(row) {
    var comboId = String(row[0] || '').trim();
    var combo = comboMap[comboId];
    if (!combo) throw new Error('Detail Combo tidak memiliki Combo aktif: ' + comboId);
    var groupId = String(row[1] || '').trim();
    var groupName = String(row[2] || '').trim();
    var rawType = String(row[3] || '').trim();
    var type = rawType === 'Wajib' ? 'required' : rawType === 'Pilihan' ? 'choice' : '';
    var menuId = String(row[4] || '').trim();
    var qty = Number(row[5]);
    var min = Number(row[6]);
    var max = Number(row[7]);
    var order = Number(row[8]);
    var menu = menuMap[menuId];
    if (!groupId || !groupName || !type || !menu) {
      throw new Error('Detail Combo tidak valid: ' + comboId + '/' + groupId + '/' + menuId);
    }
    if (!Number.isInteger(qty) || qty < 1 || !Number.isInteger(min) ||
        !Number.isInteger(max) || min < 0 || max < min || max < 1) {
      throw new Error('Batas grup Combo tidak valid: ' + comboId + '/' + groupId);
    }
    var group = combo._groups[groupId];
    if (!group) {
      group = {
        id: groupId,
        name: groupName,
        type: type,
        min: min,
        max: max,
        options: [],
        _order: Number.isFinite(order) ? order : 0,
        _optionIds: {}
      };
      combo._groups[groupId] = group;
      combo.groups.push(group);
    } else if (group.name !== groupName || group.type !== type ||
               group.min !== min || group.max !== max) {
      throw new Error('Definisi grup Combo tidak konsisten: ' + comboId + '/' + groupId);
    }
    if (group._optionIds[menuId]) {
      throw new Error('Pilihan Combo duplikat: ' + comboId + '/' + groupId + '/' + menuId);
    }
    group._optionIds[menuId] = true;
    group.options.push({
      id: menu.id,
      name: menu.name,
      qty: qty,
      _order: Number.isFinite(order) ? order : 0
    });
  });

  combos.forEach(function(combo) {
    if (!combo.groups.length) throw new Error('Combo tidak memiliki detail: ' + combo.id);
    combo.groups.sort(function(a, b) { return a._order - b._order; });
    combo.groups.forEach(function(group) {
      group.options.sort(function(a, b) { return a._order - b._order; });
      group.options.forEach(function(option) { delete option._order; });
      delete group._order;
      delete group._optionIds;
    });
    delete combo._groups;
  });

  return combos;
}
```

Kode final tidak menggunakan optional chaining, `Map`, module syntax, atau API yang tidak tersedia pada Apps Script V8.

- [ ] **Step 4: Run the catalog tests and verify GREEN**

Run: `node --test test/apps-script-combo.test.js`

Expected: seluruh test katalog PASS.

- [ ] **Step 5: Write failing expansion tests**

Tambahkan test untuk payload berikut:

```js
const result = core.expandOrderItems_([
  { type: 'standalone', id: 'M07', qty: 2 },
  { type: 'combo', comboId: 'C01', qty: 1, selections: { drink: ['M08'] } }
], menu, catalog, (() => {
  let next = 0;
  return () => `LINE-${++next}`;
})());

assert.equal(result.total, 50000);
assert.equal(result.itemCount, 3);
assert.equal(result.totalHpp, 22795);
assert.deepEqual(result.lines.map((line) => ({
  type: line.type,
  id: line.id,
  parentLineId: line.parentLineId,
  comboId: line.comboId,
  subtotal: line.subtotal,
  hppSubtotal: line.hppSubtotal
})), [
  { type: 'standalone', id: 'M07', parentLineId: '', comboId: '', subtotal: 20000, hppSubtotal: 8678 },
  { type: 'combo_parent', id: 'C01', parentLineId: '', comboId: 'C01', subtotal: 30000, hppSubtotal: 0 },
  { type: 'combo_child', id: 'M01', parentLineId: 'LINE-2', comboId: 'C01', subtotal: 0, hppSubtotal: 9558 },
  { type: 'combo_child', id: 'M08', parentLineId: 'LINE-2', comboId: 'C01', subtotal: 0, hppSubtotal: 4559 }
]);
```

Tambahkan test terpisah untuk Combo nonaktif/tidak dikenal, pilihan asing, pilihan kosong, terlalu banyak pilihan, qty non-integer, HPP kosong, dan harga client palsu yang harus diabaikan.

- [ ] **Step 6: Run expansion tests and verify RED**

Run: `node --test test/apps-script-combo.test.js`

Expected: FAIL karena `expandOrderItems_` belum ada.

- [ ] **Step 7: Implement secure line expansion**

Implementasikan `expandOrderItems_` sehingga:

```js
return {
  lines: flatLines,
  total: revenueTotal,
  itemCount: payloadItems.reduce(function(sum, item) { return sum + normalizedQty; }, 0),
  totalHpp: hppTotal
};
```

Parent Combo memakai harga katalog dan ID line dari `idFactory`. Required option selalu dimasukkan oleh backend. Choice option hanya diterima bila ID berada dalam group dan jumlah pilihan memenuhi min/max. Child quantity adalah `option.qty * comboQty`.

- [ ] **Step 8: Write RED/GREEN tests for storage reconstruction**

Test `nestOrderLines_` dengan empat stored line di atas. Expected result berisi satu standalone dan satu Combo nested; Combo memiliki `hpp: 14117` serta dua `components`. Jalankan test untuk melihat FAIL, implementasikan grouping melalui `lineId`/`parentLineId`, lalu jalankan ulang sampai PASS.

- [ ] **Step 9: Verify Task 1 and commit**

Run: `node --test test/apps-script-combo.test.js && npm run check`

Expected: seluruh test dan syntax check PASS.

Commit:

```bash
git add google-apps-script/ComboCore.gs test/apps-script-combo.test.js
git commit -m "feat: add combo backend domain"
```

---

### Task 2: POS cart and checkout domain

**Files:**
- Modify: `pos-core.js:40-66`
- Modify: `pos-core.js:128-191`
- Modify: `pos-core.js:234-252`
- Modify: `test/pos-core.test.js`

**Interfaces:**
- Consumes: catalog `menu`, catalog `combos`, serta cart line `{key,type,id|comboId,qty,selections}`.
- Produces: `validateComboSelections(combo, selections)`, `comboCartKey(comboId, selections)`, `addCartLine(cart, line)`, `changeCartLineQty(cart, key, delta)`, `resolveCartDetails(cart, menu, combos)`, dan payload baru dari `buildOrderPayload`.

- [ ] **Step 1: Write failing validation and stable-key tests**

```js
test('combo selection requires exactly one valid drink', () => {
  assert.equal(core.validateComboSelections(combo, {}).valid, false);
  assert.equal(core.validateComboSelections(combo, { drink: ['M08'] }).valid, true);
  assert.equal(core.validateComboSelections(combo, { drink: ['M08', 'M18'] }).valid, false);
  assert.equal(core.validateComboSelections(combo, { drink: ['M99'] }).valid, false);
});

test('combo cart key is stable across selection object order', () => {
  assert.equal(
    core.comboCartKey('C01', { sauce: ['M02'], drink: ['M08'] }),
    core.comboCartKey('C01', { drink: ['M08'], sauce: ['M02'] })
  );
});
```

- [ ] **Step 2: Verify RED**

Run: `node --test --test-name-pattern="combo selection|combo cart key" test/pos-core.test.js`

Expected: FAIL karena fungsi belum diekspor.

- [ ] **Step 3: Implement minimal selection helpers**

Normalisasi key dengan mengurutkan group ID dan option ID. Jangan memasukkan nama, harga, atau HPP ke key/payload.

- [ ] **Step 4: Write failing immutable cart tests**

Test bahwa standalone yang sama bergabung, Combo dengan konfigurasi sama bergabung, Combo dengan minuman berbeda menjadi dua line, decrement ke nol menghapus line, dan input cart awal tidak dimutasi.

- [ ] **Step 5: Verify RED, implement cart functions, then verify GREEN**

Run sebelum implementasi lalu sesudah implementasi:

`node --test --test-name-pattern="cart" test/pos-core.test.js`

Expected akhir: seluruh test cart PASS.

- [ ] **Step 6: Write failing resolved-detail and payload tests**

Expected resolved Combo:

```js
{
  key: 'combo:C01:drink=M08',
  type: 'combo',
  comboId: 'C01',
  name: 'Chicken Rice Combo',
  price: 30000,
  qty: 1,
  subtotal: 30000,
  selections: { drink: ['M08'] },
  components: [
    { id: 'M01', name: 'Chicken Rice Karaage', qty: 1 },
    { id: 'M08', name: 'Strawberry tea jelly', qty: 1 }
  ]
}
```

Expected payload items:

```js
[
  { type: 'standalone', id: 'M07', qty: 2 },
  { type: 'combo', comboId: 'C01', qty: 1, selections: { drink: ['M08'] } }
]
```

- [ ] **Step 7: Verify RED, implement resolution/payload, then verify GREEN**

Run: `node --test test/pos-core.test.js`

Expected akhir: seluruh test existing dan Combo PASS.

- [ ] **Step 8: Make reporting Combo-aware with RED/GREEN tests**

Tambahkan test bahwa `rankBestSellers` menghitung standalone dan parent Combo, tetapi tidak menghitung `combo_child`. Tambahkan test CSV bahwa satu Combo dirender sebagai `1x Chicken Rice Combo [Chicken Rice Karaage + Strawberry tea jelly]` dan kolom baru `Total HPP` berisi `14117`. Perbarui `calculateReportMetrics` agar `itemCount` menghitung line penjualan, bukan child.

- [ ] **Step 9: Verify Task 2 and commit**

Run: `npm run check`

Expected: seluruh test dan syntax check PASS.

Commit:

```bash
git add pos-core.js test/pos-core.test.js
git commit -m "feat: add combo cart domain"
```

---

### Task 3: Combo picker and nested cart UI

**Files:**
- Modify: `index.html:26-28`
- Modify: `index.html:105-143`
- Modify: `index.html:152-218`
- Modify: `styles.css:41-53`
- Modify: `styles.css:161-165`
- Modify: `styles.css:206-246`
- Modify: `app.js:3-40`
- Modify: `app.js:99-225`
- Modify: `app.js:388-489`
- Modify: `app.js:504-542`

**Interfaces:**
- Consumes: fungsi cart pada Task 2 dan respons GET `menu` yang mempunyai `combos`.
- Produces: dialog `#combo-dialog`, state `COMBOS`, cart array, nested cart/history rendering, dan checkout payload Combo.

- [ ] **Step 1: Add picker markup**

Tambahkan `<dialog id="combo-dialog" class="combo-dialog" aria-labelledby="combo-dialog-title">` dengan:

- tombol tutup `#combo-close-btn`;
- nama/harga `#combo-dialog-title` dan `#combo-dialog-price`;
- container komponen wajib `#combo-required-items`;
- container pilihan `#combo-choice-groups`;
- error `#combo-error` dengan `role="alert"`;
- tombol `#combo-add-btn` bertuliskan `Tambah ke keranjang`.

- [ ] **Step 2: Add responsive picker and nested-line styles**

Gunakan bahasa visual dialog pembatalan yang sudah ada. Tambahkan `.combo-group`, `.combo-option`, `.combo-option:has(input:checked)`, `.cart-child-list`, dan `.cart-child-item`. Pada viewport kecil dialog memakai lebar `calc(100% - 24px)` dan tinggi maksimum `calc(100vh - 24px)`.

- [ ] **Step 3: Replace cart object with cart lines**

Ubah `let cart = {};` menjadi `let cart = [];`, tambahkan `let COMBOS = [];` dan `let activeComboId = '';`. Seluruh perubahan qty memanggil helper immutable Task 2 dengan `data-cart-key`, bukan ID Menu.

- [ ] **Step 4: Render a unified catalog**

`renderCategories()` memakai kategori dari Menu dan Combo. `renderMenu()` menghasilkan kartu standalone dengan `data-add-menu` dan kartu Combo dengan `data-open-combo`. Kartu Combo memakai label `Pilih isi` dan tidak langsung masuk cart ketika diklik.

- [ ] **Step 5: Implement picker interaction**

`openComboDialog(comboId)` mengisi required items dan radio input untuk group min=1/max=1. `readComboSelections()` menghasilkan object ID-only. `renderComboValidation()` menonaktifkan tombol tambah sampai valid. Submit menambahkan line `{type:'combo',comboId,qty:1,selections}` dan menutup dialog.

- [ ] **Step 6: Render nested cart and history**

Parent menampilkan harga/subtotal serta kontrol qty. Child ditampilkan terindentasi tanpa harga jual. `renderOrders()` menampilkan komponen nested di bawah parent dan tetap menangani order lama yang hanya mempunyai item flat.

- [ ] **Step 7: Sync and cache Combo catalog**

Naikkan cache key dari v3 ke v4. `saveCache()` menyimpan `state.combos`. `syncAll()` mengisi `MENU = menuResult.menu || []` dan `COMBOS = menuResult.combos || []`; fallback cache selalu memakai array kosong ketika field tidak tersedia.

- [ ] **Step 8: Wire checkout and reset state**

Gunakan `resolveCartDetails` untuk total/validasi visual dan `buildOrderPayload` untuk payload ID-only. Setelah checkout berhasil, reset `cart = []`, pilihan dialog, cash, dan debt note seperti alur existing.

- [ ] **Step 9: Update PWA asset versions and verify syntax**

Naikkan query asset `pos-core.js`/`app.js` dari v9 ke v10 dan cache service worker dari v5 ke v6 agar perangkat kasir tidak mencampur file lama/baru.

Run: `npm run check`

Expected: seluruh test dan syntax check PASS.

- [ ] **Step 10: Browser smoke test and commit**

Jalankan server statis lokal, mock respons katalog melalui fixture development yang tidak dikomit, lalu verifikasi pada layar mobile dan desktop:

- kategori Combo terlihat;
- dialog tidak dapat submit sebelum drink dipilih;
- Strawberry menghasilkan child yang benar;
- cart total tetap Rp30.000;
- dua pilihan drink berbeda menjadi dua parent line.

Commit:

```bash
git add index.html styles.css app.js service-worker.js
git commit -m "feat: add combo picker and nested cart"
```

---

### Task 4: Apps Script integration contract and proxy regression

**Files:**
- Create: `docs/google-apps-script-combo.md`
- Modify: `test/sheets-proxy.test.js`

**Interfaces:**
- Consumes: `ComboCore.gs` dari Task 1 dan struktur sheet pada design spec.
- Produces: patch terukur untuk `Code.gs`, checklist migrasi, serta bukti proxy meneruskan payload Combo tanpa perubahan.

- [ ] **Step 1: Write failing proxy regression test**

Tambahkan request `createOrder` dengan satu Combo dan assert body yang diteruskan persis:

```js
{
  action: 'createOrder',
  payment: 'Cash',
  debtNote: '',
  items: [{ type: 'combo', comboId: 'C01', qty: 1, selections: { drink: ['M08'] } }],
  token: 'test-token'
}
```

- [ ] **Step 2: Run proxy test and confirm behavior**

Run: `node --test test/sheets-proxy.test.js`

Expected: PASS bila proxy memang transparan; jika FAIL karena filtering aktual, lakukan perubahan minimal pada `api/sheets.js` lalu jalankan ulang. Test ini merupakan characterization test untuk boundary Vercel, bukan mock-call assertion.

- [ ] **Step 3: Write the exact Apps Script migration document**

Dokumen harus memuat replacement code lengkap untuk:

- konstanta `COMBO_SHEET` dan `COMBO_DETAIL_SHEET`;
- `ensureMenuHppColumn_`, `ensureComboSheets_`, dan `ensureDetailComboColumns_`;
- GET `menu` yang mengembalikan `menu` dan `combos`;
- `getMenu_` yang membaca HPP kolom E;
- `createOrder_` yang memakai `expandOrderItems_` dan menulis 15 kolom detail;
- `getOrders_`, `cancelledOrderResponse_`, dan `settlementOrderResponse_` yang memakai `nestOrderLines_`;
- `updateStatus_` dan `cancelOrder_` yang tetap memperbarui kolom I untuk seluruh parent/child;
- `testSetup` yang memastikan schema baru;
- urutan Save, Run `testSetup`, verifikasi, dan Deploy new version.

Dokumen menyertakan header literal berikut:

```js
var DETAIL_HEADERS = [
  'ID Transaksi', 'Waktu', 'Nomor Antrean', 'ID Menu', 'Nama Menu',
  'Harga', 'Qty', 'Subtotal', 'Status', 'ID Baris', 'Jenis Baris',
  'ID Parent', 'ID Combo', 'HPP Satuan', 'Total HPP'
];
```

- [ ] **Step 4: Self-review migration consistency**

Pastikan semua index array konsisten dengan A-O, tidak ada secret/token dalam repo, helper pure memakai nama persis dari Task 1, dan tidak ada instruksi yang menghapus data lama.

- [ ] **Step 5: Verify and commit**

Run: `npm run check && git diff --check`

Expected: seluruh test/check PASS dan tidak ada whitespace error.

Commit:

```bash
git add docs/google-apps-script-combo.md test/sheets-proxy.test.js api/sheets.js
git commit -m "docs: add combo backend migration"
```

`api/sheets.js` hanya ikut commit bila characterization test membuktikan perubahan diperlukan.

---

### Task 5: Live Google Sheets and Apps Script migration

**Files:**
- Live Apps Script: project `Mimilili POS API`, file baru `ComboCore.gs`, file existing `Code.gs`
- Live Google Sheets: workbook `Template Pembukuan Kantin`, tabs `Menu`, `Combo`, `Detail Combo`, dan `Detail Pesanan App`

**Interfaces:**
- Consumes: file/migration yang sudah lulus Task 1-4.
- Produces: backend live yang tersimpan tetapi belum dipromosikan hingga verifikasi setup lulus.

- [ ] **Step 1: Re-read live targets before write**

Pastikan judul project, spreadsheet ID, nama tab, header Menu A-D, header detail A-I, dan source `Code.gs` masih sama dengan snapshot perencanaan. Jika berubah, hentikan write dan rekonsiliasi diff terlebih dahulu.

- [ ] **Step 2: Add operational HPP column**

Tulis `HPP Operasional` pada `Menu!E1` dan nilai berikut pada kolom E di baris setiap ID aktual, bukan berdasarkan nomor baris asumsi:

```text
M01=9558, M04=11735, M05=13669, M06=8675, M07=4339,
M08=4559, M09=8053, M10=7787, M11=11511.34, M12=3329,
M13=3742, M14=4245, M16=5574, M18=4387
```

- [ ] **Step 3: Create and seed Combo sheets**

Create `Combo` dengan header `ID Combo, Nama Combo, Harga, Aktif, Kategori` dan tujuh row:

```text
C01 | Chicken Rice Combo   | 30000 | TRUE | Combo
C02 | Ramen Combo          | 30000 | TRUE | Combo
C03 | Tteok Drink          | 24000 | TRUE | Combo
C04 | Rapokki Combo        | 26000 | TRUE | Combo
C05 | Chicken Bites Combo  | 26000 | TRUE | Combo
C06 | Ramen Special Combo  | 33000 | TRUE | Combo
C07 | Gyoza Combo          | 29000 | TRUE | Combo
```

Create `Detail Combo` dengan header dari design spec. Untuk setiap Combo, tambahkan satu required main dan tiga choice drink:

```text
C01 main Makanan Wajib M01 1 1 1 1
C02 main Makanan Wajib M04 1 1 1 1
C03 main Snack    Wajib M09 1 1 1 1
C04 main Snack    Wajib M10 1 1 1 1
C05 main Snack    Wajib M06 1 1 1 1
C06 main Makanan Wajib M05 1 1 1 1
C07 main Snack    Wajib M11 1 1 1 1
```

Untuk masing-masing C01-C07, tambahkan tiga row `drink | Pilih minuman | Pilihan` dengan M07 urutan 2, M08 urutan 3, M18 urutan 4, Qty 1, Minimum 1, Maksimum 1.

- [ ] **Step 4: Extend transaction-detail headers safely**

Pastikan J1:O1 kosong sebelum menulis `ID Baris, Jenis Baris, ID Parent, ID Combo, HPP Satuan, Total HPP`. Jika salah satu sel berisi header berbeda, jangan timpa dan hentikan migrasi.

- [ ] **Step 5: Add `ComboCore.gs` to Apps Script**

Buat file baru dan paste isi repo `google-apps-script/ComboCore.gs` tanpa perubahan. Save project dan pastikan editor tidak menunjukkan syntax error.

- [ ] **Step 6: Apply `Code.gs` integration**

Terapkan replacement dari `docs/google-apps-script-combo.md`. Pertahankan Spreadsheet ID, token, timezone, action lama, serta fungsi pembatalan/pelunasan. Save project.

- [ ] **Step 7: Run setup and inspect exact results**

Pilih `testSetup`, Run, dan verifikasi execution sukses. Re-read:

- `Menu!A1:E20` untuk HPP;
- `Combo!A1:E8`;
- `Detail Combo!A1:I29`;
- `Detail Pesanan App!A1:O3` untuk memastikan data lama A-I tidak berubah.

- [ ] **Step 8: Test Apps Script functions before deployment**

Jalankan helper test non-writing yang membaca katalog dan log tujuh Combo. Pastikan C01 mempunyai required M01 dan choice M07/M08/M18. Jangan membuat transaksi live pada tahap ini.

- [ ] **Step 9: Record migration status in README and commit**

Tambahkan status bahwa schema Combo/HPP sudah aktif, tetapi deployment frontend hanya dinyatakan aktif setelah Task 6 selesai.

Run: `npm run check && git diff --check`

Commit:

```bash
git add README.md
git commit -m "docs: record combo backend setup"
```

---

### Task 6: Deployment and end-to-end verification

**Files:**
- Modify if verification finds a regression: files from Task 1-5 only, with a failing test added first.

**Interfaces:**
- Consumes: tested repo, saved Apps Script project, and migrated Sheet.
- Produces: deployed backend/frontend serta bukti alur Combo utama.

- [ ] **Step 1: Run fresh local verification**

Run: `npm run check`

Expected: exit 0, seluruh test PASS, tanpa syntax error.

- [ ] **Step 2: Run local UI verification in Chrome**

Verifikasi desktop dan mobile untuk kategori, picker, validasi pilihan, nested cart, dua konfigurasi berbeda, Cash validation, dan payload checkout. Periksa console: tidak ada error/warning aplikasi.

- [ ] **Step 3: Deploy a new Apps Script version**

Pada deployment Web App existing, pilih Edit, New version, dan Deploy tanpa mengubah URL atau akses. Verifikasi action `health`, `menu`, serta `orders` melalui proxy Vercel sebelum frontend dipublikasikan.

- [ ] **Step 4: Publish frontend**

Commit seluruh perubahan tersisa, push branch, lalu deploy melalui integrasi Vercel existing. Pastikan asset v10/v6 terambil dan aplikasi tidak memakai cache lama.

- [ ] **Step 5: Execute one production Combo transaction**

Checkout `Chicken Rice Combo` dengan `Strawberry tea jelly` menggunakan Cash Rp30.000, lalu batalkan transaksi setelah seluruh pembacaan diverifikasi. Verifikasi:

```text
Pesanan App.total = 30000
Detail parent.subtotal = 30000
Detail Chicken Rice.subtotal = 0, Total HPP = 9558
Detail Strawberry.subtotal = 0, Total HPP = 4559
Order.totalHpp = 14117
Gross profit = 15883
```

- [ ] **Step 6: Verify re-sync, reporting, and cancellation**

Reload POS, pastikan riwayat tetap nested. Pastikan best seller menghitung `Chicken Rice Combo` dan tidak menambah revenue Chicken Rice/Strawberry. Batalkan transaksi uji melalui flow existing dan pastikan parent/child berstatus `Dibatalkan`, omzet/HPP tidak lagi masuk laporan, serta tidak ada row yang dihapus.

- [ ] **Step 7: Run final evidence gate**

Run fresh:

```bash
npm run check
git status --short
git log -8 --oneline
```

Re-read production menu/orders response, Apps Script execution log, dan empat target range Sheet dari Step 5. Hanya nyatakan selesai bila semua bukti sesuai acceptance criteria.

- [ ] **Step 8: Final commit/push report**

Gunakan commit message untuk regression yang ditemukan; bila tidak ada perubahan setelah deployment, jangan membuat commit kosong. Ringkasan final mencantumkan test count, deployment version, Combo yang aktif, transaksi uji yang dibatalkan, serta perubahan manual yang masih diperlukan jika ada.
