import { browserIsAuthorised } from "@/lib/auth";
import { Locked } from "../locked";
import { Review } from "./review";

export const dynamic = "force-dynamic";

export default async function ReviewPage() {
  if (!(await browserIsAuthorised())) return <Locked />;
  return <Review />;
}
