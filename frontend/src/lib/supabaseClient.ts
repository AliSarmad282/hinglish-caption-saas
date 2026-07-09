/**
 * @deprecated Use `@/lib/supabase/client` (Client Components) or
 * `@/lib/supabase/server` (Server Components/Actions) instead.
 * Those use @supabase/ssr so the session is shared via cookies with
 * middleware.ts and stays in sync across the app. This plain client
 * is kept only so any old imports don't break the build.
 */
export { createClient as createLegacyBrowserSupabaseClient } from "@/lib/supabase/client";
