# Sistem Presensi Anak Magang

Aplikasi web internal untuk pencatatan, verifikasi, dan rekapitulasi kehadiran harian peserta magang berbasis **pengenalan wajah (*face recognition*)** dan **validasi lokasi GPS (*geofencing*)**. Sistem dirancang agar peserta dapat melakukan presensi langsung melalui kamera browser (ponsel maupun desktop) sementara admin memiliki kontrol penuh atas aturan jam kerja, audit bukti kehadiran, persetujuan izin, hingga ekspor laporan **PDF** dan **Excel**.

---

## Profil Proyek

### Latar Belakang & Tujuan
Pencatatan kehadiran peserta magang secara manual atau berbasis formulir biasa rentan terhadap ketidaksesuaian jam masuk/pulang, titip absen, serta sulit direkap pada akhir periode magang. Proyek ini dibangun sebagai solusi terpadu tanpa memerlukan mesin absensi fisik khusus:

- **Validasi Biometrik Wajah:** Setiap proses presensi masuk dan pulang dicocokkan langsung dengan data wajah peserta yang sudah didaftarkan sebelumnya, disertai pemeriksaan kualitas gambar (deteksi satu wajah, bukan buram, dan jarak memadai).
- **Deteksi Lokasi Kantor (GPS):** Sistem mencatat koordinat lokasi peserta saat presensi, menghitung jaraknya terhadap titik koordinat kantor, dan otomatis menandai apabila presensi dilakukan di luar radius yang ditetapkan admin.
- **Aturan Jam Kerja Terpusat (WIB):** Penentuan status **Hadir**, **Terlambat**, atau **Tidak Hadir** berjalan otomatis mengikuti jam buka presensi, jam masuk, toleransi keterlambatan, dan batas akhir *check-out* yang dikonfigurasi admin pada zona waktu `Asia/Jakarta`.
- **Jejak Audit & Pelaporan:** Setiap koreksi kehadiran oleh admin tersimpan dalam log perubahan (`AttendanceCorrectionLog`), dan seluruh data kehadiran dapat diekspor ke format **`.pdf`** maupun **`.xlsx`**.

### Peran Pengguna
| Peran | Akses & Tanggung Jawab Utama |
| :--- | :--- |
| **Peserta Magang** | Registrasi akun, pendaftaran wajah awal, presensi masuk & pulang harian, pengajuan izin/sakit, memantau riwayat kehadiran, serta mengunduh laporan presensi pribadi. |
| **Admin / Pembimbing** | Memantau ringkasan kehadiran harian, mengelola profil & status peserta, meninjau pengajuan izin/sakit, memeriksa foto bukti & koordinat GPS, mengoreksi data presensi, mengatur jam kerja/radius lokasi, dan mengunduh rekap laporan. |

---

## Teknologi yang Digunakan (*Tech Stack*)

| Komponen | Teknologi & Pustaka Utama |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, React Router DOM, Tailwind CSS v4, Web Camera API (`getUserMedia`), Geolocation API, PWA Manifest |
| **Backend API** | Node.js, Express, TypeScript, Prisma ORM, PostgreSQL, Zod, ExcelJS, PDFKit, Nodemailer |
| **Face Service** | Python, FastAPI, Uvicorn, ONNX Runtime, OpenCV (`opencv-python-headless`), NumPy |
| **Keamanan & Privasi** | Cookie sesi ter-hash, proteksi CSRF (*same-origin check* pada mutasi), Helmet, CORS terbatas, *rate limiting*, enkripsi *embedding* wajah di database, serta penyimpanan foto bukti di luar *webroot* publik |

---

## Arsitektur & Struktur Folder

Sistem dijalankan sebagai tiga layanan yang saling terhubung:

```text
presensi-anak-magang/
├── frontend/       # Aplikasi web React + TypeScript + Vite (port 5173, proxy /api -> :4000)
├── backend/        # REST API Express + TypeScript + Prisma + PostgreSQL (port 4000)
├── face-service/   # Layanan Python FastAPI + ONNXRuntime untuk deteksi & pengenalan wajah (port 8001)
└── .gitignore
```

**Alur komunikasi saat development:**
`Browser (localhost:5173)` → `Vite Proxy (/api)` → `Backend Express (127.0.0.1:4000)` → `Face Service (127.0.0.1:8001)` & `PostgreSQL`.

---

## Ringkasan Fitur

### Portal Peserta (`/masuk`, `/peserta/*`)
- **Autentikasi & Pemulihan Akun:** Registrasi peserta, login dengan opsi *Ingat saya*, serta pemulihan kata sandi melalui verifikasi wajah langsung atau kode OTP via email (`SMTP`).
- **Pendaftaran Wajah:** Pengambilan foto wajah menggunakan pratinjau kamera dengan panduan posisi wajah sebelum presensi diaktifkan.
- **Presensi Masuk & Pulang:** Pengambilan frame kamera dan koordinat GPS otomatis, penentuan status tepat waktu/terlambat, penandaan lokasi dalam area/di luar jangkauan, serta notifikasi toast umpan balik di kanan atas.
- **Riwayat & Ekspor Laporan:** Daftar kehadiran harian beserta status koreksi/lokasi dan unduhan rekap pribadi berformat **PDF** atau **Excel (`.xlsx`)**.
- **Pengajuan Izin / Sakit:** Mengirim permohonan izin/sakit beserta rentang tanggal dan memantau catatan peninjauan admin.

### Portal Admin (`/admin/masuk`, `/admin/*`)
- **Dashboard Harian:** Statistik kehadiran hari ini, jumlah pengajuan izin menunggu peninjauan, dan penanda baris merah untuk presensi di luar lokasi kantor.
- **Manajemen Peserta:** Pencarian, filter divisi/status wajah, edit profil peserta, aktivasi/nonaktif akun, pembuatan tautan reset kata sandi, dan penghapusan peserta.
- **Data & Audit Presensi:** Filter presensi per tanggal/peserta/status, inspeksi foto bukti privat & koordinat GPS, serta koreksi jam/status dengan alasan wajib yang tercatat di log audit.
- **Persetujuan Izin:** Menyetujui atau menolak pengajuan izin/sakit peserta dengan catatan admin.
- **Laporan & Ekspor:** Rekap harian, mingguan, bulanan, dan per peserta lengkap dengan unduhan **Excel (`.xlsx`)** dan **PDF (`.pdf`)**.
- **Pengaturan Aturan Kantor:** Konfigurasi jam buka presensi, jam masuk, toleransi keterlambatan, jam pulang, batas akhir *check-out*, penyimpanan foto bukti, serta titik koordinat & radius GPS kantor (`25`–`5000` meter).

---

## Prasyarat

- **Node.js** (direkomendasikan v20/v22 LTS) & `npm`
- **Python** (3.10 – 3.12) & `venv`
- **PostgreSQL** (lokal atau layanan terkelola seperti Neon)

---

## Panduan Instalasi Dari Nol

### 1. Siapkan File Environment (`.env`)
Salin setiap file `.env.example` di tiap layanan menjadi `.env` lalu sesuaikan nilainya:
- `backend/.env.example` → `backend/.env`
- `frontend/.env.example` → `frontend/.env`
- `face-service/.env.example` → `face-service/.env`

Pastikan nilai berikut sinkron dan diisi dengan aman:
- `DATABASE_URL` pada `backend/.env` mengarah ke database PostgreSQL aktif.
- `SESSION_SECRET` (minimal 32 karakter acak) dan `EMBEDDING_ENCRYPTION_KEY` (64 karakter hex = 32 byte).
- `FACE_SERVICE_TOKEN` di `backend/.env` dan `face-service/.env` bernilai **sama persis**.
- Variabel `SMTP_*` di `backend/.env` diisi jika ingin mengirim email OTP reset kata sandi.

### 2. Setup `face-service` (Python)
Pastikan kedua file model ONNX tersedia di `face-service/models/`:
- `face-service/models/det_500m.onnx`
- `face-service/models/w600k_mbf.onnx`

Lalu buat virtual environment dan install paket Python:
```powershell
cd face-service
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 3. Setup `backend` (Node.js + Prisma)
```powershell
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
```

Untuk membuat akun **Admin** pertama kali (jalankan di `backend/`):
```powershell
$env:ADMIN_SEED_EMAIL="admin@kantor.id"
$env:ADMIN_SEED_USERNAME="admin"
$env:ADMIN_SEED_PASSWORD="PasswordAdminMin8Karakter"
npm run db:seed-admin
```

### 4. Setup `frontend`
```powershell
cd frontend
npm install
```

---

## Cara Menjalankan di Lokal (3 Terminal)

Jalankan ketiga perintah berikut di 3 jendela PowerShell terpisah:

**Terminal 1 — Face Service (`127.0.0.1:8001`)**
```powershell
cd face-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

**Terminal 2 — Backend API (`127.0.0.1:4000`)**
```powershell
cd backend
npm run dev
```

**Terminal 3 — Frontend (`localhost:5173`)**
```powershell
cd frontend
npm run dev
```

Setelah ketiganya aktif, buka melalui browser:
- **Portal Peserta:** `http://localhost:5173`
- **Portal Admin:** `http://localhost:5173/admin/masuk`

*(Catatan: `http://127.0.0.1:8001` adalah API internal Face Service dan tidak memiliki halaman web utama — akses aplikasi selalu melalui alamat Frontend `5173`).*

---

## Skrip Pengujian & Pemeriksaan

### Backend (`cd backend`)
- `npm run typecheck` — Pemeriksaan tipe TypeScript
- `npm run build` — Kompilasi TypeScript ke `dist/`
- `npm run lint` — Pemeriksaan ESLint
- `npm run db:verify` — Cek koneksi database PostgreSQL
- `npm run smtp:verify` — Cek konfigurasi email SMTP
- `npm run test:admin-settings` — Uji pengaturan aturan presensi & deteksi GPS
- `npm run test:admin-reports` — Uji laporan admin, ekspor Excel/PDF, dan ekspor laporan peserta
- `npm run test:admin-attendance` — Uji daftar, detail, bukti privat, dan koreksi presensi admin
- `npm run test:admin-dashboard` — Uji ringkasan dashboard admin
- `npm run test:attendance` — Uji alur presensi peserta *(memerlukan `face-service`, database aktif, dan fixture gambar uji)*
- Skrip tambahan lain tersedia di `backend/package.json` (`test:admin-auth`, `test:participant-reg`, `test:admin-participants`, `test:permissions`, `test:password-reset`, `test:security`, `test:qa-network`).

### Frontend (`cd frontend`)
- `npm run typecheck` — Pemeriksaan tipe TypeScript
- `npm run lint` — Pemeriksaan ESLint
- `npm run build` — Build produksi ke `frontend/dist/`

---

## Checklist Serah Terima (*Handover*) & Deploy Produksi

1. **Aset yang Tidak Disimpan di Git (lihat `.gitignore`):**
   - File `.env` pada `backend/`, `frontend/`, dan `face-service/`.
   - Model ONNX di `face-service/models/` (`det_500m.onnx`, `w600k_mbf.onnx`).
   - Bukti foto presensi privat di `backend/storage/evidence/`.
   Pastikan aset tersebut diserahkan langsung secara aman di luar repository publik.
2. **Wajib HTTPS untuk Akses HP / Produksi:**
   Browser HP (Chrome Android / Safari iOS) hanya mengizinkan akses **kamera** dan **GPS** pada `localhost` atau origin **`https://`**. Saat di-deploy ke server/hosting, pastikan domain menggunakan SSL/HTTPS serta atur `APP_ORIGIN`, `NODE_ENV=production`, dan `TRUST_PROXY=1` di `backend/.env`.
3. **Konfigurasi Lokasi Kantor:**
   Masuk sebagai Admin ke menu **Pengaturan**, tentukan koordinat latitude/longitude kantor (bisa lewat tombol *"Gunakan Lokasi Saya Saat Ini"*), tentukan radius, lalu centang aktivasi deteksi lokasi GPS.
