# Media Downloader

Download MP4/MP3 dari link publik YouTube, TikTok, Instagram, dan Facebook.
Tanpa API key atau API pihak ketiga: server sendiri menjalankan yt-dlp + ffmpeg.

## Yang harus dipasang
1. Node.js 22 atau lebih baru
2. Python, lalu: `pip install -U "yt-dlp[default]"`
3. ffmpeg
   - Windows: `winget install Gyan.FFmpeg`
   - macOS: `brew install ffmpeg`
   - Ubuntu: `sudo apt install ffmpeg`

Buka terminal baru, lalu cek: `yt-dlp --version` dan `ffmpeg -version`.

## Menjalankan
    npm install
    npm run dev

Buka http://localhost:3000

## Jika gagal
- Update yt-dlp (platform sering berubah): `pip install -U "yt-dlp[default]"`
- yt-dlp tidak ditemukan: isi variabel `YTDLP_PATH` dengan lokasi lengkapnya.

## Hosting
Gunakan VPS atau komputer sendiri. Hosting serverless (misalnya Vercel) umumnya tidak cocok.
IP server/datacenter sering diblokir atau diminta login oleh platform.
Jika dibuka untuk umum, tambahkan rate limit dan autentikasi.

## Batasan
Maksimal 60 menit dan 500 MB per file, 2 download bersamaan.
Konten privat, playlist, siaran langsung, dan direct URL tidak didukung.
Unduh hanya konten milik sendiri atau yang diizinkan; ketentuan platform bisa melarang pengunduhan.
