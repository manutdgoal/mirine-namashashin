import { z } from "zod";

const envSchema = z.object({
  VITE_SUPABASE_URL: z.string().url().optional().or(z.literal("")),
  VITE_SUPABASE_ANON_KEY: z.string().min(1).optional().or(z.literal(""))
});

const parsed = envSchema.safeParse(import.meta.env);
if (!parsed.success) {
  throw new Error("Invalid V2 environment configuration");
}

export const env = {
  supabaseUrl: parsed.data.VITE_SUPABASE_URL || undefined,
  supabaseAnonKey: parsed.data.VITE_SUPABASE_ANON_KEY || undefined
};

export const isBackendConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey);