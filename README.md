# Mimilili POS

Aplikasi kasir mobile-first untuk booth Mimilili Food & Drinks.

## Fitur

- Hitung total belanja siswa
- Nomor antrean otomatis harian (A001, A002, dst.)
- Status pesanan: Menunggu, Diproses, Selesai, Dibatalkan
- Laporan omzet dan item terjual harian, mingguan, bulanan
- Riwayat transaksi dan export CSV
- Pembatalan transaksi dari Riwayat tanpa menghapus data Google Sheets
- Pembayaran Cash, QRIS, Pintro, dan Hutang
- Satu Catatan Hutang bebas hingga 250 karakter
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

## Panduan backend

- [Pembayaran Hutang](docs/google-apps-script-hutang.md)
- [Pembatalan transaksi](docs/google-apps-script-cancellation.md)

## Catatan penting

Semua kasir menggunakan backend Google Apps Script dan Google Sheets yang sama. Jangan menghapus transaksi langsung dari Sheet; gunakan aksi **Batalkan transaksi** agar jejak audit tetap utuh. Pembatasan pembatalan berdasarkan peran kasir dapat ditambahkan pada roadmap berikutnya.
