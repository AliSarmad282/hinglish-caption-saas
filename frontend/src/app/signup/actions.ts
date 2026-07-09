"use server";

import { createClient } from "@/lib/supabase/server";

export interface SignupActionState {
  error: string | null;
  success: boolean;
}

export async function signup(
  _prevState: SignupActionState,
  formData: FormData
): Promise<SignupActionState> {
  const name = String(formData.get("name") ?? "");
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email and password are required.", success: false };
  }

  if (password.length < 6) {
    return {
      error: "Password must be at least 6 characters.",
      success: false,
    };
  }

  const supabase = createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { name },
      emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/auth/callback`,
    },
  });

  if (error) {
    return { error: error.message, success: false };
  }

  // Supabase sends a confirmation email by default. The user record
  // (and public.users profile row, via the DB trigger) already exists,
  // but the session only becomes active once they confirm.
  return { error: null, success: true };
}
