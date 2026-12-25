import { api, body } from "@/lib/http";
import { clientName } from "@/lib/auth";
import { logExposure, logReview } from "@/lib/store";

export const POST = api(async (req) => {
  const b = await body(req);
  const base = { itemId: String(b.item_id ?? ""), skill: String(b.skill ?? "listen"), client: clientName(req, "api") };
  return b.kind === "exposure" ? logExposure(base) : logReview({ ...base, rating: String(b.rating ?? "") });
});
