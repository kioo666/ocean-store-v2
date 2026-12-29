/* ============================================================
   Ocean Store — konfigurasi Supabase (dipakai oleh /buyer dan /admin)
   Project: kioo666's Project (ap-southeast-2 / Sydney)
   Kunci "publishable" ini AMAN ditaruh di kode sisi klien (bukan rahasia) —
   begitu cara Supabase bekerja. Yang menjaga keamanan data adalah
   Row Level Security + fungsi SECURITY DEFINER di schema.sql.
   JANGAN PERNAH taruh "secret key" (sb_secret_...) di sini.
   ============================================================ */
window.OCEAN_CONFIG = {
  SUPABASE_URL: "https://wfbmzzsslrsfetluofxu.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_JrZ1ncUJnTZUyDbTxfJxyA_baH5zJYM",
};
