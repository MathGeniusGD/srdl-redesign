const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      if (url.pathname === "/api/health" && request.method === "GET") {
        return json({ ok: true, databaseBound: Boolean(env.DB) });
      }

      if (url.pathname === "/api/db-check" && request.method === "GET") {
        if (!env.DB) return json({ ok: false, error: "D1 binding DB is not configured yet." }, 503);
        try {
          const result = await env.DB.prepare("SELECT 1 AS ok").first();
          return json({ ok: result?.ok === 1 });
        } catch {
          return json({ ok: false, error: "D1 is bound, but the database check failed." }, 500);
        }
      }

      return json({ ok: false, error: "API route not found." }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
