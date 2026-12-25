import { requestIsAuthorised, unauthorised } from "./auth";
import { InputError } from "./store";

// Wraps an API handler: checks access first, turns bad input into a clear 400.
export function api(handler: (req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    if (!(await requestIsAuthorised(req))) return unauthorised();
    try {
      return Response.json(await handler(req));
    } catch (e) {
      if (e instanceof InputError) return Response.json({ error: e.message }, { status: 400 });
      console.error(e);
      return Response.json({ error: "Something went wrong on the server" }, { status: 500 });
    }
  };
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try { return (await req.json()) ?? {}; } catch { throw new InputError("request body must be JSON"); }
}
