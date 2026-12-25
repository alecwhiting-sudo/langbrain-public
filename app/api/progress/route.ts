import { api, body } from "@/lib/http";
import { InputError, progressAt } from "@/lib/store";
// POST { at: [iso dates] }: how things stood at each moment, and what changed since.
export const POST = api(async (req) => {
  const b = await body(req);
  if (!Array.isArray(b.at)) throw new InputError("at must be a list of dates");
  return progressAt(b.at.map((d) => new Date(String(d))));
});
