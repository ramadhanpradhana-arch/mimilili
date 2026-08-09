# Migrasi Google Apps Script Combo / Bundle v1

Panduan ini diterapkan pada project **Mimilili POS API** setelah `ComboCore.gs` dari repo ditambahkan sebagai file Apps Script terpisah. Pertahankan `SPREADSHEET_ID`, `APP_TOKEN`, `TZ`, deployment URL, dan seluruh action existing.

## Schema akhir

### Menu

Kolom E bernama `HPP Operasional`. Backend membaca HPP transaksi hanya dari kolom ini.

### Combo

`ID Combo | Nama Combo | Harga | Aktif | Kategori`

### Detail Combo

`ID Combo | ID Grup | Nama Grup | Jenis Grup | ID Menu | Qty | Minimum Pilih | Maksimum Pilih | Urutan`

### Detail Pesanan App

Kolom A-I tetap. Tambahkan J-O:

`ID Baris | Jenis Baris | ID Parent | ID Combo | HPP Satuan | Total HPP`

## Konstanta

Tambahkan setelah konstanta sheet existing:

```javascript
var COMBO_SHEET = 'Combo';
var COMBO_DETAIL_SHEET = 'Detail Combo';
```

## Penjaga schema

```javascript
function ensureComboSchema_() {
  var spreadsheet = ss_();
  var menuSheet = spreadsheet.getSheetByName(MENU_SHEET);
  var itemSheet = spreadsheet.getSheetByName(ITEMS_SHEET);
  var comboSheet = spreadsheet.getSheetByName(COMBO_SHEET) || spreadsheet.insertSheet(COMBO_SHEET);
  var detailComboSheet = spreadsheet.getSheetByName(COMBO_DETAIL_SHEET) || spreadsheet.insertSheet(COMBO_DETAIL_SHEET);
  ensureHeaders_(menuSheet, 5, ['HPP Operasional']);
  ensureHeaders_(itemSheet, 10, [
    'ID Baris', 'Jenis Baris', 'ID Parent', 'ID Combo', 'HPP Satuan', 'Total HPP'
  ]);
  ensureHeaders_(comboSheet, 1, ['ID Combo', 'Nama Combo', 'Harga', 'Aktif', 'Kategori']);
  ensureHeaders_(detailComboSheet, 1, [
    'ID Combo', 'ID Grup', 'Nama Grup', 'Jenis Grup', 'ID Menu', 'Qty',
    'Minimum Pilih', 'Maksimum Pilih', 'Urutan'
  ]);
}

function ensureHeaders_(sheet, startColumn, headers) {
  if (!sheet) throw new Error('Sheet konfigurasi tidak ditemukan.');
  for (var index = 0; index < headers.length; index += 1) {
    var column = startColumn + index;
    var current = String(sheet.getRange(1, column).getValue() || '').trim();
    if (!current) sheet.getRange(1, column).setValue(headers[index]);
    else if (current !== headers[index]) {
      throw new Error('Header tidak sesuai pada ' + sheet.getName() + ' kolom ' + column + '.');
    }
  }
}
```

Helper tidak menimpa header yang berbeda.

## Menu dan katalog Combo

Ubah object pada `getMenu_()` agar memuat:

```javascript
hpp: row[4] === '' || row[4] == null ? null : Number(row[4])
```

Tambahkan:

```javascript
function getCombos_(menuList) {
  var spreadsheet = ss_();
  var comboSheet = spreadsheet.getSheetByName(COMBO_SHEET);
  var detailSheet = spreadsheet.getSheetByName(COMBO_DETAIL_SHEET);
  if (!comboSheet || !detailSheet) return [];
  var combos = comboSheet.getDataRange().getValues().slice(1).filter(function(row) { return row[0]; });
  var details = detailSheet.getDataRange().getValues().slice(1).filter(function(row) { return row[0]; });
  return buildComboCatalog_(combos, details, menuList);
}
```

Respons GET `menu` menjadi:

```javascript
var menu = getMenu_();
return json_({ ok: true, menu: menu, combos: getCombos_(menu) });
```

## Pembuatan order

Di awal `createOrder_`, pertahankan validasi `payload.items` tidak kosong. Ganti pembersihan item/hitung total lama dengan:

```javascript
var menuList = getMenu_();
var comboList = getCombos_(menuList);
var expanded = expandOrderItems_(items, menuList, comboList, function() {
  return 'LINE-' + Utilities.getUuid().substring(0, 12).toUpperCase();
});
var cleanItems = nestOrderLines_(expanded.lines);
var total = expanded.total;
var itemCount = expanded.itemCount;
var totalHpp = expanded.totalHpp;
```

Sebelum menulis, panggil `ensureComboSchema_()`. Baris `Pesanan App` tetap 15 kolom. Tulis detail A-O dari `expanded.lines`:

```javascript
var detailRows = expanded.lines.map(function(line) {
  return [
    trxId, now, queue, line.id, line.name, line.price, line.qty, line.subtotal,
    statusLabel, line.lineId, line.type, line.parentLineId, line.comboId,
    line.hppUnit, line.hppSubtotal
  ];
});
```

Object order respons menambahkan `totalHpp: totalHpp` dan memakai `items: cleanItems`.

## Pembacaan order

Saat membentuk `detailsById`, baca A-O dan bentuk line berikut:

```javascript
{
  id: String(row[3] || ''),
  name: String(row[4] || ''),
  price: Number(row[5] || 0),
  qty: Number(row[6] || 0),
  subtotal: Number(row[7] || 0),
  lineId: String(row[9] || ''),
  type: String(row[10] || 'standalone'),
  parentLineId: String(row[11] || ''),
  comboId: String(row[12] || ''),
  hppUnit: Number(row[13] || 0),
  hppSubtotal: Number(row[14] || 0)
}
```

Untuk setiap order:

```javascript
var storedLines = detailsById[String(row[0])] || [];
var nestedItems = nestOrderLines_(storedLines);
var totalHpp = storedLines.reduce(function(sum, line) {
  return sum + (line.type === 'combo_parent' ? 0 : Number(line.hppSubtotal || 0));
}, 0);
```

Kembalikan `items: nestedItems` dan `totalHpp: totalHpp`. Baris lama dengan J-O kosong otomatis dinormalisasi menjadi standalone oleh `nestOrderLines_`.

Gunakan mapping detail yang sama pada `cancelledOrderResponse_` dan `settlementOrderResponse_`. `updateStatus_` serta `cancelOrder_` tetap menulis status pada kolom I untuk setiap row transaksi, sehingga parent dan child berubah bersama.

## testSetup

Tambahkan `ensureComboSchema_();` setelah validasi tiga sheet existing. Jalankan `testSetup`, lalu verifikasi header dan data lama sebelum deployment.

## Deployment

1. Save `ComboCore.gs` dan `Code.gs`.
2. Jalankan `testSetup` dan pastikan sukses.
3. Uji GET `menu`; respons harus memuat tujuh Combo.
4. Edit deployment Web App existing, pilih **New version**, dan deploy.
5. Jangan mengubah URL `/exec` atau environment variable Vercel.
