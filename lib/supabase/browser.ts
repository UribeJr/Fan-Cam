"use client";

import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig, isSupabaseBrowserConfigured } from "./config";

let browserClient: ReturnType<typeof createClient> | null = null;

export function getSupabaseBrowserClient() {
  if (!isSupabaseBrowserConfigured()) {
    return null;
  }

  if (!browserClient) {
    const { url, anonKey } = getSupabasePublicConfig();
    browserClient = createClient(url, anonKey);
  }

  return browserClient;
}
