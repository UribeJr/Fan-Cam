export const SUPABASE_STORAGE_BUCKET = "fan-cam-submissions";

export function getSupabasePublicConfig() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
  };
}

export function isSupabaseBrowserConfigured() {
  const { url, anonKey } = getSupabasePublicConfig();

  return Boolean(url && anonKey);
}

export function getSupabaseServerConfig() {
  return {
    ...getSupabasePublicConfig(),
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""
  };
}

export function isSupabaseServerConfigured() {
  const { url, anonKey, serviceRoleKey } = getSupabaseServerConfig();

  return Boolean(url && anonKey && serviceRoleKey);
}
