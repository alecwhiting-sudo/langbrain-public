// Single-user access. One secret (LANGBRAIN_TOKEN) opens everything.
// - Browsers: visit /login?key=<token> once per device; a 90-day cookie follows.
// - AI assistants and scripts: send "Authorization: Bearer <token>" or add ?key=<token>.
// Passkeys and OAuth replace this in a later step; every route already goes through here.
import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "crypto";

export const COOKIE = "lb_session";
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 90;

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// Trimmed, so a stray space or line break pasted into the setting does not lock you out.
function secret(): string | null {
  return process.env.LANGBRAIN_TOKEN?.trim() || null;
}

export const tokenIsConfigured = () => !!secret();

// With no token configured: open on your own machine, closed anywhere deployed.
function openBecauseLocal(): boolean {
  return !secret() && process.env.NODE_ENV !== "production";
}

export function tokenIsValid(candidate: string | null | undefined): boolean {
  const s = secret();
  return !!s && !!candidate && same(hash(candidate.trim()), hash(s));
}

export function sessionValue(): string {
  return hash("session:" + secret());
}

export async function browserIsAuthorised(): Promise<boolean> {
  if (openBecauseLocal()) return true;
  if (!secret()) return false;
  const c = (await cookies()).get(COOKIE)?.value;
  return !!c && same(c, sessionValue());
}

export async function requestIsAuthorised(req: Request): Promise<boolean> {
  if (openBecauseLocal()) return true;
  if (!secret()) return false;
  const header = req.headers.get("authorization");
  if (header?.startsWith("Bearer ") && tokenIsValid(header.slice(7))) return true;
  if (tokenIsValid(new URL(req.url).searchParams.get("key"))) return true;
  return browserIsAuthorised();
}

export function clientName(req: Request, fallback: string): string {
  return (req.headers.get("x-langbrain-client") || fallback).slice(0, 60);
}

export const unauthorised = () =>
  Response.json({ error: "Not authorised" }, { status: 401 });
