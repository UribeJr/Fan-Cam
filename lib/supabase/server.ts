import { createClient } from "@supabase/supabase-js";
import { FanCamError } from "@/lib/store";
import { getSupabaseServerConfig, isSupabaseServerConfigured } from "./config";

export function createSupabaseAdminClient() {
  const { url, serviceRoleKey } = getSupabaseServerConfig();

  if (!isSupabaseServerConfigured()) {
    throw new FanCamError("Supabase is not configured on this server.", 500);
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

export async function requireSupabaseUser(accessToken?: string) {
  if (!accessToken) {
    throw new FanCamError("Sign in before using production rooms.", 401);
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.auth.getUser(accessToken);

  if (error || !data.user) {
    throw new FanCamError("Your session expired. Please sign in again.", 401);
  }

  return data.user;
}

export function getBearerToken(request: Request) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.toLowerCase().startsWith("bearer ")) {
    return undefined;
  }

  return authorization.slice("bearer ".length).trim();
}
