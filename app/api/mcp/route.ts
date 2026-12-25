// MCP endpoint (Streamable HTTP, stateless). Connector URL: https://<your-site>/api/mcp?key=<token>
import { requestIsAuthorised, unauthorised, clientName } from "@/lib/auth";
import { handleRpc } from "@/lib/mcp";

export async function POST(req: Request) {
  if (!(await requestIsAuthorised(req))) return unauthorised();
  let payload: unknown;
  try { payload = await req.json(); } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const client = clientName(req, new URL(req.url).searchParams.get("client") || "ai-assistant");
  const batch = Array.isArray(payload) ? payload : [payload];
  const replies = (await Promise.all(batch.map((m) => handleRpc(m, client)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(payload) ? replies : replies[0]);
}

const notAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
