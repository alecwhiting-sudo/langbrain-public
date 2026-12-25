import { browserIsAuthorised } from "@/lib/auth";
import { Locked } from "../locked";
import { Progress } from "./progress";

export const dynamic = "force-dynamic";

export default async function ProgressPage() {
  if (!(await browserIsAuthorised())) return <Locked />;
  return <Progress />;
}
