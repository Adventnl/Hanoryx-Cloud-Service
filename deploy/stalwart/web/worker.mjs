const adminHost = "admin.mail.hanoryx.com";
const webmailHost = "mail.hanoryx.com";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const admin = url.hostname === adminHost;
    if (!admin && url.hostname !== webmailHost) {
      return new Response("Not found", { status: 404 });
    }
    if (url.protocol !== "https:") {
      url.protocol = "https:";
      return Response.redirect(url, 308);
    }
    if (admin && url.pathname === "/") {
      return Response.redirect(new URL("/admin/", url), 302);
    }

    const clientIp = request.headers.get("CF-Connecting-IP");
    const passwordAttempt = admin
      ? (request.method === "POST" && url.pathname === "/api/auth") ||
        /^Basic /i.test(request.headers.get("Authorization") || "")
      : request.method === "POST" && url.searchParams.get("_task") === "login";
    if (passwordAttempt && clientIp && (await env.MAIL_REQUESTS.limit({
      key: url.hostname + ":" + clientIp,
    })).success === false) {
      return new Response("Too many requests", { status: 429 });
    }

    const headers = new Headers(request.headers);
    for (const name of [...headers.keys()]) {
      if (name.startsWith("x-forwarded-")) headers.delete(name);
    }
    headers.delete("forwarded");
    headers.delete("host");
    headers.delete("x-real-ip");
    headers.set("x-forwarded-proto", "https");
    if (clientIp) headers.set("x-forwarded-for", clientIp);

    url.protocol = "http:";
    const origin = admin ? env.STALWART : env.ROUNDCUBE;
    try {
      const result = await origin.fetch(new Request(url, {
        method: request.method,
        headers,
        body: request.body,
        redirect: "manual",
      }));
      // Preserve live streams and upgrades straight from the origin.
      if (result.status === 101) return result;
      const response = new Response(result.body, result);
      response.headers.set("Strict-Transport-Security", "max-age=31536000");
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch {
      return new Response("Mail service is temporarily unavailable", {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      });
    }
  },
};
