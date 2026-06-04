import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

// Detect if real Supabase keys are configured
export const isSupabaseConfigured = 
  supabaseUrl && 
  supabaseAnonKey && 
  supabaseUrl !== 'https://your-supabase-id.supabase.co' && 
  supabaseAnonKey !== 'your-anon-key' &&
  !supabaseAnonKey.includes('your-anon-key');

let supabaseInstance: ReturnType<typeof createClient> | null = null;

if (isSupabaseConfigured) {
  try {
    supabaseInstance = createClient(supabaseUrl, supabaseAnonKey);
    console.log("Supabase Client initialized successfully.");
  } catch (err) {
    console.error("Failed to initialize Supabase client:", err);
  }
} else {
  console.warn("Supabase is not configured or using placeholders. Operating in Local Storage Fallback Mode.");
}

export const supabase = supabaseInstance;
export default supabase;
