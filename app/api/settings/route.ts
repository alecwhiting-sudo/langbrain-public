import { api, body } from "@/lib/http";
import { getSettings, updateSettings } from "@/lib/store";
export const GET = api(() => getSettings());
export const PATCH = api(async (req) => updateSettings(await body(req)));
