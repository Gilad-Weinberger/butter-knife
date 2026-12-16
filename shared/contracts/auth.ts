import { z } from "zod";

/** Email + password auth (sign-up without email confirmation, enabled in Supabase). */
const Email = z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(254));
// 72 bytes is bcrypt's limit; Supabase rejects longer passwords.
const Password = z.string().min(8).max(72);

export const PasswordLoginBody = z.object({
  email: Email,
  password: z.string().min(1).max(72),
  next: z.string().max(500).optional(),
}).strict();
export type PasswordLogin = z.infer<typeof PasswordLoginBody>;

export const SignupBody = z.object({
  email: Email,
  password: Password,
  displayName: z.string().trim().min(1).max(120),
  next: z.string().max(500).optional(),
}).strict();
export type Signup = z.infer<typeof SignupBody>;

export const AuthResult = z.object({ redirectTo: z.string() });
export type AuthResultData = z.infer<typeof AuthResult>;
