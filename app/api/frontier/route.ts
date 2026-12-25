import { api } from "@/lib/http";
import { getFrontier } from "@/lib/store";
export const GET = api(() => getFrontier());
