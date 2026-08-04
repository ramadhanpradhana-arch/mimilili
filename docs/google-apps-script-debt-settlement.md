# Perubahan Google Apps Script untuk Pelunasan Hutang

Panduan ini menambahkan aksi `settleDebt` tanpa mengubah metode pembayaran asli atau menghapus transaksi. Terapkan setelah panduan Hutang dan pembatalan transaksi, sehingga `Pesanan App` sudah memakai kolom A–M.

Sebelum memulai, buat salinan cadangan workbook **Template Pembukuan Kantin**. Jangan mengubah `SPREADSHEET_ID`, token, URL deployment, atau nama tab yang sudah aktif.

## Hasil akhir di Google Sheets

Tambahkan dua kolom paling kanan pada `Pesanan App`:

| Kolom | Header | Isi |
| --- | --- | --- |
| N | Status Hutang | `Belum lunas`, `Lunas`, atau kosong untuk non-Hutang |
| O | Waktu Pelunasan | Timestamp ISO ketika Hutang ditandai lunas |

Struktur akhirnya:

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
K  Alasan Pembatalan
L  Detail Pembatalan
M  Waktu Pembatalan
N  Status Hutang
O  Waktu Pelunasan
```

`Detail Pesanan App` tetap menggunakan sembilan kolom.

## 1. Tambahkan penjaga kolom pelunasan

Tempel fungsi ini di bawah `ensureCancellationColumns_`:

```javascript
function ensureDebtSettlementColumns_(sheet) {
  var headers = [
    'Status Hutang',
    'Waktu Pelunasan'
  ];

  for (var index = 0; index < headers.length; index += 1) {
    var column = 14 + index;
    var current = String(
      sheet.getRange(1, column).getValue() || ''
    ).trim();

    if (!current) {
      sheet.getRange(1, column).setValue(headers[index]);
    } else if (current !== headers[index]) {
      throw new Error(
        'Header pelunasan hutang tidak sesuai pada kolom ' + column + '.'
      );
    }
  }
}
```

Fungsi hanya mengisi header yang kosong. Header atau data yang sudah ada tidak ditimpa.

## 2. Perbarui pembuatan transaksi

Pada array yang ditulis oleh `orderSheet.appendRow(...)` di dalam `createOrder_`, tambahkan dua nilai setelah `Waktu Pembatalan`:

```javascript
payment === 'Hutang' ? 'Belum lunas' : '',
''
```

Akhir array transaksi akan berbentuk seperti berikut:

```javascript
storedDebtNote,
'',
'',
'',
payment === 'Hutang' ? 'Belum lunas' : '',
''
```

Tiga string kosong pertama tetap mewakili Alasan, Detail, dan Waktu Pembatalan. Dua nilai terakhir mewakili Status Hutang dan Waktu Pelunasan.

Tambahkan juga ke object order yang dikembalikan `createOrder_`:

```javascript
debtStatus: payment === 'Hutang' ? 'unpaid' : '',
debtSettledAt: '',
```

## 3. Perbarui pembacaan daftar transaksi

Di `getOrders_`, pastikan range `Pesanan App` membaca 15 kolom:

```javascript
var rows = ordersSheet
  .getRange(2, 1, rowCount, 15)
  .getValues();
```

Di dalam mapper order, hitung `payment` dan `status` sebelum object dikembalikan. Pertahankan mapper status yang sudah dipakai script aktif:

```javascript
var payment = String(row[5] || '');
var status = statusMap[String(row[6] || '')] || String(row[6] || '');
```

Tambahkan dua field ini setelah metadata pembatalan:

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

Kolom Status Hutang yang kosong pada transaksi lama sengaja dinormalisasi menjadi `unpaid`. Dengan demikian, seluruh Hutang lama tetap muncul sebagai belum lunas sampai kasir menandainya lunas.

## 4. Tambahkan pembaca respons pelunasan

Fungsi berikut membentuk order lengkap setelah pelunasan. Nama helper dibuat khusus agar tidak bertabrakan dengan mapper yang sudah ada.

```javascript
function settlementStatusCode_(value) {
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
  var status = settlementStatusCode_(orderRow[6]);
  var payment = String(orderRow[5] || '');
  var isActiveDebt = payment === 'Hutang' && status !== 'cancelled';
  var isPaid = isActiveDebt && String(orderRow[13] || '') === 'Lunas';

  var items = detailRows
    .filter(function(row) {
      return String(row[0] || '') === transactionId;
    })
    .map(function(row) {
      return {
        id: String(row[3] || ''),
        name: String(row[4] || ''),
        price: Number(row[5] || 0),
        qty: Number(row[6] || 0),
        subtotal: Number(row[7] || 0),
        status: settlementStatusCode_(row[8])
      };
    });

  return {
    id: transactionId,
    createdAt: createdAt.toISOString(),
    dateKey: Utilities.formatDate(
      createdAt,
      'Asia/Jakarta',
      'yyyy-MM-dd'
    ),
    queue: String(orderRow[3] || ''),
    total: Number(orderRow[4] || 0),
    payment: payment,
    status: status,
    itemCount: Number(orderRow[7] || 0),
    note: String(orderRow[8] || ''),
    debtNote: isActiveDebt ? String(orderRow[9] || '') : '',
    cancelReason: status === 'cancelled'
      ? String(orderRow[10] || '')
      : '',
    cancelDetail: status === 'cancelled'
      ? String(orderRow[11] || '')
      : '',
    cancelledAt: status === 'cancelled' && orderRow[12]
      ? new Date(orderRow[12]).toISOString()
      : '',
    debtStatus: isActiveDebt
      ? (isPaid ? 'paid' : 'unpaid')
      : '',
    debtSettledAt: isPaid && orderRow[14]
      ? new Date(orderRow[14]).toISOString()
      : '',
    items: items
  };
}
```

## 5. Tambahkan `settleDebt_`

Handler memakai `LockService` agar dua perangkat atau retry jaringan tidak dapat menulis dua waktu berbeda. Request terhadap Hutang yang sudah lunas hanya mengembalikan data lama tanpa menulis ulang timestamp.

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

    var orderRowCount = Math.max(
      orderSheet.getLastRow() - 1,
      0
    );

    if (!orderRowCount) {
      throw new Error('Transaksi tidak ditemukan.');
    }

    var orderRows = orderSheet
      .getRange(2, 1, orderRowCount, 15)
      .getValues();
    var detailRowCount = Math.max(
      detailSheet.getLastRow() - 1,
      0
    );
    var detailRows = detailRowCount
      ? detailSheet
          .getRange(2, 1, detailRowCount, 9)
          .getValues()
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
      throw new Error(
        'Transaksi yang dibatalkan tidak dapat dilunasi.'
      );
    }

    if (String(orderRow[13] || '') === 'Lunas') {
      return {
        ok: true,
        order: settlementOrderResponse_(
          orderRow,
          detailRows
        )
      };
    }

    var settledAt = new Date().toISOString();
    var sheetRow = orderIndex + 2;

    orderSheet
      .getRange(sheetRow, 14, 1, 2)
      .setValues([[
        'Lunas',
        settledAt
      ]]);
    SpreadsheetApp.flush();

    var stored = orderSheet
      .getRange(sheetRow, 14, 1, 2)
      .getValues()[0];

    if (String(stored[0] || '') !== 'Lunas' || !stored[1]) {
      throw new Error(
        'Verifikasi pelunasan gagal. Periksa transaksi di Google Sheet.'
      );
    }

    orderRow[13] = 'Lunas';
    orderRow[14] = stored[1];

    return {
      ok: true,
      order: settlementOrderResponse_(
        orderRow,
        detailRows
      )
    };
  } finally {
    lock.releaseLock();
  }
}
```

## 6. Hubungkan action pada `doPost`

Di dalam routing `doPost`, setelah validasi token dan pembacaan `payload.action`, tambahkan cabang ini sebelum respons action tidak dikenal:

```javascript
if (payload.action === 'settleDebt') {
  return json_(settleDebt_(payload));
}
```

Jika helper respons JSON pada script aktif tidak bernama `json_`, gunakan helper yang sama dengan cabang `createOrder`, `updateStatus`, dan `cancelOrder`.

## 7. Perbarui `testSetup`

Setelah memastikan `ordersSheet` tersedia, panggil penjaga kolom dalam urutan ini:

```javascript
ensureDebtNoteColumn_(ordersSheet);
ensureCancellationColumns_(ordersSheet);
ensureDebtSettlementColumns_(ordersSheet);
```

Jalankan `testSetup`. Hasil yang benar:

- N1 berisi `Status Hutang`;
- O1 berisi `Waktu Pelunasan`;
- header A–M dan semua transaksi lama tidak berubah.

## 8. Deploy versi Apps Script baru

1. Klik **Save** di Apps Script.
2. Jalankan `testSetup` dan periksa N1–O1.
3. Pilih **Deploy → Manage deployments**.
4. Edit deployment Web App yang aktif.
5. Pilih **New version**.
6. Pertahankan **Execute as: Me** dan akses deployment yang sekarang digunakan.
7. Klik **Deploy**.
8. Gunakan URL `/exec` yang sama agar environment variable Vercel tidak berubah.
9. Uji action `settleDebt` sebelum frontend baru diterapkan.

## 9. Verifikasi sebelum frontend dirilis

Gunakan satu transaksi uji dan periksa skenario berikut:

- Hutang lama dengan N kosong dibaca sebagai `unpaid`.
- Hutang baru menyimpan `Belum lunas` di N dan O kosong.
- `settleDebt` mengubah N menjadi `Lunas` dan menulis timestamp di O.
- Request `settleDebt` kedua mengembalikan timestamp yang sama.
- Non-Hutang ditolak dengan pesan `Transaksi ini bukan Hutang.`.
- Transaksi berstatus `Dibatalkan` ditolak.
- `getOrders_` mengembalikan `debtStatus: "paid"` dan `debtSettledAt` setelah sinkronisasi ulang.
- Kolom F tetap berisi `Hutang`; status pesanan di G tidak berubah.

Setelah seluruh pemeriksaan lolos, deploy frontend/proxy. Buka Riwayat, lunasi satu Hutang uji, lalu sinkronkan ulang untuk memastikan badge `Lunas`, waktu pelunasan, dan total Hutang belum lunas tetap benar setelah data diambil kembali dari Google Sheets.
