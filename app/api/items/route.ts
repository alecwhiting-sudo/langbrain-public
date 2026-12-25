import { api, body } from "@/lib/http";
import { clientName } from "@/lib/auth";
import { addItems, searchItems, InputError, type NewItem } from "@/lib/store";

export const GET = api(async (req) => {
  const p = new URL(req.url).searchParams;
  return { items: await searchItems(p.get("q") ?? "", Number(p.get("limit")) || 20) };
});

export const POST = api(async (req) => {
  const b = await body(req);
  if (!Array.isArray(b.items)) throw new InputError("send { items: [{ kana, english, kanji? }] }");
  return addItems(b.items as NewItem[], clientName(req, "api"), b.front_of_triage === true);
});
