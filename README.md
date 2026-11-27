# KlipStudio AI - YouTube Viral Video Clipper

> Dashboard AI & Telegram Bot untuk memotong video YouTube secara otomatis menjadi klip **Shorts / TikTok / Reels** (9:16 Vertical & 16:9 Landscape) dengan transkripsi **Deepgram Nova-2**, kurva retensi viral **Claude 3.5 Sonnet (AWS Bedrock)**, dan subtitle kinetik yang dibakar langsung ke dalam video (*hardsub*) menggunakan **FFmpeg Pro**.

---

## 🌟 Fitur Utama

- 🔗 **YouTube Stream Ingestion**: Masukkan link YouTube, video & audio 48kHz langsung diekstrak (hingga resolusi 1080p).
- 🎙️ **Transkripsi Stempel Waktu per Kata (Deepgram Nova-2)**: Mendapatkan milidetik presisi setiap kata untuk sinkronisasi subtitle.
- 🧠 **Mesin Viralitas Claude 3.5 Sonnet (AWS Bedrock)**: Menemukan hook pembuka 3 detik, menghitung skor viralitas (1–100), memberikan analisis retensi psikologis, dan menyiapkan paket tagar media sosial.
- 📐 **Pemilihan Aspek Rasio**:
  - **9:16 Vertical (Shorts/TikTok/Reels)**: Mode *Smart Blur Stack* (latar belakang video diburamkan) atau *Center Action Crop*.
  - **16:9 Landscape (YouTube Desktop)**: Format lanskap standar.
- 🎨 **Kinetic Karaoke Subtitles**:
  - Subtitle ditempel langsung (*burned*) ke file MP4.
  - Kata yang sedang diucapkan berganti warna secara dinamis per kata (*karaoke highlight*).
  - Pilihan preset: *Hormozi Gold*, *Cyber Lime*, *Electric Cyan*, dan *Minimal Frost*.
- 🤖 **Integrasi Telegram Bot**: Kirim link YouTube langsung di chat Telegram, atur format melalui tombol interaktif, dan terima video klip MP4 siap upload langsung di Telegram!
- 🖥️ **Master Studio Dashboard**: Antarmuka berbasis web responsif dengan timecode SMPTE, video player custom, dan tombol unduh instan.

---

## 🚀 Menjalankan dengan Docker (Disarankan)

Semua dependensi sistem (`FFmpeg` dengan dukungan `libass` & `freetype`, `yt-dlp`, `Python 3`, dan `Node.js`) sudah dipaketkan ke dalam image Docker.

### 1. Siapkan File `.env`
Salin template konfigurasi:
```bash
cp .env.example .env
```
Buka file `.env` dan masukkan API key Anda (Deepgram, AWS Bedrock, atau Telegram Bot Token). *Jika dibiarkan kosong, KlipStudio akan berjalan dalam mode demo cerdas.*

### 2. Jalankan dengan Docker Compose
```bash
docker compose up -d --build
```

Aplikasi web akan langsung aktif di:
👉 **http://localhost:5001**

Jika `TELEGRAM_BOT_TOKEN` diisi di file `.env`, bot Telegram akan otomatis aktif dan mulai mendengarkan pesan.

### 3. Menghentikan Container
```bash
docker compose down
```

---

## 💻 Menjalankan Secara Lokal (Tanpa Docker)

### Prasyarat:
- Node.js 20+
- FFmpeg (dengan filter `ass` / `subtitles`)
- yt-dlp

### Langkah Menjalankan:
```bash
# 1. Install dependencies
npm install

# 2. Build frontend client
npm run build

# 3. Jalankan server backend & Telegram bot
npm start
```
Buka **http://localhost:5001** di browser Anda.

---

## 🤖 Panduan Telegram Bot

1. Buka [@BotFather](https://t.me/BotFather) di Telegram untuk membuat bot baru dan dapatkan **Bot Token**.
2. Masukkan token tersebut ke dalam `.env` atau melalui modal **API Config** di dashboard web:
   ```env
   TELEGRAM_BOT_TOKEN=1234567890:ABCdefGhIJKlmNoPQRsTUVwxyZ
   ```
3. Buka bot Anda di Telegram dan ketik `/start`.
4. **Cara Penggunaan di Telegram**:
   - Kirim link YouTube (misal: `https://youtu.be/...`).
   - Pilih rasio tombol: `📱 9:16 Vertical` atau `🖥️ 16:9 Landscape`.
   - Pilih gaya subtitle: `🟡 Hormozi`, `🟢 Lime`, `🔵 Cyan`, atau `⚪ Minimal`.
   - Tekan **🚀 Mulai Proses & Buat Klip Video**.
   - Bot akan memproses video dan langsung mengirimkan file video MP4 berkualitas tinggi ke chat Anda lengkap dengan judul viral, kalimat hook, skor, dan tagar!

---

## 📋 Variabel Lingkungan (`.env`)

| Variabel | Keterangan | Wajib? |
| :--- | :--- | :---: |
| `PORT` | Port server (default: `5001`) | Tidak |
| `DEEPGRAM_API_KEY` | Token API Deepgram Nova-2 | Opsional (fallback ke demo) |
| `AWS_REGION` | Region AWS Bedrock (misal: `us-east-1`) | Opsional |
| `AWS_ACCESS_KEY_ID` | Kunci akses AWS IAM | Opsional (fallback ke heuristic) |
| `AWS_SECRET_ACCESS_KEY` | Kunci rahasia AWS IAM | Opsional |
| `BEDROCK_MODEL_ID` | Model Claude Sonnet (default: `anthropic.claude-3-5-sonnet-20241022-v2:0`) | Opsional |
| `ANTHROPIC_API_KEY` | Direct Anthropic Key (Alternatif untuk AWS Bedrock) | Opsional |
| `TELEGRAM_BOT_TOKEN` | Token Bot dari Telegram @BotFather | Opsional (untuk bot Telegram) |
| `TELEGRAM_ALLOWED_USERS`| ID Telegram / username yang diizinkan (kosong = publik) | Opsional |
| `DEFAULT_ASPECT_RATIO` | Default rasio (`9:16` atau `16:9`) | Tidak |
| `DEFAULT_CROP_MODE` | Default mode 9:16 (`blur` atau `center`) | Tidak |
| `DEFAULT_SUBTITLE_STYLE`| Default subtitle (`hormozi`, `lime`, `cyan`, `minimal`) | Tidak |
