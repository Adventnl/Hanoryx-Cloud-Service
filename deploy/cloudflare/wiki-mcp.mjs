export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/mcp" || url.search) {
      return new Response(null, { status: 404 });
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    if (url.protocol !== "https:" || request.headers.has("origin")) {
      return new Response(null, { status: 403 });
    }

    const headers = new Headers();
    for (const name of ["authorization", "accept", "content-type", "mcp-protocol-version"]) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    try {
      return await env.WIKI_RELAY.fetch(new Request("http://127.0.0.1/mcp", {
        method: "POST",
        headers,
        body: request.body,
        redirect: "manual",
      }));
    } catch {
      return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
  },
};
