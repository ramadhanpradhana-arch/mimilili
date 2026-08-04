# Pelunasan Hutang Design

## Goal

Tambahkan alur pelunasan penuh untuk transaksi dengan metode pembayaran `Hutang`. Kasir dapat menandai hutang sebagai lunas dari Riwayat tanpa memasukkan nominal atau metode pembayaran pelunasan. Transaksi asli, nilai penjualan, dan metode pembayaran awal tetap dipertahankan.

## Scope

Versi pertama mendukung satu perubahan status dari `Belum lunas` menjadi `Lunas` untuk seluruh nilai transaksi. Fitur ini tidak mencakup cicilan, pembayaran sebagian, metode pembayaran pelunasan, pembatalan pelunasan, pengubahan catatan hutang, atau sistem akun pengguna.

Transaksi Hutang yang sudah dibatalkan tidak dapat dilunasi. Transaksi non-Hutang tidak memiliki status atau aksi pelunasan.

## Data model and compatibility

Tambahkan dua kolom setelah kolom pembatalan yang sudah ada pada sheet `Pesanan App`:

| Kolom | Nama | Nilai |
| --- | --- | --- |
| N | Status Hutang | Kosong, `Belum lunas`, atau `Lunas` |
| O | Waktu Pelunasan | Timestamp ISO ketika pelunasan berhasil |

Backend mengembalikan dua field berikut pada setiap order:

```text
debtStatus: "unpaid" | "paid" | ""
debtSettledAt: string
```

Aturan kompatibilitas:

- transaksi lama dengan `payment === "Hutang"`, tidak dibatalkan, dan kolom Status Hutang kosong diperlakukan sebagai `unpaid`;
- transaksi Hutang baru ditulis dengan Status Hutang `Belum lunas`;
- transaksi non-Hutang mengembalikan `debtStatus: ""` dan `debtSettledAt: ""`;
- transaksi yang dibatalkan tidak dihitung sebagai hutang aktif, terlepas dari nilai kolom pelunasannya;
- nilai metode pembayaran asli tetap `Hutang` setelah pelunasan.

## User experience

Pada daftar Riwayat, transaksi Hutang aktif yang belum lunas menampilkan badge `Belum lunas`, catatan hutang, dan tombol `Lunasi hutang`.

Menekan tombol membuka dialog konfirmasi yang menampilkan:

- nomor antrean;
- catatan hutang;
- total transaksi;
- penjelasan bahwa seluruh hutang akan ditandai lunas.

Dialog menyediakan tombol `Kembali` dan `Ya, tandai lunas`. Tidak ada input nominal maupun pilihan metode pembayaran. Selama request berjalan, tombol konfirmasi dinonaktifkan untuk mencegah pengiriman ganda.

Setelah backend berhasil:

- dialog ditutup;
- cache order lokal diperbarui dari respons backend;
- laporan dan Riwayat dirender ulang;
- toast `Hutang berhasil ditandai lunas.` ditampilkan;
- badge berubah menjadi `Lunas`;
- waktu pelunasan ditampilkan;
- tombol `Lunasi hutang` tidak lagi muncul.

Kegagalan backend mempertahankan dialog dalam keadaan terbuka dan menampilkan pesan error agar kasir dapat mencoba kembali.

## API and backend behavior

Tambahkan action POST `settleDebt` melalui proxy `/api/sheets`. Payload berisi ID transaksi saja:

```json
{
  "action": "settleDebt",
  "id": "TRX-..."
}
```

Google Apps Script menjadi sumber kebenaran dan melakukan seluruh validasi dalam satu operasi yang dilindungi lock:

1. token dan ID transaksi valid;
2. transaksi ditemukan;
3. metode pembayaran transaksi adalah `Hutang`;
4. transaksi tidak berstatus `cancelled`;
5. jika transaksi belum lunas, tulis Status Hutang `Lunas` dan timestamp saat itu ke Waktu Pelunasan;
6. jika request yang sama terkirim lagi untuk transaksi yang sudah lunas, kembalikan order yang sudah lunas tanpa membuat timestamp baru.

Perilaku pada langkah terakhir membuat endpoint idempotent dan aman terhadap klik ganda atau retry jaringan. Respons sukses mengembalikan order lengkap dengan `debtStatus` dan `debtSettledAt` terbaru.

## Reporting and export

Omzet, jumlah transaksi, item terjual, nilai rata-rata order, serta menu terlaris tetap menghitung seluruh transaksi aktif seperti sebelumnya. Pelunasan hanya memengaruhi piutang yang masih terbuka.

Metrik `Hutang belum lunas` menjumlahkan order yang memenuhi semua kondisi berikut:

- `payment === "Hutang"`;
- status pesanan bukan `cancelled`;
- status hutang efektif adalah `unpaid`.

CSV yang sudah memiliki kolom `Status Hutang` menulis `Belum lunas` atau `Lunas` sesuai status efektif. Tambahkan kolom `Waktu Pelunasan`; nilainya hanya diisi untuk Hutang yang sudah lunas.

## Component boundaries

### `pos-core.js`

Menormalisasi status hutang, menentukan apakah aksi pelunasan tersedia, membangun payload pelunasan, menghitung total hutang belum lunas, dan membentuk nilai CSV. Fungsi inti tidak mengakses DOM atau jaringan sehingga dapat diuji secara mandiri.

### `app.js`

Mengelola dialog pelunasan, mengirim action `settleDebt`, memperbarui cache dari respons, dan merender status serta tombol yang sesuai.

### `index.html` and `styles.css`

Menyediakan dialog konfirmasi dan gaya visual badge/tombol/status pelunasan dengan pola yang konsisten dengan dialog pembatalan transaksi.

### `api/sheets.js`

Mengizinkan action POST `settleDebt` dan meneruskan payload ke Google Apps Script tanpa mengubah data bisnis.

### Google Apps Script

Menambah header kolom secara aman, membaca dan menulis data pelunasan, memvalidasi transisi status, serta mengembalikan order terbaru. Karena source Apps Script tidak tersimpan di repository, perubahan disediakan sebagai panduan penerapan yang lengkap dan perlu dipasang sebagai versi deployment baru.

## Error handling

- ID kosong ditolak di browser sebelum request.
- Order yang tidak ditemukan, bukan Hutang, atau sudah dibatalkan ditolak backend dengan pesan Indonesia yang jelas.
- Order yang sudah lunas diperlakukan sebagai sukses idempotent.
- Error jaringan atau respons invalid tidak mengubah cache lokal menjadi lunas.
- Sinkronisasi berikutnya selalu memakai status dari Google Sheets sebagai sumber kebenaran.

## Testing and verification

Automated tests mencakup:

- transaksi Hutang lama tanpa status dinormalisasi menjadi `unpaid`;
- Hutang lunas menampilkan status, timestamp, dan tidak menyediakan aksi pelunasan;
- transaksi non-Hutang dan transaksi batal tidak dapat dilunasi;
- payload `settleDebt` hanya membawa ID yang sudah dinormalisasi;
- metrik Hutang hanya menjumlahkan Hutang aktif yang belum lunas;
- omzet dan metrik penjualan tidak berubah ketika Hutang dilunasi;
- CSV membedakan `Belum lunas` dan `Lunas` serta memuat waktu pelunasan;
- proxy menerima dan meneruskan action `settleDebt`;
- data pelunasan dan teks yang berasal dari backend di-escape sebelum dirender sebagai HTML.

Verifikasi integrasi mencakup syntax check JavaScript, seluruh test suite lokal, pengecekan tampilan responsif, dan uji manual terhadap deployment Google Apps Script baru: melunasi Hutang lama, melunasi Hutang baru, retry transaksi yang sudah lunas, serta memastikan transaksi batal dan non-Hutang ditolak.

## Deployment

Implementasi frontend dan proxy dapat diterapkan setelah Google Apps Script mendukung action serta kolom baru. Urutan rilis yang aman:

1. tambahkan kolom dan handler pada Google Apps Script;
2. deploy Apps Script sebagai versi baru pada Web App yang sama;
3. uji endpoint `settleDebt`;
4. deploy frontend/proxy;
5. lakukan pelunasan satu transaksi uji dan sinkronkan ulang untuk memastikan data menetap.
