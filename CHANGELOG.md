# Catatan Perubahan

Nomor versi memakai format MAYOR.MINOR.PATCH (Semantic Versioning).

- PATCH (1.0.x): perbaikan bug, teks, atau tampilan kecil. Rumus poin tidak berubah.
- MINOR (1.x.0): fitur baru. Data dan angka lama tetap sebanding.
- MAYOR (x.0.0): aturan skor atau struktur data berubah, sehingga angka tidak sebanding dengan versi sebelumnya.

Tiap versi punya git tag `vX.Y.Z`. Cara rilis dan rollback ada di README bagian "Versi & rollback".

## [Belum dirilis]

## [2.0.1] - 2026-12-11

### Perbaikan
- Tap ganda memotong perjalanan. Reader sering mencatat kartu dua kali di lantai yang sama dalam beberapa detik (mis. LT3 06.50.49 dan 06.50.57). Tap kedua memutus sesi (LT1 ke LT3 lalu LT3 ke LT12), sehingga check-in LT1 sampai LT4 tidak terpenuhi dan semua sesi hari itu bernilai 0 sampai ada perjalanan tanpa tap ganda. Kasus yang dilaporkan: poin Hadi Muliadi tidak bertambah sepanjang pagi 11 Des.
- Sekarang tap berulang di lantai yang sama dengan jeda paling lama 30 detik (`DUP_TAP_SEC`) dihitung satu tap. Berlaku untuk tap mulai 23 Nov 2026 (`DUP_TAP_FROM`), sehingga arsip periode sebelumnya tidak berubah.
- Dampak pada data 23 sampai 27 Nov: 42 peserta poinnya naik, tidak ada yang turun; 16 hari milik 15 peserta yang sebelumnya 0 poin kini terhitung; peserta berpoin 102 menjadi 107; jumlah sesi (Perjalanan Lift Dihindari) 1.078 menjadi 896 karena perjalanan tidak lagi terpecah; urutan 5 besar tidak berubah.

## [2.0.0] - 2026-12-08

Versi mayor karena aturan poin berubah mulai 1 Jan 2027 (angka tidak sebanding dengan periode sebelumnya). Diuji di DEV sebagai 1.1.0-rc.1 sampai 2.0.0-rc.2.

### Jadwal program
- Periode 23 Nov sampai 22 Des 2026 adalah periode terakhir dengan aturan lama. Setelah 22 Des 23.59 hasilnya dibekukan.
- 23 sampai 31 Des 2026 adalah jeda: tap tidak dihitung, dashboard, display, dan kiosk menampilkan hasil akhir 23 Nov sampai 22 Des.
- Mulai 1 Jan 2027 periode mengikuti bulan kalender (reset tiap tanggal 1) dengan aturan poin baru.
- Jadwal tertanam di `src/lib/schedule.ts` sehingga berganti otomatis tanpa menyentuh server. Bisa ditimpa lewat `.env`: `PAUSE_START`, `NEW_PERIOD_START`, `NEW_RESET_DAY`.
- Kiosk menampilkan pengumuman: sebelum jeda (periode berakhir 22 Des, perhitungan baru mulai 1 Jan) dan selama jeda (periode telah berakhir, layar menampilkan hasil akhir). Selama jeda, badge LIVE di display dan kiosk berganti menjadi HASIL AKHIR.

### Skor (aturan v2, mulai 1 Jan 2027)
- Check-in harian LT1 sampai LT4 dihapus. Semua sesi tangga yang lolos deteksi sesi langsung dapat poin.
- Koefisien/multiplier 1,0 sampai 2,0 dihapus. Poin = lantai naik x 100 + lantai turun x 50.
- Tanggal mulai mengikuti `NEW_PERIOD_START` (1 Jan 2027), bisa ditimpa dengan `RULES_V2_START`. Hari sebelumnya tetap memakai aturan lama, sehingga arsip dan export periode lama tidak berubah.
- Catatan: dengan aturan baru, selisih juara 1 terhadap juara 10 menyempit (3,44x menjadi 2,71x pada data 23 Okt sampai 22 Nov), tetapi selisih juara 1 terhadap median melebar (95,7x menjadi 160,3x) karena lebih banyak peserta berpoin kecil ikut terhitung.

### Keamanan login
- Sebelumnya username dan password tertanam di kode halaman login yang dikirim ke browser, ditampilkan sebagai petunjuk di halaman login, dan pemeriksaannya terjadi di browser. Cookie `wellness_auth=1` bisa dipasang manual sehingga dashboard dan export bisa dibuka tanpa password.
- Sekarang kredensial diperiksa di server (`/api/login`) dan dibaca dari `.env` (`ADMIN_USER`, `ADMIN_PASSWORD`). Sesi berupa cookie HttpOnly yang ditandatangani `AUTH_SECRET`, berlaku 8 jam. Middleware dan export memverifikasi tanda tangan. Petunjuk password dihapus dari halaman login dan README.
- Bila `ADMIN_PASSWORD` kosong, password lama tetap berlaku agar tidak terkunci saat update. Isi `ADMIN_PASSWORD` dan `AUTH_SECRET` di `.env` saat deploy.

### Dua gedung
- Gedung ditentukan dari nama reader: diawali "GD 1" = Gedung 1 (Tangga Darurat Timur, LT1 sampai LT9), selain itu Gedung Utama (Tangga Darurat Tengah, B2 sampai LT16).
- Sesi naik/turun dideteksi per gedung. Tap di dua gedung yang berurutan tidak lagi bisa membentuk satu sesi.
- Poin, KPI, dan leaderboard tetap digabung untuk dua gedung.
- Peta vertikal memakai skala bar yang sama untuk dua gedung. Di display dan kiosk, Gedung Utama dan Gedung 1 berdampingan dengan garis pemisah vertikal. Di dashboard, Gedung 1 ditaruh di bawah Gedung Utama (memakai ruang kosong di samping leaderboard) dengan garis pemisah horizontal.
- Reader Gedung 1 harus terdaftar di tabel `stair_reader` pada tiap database. PROD sudah sejak 22 Nov 2026; database lain (DEV, laptop) perlu didaftarkan manual.
- Anak tangga Gedung 1 sementara 27 per lantai, menunggu angka dari GA.

### Perbaikan data
- Reader "L9 Tangga Darurat Tengah" sejak 23 Nov 2026 mengirim nomor kartu yang masih bercampur facility code 57 (nomor = kartu asli + 3.735.552), sehingga semua tap LT9 Gedung Utama terbaca sebagai kartu tak dikenal dan dibuang. Saat data dibaca, nomor itu sekarang dipetakan kembali ke pemilik kartunya (`CARD_FC_OFFSETS` di config). Database tidak diubah. Pada data 23 sampai 27 Nov: 540 tap pulih, 104 pegawai bertambah poinnya, tidak ada yang berkurang. 10 dari 110 nomor cocok ke lebih dari satu data pegawai (identitas ganda); dipilih yang tap terakhirnya paling baru, jadi bisa salah orang.
- Tap yang jam-nya lebih tua dari titik sync sekarang ikut tertarik. Tap reader Gedung 1 LT1, LT2, LT3, LT7 terlewat di PROD (3, 2, 1, 1 tap, padahal di ACM ada 184, 78, 100, 51; dibuktikan di DEV yang ditarik ulang sejak 22 Nov dari sumber yang sama). Penyebabnya jam keempat reader itu tertinggal 12 jam (lihat butir berikut): tapnya selalu tercatat lebih tua dari titik sync sehingga terlewat. Pindai ulang menangkapnya kembali. Sync sekarang memindai ulang `SYNC_RESCAN_HOURS` (default 72) jam terakhir tiap `SYNC_RESCAN_MIN` (default 15) menit dan saat start, tanpa dobel. Data yang lebih tua dari 72 jam perlu ditarik ulang sekali (mundurkan `sync_state`).

- Jam reader Gedung 1 LT1, LT2, LT3, LT7 tertinggal 12 jam sejak dipasang 22 Nov 2026. Data DEV 14 hari: 96% tap keempat reader tercatat di luar jam 07 sampai 17 (reader Gedung 1 lain sekitar 17%); tap Senin pagi tercatat Minggu malam. Akibatnya tap jatuh ke hari yang salah (peta "Minggu ini" LT7 bisa kosong) dan perjalanan yang melewati lantai itu terputus. Saat data dibaca, jam tap keempat reader ditambah 12 jam (`CLOCK_FIXES` di config). Database tidak diubah. Setelah vendor membetulkan jam, isi `CLOCK_FIX_UNTIL` dengan waktu perbaikannya.
- Catatan temuan: pada contoh sesi nyata 22 Nov, jeda antarlantai 92 sampai 98 detik, di atas batas 90 detik, sehingga sesi itu tetap terputus walau jam sudah dikoreksi. Batas 90 detik tidak diubah di rilis ini.

### Tampilan
- Kartu "Aturan Reward", tooltip Total Poin, detail pegawai, dan halaman metodologi mengikuti aturan periode yang dipilih. Untuk aturan v2: tanpa label check-in, tanpa koefisien, dan tabel badge menggantikan tabel koefisien. Aturan lama tetap terdokumentasi di metodologi.
- Tooltip Total Poin sekarang menulis poin dasar yang benar (100 dan 50, sebelumnya tertulis 10 dan 5).

### Operasional
- Build Docker lebih cepat: tahap instal library hanya bergantung pada `package-lock.json`, sehingga menaikkan nomor versi tidak lagi memicu `npm ci` ulang. Build pertama setelah perubahan ini masih menginstal ulang sekali.

## [1.0.0] - 2026-11-27

Versi produksi pertama yang diberi nomor. Isinya sama dengan kode `main` per 22 Nov 2026 (commit `60fe3dc`), ditambah label versi di header dashboard.

### Data & sinkronisasi
- Sync worker membaca `rpt_trx` (ACM) secara read-only, lalu menyimpan pegawai dan tap ke Postgres lokal. Watermark di `sync_state`, backfill 35 hari.
- Identitas pegawai memakai `extsysid`, atau `cardno` bila `extsysid` kosong.
- Reader tangga: 18 reader Tangga Darurat Tengah (B2 sampai LT16) dan 9 reader Tangga Darurat Timur GD 1 (LT1 sampai LT9).
- Kartu tak dikenal (nama kosong, atau nama sama dengan nomor kartu) dibuang dari semua tampilan.

### Skor
- Sesi naik/turun dibentuk dari tap berurutan: selisih 1 lantai, jeda 4 sampai 90 detik per lantai.
- Check-in harian wajib: naik melewati LT1 sampai LT4. Tanpa check-in, semua sesi hari itu bernilai 0.
- Poin naik 100 per lantai, turun 50 per lantai, dikali koefisien harian 1,0 sampai 2,0 menurut total lantai naik hari itu.
- Konversi anak tangga: B2 ke B1 = 20, B1 ke LT1 = 24, LT1 ke atas = 27 per lantai.
- Dampak: energi lift 20 Wh per perjalanan, emisi 0,773 kg CO2/kWh, kalori dengan berat badan 60 kg.

### Periode
- Leaderboard reset per siklus mulai tanggal `RESET_DAY` (23), contoh 23 Jul sampai 22 Agu 2026. Siklus lama bisa dipilih dari dropdown.
- `PROGRAM_START` memotong tampilan ke 0 tanpa menghapus data lama.

### Tampilan
- Dashboard admin: KPI, leaderboard Pegawai PLN dan Non-Pegawai (pagination ellipsis), tren, peta lantai, halaman metodologi.
- Export rekap tim XLSX per siklus atau per rentang tanggal.
- Display (landscape 1920x1080) dan kiosk (portrait 1080x1920) dengan scale-to-fit dan auto-refresh. Kiosk punya teks berjalan peringatan keselamatan.

### Operasional
- Docker compose (db, web, sync). Dua environment: DEV (branch `dev`) dan PROD (branch `main`), update lewat `deploy.sh` / `deploy.bat`.
- Skrip export raw tap ke XLSX: `scripts/export_raw_db.py` dan `scripts/export_raw_xlsx.py`.
