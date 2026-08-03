# Mimilili POS

Aplikasi kasir mobile-first untuk booth Mimilili Food & Drinks.

## Fitur
- Hitung total belanja siswa
- Nomor antrean otomatis harian (A001, A002, dst.)
- Status pesanan: Menunggu, Diproses, Selesai
- Laporan omzet dan item terjual harian, mingguan, bulanan
- Riwayat transaksi dan export CSV
- Pembatalan transaksi dari Riwayat tanpa menghapus data Google Sheets
- Cash/QRIS
- Bisa dipasang ke Home Screen sebagai PWA
- Data tersimpan di browser perangkat

## Cara mencoba
1. Buka folder ini lewat static web server.
2. Contoh dari terminal: `python3 -m http.server 8000`
3. Buka `http://localhost:8000`.

Untuk penggunaan sungguhan, deploy folder ini ke Vercel, Netlify, atau Cloudflare Pages.

## Panduan backend

- [Pembayaran Hutang](docs/google-apps-script-hutang.md)
- [Pembatalan transaksi](docs/google-apps-script-cancellation.md)

## Catatan penting
Versi ini menyimpan data di satu perangkat/browser. Untuk sinkronisasi beberapa kasir, backup cloud, login, dan akses pemilik dari rumah, tambahkan backend seperti Supabase.
