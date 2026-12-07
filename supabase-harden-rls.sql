-- =========================================================================
-- IB-SLR: Hardening RLS untuk tabel app_state & Pembersihan Ruang Disk
-- PENTING: Pastikan SUPABASE_SERVICE_ROLE_KEY sudah ditambahkan di
-- Vercel Environment Variables (Settings -> Environment Variables)
-- SEBELUM menjalankan script ini di Supabase SQL Editor!
-- =========================================================================

-- 1. Hapus policy publik lama yang terlalu terbuka
drop policy if exists "Allow public read-write for app_state" on app_state;
drop policy if exists "Service role only for app_state" on app_state;

-- 2. Pastikan RLS aktif
alter table app_state enable row level security;

-- 3. Batasi akses baca/tulis hanya untuk service_role (server-side Next.js)
create policy "Service role only for app_state" on app_state
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- 4. Bersihkan dead tuples bekas main_db (opsional, mengunci tabel sebentar)
-- Jalankan perintah di bawah ini secara terpisah jika perlu:
-- VACUUM FULL app_state;
