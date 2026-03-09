// ============================================================
//  SwiftPOS — Supabase Configuration
//  ⚠️  Replace SUPABASE_URL and SUPABASE_ANON_KEY with your
//      project values from:
//      Supabase Dashboard → Settings → API
// ============================================================

const SUPABASE_URL      = 'https://zdcakhigwaqwyfsklavl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_JpOVkq_1fSrsvtoC7szwPw_I0yqSOSD';

// Supabase JS client (loaded via CDN in HTML files)
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);