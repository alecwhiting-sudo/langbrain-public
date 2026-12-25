import { api, body } from "@/lib/http";
import { InputError, logReview, reviewNext, undoLast, type ReviewDirection, type ReviewFocus } from "@/lib/store";
export const GET = api((req) => {
  const p = new URL(req.url).searchParams;
  return reviewNext(Number(p.get("size")) || 20, (p.get("direction") || undefined) as ReviewDirection | undefined,
    (p.get("focus") || undefined) as ReviewFocus | undefined);
});
export const POST = api(async (req) => {
  const b = await body(req);
  const skill = String(b.skill ?? "listen");
  if (skill !== "listen" && skill !== "speak") throw new InputError("skill must be listen or speak");
  return logReview({ itemId: String(b.item_id ?? ""), skill, rating: String(b.rating ?? ""), client: "review" });
});
export const DELETE = api(() => undoLast("review"));
