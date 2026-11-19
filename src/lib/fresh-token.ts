import { supabase } from "@/integrations/supabase/client";

// Sign-in tokens expire about hourly; preview links made earlier (scans, cached libraries) carry old ones.
// Swap in the current token whenever an app preview link is shown.
let current = "";
if (typeof window !== "undefined") {
  void supabase.auth.getSession().then(({ data }) => { current = data.session?.access_token ?? current; });
  supabase.auth.onAuthStateChange((_e, session) => { current = session?.access_token ?? ""; });
}

export function freshUrl(url: string | undefined): string | undefined {
  if (!url || !current || !url.startsWith("/api/onedrive/")) return url;
  return url.replace(/([?&]t=)[^&]*/, `$1${encodeURIComponent(current)}`);
}
