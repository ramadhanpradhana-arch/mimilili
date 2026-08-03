# Rancangan Menu Terlaris: Lihat Semua

## Tujuan

Bagian **Laporan → Menu terlaris** tetap ringkas pada layar ponsel, tetapi kasir dapat melihat seluruh menu yang sudah terjual tanpa berpindah halaman. Tampilan awal berisi lima menu dengan penjualan tertinggi. Tombol **Lihat semua (N menu)** membuka daftar lengkap dan berubah menjadi **Tampilkan lebih sedikit**.

## Ruang lingkup

- Berlaku pada periode laporan Hari ini, Minggu ini, dan Bulan ini.
- Transaksi berstatus `cancelled` tidak dihitung.
- Hanya menu dengan jumlah terjual lebih dari 0 pada periode terpilih yang masuk daftar.
- Produk lama yang masih ditemukan pada transaksi periode terpilih tetap masuk laporan meskipun sudah tidak ada di katalog aktif.
- Daftar lengkap dibuka di panel yang sama, bukan halaman atau dialog baru.
- Status kembali tertutup saat pengguna mengganti periode Hari ini, Minggu ini, atau Bulan ini.

## Pendekatan yang dipilih

Logika peringkat dipisahkan ke `pos-core.js`, lalu `app.js` hanya mengatur status buka/tutup dan merender hasilnya. Pendekatan ini dipilih agar pengabaian transaksi batal, urutan, penyaringan penjualan nol, dan batas lima item dapat diuji tanpa bergantung pada browser.

Alternatif yang tidak dipilih:

1. Memotong hasil langsung di `app.js`. Perubahannya lebih kecil, tetapi logika data tetap bercampur dengan HTML dan sulit diuji secara terisolasi.
2. Membuka daftar lengkap dalam dialog. Halaman tetap pendek, tetapi pengguna perlu melalui interaksi tambahan untuk membaca daftar sederhana.
3. Menggunakan halaman laporan baru. Pendekatan ini cocok jika kelak ada pencarian atau filter khusus, tetapi terlalu besar untuk kebutuhan sekarang.

## Pengolahan data

Fungsi inti menerima transaksi pada periode terpilih:

1. Lewati transaksi yang berstatus `cancelled`.
2. Tambahkan kuantitas dan subtotal setiap item transaksi ke entri dengan ID yang sama.
3. Abaikan entri dengan total kuantitas 0 atau kurang.
4. Gunakan nama pada transaksi agar penjualan produk historis tetap terlihat meskipun produknya sudah tidak ada di katalog aktif.
5. Urutkan berdasarkan jumlah terjual menurun, lalu pendapatan menurun, kemudian nama menu secara alfabetis untuk hasil yang stabil.

Fungsi tampilan mengembalikan lima entri pertama ketika tertutup dan seluruh entri ketika terbuka. Jumlah total menu juga dikembalikan untuk label tombol.

## Antarmuka

- Lima baris pertama ditampilkan secara default.
- Tombol diletakkan setelah daftar agar alur baca di ponsel tetap alami.
- Tombol tidak ditampilkan jika jumlah menu lima atau kurang.
- Label tertutup: **Lihat semua (N menu)**.
- Label terbuka: **Tampilkan lebih sedikit**.
- Tombol menggunakan `aria-expanded` dan `aria-controls="best-sellers"`.
- Saat periode diganti, daftar kembali menampilkan paling banyak lima menu.
- Gaya tombol mengikuti warna koral dan bentuk membulat yang sudah digunakan MimiLili, dengan target sentuh minimal 44 piksel.

## Keadaan kosong dan kesalahan

- Jika tidak ada menu yang terjual pada periode aktif, tampilkan pesan **Belum ada data penjualan pada periode ini.**
- Mekanisme sinkronisasi dan pesan kesalahan Google Sheets tidak berubah.

## Pengujian

Pengujian otomatis mencakup:

- item dengan penjualan nol tidak masuk hasil;
- transaksi dibatalkan tidak menambah jumlah atau pendapatan;
- produk historis yang masih muncul di transaksi tetap masuk hasil;
- urutan jumlah, pendapatan, dan nama stabil;
- keadaan tertutup mengembalikan tepat lima menu;
- keadaan terbuka mengembalikan seluruh menu;
- tombol tidak diperlukan untuk lima menu atau kurang.

Pemeriksaan antarmuka mencakup pergantian tombol, nilai `aria-expanded`, pengembalian kondisi ringkas saat periode berubah, keadaan tanpa penjualan, dan kenyamanan layar ponsel.

## Di luar ruang lingkup

- Pencarian atau filter khusus di dalam daftar menu terlaris.
- Pagination atau pemuatan data bertahap.
- Penyimpanan status buka/tutup ke browser.
- Perubahan struktur Google Sheets atau Apps Script.
