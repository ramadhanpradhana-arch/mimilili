# Perubahan Google Apps Script untuk Pembatalan Transaksi

Panduan ini menambahkan pembatalan tanpa menghapus satu pun baris transaksi. Terapkan setelah perubahan pembayaran Hutang, sehingga `Pesanan App` sudah menggunakan kolom J untuk `Catatan Hutang`.

Sebelum memulai, buat salinan cadangan workbook **Template Pembukuan Kantin**. Jangan mengubah `SPREADSHEET_ID`, token, URL deployment, atau nama tab yang sudah bekerja.

## Hasil akhir di Google Sheets

Tambahkan tiga kolom paling kanan pada `Pesanan App`:

| Kolom | Header |
| --- | --- |
| K | Alasan Pembatalan |
| L | Detail Pembatalan |
| M | Waktu Pembatalan |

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
```

`Detail Pesanan App` tetap memakai sembilan kolom. Status pada kolom I akan ikut diubah menjadi `Dibatalkan`.

## 1. Tambahkan penjaga kolom pembatalan

Tempel fungsi berikut di bawah `ensureDebtNoteColumn_`:

```javascript
function ensureCancellationColumns_(sheet) {
  var headers = [
    'Alasan Pembatalan',
    'Detail Pembatalan',
    'Waktu Pembatalan'
  ];

  for (var index = 0; index < headers.length; index += 1) {
    var column = 11 + index;
    var current = String(
      sheet.getRange(1, column).getValue() || ''
    ).trim();

    if (!current) {
      sheet.getRange(1, column).setValue(headers[index]);
    } else if (current !== headers[index]) {
      throw new Error(
        'Header pembatalan tidak sesuai pada kolom ' + column + '.'
      );
    }
  }
}
```

Fungsi hanya mengisi header kosong. Isi yang berbeda tidak akan ditimpa.

## 2. Tambahkan pembaca satu transaksi

Fungsi ini membangun respons lengkap agar aplikasi tidak mengganti transaksi dengan data setengah lengkap setelah pembatalan:

```javascript
function cancelledOrderResponse_(orderRow, detailRows) {
  var transactionId = String(orderRow[0] || '');
  var createdAt = new Date(orderRow[1]);
  var cancelledAt = orderRow[12]
    ? new Date(orderRow[12])
    : null;
  var timezone = 'Asia/Jakarta';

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
        status: 'cancelled'
      };
    });

  return {
    id: transactionId,
    createdAt: createdAt.toISOString(),
    dateKey: Utilities.formatDate(createdAt, timezone, 'yyyy-MM-dd'),
    queue: String(orderRow[3] || ''),
    total: Number(orderRow[4] || 0),
    payment: String(orderRow[5] || ''),
    status: 'cancelled',
    itemCount: Number(orderRow[7] || 0),
    note: String(orderRow[8] || ''),
    debtNote: String(orderRow[9] || ''),
    cancelReason: String(orderRow[10] || ''),
    cancelDetail: String(orderRow[11] || ''),
    cancelledAt: cancelledAt ? cancelledAt.toISOString() : '',
    items: items
  };
}
```

## 3. Tambahkan `cancelOrder_`

Fungsi ini memvalidasi alasan di server, memakai penguncian, mempertahankan baris, dan menulis perubahan utama/detail dalam satu batch atomik.

Sebelum menempelkan fungsi, buka **Services (+)** pada editor Apps Script, tambahkan **Google Sheets API**, lalu simpan. Fungsi memakai `Sheets.Spreadsheets.batchUpdate`, yang memvalidasi semua subrequest terlebih dahulu dan menerapkannya bersama-sama secara atomik sesuai [dokumentasi resmi Google Sheets API](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate).

```javascript
function cancelOrder_(payload) {
  var transactionId = String(payload.id || '').trim();
  var reason = String(payload.cancelReason || '').trim();
  var detail = String(payload.cancelDetail || '')
    .trim()
    .substring(0, 250);
  var allowedReasons = [
    'Salah input',
    'Pesanan tidak jadi',
    'Lainnya'
  ];

  if (!transactionId) {
    throw new Error('ID transaksi tidak valid.');
  }

  if (allowedReasons.indexOf(reason) === -1) {
    throw new Error('Alasan pembatalan tidak valid.');
  }

  if (reason === 'Lainnya' && !detail) {
    throw new Error('Detail alasan pembatalan wajib diisi.');
  }

  if (reason !== 'Lainnya') {
    detail = '';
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

    var orderRowCount = Math.max(orderSheet.getLastRow() - 1, 0);
    var detailRowCount = Math.max(detailSheet.getLastRow() - 1, 0);

    if (!orderRowCount) {
      throw new Error('Transaksi tidak ditemukan.');
    }

    if (!detailRowCount) {
      throw new Error('Detail transaksi tidak ditemukan.');
    }

    var orderRows = orderSheet
      .getRange(2, 1, orderRowCount, 13)
      .getValues();
    var detailRows = detailSheet
      .getRange(2, 1, detailRowCount, 9)
      .getValues();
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
    var currentStatus = String(orderRow[6] || '');

    if (currentStatus === 'Dibatalkan') {
      return {
        ok: true,
        order: cancelledOrderResponse_(orderRow, detailRows)
      };
    }

    var cancellableStatuses = [
      'Menunggu',
      'Diproses',
      'Selesai'
    ];

    if (cancellableStatuses.indexOf(currentStatus) === -1) {
      throw new Error('Status transaksi tidak dapat dibatalkan.');
    }

    var matchingDetailRows = [];
    for (var detailIndex = 0; detailIndex < detailRows.length; detailIndex += 1) {
      if (String(detailRows[detailIndex][0] || '') === transactionId) {
        matchingDetailRows.push({
          sheetRow: detailIndex + 2
        });
      }
    }

    if (!matchingDetailRows.length) {
      throw new Error('Detail transaksi tidak ditemukan.');
    }

    var orderSheetRow = orderIndex + 2;
    var now = new Date();
    var batchRequests = [
      {
        updateCells: {
          range: {
            sheetId: orderSheet.getSheetId(),
            startRowIndex: orderSheetRow - 1,
            endRowIndex: orderSheetRow,
            startColumnIndex: 6,
            endColumnIndex: 7
          },
          rows: [{
            values: [{
              userEnteredValue: {
                stringValue: 'Dibatalkan'
              }
            }]
          }],
          fields: 'userEnteredValue'
        }
      },
      {
        updateCells: {
          range: {
            sheetId: orderSheet.getSheetId(),
            startRowIndex: orderSheetRow - 1,
            endRowIndex: orderSheetRow,
            startColumnIndex: 10,
            endColumnIndex: 13
          },
          rows: [{
            values: [
              { userEnteredValue: { stringValue: reason } },
              { userEnteredValue: { stringValue: detail } },
              {
                userEnteredValue: {
                  stringValue: now.toISOString()
                }
              }
            ]
          }],
          fields: 'userEnteredValue'
        }
      }
    ];

    matchingDetailRows.forEach(function(item) {
      batchRequests.push({
        updateCells: {
          range: {
            sheetId: detailSheet.getSheetId(),
            startRowIndex: item.sheetRow - 1,
            endRowIndex: item.sheetRow,
            startColumnIndex: 8,
            endColumnIndex: 9
          },
          rows: [{
            values: [{
              userEnteredValue: {
                stringValue: 'Dibatalkan'
              }
            }]
          }],
          fields: 'userEnteredValue'
        }
      });
    });

    Sheets.Spreadsheets.batchUpdate(
      { requests: batchRequests },
      spreadsheet.getId()
    );
    SpreadsheetApp.flush();

    var storedStatus = String(
      orderSheet.getRange(orderSheetRow, 7).getValue() || ''
    );
    var inconsistentDetail = matchingDetailRows.some(function(item) {
      return String(
        detailSheet.getRange(item.sheetRow, 9).getValue() || ''
      ) !== 'Dibatalkan';
    });

    if (storedStatus !== 'Dibatalkan' || inconsistentDetail) {
      throw new Error(
        'Verifikasi pembatalan gagal. Periksa transaksi di Google Sheet.'
      );
    }

    orderRow[6] = 'Dibatalkan';
    orderRow[10] = reason;
    orderRow[11] = detail;
    orderRow[12] = now.toISOString();
    matchingDetailRows.forEach(function(item) {
      detailRows[item.sheetRow - 2][8] = 'Dibatalkan';
    });

    return {
      ok: true,
      order: cancelledOrderResponse_(orderRow, detailRows)
    };
  } finally {
    lock.releaseLock();
  }
}
```

## 4. Hubungkan tindakan pada `doPost`

Di dalam routing `doPost`, setelah validasi token dan pembacaan `payload.action`, tambahkan cabang berikut sebelum respons action tidak dikenal:

```javascript
if (payload.action === 'cancelOrder') {
  return json_(cancelOrder_(payload));
}
```

Jika helper respons JSON pada script aktif tidak bernama `json_`, gunakan helper respons yang sama dengan cabang `createOrder` dan `updateStatus`. Jangan membuat cabang `deleteOrder`.

## 5. Perbarui `getOrders_`

Pada object order yang dibentuk dari setiap baris `Pesanan App`, tambahkan:

```javascript
cancelReason: String(row[10] || ''),
cancelDetail: String(row[11] || ''),
cancelledAt: row[12]
  ? new Date(row[12]).toISOString()
  : '',
```

Pastikan pemetaan status mengembalikan `cancelled` ketika kolom G berisi `Dibatalkan`.

## 6. Batasi `updateStatus_`

Pembatalan harus melalui `cancelOrder_` agar alasan dan waktu selalu tercatat. Pada validasi `updateStatus_`, izinkan hanya tiga status berikut:

```javascript
var allowedStatuses = [
  'waiting',
  'processing',
  'done'
];

if (allowedStatuses.indexOf(payload.status) === -1) {
  throw new Error('Status pesanan tidak valid.');
}
```

Jangan menerima `cancelled` melalui `updateStatus_`.

Setelah `updateStatus_` menemukan baris transaksi dan sebelum menulis status baru, tambahkan penjagaan berikut:

```javascript
var currentStatus = String(
  orderSheet.getRange(orderRow, 7).getValue() || ''
);

if (currentStatus === 'Dibatalkan') {
  throw new Error(
    'Transaksi yang dibatalkan tidak dapat diaktifkan kembali.'
  );
}
```

Jalankan pembacaan dan penulisan `updateStatus_` di dalam `LockService` yang sama seperti pembatalan. Ini mencegah perubahan status antrean yang datang hampir bersamaan mengaktifkan kembali transaksi setelah `cancelOrder_` selesai.

## 7. Perbarui `testSetup`

Setelah memastikan `ordersSheet` tersedia, panggil:

```javascript
ensureDebtNoteColumn_(ordersSheet);
ensureCancellationColumns_(ordersSheet);
```

Jalankan `testSetup`. Hasil yang benar:

- K1 berisi `Alasan Pembatalan`;
- L1 berisi `Detail Pembatalan`;
- M1 berisi `Waktu Pembatalan`;
- tidak ada header atau transaksi lama yang tertimpa.

## 8. Deploy versi Apps Script baru

1. Klik **Save** di Apps Script.
2. Pilih **Deploy → Manage deployments**.
3. Edit deployment Web App yang aktif.
4. Pilih **New version**.
5. Pertahankan **Execute as: Me** dan **Who has access: Anyone**.
6. Klik **Deploy**.

Gunakan deployment `/exec` yang sama agar environment variable Vercel tidak perlu diubah.

## 9. Verifikasi produksi

- Batalkan masing-masing satu transaksi `Menunggu`, `Diproses`, dan `Selesai`.
- Uji `Salah input`, `Pesanan tidak jadi`, dan `Lainnya`.
- Pastikan `Lainnya` tanpa detail ditolak oleh Apps Script.
- Pastikan status selain `Menunggu`, `Diproses`, dan `Selesai` ditolak.
- Pastikan jumlah baris `Pesanan App` dan `Detail Pesanan App` tidak berkurang.
- Pastikan status transaksi utama dan semua detail terkait menjadi `Dibatalkan`.
- Kirim permintaan yang sama dua kali dan pastikan tidak ada data atau waktu pembatalan baru.
- Kirim perubahan status hampir bersamaan dengan pembatalan dan pastikan transaksi tidak dapat aktif kembali.
- Pastikan transaksi batal hilang dari Antrean tetapi tetap tampil di Riwayat.
- Pastikan omzet, jumlah transaksi, item terjual, dan menu terlaris mengecualikannya.
- Export CSV dan periksa alasan, detail, serta waktu pembatalan.
- Pastikan Cash, QRIS, Pintro, dan Hutang yang tidak dibatalkan tetap berjalan seperti sebelumnya.
