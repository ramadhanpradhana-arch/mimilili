# Mimilili POS

Aplikasi kasir mobile-first untuk booth Mimilili Food & Drinks.

## Fitur

- Hitung total belanja siswa
- Nomor antrean otomatis harian (A001, A002, dst.)
- Status pesanan: Menunggu, Diproses, Selesai, Dibatalkan
- Laporan omzet dan item terjual harian, mingguan, bulanan
- Ringkasan Cash, QRIS, dan Pintro berupa jumlah transaksi serta total nominal untuk periode hari, minggu, atau bulan
- Menu terlaris: 5 item awal dengan tombol **Lihat semua** untuk seluruh menu yang terjual
- Riwayat transaksi dan export CSV
- Pembatalan transaksi dari Riwayat tanpa menghapus data Google Sheets
- Pembayaran Cash, QRIS, Pintro, dan Hutang
- Hitung uang diterima dan kembalian untuk pembayaran Cash
- Satu Catatan Hutang bebas hingga 250 karakter
- Pelunasan penuh Hutang dari Riwayat dengan dialog konfirmasi
- Bisa dipasang ke Home Screen sebagai PWA
- Google Sheets menjadi sumber data transaksi utama; cache browser hanya membantu tampilan dan ketahanan sementara

## Cara mencoba
1. Buka folder ini lewat static web server.
2. Contoh dari terminal: `python3 -m http.server 8000`
3. Buka `http://localhost:8000`.

Versi produksi tersedia di [mimilili.vercel.app](https://mimilili.vercel.app). Aplikasi memakai endpoint internal `/api/sheets` untuk meneruskan permintaan ke Google Apps Script tanpa membuka token di browser.

## Status pembatalan transaksi

- UI Riwayat, dialog alasan, proxy, dan aset PWA v5 sudah tersedia pada deployment Vercel dari commit `a78a368`.
- Transaksi tidak dihapus. Status, alasan, detail opsional, dan waktu pembatalan tetap disimpan untuk audit.
- Apps Script Version 6, Google Sheets API, serta kolom J–M sudah aktif sejak 3 Agustus 2026. Pengujian aman produksi memastikan endpoint mengenali `cancelOrder` dan mengembalikan seluruh metadata audit.

## Status menu terlaris

- Fitur aktif di production sejak commit `9120589` dengan `app.js?v=6` dan `pos-core.js?v=6`.
- Daftar hanya menghitung menu dengan penjualan di atas nol dan mengecualikan transaksi batal.
- Lima menu ditampilkan secara default; **Lihat semua (N menu)** membuka seluruh daftar dan berubah menjadi **Tampilkan lebih sedikit**.
- Mengganti periode laporan mengembalikan daftar ke kondisi ringkas.
- Verifikasi production berhasil menampilkan 5 dari 11 menu, lalu seluruh 11 menu setelah tombol diklik, tanpa error console.

## Panduan backend

- [Pembayaran Hutang](docs/google-apps-script-hutang.md)
- [Pelunasan Hutang](docs/google-apps-script-debt-settlement.md)
- [Pembatalan transaksi](docs/google-apps-script-cancellation.md)

## Catatan penting

Semua kasir menggunakan backend Google Apps Script dan Google Sheets yang sama. Jangan menghapus transaksi langsung dari Sheet; gunakan aksi **Batalkan transaksi** agar jejak audit tetap utuh. Pembatasan pembatalan berdasarkan peran kasir dapat ditambahkan pada roadmap berikutnya.

## Alur Cash dan kembalian

Saat `Cash` dipilih, kasir wajib memasukkan nominal uang yang diterima. Aplikasi langsung menampilkan apakah uang masih kurang, pas, atau menghasilkan kembalian. Tombol **Bayar & buat nomor antrean** hanya aktif ketika nominal sudah mencukupi.

Transaksi disimpan ketika tombol pembayaran ditekan. Setelah penyimpanan berhasil, dialog menampilkan nomor antrean, uang diterima, dan nominal kembalian. Tombol **OK, pesanan berikutnya** hanya menutup dialog dan menyiapkan transaksi baru. Nominal tunai dan kembalian tidak ditambahkan ke Google Sheets.

## Alur pelunasan Hutang

Transaksi Hutang aktif yang belum lunas menampilkan tombol **Lunasi hutang** di Riwayat. Setelah kasir mengonfirmasi, seluruh nilai transaksi ditandai `Lunas`; tidak ada input nominal, cicilan, atau metode pembayaran pelunasan. Metode pembayaran asli tetap `Hutang` dan omzet tidak berubah, sedangkan metrik **Hutang belum lunas** tidak lagi memasukkan transaksi yang sudah lunas maupun dibatalkan.

Frontend memerlukan action Apps Script `settleDebt` serta kolom N `Status Hutang` dan O `Waktu Pelunasan`. Terapkan [panduan backend pelunasan Hutang](docs/google-apps-script-debt-settlement.md) dan deploy versi Apps Script baru sebelum merilis frontend ini. Dokumentasi ini tidak menyatakan bahwa deployment produksi sudah diperbarui.
