import { api } from "@/lib/http";
import { dueItems } from "@/lib/store";
export const GET = api(async (req) => {
  const p = new URL(req.url).searchParams;
  return { items: await dueItems(p.get("skill") ?? "listen", Number(p.get("limit")) || 20) };
});
