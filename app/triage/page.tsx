import { browserIsAuthorised } from "@/lib/auth";
import { Locked } from "../locked";
import { Triage } from "./triage";

export const dynamic = "force-dynamic";

export default async function TriagePage() {
  if (!(await browserIsAuthorised())) return <Locked />;
  return <Triage />;
}
