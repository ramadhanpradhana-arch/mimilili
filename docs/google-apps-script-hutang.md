# Perubahan Google Apps Script untuk pembayaran Hutang

Panduan ini ditujukan untuk struktur Apps Script Mimilili saat ini. Jangan mengubah `SPREADSHEET_ID`, `APP_TOKEN`, URL deployment, atau nama tab yang sudah bekerja.

## Hasil akhir di Google Sheets

Tab `Pesanan App` tetap mempertahankan sembilan kolom yang sudah ada. Tambahkan kolom baru paling kanan:

| Kolom | Header |
| --- | --- |
| I | Catatan |
| J | Catatan Hutang |

Data lama tetap aman. Baris Cash, QRIS, dan Pintro akan mempunyai nilai kosong pada kolom J. Baris Hutang akan menyimpan catatan kasir di kolom J.

## 1. Tambahkan fungsi penjaga kolom

Tempel fungsi ini di bawah fungsi `ss_()`:

```javascript
function ensureDebtNoteColumn_(sheet) {
  var debtNoteColumn = 10;
  var expectedHeader = 'Catatan Hutang';
  var currentHeader = String(
    sheet.getRange(1, debtNoteColumn).getValue() || ''
  ).trim();

  if (!currentHeader) {
    sheet
      .getRange(1, debtNoteColumn)
      .setValue(expectedHeader);
    return;
  }

  if (currentHeader !== expectedHeader) {
    throw new Error(
      'Kolom J pada tab Pesanan App harus bernama Catatan Hutang.'
    );
  }
}
```

Fungsi ini hanya mengisi J1 bila masih kosong. Bila J1 sudah berisi data lain, script berhenti dan tidak menimpanya.

Tambahkan juga fungsi pengaman teks ini tepat setelahnya:

```javascript
function safeSheetText_(value) {
  var text = String(value || '');

  if (/^\s*[=+\-@]/.test(text)) {
    return "'" + text;
  }

  return text;
}
```

Google Sheets dapat menganggap teks yang dimulai dengan `=`, `+`, `-`, atau `@` sebagai formula. Awalan apostrof membuatnya tersimpan sebagai teks biasa dan tidak menjalankan formula; apostrof berfungsi sebagai penanda format dan tidak ditampilkan sebagai bagian catatan di sel.

## 2. Ganti validasi metode pembayaran di `createOrder_`

Cari blok yang dimulai dengan `var allowedPayments` dan berakhir setelah deklarasi `note`. Ganti seluruh blok tersebut dengan:

```javascript
var allowedPayments = [
  'Cash',
  'QRIS',
  'Pintro',
  'Hutang'
];

var payment = String(payload.payment || '');

if (allowedPayments.indexOf(payment) === -1) {
  throw new Error('Metode pembayaran tidak valid.');
}

var note = String(
  payload.note || ''
).substring(0, 250);

var debtNote = String(
  payload.debtNote || ''
).trim().substring(0, 250);

if (payment === 'Hutang' && !debtNote) {
  throw new Error('Catatan hutang wajib diisi.');
}

if (payment !== 'Hutang') {
  debtNote = '';
}

var storedDebtNote = safeSheetText_(debtNote);
```

Perubahan ini penting karena validasi browser saja tidak cukup. Apps Script juga harus menolak transaksi Hutang tanpa catatan.

## 3. Pastikan kolom tersedia sebelum menyimpan

Di dalam `createOrder_`, cari bagian setelah pemeriksaan tab:

```javascript
if (!orderSheet || !itemSheet) {
  throw new Error(
    'Tab aplikasi belum tersedia.'
  );
}
```

Tepat setelah blok tersebut, tambahkan:

```javascript
ensureDebtNoteColumn_(orderSheet);
```

## 4. Tambahkan `debtNote` ke baris transaksi

Cari penulisan order yang saat ini berakhir dengan `note`:

```javascript
orderSheet.appendRow([
  trxId,
  now,
  now,
  queue,
  total,
  payment,
  statusLabel,
  itemCount,
  note
]);
```

Ganti menjadi:

```javascript
orderSheet.appendRow([
  trxId,
  now,
  now,
  queue,
  total,
  payment,
  statusLabel,
  itemCount,
  note,
  storedDebtNote
]);
```

Urutannya sekarang adalah:

```text
A  ID Transaksi
B  Waktu
C  Tanggal
D  Nomor Antrean
E  Total
F  Metode Bayar
G  Status
H  Jumlah Item
I  Catatan
J  Catatan Hutang
```

Tab `Detail Pesanan App` tidak perlu kolom baru karena catatan berlaku untuk satu order, bukan setiap item.

## 5. Kembalikan catatan dari `createOrder_`

Di object `return` pada akhir `createOrder_`, cari:

```javascript
note: note,
items: cleanItems
```

Ganti menjadi:

```javascript
note: note,
debtNote: debtNote,
items: cleanItems
```

Gunakan `debtNote` asli pada respons agar aplikasi langsung menampilkan catatan yang diketik kasir. Hanya nilai yang ditulis ke Sheet yang memakai `storedDebtNote`.

## 6. Baca catatan di `getOrders_`

Di object yang dibuat oleh `getOrders_`, cari:

```javascript
note: String(row[8] || ''),
items: detailsById[String(row[0])] || []
```

Ganti menjadi:

```javascript
note: String(row[8] || ''),
debtNote: String(row[9] || ''),
items: detailsById[String(row[0])] || []
```

`row[9]` adalah kolom J karena array Apps Script dimulai dari indeks nol. Data lama yang belum mempunyai kolom ini otomatis menghasilkan string kosong.

## 7. Perbarui `testSetup`

Di fungsi `testSetup`, setelah memastikan `ordersSheet` tersedia, tambahkan:

```javascript
ensureDebtNoteColumn_(ordersSheet);
```

Jalankan `testSetup`. Hasil yang benar adalah `Execution completed`, dan sel J1 pada tab `Pesanan App` menjadi `Catatan Hutang`.

## 8. Deploy versi Apps Script baru

1. Klik **Save** di Apps Script.
2. Pilih **Deploy → Manage deployments**.
3. Buka deployment Web App yang aktif lalu klik **Edit**.
4. Pada Version, pilih **New version**.
5. Pastikan **Execute as: Me** dan **Who has access: Anyone**.
6. Klik **Deploy**.

Gunakan deployment aktif yang sama agar URL `/exec` tetap sama. Jika URL tetap sama, environment variable Vercel tidak perlu diubah.

## 9. Tes setelah frontend dan Apps Script terpasang

1. Buka aplikasi Mimilili versi baru.
2. Pilih satu menu dan metode `Hutang`.
3. Pastikan checkout tidak dapat dilakukan ketika catatan kosong.
4. Isi contoh catatan seperti `Budi - Kelas 7A`, lalu checkout.
5. Periksa tab `Pesanan App`:
   - metode bayar di kolom F adalah `Hutang`;
   - catatan di kolom J sesuai input;
   - total tetap tercatat sebagai omzet.
   - catatan yang diawali karakter formula seperti `=TEST` tetap tampil sebagai teks dan tidak dijalankan sebagai formula.
6. Buka antrean dan laporan untuk memastikan label `Belum lunas` serta catatan tampil.
7. Export CSV dan periksa kolom `Status Hutang` dan `Catatan Hutang`.

Cash, QRIS, dan Pintro harus tetap dapat checkout tanpa Catatan Hutang dan menyimpan kolom J sebagai kosong.
