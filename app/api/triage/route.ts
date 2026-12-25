import { api, body } from "@/lib/http";
import { triageAnswer, triageNext, triageUndo } from "@/lib/store";
export const GET = api(() => triageNext());
export const POST = api(async (req) => {
  const b = await body(req);
  return triageAnswer(String(b.item_id ?? ""), String(b.answer ?? ""));
});
export const DELETE = api(() => triageUndo());
