# Desain Combo / Bundle v1

## Tujuan

Menambahkan Combo sebagai produk berharga tetap di POS Mimilili. Combo dapat memuat komponen wajib dan grup pilihan, menyimpan harga jual hanya pada parent combo, menyimpan komponen aktual sebagai child transaksi, serta menghitung HPP dari komponen yang benar-benar dipilih.

## Ruang Lingkup

- Menambahkan katalog Combo dari Google Sheets.
- Menampilkan kategori dan kartu Combo di layar kasir.
- Membuka dialog konfigurasi ketika Combo dipilih.
- Mendukung komponen wajib serta grup pilihan dengan batas minimum dan maksimum; konfigurasi awal memakai pilihan tepat satu minuman.
- Menampilkan parent Combo dan child component di keranjang, riwayat, dan detail transaksi.
- Menyimpan revenue Combo tanpa menghitung revenue child dua kali.
- Menyimpan HPP aktual setiap komponen dan total HPP transaksi.
- Membedakan penjualan standalone, parent Combo, dan child Combo dalam reporting.
- Mempertahankan alur pembayaran, antrean, pembatalan, pelunasan Hutang, dan ekspor yang sudah ada.
- Tidak membuat promo engine, penjadwalan diskon, modifier berbayar, atau aturan harga dinamis.

## Struktur Katalog Google Sheets

### Penambahan pada sheet `Menu`

Sheet `Menu` mempertahankan kolom A-D dan menambahkan kolom E `HPP Operasional`. Nilai ini adalah HPP per satu menu yang dipakai backend transaksi. Kolom tersebut diperlukan karena sheet `HPP` aktif berbentuk blok resep dan tidak memiliki tabel ID Menu yang dapat dicari secara deterministik.

Nilai awal dikunci dari perhitungan HPP aktif:

| ID Menu | Menu | HPP Operasional |
| --- | --- | ---: |
| M01 | Chicken Rice Karaage | 9558 |
| M04 | Chicken Ramen standard | 11735 |
| M05 | Chicken Ramen spesial | 13669 |
| M06 | Chicken Bites | 8675 |
| M07 | Peach tea jelly | 4339 |
| M08 | Strawberry tea jelly | 4559 |
| M09 | Tteokpokki | 8053 |
| M10 | Rapokki | 7787 |
| M11 | Gyeoza | 11511.34 |
| M12 | Mini Scoopable OG | 3329 |
| M13 | Mini Scoopable Marshmallow | 3742 |
| M14 | Mini Scoopable Oreo | 4245 |
| M16 | Brookies | 5574 |
| M18 | Milk Chocolate | 4387 |

Perubahan resep tetap dilakukan di sheet `HPP`; nilai `HPP Operasional` diperbarui ketika hasil resep berubah. V1 tidak membuat parser posisi sel atau sinkronisasi formula kompleks.

### Sheet `Combo`

| Kolom | Header | Aturan |
| --- | --- | --- |
| A | ID Combo | ID unik stabil, contoh `C01` |
| B | Nama Combo | Nama yang tampil di POS |
| C | Harga | Harga jual parent Combo |
| D | Aktif | `TRUE` agar muncul di POS |
| E | Kategori | Nilai awal `Combo` |

### Sheet `Detail Combo`

| Kolom | Header | Aturan |
| --- | --- | --- |
| A | ID Combo | Referensi ke sheet `Combo` |
| B | ID Grup | ID grup stabil, contoh `main` atau `drink` |
| C | Nama Grup | Label untuk kasir, contoh `Pilih minuman` |
| D | Jenis Grup | `Wajib` atau `Pilihan` |
| E | ID Menu | Referensi ke kolom ID pada sheet `Menu` |
| F | Qty | Jumlah komponen per satu Combo |
| G | Minimum Pilih | `1` untuk pilihan wajib |
| H | Maksimum Pilih | `1` untuk pilih tepat satu |
| I | Urutan | Urutan grup dan pilihan di dialog |

Baris `Wajib` otomatis masuk ke Combo. Baris `Pilihan` dengan `ID Grup` sama membentuk satu grup opsi. V1 menerima batas minimum dan maksimum agar kontrak data jelas, tetapi UI pertama difokuskan pada grup pilih tepat satu.

Contoh Chicken Rice Combo:

| ID Combo | ID Grup | Nama Grup | Jenis Grup | ID Menu | Qty | Min | Max | Urutan |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| C01 | main | Makanan | Wajib | ID Chicken Rice | 1 | 1 | 1 | 1 |
| C01 | drink | Pilih minuman | Pilihan | ID Peach Tea | 1 | 1 | 1 | 2 |
| C01 | drink | Pilih minuman | Pilihan | ID Strawberry Tea | 1 | 1 | 1 | 3 |
| C01 | drink | Pilih minuman | Pilihan | ID Milk Chocolate | 1 | 1 | 1 | 4 |

ID Menu pada data nyata harus memakai ID yang sudah ada di sheet `Menu`; nama di atas hanya menjelaskan produknya.

## Struktur Detail Transaksi

Sheet `Detail Pesanan App` mempertahankan kolom A-I dan menambahkan:

| Kolom | Header | Isi |
| --- | --- | --- |
| J | ID Baris | ID unik untuk satu line transaksi |
| K | Jenis Baris | `standalone`, `combo_parent`, atau `combo_child` |
| L | ID Parent | ID Baris parent untuk `combo_child`; kosong selain itu |
| M | ID Combo | ID Combo untuk parent dan child; kosong untuk standalone |
| N | HPP Satuan | HPP satu unit komponen aktual |
| O | Total HPP | `HPP Satuan × Qty` |

Aturan nilai uang:

- `standalone`: harga, subtotal revenue, dan HPP berasal dari item Menu/HPP.
- `combo_parent`: harga dan subtotal revenue berasal dari sheet `Combo`; HPP parent bernilai nol karena HPP disimpan pada child.
- `combo_child`: harga dan subtotal revenue bernilai nol; HPP berasal dari komponen aktual pada sheet HPP.
- Total order adalah jumlah subtotal `standalone` dan `combo_parent`.
- Total HPP order adalah jumlah `Total HPP` pada `standalone` dan `combo_child`.

Dengan aturan ini omzet tidak terduplikasi dan profit transaksi dapat dihitung sebagai `total order - total HPP order`.

## Kontrak API

### Membaca katalog

Action GET `menu` tetap dipakai agar proxy dan deployment lama tidak memerlukan endpoint baru. Respons ditambah dengan `combos`:

```json
{
  "ok": true,
  "menu": [],
  "combos": [
    {
      "id": "C01",
      "name": "Chicken Rice Combo",
      "price": 30000,
      "category": "Combo",
      "groups": [
        {
          "id": "main",
          "name": "Makanan",
          "type": "required",
          "min": 1,
          "max": 1,
          "options": []
        },
        {
          "id": "drink",
          "name": "Pilih minuman",
          "type": "choice",
          "min": 1,
          "max": 1,
          "options": []
        }
      ]
    }
  ]
}
```

Setiap option memuat `id`, `name`, dan `qty`. Harga dan HPP internal tidak perlu dipercaya oleh frontend.

### Membuat transaksi

Payload `createOrder` menerima array line cart:

```json
{
  "payment": "Cash",
  "debtNote": "",
  "items": [
    { "type": "standalone", "id": "M01", "qty": 1 },
    {
      "type": "combo",
      "comboId": "C01",
      "qty": 1,
      "selections": {
        "drink": ["ID_STRAWBERRY_TEA"]
      }
    }
  ]
}
```

Backend mengabaikan harga, subtotal, nama, dan HPP dari client. Backend memuat ulang Menu beserta `HPP Operasional`, Combo, dan Detail Combo; memvalidasi Combo aktif, komponen wajib, keanggotaan option, serta jumlah pilihan; kemudian membangun baris parent dan child yang bersih.

### Membaca transaksi

`getOrders_` membaca baris flat dari `Detail Pesanan App`, lalu mengembalikan bentuk nested:

```json
{
  "type": "combo",
  "lineId": "LINE-...",
  "id": "C01",
  "name": "Chicken Rice Combo",
  "price": 30000,
  "qty": 1,
  "subtotal": 30000,
  "hpp": 14117,
  "components": [
    {
      "type": "combo_child",
      "id": "M01",
      "name": "Chicken Rice",
      "qty": 1,
      "hpp": 9558
    }
  ]
}
```

Order juga mengembalikan `totalHpp`. Data transaksi lama tanpa kolom J-O dinormalisasi sebagai `standalone` agar riwayat dan reporting lama tetap bekerja.

## Alur POS

1. Sinkronisasi mengambil `menu` dan `combos` lalu menyimpannya di cache lokal.
2. Kategori `Combo` muncul bersama kategori Menu yang sudah ada.
3. Klik item standalone tetap langsung menambah kuantitas.
4. Klik Combo membuka dialog berisi komponen wajib dan grup pilihan.
5. Tombol tambah ke keranjang aktif setelah seluruh minimum pilihan terpenuhi.
6. Setiap konfigurasi Combo menjadi satu line cart terpisah agar dua Combo dengan pilihan minuman berbeda tidak tergabung tanpa sengaja.
7. Keranjang menampilkan nama dan harga parent, lalu daftar child terindentasi. Kontrol kuantitas berada pada parent.
8. Checkout mengirim ID Combo dan selection ID saja; backend menjadi sumber kebenaran harga, komponen, dan HPP.
9. Setelah checkout, riwayat memakai struktur nested yang sama untuk menampilkan parent dan child.

## Reporting

- Omzet dan total order tetap memakai nilai pada `Pesanan App`.
- Menu terlaris menampilkan standalone dan parent Combo sebagai produk berpendapatan.
- Child Combo tidak menambah revenue atau jumlah produk terjual pada ranking penjualan, tetapi kuantitas child tetap tersedia untuk laporan pemakaian komponen.
- Field `type`, `comboId`, `parentLineId`, `hpp`, dan `totalHpp` memungkinkan laporan membedakan standalone dan Combo tanpa menebak dari nama item.
- Ekspor CSV menambahkan jenis baris, ID Combo, komponen, dan total HPP pada representasi transaksi.
- Transaksi batal tetap dikecualikan dari omzet, HPP, dan ranking dengan aturan yang sudah ada.

## Validasi dan Penanganan Galat

- Combo nonaktif atau tidak ditemukan ditolak saat checkout.
- Referensi Menu atau HPP yang hilang menghasilkan pesan konfigurasi yang menyebut ID bermasalah; transaksi tidak ditulis sebagian.
- Pilihan yang bukan anggota grup ditolak.
- Pilihan di bawah minimum atau di atas maksimum ditolak.
- Qty harus bilangan bulat positif dan dinormalisasi dengan batas aman yang sama untuk item dan Combo.
- Penulisan order utama serta seluruh detail parent/child tetap berada di bawah `LockService`.
- Header sheet baru dan kolom detail dijaga oleh helper `ensure...`; data yang sudah ada tidak ditimpa ketika header berbeda.
- Pembatalan dan perubahan status memperbarui semua baris parent/child melalui ID transaksi yang sama.

## HPP

Backend membaca HPP berdasarkan ID Menu dari kolom `HPP Operasional` pada sheet `Menu`. HPP Combo tidak disimpan sebagai angka statis pada sheet `Combo` karena nilainya bergantung pada pilihan aktual.

Checkout ditolak bila item standalone atau komponen Combo tidak memiliki HPP operasional berupa angka nol atau lebih. Dengan demikian transaksi baru tidak dapat tersimpan dengan HPP yang tidak diketahui.

Untuk parent Combo berkuantitas lebih dari satu, setiap child memakai `qty komponen × qty parent`. Total HPP Combo yang dikembalikan adalah penjumlahan seluruh child.

## Migrasi dan Kompatibilitas

- `testSetup` membuat sheet `Combo` dan `Detail Combo` hanya jika belum ada, lalu memastikan header yang tepat.
- `testSetup` memastikan kolom E sheet `Menu` bernama `HPP Operasional`; header yang bertentangan tidak ditimpa.
- `testSetup` menambahkan header J-O pada `Detail Pesanan App` hanya pada sel header kosong dan berhenti jika header yang ada bertentangan.
- Baris transaksi lama A-I tetap dibaca sebagai standalone.
- GET `menu`, POST `createOrder`, `updateStatus`, `cancelOrder`, dan `settleDebt` tetap memakai action yang sama.
- Cache frontend dinaikkan versinya agar katalog Combo lama tidak tertinggal.
- Deployment Apps Script dibuat sebagai versi baru pada deployment Web App yang sama sehingga URL Vercel tidak berubah.

## Pengujian

### Unit frontend/domain

- Katalog menggabungkan Menu dan Combo tanpa bentrok ID.
- Dialog menolak grup pilihan yang belum lengkap.
- Dua konfigurasi Combo berbeda menghasilkan line cart berbeda.
- Total keranjang memakai harga parent dan tidak menjumlahkan child.
- Payload checkout hanya memuat ID, qty, dan selections.
- Ranking penjualan menghitung parent Combo tetapi tidak child.
- CSV dan metrik HPP memakai data nested dengan aman untuk transaksi lama.

### Apps Script

- Parser Combo membangun grup wajib dan pilihan sesuai urutan.
- Validasi menolak Combo nonaktif, option asing, dan jumlah pilihan salah.
- Harga Combo selalu berasal dari sheet `Combo`.
- HPP selalu berasal dari item aktual pada sheet `HPP`.
- Penyimpanan menghasilkan satu parent revenue dan child HPP dengan parent reference.
- Pembacaan merekonstruksi nested Combo dan menghitung `totalHpp`.
- Transaksi standalone lama tetap terbaca.
- Pembatalan dan perubahan status menyentuh seluruh baris Combo.

### Alur utama

1. Pilih Chicken Rice Combo.
2. Pilih Strawberry Tea.
3. Pastikan cart menampilkan satu parent dan dua child.
4. Checkout dengan harga Combo, bukan jumlah harga komponen.
5. Pastikan `Pesanan App` menyimpan total Combo.
6. Pastikan `Detail Pesanan App` menyimpan parent serta child dengan referensi yang benar.
7. Pastikan HPP sama dengan HPP Chicken Rice ditambah HPP Strawberry Tea.
8. Sinkronkan ulang dan pastikan riwayat tetap nested.
9. Pastikan reporting membedakan standalone, parent Combo, dan child.
10. Batalkan transaksi uji dan pastikan semua baris berubah status tanpa menghapus data.

## Kriteria Penerimaan

- Combo tampil sebagai kategori/item POS dengan harga sendiri.
- Klik Combo meminta seluruh pilihan wajib sebelum masuk cart.
- Cart dan riwayat menampilkan parent serta child.
- Checkout menyimpan revenue hanya pada parent Combo.
- Child menyimpan komponen aktual, parent reference, dan HPP aktual.
- Total HPP transaksi berasal dari standalone dan child Combo.
- Reporting dapat membedakan standalone, parent Combo, dan child Combo secara eksplisit.
- Transaksi lama tetap dapat dibaca dan dilaporkan.
- Tidak ada promo engine atau aturan diskon di luar harga tetap Combo.
- Seluruh test lama dan baru lulus, lalu alur utama diverifikasi pada Apps Script dan workbook aktif sebelum deployment frontend.
