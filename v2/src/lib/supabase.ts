import { createClient } from "@supabase/supabase-js";
import { env, isBackendConfigured } from "./env";

export const supabase = isBackendConfigured
  ? createClient(env.supabaseUrl!, env.supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;