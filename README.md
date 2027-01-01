# Live Comment Overlay

**Bahasa:** Indonesia | [English](README.en.md)

Overlay ringan untuk memantau live **TikTok**, **YouTube**, **Twitch**, dan **Kick** dari jendela kecil yang mengambang di atas
aplikasi lain (misalnya game). Menampilkan komentar, jumlah penonton, total penonton, dan like secara
realtime.

> [Melaporkan masalah](#melaporkan-masalah).

Dibuat dengan Electron, Preact, dan TypeScript. Memakai [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector)
untuk TikTok dan [`youtubei.js`](https://github.com/LuanRT/YouTube.js) untuk YouTube.

## Fitur

- TikTok, YouTube, Twitch, dan Kick bisa tersambung **bersamaan**. Komentar semuanya tampil dalam satu daftar; penanda sumber
  muncul otomatis saat beberapa live aktif.
- **Beberapa live sekaligus:** sampai 6 live, termasuk dua live YouTube di channel yang sama (mis. live biasa dan Shorts).
  Komentarnya diberi nomor (YT 1, YT 2) supaya asalnya terlihat.
- Statistik per live: penonton saat ini, total penonton, dan like.
- TikTok: gift dengan gambar aslinya, badge level gifter, badge team (hati, bila terbaca), serta notifikasi bergabung di bagian
  bawah. Gift, follow, dan share tampil sebagai kartu berwarna dengan simbol, sehingga berbeda dari komentar biasa.
- YouTube: Super Chat, Super Sticker, dan member baru tampil sebagai baris berwarna dengan nominalnya.
- Twitch: komentar, emote, peran (Host, Mod, VIP, Sub), Bits, langganan, hadiah langganan, dan raid. Tanpa login.
- Kick: komentar, emote, peran, langganan, hadiah langganan, host, dan Kicks, lewat jalur tidak resmi.
- **Sematkan komentar:** sorot komentar lalu klik ikon pin. Komentar itu tetap tampil di atas daftar aplikasi, overlay OBS, dan
  halaman HP sampai dilepas. Hanya satu sekaligus, dan tidak mengubah sematan di TikTok, YouTube, Twitch, atau Kick.
- **Overlay untuk OBS:** komentar, gift, follow, dan share bisa ditampilkan ke penonton lewat Browser Source dengan latar
  transparan. Gaya bubble, animasi, dan posisinya diatur dari aplikasi (lihat bagian *Overlay untuk OBS*).
- **Pantau lewat HP:** baca komentar dari browser HP di WiFi yang sama (lihat bagian *Pantau lewat HP*).
- **Pembaruan dari dalam aplikasi:** versi baru diperiksa otomatis, lalu diunduh dan dipasang dengan satu klik.
- Jendela selalu di atas, bisa diatur transparansinya, mode click-through, ikon tray, dan shortcut keyboard.
- Hemat sumber daya, tanpa database, tanpa riwayat chat di disk, tanpa telemetry.

## Unduh

Unduh installer Windows (10/11, 64-bit) dari halaman **Releases** di repositori ini:
`live-comment-overlay-setup-X.Y.Z.exe`. Klik dua kali untuk memasang (tanpa perlu admin, terpasang untuk user
saat ini).

Installer belum ditandatangani (code signing), jadi Windows SmartScreen bisa menampilkan "Windows protected your PC".
Klik **More info**, lalu **Run anyway**. Kamu bisa memeriksa keutuhan berkas dengan membandingkan checksum di
berkas `.sha256` pada halaman Releases:

```powershell
certutil -hashfile live-comment-overlay-setup-X.Y.Z.exe SHA256
```

Kalau tidak percaya pada installer, kamu bisa membangunnya sendiri dari kode sumber (lihat di bawah).

## Cara pakai

1. Buka aplikasi.
2. **TikTok:** isi username yang sedang live (boleh dengan atau tanpa @, atau tempel link live), lalu klik **Hubungkan**.
3. **YouTube:** isi link live (watch, `youtu.be`, `/live/`), video ID, atau `@handle` / link channel, lalu klik **Hubungkan**.
   Untuk handle atau channel, aplikasi mencari live yang sedang berjalan di channel itu.

4. **Twitch dan Kick:** klik platformnya di baris *Tambah live*, isi nama channel atau tempel link-nya, lalu klik **Hubungkan**.
5. **Live tambahan:** klik platformnya di baris *Tambah live*, lalu isi seperti di atas. Untuk dua live di channel
   YouTube yang sama, tempel link videonya masing-masing, karena `@handle` hanya menemukan satu live.

Setelah terhubung, kolom input berubah menjadi baris status. Klik **Putuskan** pada platform yang ingin dihentikan.

### Shortcut

| Shortcut | Fungsi |
|---|---|
| Ctrl+Shift+O | Tampilkan / sembunyikan overlay |
| Ctrl+Shift+C | Hidupkan / matikan click-through |

Saat click-through aktif, mouse menembus overlay sehingga tidak mengganggu game. Overlay tidak bisa diklik pada
saat itu, jadi matikan lagi dengan Ctrl+Shift+C atau lewat menu tray (klik kanan ikon).

### Pengaturan

| Kelompok | Kategori | Isi |
|---|---|---|
| Aplikasi | Tampilan | tema gelap/terang, kepekatan jendela, ukuran teks, bentuk komentar |
| | Komentar | foto profil, level gift, badge team, penanda platform, notifikasi |
| | Jendela & pintasan | click-through dan tombol cepat |
| Siaran | Overlay OBS | alamat overlay, bubble, animasi, posisi, isi |
| | Pantau lewat HP | kode QR dan alamat halaman HP |
| Sistem | Koneksi | API key Euler Stream (opsional) |
| | Performa | mode hemat, animasi, akselerasi GPU, memori |
| | Pembaruan | periksa, unduh, dan pasang versi baru |
| | Diagnostik | hitungan komentar dan laporan untuk melapor masalah |

Posisi, ukuran, dan semua pengaturan tersimpan otomatis.

## Overlay untuk OBS (tampilkan komentar ke penonton)

Jendela aplikasi sendiri tidak transparan dan memuat tombol serta pengaturan, jadi tidak cocok ditangkap langsung ke
stream. Sebagai gantinya aplikasi menyediakan halaman overlay terpisah untuk **Browser Source** OBS: latar transparan,
hanya daftar komentar, tanpa tombol.

1. Buka *Pengaturan > Overlay OBS*, nyalakan **Aktifkan overlay**, lalu klik **Salin alamat**.
2. Di OBS: **Sources, Add, Browser**, tempel URL tadi, lalu atur lebar dan tinggi (mis. 500 x 700). Jangan
   mencentang pengaturan yang memberi latar. Browser Source OBS transparan secara bawaan.
3. Hubungkan live di aplikasi seperti biasa. Komentar muncul di OBS.

Yang ditampilkan: komentar dari semua platform (termasuk Super Chat, member, dan gift YouTube), gift TikTok, serta
notifikasi follow dan share. Notifikasi bergabung tidak ditampilkan.

Tampilan diatur dari halaman yang sama dan langsung berubah di OBS, tanpa mengubah alamat:

- **Bubble:** gelap, terang, kaca, gradasi, garis tepi, neon, atau tanpa bubble; warna, kepekatan, lengkung sudut,
  panjang maksimal, dan batas baris teks.
- **Animasi masuk:** pop up, memantul, geser, naik, balik, memudar, atau mati (paling ringan), beserta durasinya.
- **Posisi dan isi:** kiri/kanan, atas/bawah, ukuran teks, jumlah komentar, hilang otomatis, foto profil, badge, gift,
  follow, dan share.

Tombol **Kirim contoh ke OBS** mengirim beberapa komentar contoh untuk melihat hasilnya tanpa harus live.

Alamat dari versi lama yang memakai parameter (`size`, `lines`, `fade`, `tag`, `tagstyle`, `bg`, `align`, `badges`) tetap
berfungsi, dan parameter itu mengalahkan pengaturan di aplikasi. Hapus parameternya bila ingin mengatur dari aplikasi.

Catatan:
- Aplikasi harus tetap terbuka di komputer yang sama dengan OBS. Jika aplikasi ditutup, komentar di stream hilang.
- Server hanya menerima koneksi dari komputer ini (`127.0.0.1`) dan memakai token acak di URL. Jangan tampilkan URL itu di
  layar yang kamu siarkan. Server tidak menyala kecuali kamu mencentang opsinya.
- **Semua komentar tampil apa adanya, tanpa penyaring.** Komentar kasar atau spam akan terlihat penonton.
- Port bawaan 38457; jika terpakai, aplikasi mencoba port berikutnya (URL di Pengaturan selalu yang terbaru).
- Setelah OBS dimuat ulang, beberapa komentar terakhir tampil kembali (aplikasi menyimpan 200 baris terakhir di memori).

## Dock di OBS

Supaya komentar bisa dibaca langsung di jendela OBS, tanpa terlihat penonton:

1. Buka *Pengaturan > Dock OBS*, nyalakan **Aktifkan dock**, lalu klik **Salin alamat dock**.
2. Di OBS: **Docks, Custom Browser Docks**, isi nama bebas, tempel alamat tadi di kolom URL, lalu klik **Apply**.
3. Seret jendela yang muncul ke sisi OBS yang kamu mau.

Sorot komentar di dock lalu klik ikon pin untuk menyematkannya di aplikasi, overlay, dan halaman HP. Buka aplikasi sebelum
OBS; aplikasi boleh di-minimize, tetapi jangan ditutup. Dock hanya bisa dibuka dari komputer ini dan punya kode sendiri
(port bawaan 38468).

## Pantau lewat HP

1. Sambungkan HP dan komputer ke WiFi yang sama.
2. Buka *Pengaturan > Pantau lewat HP*, lalu nyalakan. Bila Windows menampilkan izin Firewall, pilih **Izinkan** untuk
   jaringan pribadi.
3. Pindai kode QR dengan kamera HP. Komentar, gift, follow, dan jumlah penonton tampil di browser HP.

Halaman ini hanya bisa dibaca, tidak bisa mengendalikan aplikasi, dan hanya menerima perangkat di jaringan lokal yang punya
kode di alamatnya. Sambungannya tidak terenkripsi (HTTP), jadi pakailah di WiFi rumah, bukan WiFi umum. Tombol **Ganti**
membuat kode baru dan memutus HP yang sedang terhubung. WiFi tamu sering memblokir sambungan antar perangkat.

## Catatan per platform

**TikTok**
- `tiktok-live-connector` adalah library tidak resmi. Bisa berhenti bekerja jika TikTok mengubah sistemnya, dan bisa
  kena rate limit. Jika sering terjadi, update: `npm update tiktok-live-connector`.
- Opsional: isi API key Euler Stream di Pengaturan (atau variabel lingkungan `EULER_API_KEY`) untuk mengurangi rate limit.
- Emoji bawaan TikTok dikirim sebagai kode teks, mis. `[laughcry]`. Aplikasi menggantinya dengan emoji Unicode yang
  paling mendekati artinya (gambar aslinya hanya ada di aplikasi TikTok, jadi tampilannya tidak persis sama). Kode yang
  belum dikenal tetap tampil apa adanya dan dicatat di *Pengaturan > Diagnostik*. Untuk menambah, edit
  `src/shared/tiktokEmoji.ts` (satu baris per kode). Emote bergambar milik kreator tampil sebagai gambar.
- TikTok tidak mengirim semua komentar ke aplikasi luar: sebagian ditahan penyaring TikTok sendiri, terutama di live yang
  ramai. Komentar seperti itu tidak bisa ditampilkan aplikasi ini.
- "Total" TikTok adalah perkiraan: penonton unik yang terdeteksi (masuk, komentar, like, gift) sejak terhubung, minimal
  sebesar puncak jumlah penonton.

**Twitch**
- Jumlah penonton, foto profil, dan notifikasi follow tidak tersedia, karena Twitch hanya memberikannya lewat akun yang login.
- Aplikasi tidak bisa membedakan channel yang sedang live dan yang tidak: chat-nya tetap tersambung.

**Kick**
- Chat dibaca lewat jalur tidak resmi yang dipakai situs kick.com, jadi bisa berhenti berfungsi bila Kick mengubah sistemnya.
- Sebagian provider internet memblokir kick.com. Bila begitu, aplikasi tidak bisa mencari channel atau membaca jumlah
  penonton. Kalau kamu tahu ID chatroom channel-nya (angka), isikan ID itu sebagai ganti nama channel; komentarnya tetap bisa dibaca.
- Notifikasi follow dan foto profil belum tersedia.

**YouTube**
- `youtubei.js` juga library tidak resmi: tanpa API key dan tanpa kuota, tapi bisa berhenti bekerja jika YouTube
  mengubah sistemnya. Jika itu terjadi, update: `npm update youtubei.js`.
- "Total" adalah total penayangan dari YouTube (`view_count`). Angka ini dan like diambil ulang tiap 60 detik, sedangkan
  jumlah penonton saat ini diperbarui tiap beberapa detik. YouTube sendiri menaikkan total dalam bongkahan, jadi
  sesekali angkanya tampak diam lalu melompat.
- Gift YouTube (Jewels / Crystal) yang masuk ke chat tampil sebagai kartu kuning dengan gambar gift dan nominalnya. Animasi gift di atas video tidak ditampilkan. Dukungan ini baru diuji pada satu jenis gift; jika ada
  gift yang tidak muncul, kirim hasil *Diagnostik YouTube* (bagian "tipe item chat").
- Riwayat chat sebelum terhubung tidak dimuat. Live yang chat-nya dimatikan, privat, atau khusus member tidak bisa dibaca.

**Umum**
- Overlay tampil di atas game mode windowed atau borderless. Game fullscreen eksklusif biasanya tidak bisa ditimpa.

## Pemecahan masalah

- **Angka dan komentar TikTok tidak muncul:** buka *Pengaturan > Diagnostik*. Jika
  "Data masuk dari TikTok" = 0, koneksi terbuka tapi TikTok tidak mengirim data (biasanya rate limit); isi API key Euler
  atau tunggu beberapa menit. Jika data masuk tetapi komentar tidak tampil, klik **Salin** di Laporan lengkap lalu
  lampirkan saat melapor.
- **Angka YouTube aneh atau kosong:** buka *Pengaturan > Diagnostik*, klik **Buat laporan**, lalu lampirkan teksnya saat
  melapor di Issues. Isinya daftar field angka yang dikirim YouTube.
- **Aplikasi tidak mau terbuka (Windows):**
  1. Tutup semua proses `Live Comment Overlay` dan `electron` di Task Manager, lalu coba lagi.
  2. Lihat log di `%APPDATA%\live-comment-overlay\`: `startup.log` (jejak tahap start; jika berkas ini tidak ada,
     aplikasi tidak pernah berjalan, mungkin diblokir Windows) dan `error.log` (error yang tertangkap).
  3. Jika ada instance lain yang sedang berjalan, aplikasi menampilkan pesan, tidak menutup diri diam-diam.

## Melaporkan masalah

Buka tab **Issues**, klik **New issue**, lalu pilih *Laporan bug*. Formulirnya meminta:
- versi aplikasi (lihat nama berkas installer atau halaman Releases) dan versi Windows,
- apa yang terjadi dan langkah untuk mengulangnya,
- teks dari **Diagnostik** (Pengaturan, **Buat laporan**) untuk masalah angka atau komentar,
- isi `startup.log` dan `error.log` jika aplikasi tidak mau terbuka.

Jangan menempel API key atau data pribadi di laporan.

## Menjalankan dari kode sumber

Butuh Node.js 20 atau lebih baru.

```bash
npm install
npm run dev         # mode pengembangan
npm run typecheck   # pemeriksaan tipe
npm test            # tes alur komentar, server, dan pembaruan
```

## Membuat installer sendiri

Jalankan di PC Windows 10/11 (64-bit):

```bash
npm install
npm run dist
```

Hasilnya `dist/live-comment-overlay-setup-X.Y.Z.exe`. Versi portable (tanpa instal): `npm run dist:portable`.
Node.js hanya dibutuhkan untuk membangun, tidak untuk menjalankan aplikasinya.

## Membuat rilis (untuk pengelola repositori)

Rilis dibangun otomatis oleh GitHub Actions (`.github/workflows/release.yml`):

1. Ubah `version` di `package.json`, lalu commit.
2. Buat dan dorong tag dengan versi yang sama, misalnya `git tag v1.0.1` lalu `git push origin v1.0.1`.
3. Workflow membangun installer Windows lalu mengunggahnya, beserta checksum SHA-256, ke GitHub Releases.

Aplikasi versi 1.1.0 ke atas membaca rilis terbaru ini untuk pembaruan otomatis. Nama installer
(`live-comment-overlay-setup-X.Y.Z.exe`) jangan diubah, dan isi catatan rilis akan tampil di *Pengaturan > Pembaruan*.
Tulis catatannya di `.github/release-notes/vX.Y.Z.md` sebelum membuat tag.
Pre-release tidak ditawarkan ke pengguna.

Tag dengan akhiran (mis. `v1.0.0-beta.1`, dengan `version` yang sama di `package.json`) otomatis ditandai **Pre-release**
sehingga tidak tampil sebagai rilis stabil. Jika tag tidak sama dengan versi di `package.json`, build dihentikan. Menjalankan workflow secara manual (*Run workflow*)
hanya membangun dan menyimpan hasilnya sebagai artifact, tanpa membuat rilis.

## Situs unduhan (GitHub Pages)

Halaman unduhan ada di folder `docs/`: HTML, CSS, dan JS biasa tanpa proses build. Untuk menayangkannya buka
*Settings > Pages* di repositori, pilih **Deploy from a branch**, lalu branch `main` dan folder `/docs`.

Tombol unduh membaca rilis terbaru dari GitHub, jadi halaman tidak perlu diubah saat merilis versi baru. Demo bubble di
halaman itu memakai salinan `src/web/`; jalankan `npm run docs:sync` setelah mengubah `feed.js`, `feed.css`, atau `badges.css`.

## Kustomisasi watermark dan link

Watermark "Product by", nama, dan link (TikTok, Discord, donasi) ada di satu file: `src/shared/links.ts`. Ganti
nilainya dengan milikmu jika kamu membuat versi sendiri. Link yang masih berisi `GANTI` tidak akan dibuka saat diklik.
Foto di watermark ada di `src/renderer/src/assets/avatar.png`.

## Disclaimer

Proyek ini **tidak berafiliasi dengan, tidak didukung, dan tidak disponsori** oleh TikTok (ByteDance), Twitch, Kick, maupun YouTube
(Google). Aplikasi ini memakai library tidak resmi untuk membaca data live, yang dapat bertentangan dengan ketentuan
layanan masing-masing platform dan bisa berhenti bekerja kapan saja. Gunakan dengan risiko sendiri. Nama dan merek
dagang TikTok, YouTube, Twitch, dan Kick adalah milik pemiliknya masing-masing.

## Lisensi

[MIT](LICENSE) © 2026 AS GAME
