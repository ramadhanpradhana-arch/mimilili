# Desain Laporan Metode Pembayaran

## Tujuan

Menambahkan ringkasan penggunaan Cash, QRIS, dan Pintro pada menu Laporan agar pengguna dapat mengetahui jumlah transaksi dan total nominal setiap metode untuk periode hari ini, minggu ini, atau bulan ini.

## Ruang Lingkup

- Menambahkan satu panel `Metode Pembayaran` pada halaman Laporan.
- Menyediakan tiga tab metode: `Cash`, `QRIS`, dan `Pintro`.
- Menampilkan jumlah transaksi dan total nominal untuk metode yang sedang dipilih.
- Mengikuti pilihan periode laporan yang sudah tersedia.
- Tidak mengubah Google Sheets, Apps Script, endpoint Vercel, atau format transaksi.
- Tidak menambahkan Hutang ke tab ini karena kebutuhan hanya mencakup Cash, QRIS, dan Pintro.

## Pengalaman Pengguna

Panel `Metode Pembayaran` ditempatkan setelah kartu metrik utama dan sebelum panel laporan lainnya. Tab `Cash` aktif saat halaman pertama kali dibuka. Ketika pengguna memilih QRIS atau Pintro, isi tabel berubah tanpa memuat ulang halaman.

Tabel pada setiap tab memiliki dua baris:

| Ringkasan | Nilai |
| --- | ---: |
| Jumlah transaksi | `N transaksi` |
| Total nominal | `RpN` |

Pilihan periode `Hari ini`, `Minggu ini`, dan `Bulan ini` yang sudah ada tetap menjadi pengendali utama seluruh halaman. Mengubah periode langsung memperbarui isi panel metode pembayaran sambil mempertahankan tab metode yang sedang dipilih.

Jika tidak ada transaksi untuk kombinasi periode dan metode yang dipilih, tabel menampilkan `0 transaksi` dan `Rp0` tanpa menampilkan pesan galat.

## Aturan Perhitungan

1. Gunakan transaksi yang berada dalam periode aktif berdasarkan `createdAt`.
2. `Hari ini` dimulai pukul 00.00 sampai waktu berjalan pada tanggal lokal.
3. `Minggu ini` dimulai hari Senin sampai waktu berjalan pada minggu lokal.
4. `Bulan ini` dimulai tanggal 1 sampai waktu berjalan pada bulan lokal.
5. Cocokkan metode secara tepat dengan `Cash`, `QRIS`, atau `Pintro`.
6. Abaikan transaksi dengan status `cancelled` dari jumlah transaksi maupun total nominal.
7. Jumlah transaksi adalah banyak transaksi aktif untuk metode terpilih.
8. Total nominal adalah penjumlahan nilai `total` dari transaksi aktif untuk metode terpilih.

## Arsitektur dan Komponen

### Logika domain

Tambahkan fungsi murni pada `pos-core.js` untuk mengagregasi daftar transaksi berdasarkan metode pembayaran. Fungsi menerima daftar transaksi dan menghasilkan ringkasan untuk Cash, QRIS, dan Pintro. Pemisahan ini membuat aturan pengecualian transaksi batal serta perhitungan nominal dapat diuji tanpa DOM.

Bentuk hasil yang diharapkan:

```js
{
  Cash: { transactionCount: 0, totalAmount: 0 },
  QRIS: { transactionCount: 0, totalAmount: 0 },
  Pintro: { transactionCount: 0, totalAmount: 0 }
}
```

Metode lain seperti Hutang diabaikan oleh agregasi ini.

### Antarmuka

Tambahkan markup panel, tombol tab yang memiliki atribut `data-payment-report`, serta elemen nilai jumlah transaksi dan total nominal pada `index.html`. Tambahkan gaya yang mengikuti bahasa visual laporan saat ini: panel putih, garis batas lembut, tab berbentuk pil, dan tabel ringkas yang tetap mudah dibaca pada layar ponsel.

`app.js` menyimpan metode laporan aktif dengan nilai awal `Cash`. `renderReports()` menggunakan transaksi hasil `ordersForPeriod(reportPeriod)`, memanggil fungsi agregasi, lalu menampilkan ringkasan metode aktif. Event tombol tab memperbarui metode aktif, status visual dan aksesibilitas tombol, kemudian merender laporan kembali.

### Aliran data

```text
state.orders
  -> ordersForPeriod(reportPeriod)
  -> agregasi metode pembayaran
  -> pilih Cash / QRIS / Pintro
  -> jumlah transaksi + total nominal
  -> render tabel laporan
```

Tidak ada permintaan jaringan tambahan. Sinkronisasi transaksi tetap menggunakan alur yang sudah ada.

## Aksesibilitas dan Responsivitas

- Grup tab memiliki label yang menjelaskan pemilihan metode pembayaran.
- Tab aktif ditandai secara visual dan menggunakan `aria-selected`.
- Tombol dapat dioperasikan dengan keyboard menggunakan perilaku tombol bawaan.
- Angka nominal diratakan ke kanan dan diformat dengan fungsi Rupiah yang sudah ada.
- Panel tetap satu kolom pada layar kecil dan mengikuti grid laporan pada layar lebar.

## Penanganan Data Tidak Normal

- Daftar transaksi yang kosong atau bukan array menghasilkan seluruh nilai nol.
- Nilai `total` yang kosong atau tidak valid diperlakukan sebagai nol agar tampilan tidak menghasilkan `NaN`.
- Metode yang tidak dikenal tidak memengaruhi ringkasan tiga metode yang didukung.
- Transaksi batal selalu diabaikan meskipun memiliki metode dan nominal yang valid.

## Pengujian

Tambahkan pengujian unit untuk fungsi agregasi yang mencakup:

- Cash, QRIS, dan Pintro dihitung secara terpisah.
- Jumlah transaksi dan total nominal dihitung benar.
- Transaksi batal tidak dihitung.
- Hutang dan metode tidak dikenal diabaikan.
- Daftar kosong dan total tidak valid menghasilkan nilai aman.

Verifikasi antarmuka secara manual mencakup:

- Tab Cash aktif saat laporan dibuka.
- Perpindahan tab memperbarui dua nilai yang ditampilkan.
- Pergantian Hari ini, Minggu ini, dan Bulan ini memperbarui ringkasan.
- Tampilan tidak meluber pada ukuran ponsel dan desktop.

## Kriteria Penerimaan

- Menu Laporan memiliki tab Cash, QRIS, dan Pintro.
- Setiap tab menampilkan jumlah transaksi dan total nominal untuk periode aktif.
- Filter hari, minggu, dan bulan yang sudah ada mengendalikan hasil tab.
- Transaksi batal tidak masuk perhitungan.
- Kondisi tanpa transaksi menampilkan nilai nol.
- Seluruh pengujian lama dan baru lulus.
