import { createMcpHandler } from "agents/mcp/server";
import { extractToken, isAuthorized } from "./auth";
import { createServer } from "./tools";

interface Env {
  MCP_SECRET?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Accept either /mcp/<TOKEN> or `Authorization: Bearer <TOKEN>` on /mcp.
    const token = extractToken(url.pathname, request.headers.get("Authorization"));
    if (token === null) {
      return new Response("Not found", { status: 404 });
    }
    if (!isAuthorized(env.MCP_SECRET, token)) {
      return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
    }

    url.pathname = "/mcp";
    const inner = new Request(url, request);
    return createMcpHandler(() => createServer())(inner, env, ctx);
  },
} satisfies ExportedHandler<Env>;
