const forwardedHeaders = [
  "accept",
  "authorization",
  "content-type",
  "cookie",
  "idempotency-key",
  "if-modified-since",
  "if-none-match",
  "if-range",
  "range",
  "x-hanoryx-request",
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== "https:") {
      url.protocol = "https:";
      return Response.redirect(url, 308);
    }

    const origin = new URL("http://127.0.0.1:7480");
    origin.pathname = url.pathname;
    origin.search = url.search;
    const headers = new Headers();
    for (const name of forwardedHeaders) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }

    try {
      const result = await env.CONSOLE_ORIGIN.fetch(new Request(origin, {
        method: request.method,
        headers,
        body: request.body,
        redirect: "manual",
      }));
      const response = new Response(result.body, result);
      response.headers.set("Strict-Transport-Security", "max-age=31536000");
      return response;
    } catch {
      return Response.json({
        error: { message: "Hanoryx is unavailable. Try again shortly." },
      }, {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      });
    }
  },
};
