# Desain Fitur Pembatalan Transaksi

Tanggal: 3 Agustus 2026  
Status: Disetujui

## Tujuan dan ruang lingkup

Kasir dapat membatalkan transaksi yang sudah tercatat tanpa menghapus data dari Google Sheets. Semua kasir dapat membatalkan transaksi berstatus `Menunggu`, `Diproses`, atau `Selesai` dari bagian **Riwayat Transaksi**. Transaksi yang sudah `Dibatalkan` tidak dapat dibatalkan ulang. Login, PIN admin, identitas kasir, dan penghapusan permanen tidak termasuk versi awal.

## Alur pengguna

1. Kasir menekan **Batalkan transaksi** pada transaksi di Riwayat.
2. Dialog menampilkan nomor antrean dan ringkasan transaksi.
3. Kasir memilih `Salah input`, `Pesanan tidak jadi`, atau `Lainnya`.
4. `Lainnya` mewajibkan keterangan bebas yang tidak hanya berisi spasi.
5. Setelah konfirmasi backend berhasil, transaksi tetap tampil dengan status, alasan, dan waktu pembatalan.
6. Jika permintaan gagal, dialog dan input tetap terbuka serta tidak ada keberhasilan palsu di UI.

## Data dan backend

Tambahkan tiga kolom di akhir `Pesanan App`: `Alasan Pembatalan`, `Detail Pembatalan`, dan `Waktu Pembatalan`. Jangan memakai atau menimpa `Catatan` maupun `Catatan Hutang`.

Backend menyediakan `cancelOrder`, bukan operasi penghapusan. Dengan penguncian backend, tindakan tersebut memvalidasi input, mengubah status transaksi utama dan seluruh detail item menjadi `Dibatalkan`, menyimpan metadata pembatalan, dan mengembalikan transaksi terbaru. Permintaan ulang bersifat aman dan tidak menulis data tambahan.

## Antrean, laporan, dan ekspor

Transaksi yang dibatalkan tidak muncul sebagai antrean aktif dan tidak dihitung dalam omzet, jumlah transaksi, jumlah item, menu terlaris, atau agregasi metode bayar. Transaksi tetap tersedia di Riwayat dan CSV bersama metadata pembatalannya. Nomor antrean tidak digunakan kembali.

## Kriteria penerimaan

- Semua status aktif dapat dibatalkan dari Riwayat.
- Ketiga pilihan alasan divalidasi dan disimpan dengan benar.
- Status `Pesanan App` dan seluruh baris `Detail Pesanan App` konsisten.
- Tidak ada baris yang dihapus.
- Pembatalan gagal tidak mengubah UI menjadi berhasil.
- Permintaan ulang aman.
- Transaksi batal tetap terlihat di Riwayat/CSV tetapi tidak masuk antrean dan perhitungan penjualan.

