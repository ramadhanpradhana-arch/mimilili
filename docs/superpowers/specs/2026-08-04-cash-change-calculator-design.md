# Desain Penghitung Kembalian Pembayaran Cash

## Tujuan

Membantu kasir menghitung kembalian tanpa keluar dari alur transaksi. Kasir cukup memasukkan nominal uang tunai yang diterima, lalu aplikasi menampilkan apakah uangnya pas, masih kurang, atau menghasilkan kembalian.

## Cakupan

Fitur hanya berlaku ketika metode pembayaran `Cash` dipilih. Pembayaran QRIS, Pintro, dan Hutang tidak berubah. Versi awal tidak menambah kolom Google Sheets karena nominal diterima dan kembalian hanya diperlukan untuk membantu kasir pada saat transaksi.

## Penempatan Antarmuka

Panel pembayaran tunai muncul di keranjang, tepat setelah pilihan metode pembayaran dan sebelum ringkasan total serta tombol checkout. Panel disembunyikan ketika metode pembayaran selain `Cash` dipilih.

Panel berisi:

- kolom angka berlabel **Uang diterima**;
- ringkasan hasil yang diperbarui saat kasir mengetik;
- pesan validasi jika nominal belum mencukupi.

Kolom menggunakan papan ketik numerik pada perangkat seluler. Nilai ditampilkan dalam format rupiah agar mudah dipindai kasir.

## Alur Transaksi

1. Kasir menambahkan produk ke keranjang.
2. Aplikasi menampilkan total transaksi.
3. Kasir memilih `Cash`.
4. Kasir memasukkan nominal uang yang diterima.
5. Aplikasi menghitung selisih terhadap total secara langsung.
6. Tombol **Bayar & buat nomor antrean** aktif jika nominal sama dengan atau lebih besar dari total.
7. Kasir menekan tombol pembayaran.
8. Aplikasi menyimpan transaksi melalui alur backend yang sudah ada.
9. Setelah backend mengonfirmasi keberhasilan, layar sukses menampilkan nomor antrean, total, uang diterima, dan kembalian.
10. Kasir memberikan kembalian lalu menekan **OK, pesanan berikutnya** untuk mengosongkan transaksi dan kembali ke daftar menu.

Menekan tombol checkout adalah tindakan yang menyimpan transaksi. Tombol **OK, pesanan berikutnya** hanya menutup layar sukses dan menyiapkan transaksi baru; tombol tersebut tidak mengirim transaksi kedua.

## Keadaan Perhitungan

| Kondisi | Tampilan | Checkout |
| --- | --- | --- |
| Nominal belum diisi | Petunjuk untuk memasukkan uang diterima | Nonaktif |
| Nominal di bawah total | **Masih kurang RpX** | Nonaktif |
| Nominal sama dengan total | **Uang pas** | Aktif |
| Nominal di atas total | **Kembalian RpX** | Aktif |

Contoh: total `Rp24.000` dan uang diterima `Rp30.000` menghasilkan **Kembalian Rp6.000**.

## Aturan dan Validasi

- Nominal diterima wajib diisi untuk pembayaran `Cash`.
- Nilai hanya menerima bilangan rupiah bulat, tidak negatif, dan tidak mengandung pecahan.
- Nilai kosong atau tidak valid diperlakukan sebagai belum diisi.
- Checkout tidak dapat dijalankan jika uang diterima kurang dari total.
- Mengganti metode pembayaran dari `Cash` akan menyembunyikan panel dan membersihkan nominal tunai agar tidak terbawa ke transaksi lain.
- Perubahan isi keranjang menghitung ulang selisih terhadap nominal yang sedang dimasukkan.
- Proteksi checkout ganda yang sudah ada tetap berlaku.

## Layar Sukses

Untuk transaksi Cash, layar sukses menampilkan:

- nomor antrean;
- total belanja;
- uang diterima;
- kembalian dengan penekanan visual paling kuat setelah nomor antrean;
- tombol **OK, pesanan berikutnya**.

Untuk pembayaran non-Cash, layar sukses mempertahankan tampilan yang sudah ada dan tidak menampilkan uang diterima atau kembalian.

## Data dan Tanggung Jawab Komponen

- `pos-core.js` memiliki fungsi perhitungan tunai murni yang menerima total dan uang diterima, kemudian menghasilkan status serta nilai selisih. Fungsi ini juga menentukan validitas checkout Cash dan dapat diuji tanpa DOM.
- `app.js` menyimpan input uang diterima untuk transaksi aktif, merender keadaan panel, serta membawa hasil perhitungan ke layar sukses setelah checkout berhasil.
- `index.html` menyediakan struktur panel pembayaran tunai dan bagian informasi kembalian pada layar sukses.
- `styles.css` memberi hierarki visual untuk status kurang, uang pas, dan kembalian.
- Backend dan skema Google Sheets tetap tidak berubah.

## Penanganan Kegagalan

Jika penyimpanan transaksi gagal, aplikasi mempertahankan keranjang dan nominal uang diterima, menampilkan pesan kegagalan yang sudah ada, serta mengaktifkan kembali tombol ketika aman dicoba ulang. Layar sukses dan kembalian final hanya ditampilkan setelah backend mengonfirmasi transaksi berhasil.

## Pengujian

Pengujian unit mencakup nominal kosong, lebih kecil, sama, dan lebih besar dari total; nilai nol dan negatif; perubahan total setelah input; validasi checkout Cash; serta kepastian bahwa pembayaran non-Cash tidak bergantung pada nominal tunai.

Pengujian antarmuka mencakup kemunculan panel hanya untuk Cash, format rupiah, keadaan tombol checkout, informasi pada layar sukses, pembersihan state setelah **OK, pesanan berikutnya**, dan pemertahanan input ketika backend gagal.

## Di Luar Cakupan

- kalkulator umum pada menu terpisah;
- pecahan uang atau rekomendasi kombinasi lembar/koin;
- penyimpanan uang diterima dan kembalian ke Google Sheets;
- perubahan proses untuk QRIS, Pintro, atau Hutang.
