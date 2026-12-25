// One-time link per device: /login?key=<token>. Sets a 90-day cookie, then goes home.
import { cookies } from "next/headers";
import { COOKIE, COOKIE_MAX_AGE, sessionValue, tokenIsConfigured, tokenIsValid } from "@/lib/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!tokenIsConfigured()) {
    return new Response(
      "The server has no LANGBRAIN_TOKEN. Add it to the Production environment in Vercel, then redeploy.",
      { status: 401 });
  }
  const key = url.searchParams.get("key");
  if (!key) {
    return new Response("The link has nothing after key= . Paste your token straight after the equals sign.", { status: 401 });
  }
  if (!tokenIsValid(key)) {
    return new Response("The token in the link does not match the one saved in Vercel.", { status: 401 });
  }
  (await cookies()).set(COOKIE, sessionValue(), {
    httpOnly: true, secure: url.protocol === "https:", sameSite: "lax", maxAge: COOKIE_MAX_AGE, path: "/",
  });
  return new Response(null, { status: 303, headers: { Location: "/" } });
}
