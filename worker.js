const SESSION_COOKIE = "__Host-sdl_session";
const OAUTH_STATE_COOKIE = "sdl_oauth_state";
const SESSION_SECONDS = 60 * 60 * 24 * 7;
const SRDL_LIST_URL = "https://raw.githubusercontent.com/The-MathGenius-Demon-List/SRDL/main/data/_list.json";
const encoder = new TextEncoder();

function makeHeaders(values = {}) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(values)) {
    if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
    else headers.set(name, value);
  }
  return headers;
}
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: makeHeaders({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }),
});
const redirect = (url, headers = {}) => new Response(null, { status: 302, headers: makeHeaders({ location: url, ...headers }) });
const cookieHeader = (name, value, options = {}) => {
  const parts = [`${name}=${value}`, `Path=${options.path || "/"}`, "Secure", "SameSite=Lax"];
  if (options.httpOnly !== false) parts.push("HttpOnly");
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
  return parts.join("; ");
};
function getCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(name + "="));
  return match ? match.slice(name.length + 1) : "";
}
function base64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
async function hmacKey(secret, usages) {
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters.");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usages);
}
async function makeSession(user, secret) {
  const payload = base64url(encoder.encode(JSON.stringify({
    sub: user.id,
    username: user.username,
    avatar: user.avatar || null,
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  })));
  const key = await hmacKey(secret, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return payload + "." + base64url(signature);
}
async function readSession(request, secret) {
  try {
    const [payload, signature, extra] = getCookie(request, SESSION_COOKIE).split(".");
    if (!payload || !signature || extra) return null;
    const key = await hmacKey(secret, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, fromBase64url(signature), encoder.encode(payload));
    if (!valid) return null;
    const session = JSON.parse(new TextDecoder().decode(fromBase64url(payload)));
    if (!session.sub || session.exp < Math.floor(Date.now() / 1000)) return null;
    return session;
  } catch {
    return null;
  }
}
function adminIds(env) {
  return new Set(String(env.ADMIN_DISCORD_IDS || "").split(",").map((id) => id.trim()).filter(Boolean));
}
async function accountFor(env, discordId) {
  return env.DB.prepare(
    "SELECT discord_id, discord_username, discord_avatar, linked_player_name, link_status FROM roulette_accounts WHERE discord_id = ?"
  ).bind(discordId).first();
}
async function requireUser(request, env) {
  const session = await readSession(request, env.SESSION_SECRET);
  return session ? { session, account: await accountFor(env, session.sub) } : null;
}
const cleanExpiredState = cookieHeader(OAUTH_STATE_COOKIE, "", { path: "/api/auth/discord/callback", maxAge: 0 });
const cleanSession = cookieHeader(SESSION_COOKIE, "", { maxAge: 0 });

async function beginDiscordLogin(request, env) {
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.SESSION_SECRET) {
    return json({ error: "Discord sign-in is not configured." }, 503);
  }
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const callback = new URL("/api/auth/discord/callback", new URL(request.url).origin).toString();
  const authorize = new URL("https://discord.com/oauth2/authorize");
  authorize.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", callback);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "identify");
  authorize.searchParams.set("state", state);
  return redirect(authorize.toString(), {
    "set-cookie": cookieHeader(OAUTH_STATE_COOKIE, state, { path: "/api/auth/discord/callback", maxAge: 600 }),
  });
}
async function finishDiscordLogin(request, env) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const savedState = getCookie(request, OAUTH_STATE_COOKIE);
  if (!code || !state || !savedState || state !== savedState) {
    return redirect("/#roulette", { "set-cookie": cleanExpiredState });
  }
  const callback = new URL("/api/auth/discord/callback", url.origin).toString();
  const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: "authorization_code",
      code,
      redirect_uri: callback,
    }),
  });
  if (!tokenResponse.ok) return redirect("/#roulette", { "set-cookie": cleanExpiredState });
  const token = await tokenResponse.json();
  const userResponse = await fetch("https://discord.com/api/users/@me", {
    headers: { authorization: `Bearer ${token.access_token}` },
  });
  if (!userResponse.ok) return redirect("/#roulette", { "set-cookie": cleanExpiredState });
  const discordUser = await userResponse.json();
  const username = String(discordUser.global_name || discordUser.username || "Discord player").slice(0, 80);
  const avatar = discordUser.avatar
    ? `https://cdn.discordapp.com/avatars/${encodeURIComponent(discordUser.id)}/${encodeURIComponent(discordUser.avatar)}.png`
    : null;
  await env.DB.prepare(
    "INSERT INTO roulette_accounts (discord_id, discord_username, discord_avatar) VALUES (?, ?, ?) ON CONFLICT(discord_id) DO UPDATE SET discord_username = excluded.discord_username, discord_avatar = excluded.discord_avatar, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"
  ).bind(String(discordUser.id), username, avatar).run();
  const session = await makeSession({ id: String(discordUser.id), username, avatar }, env.SESSION_SECRET);
  return redirect("/#roulette", {
    "set-cookie": [
      cookieHeader(SESSION_COOKIE, session, { maxAge: SESSION_SECONDS }),
      cleanExpiredState,
    ],
  });
}
async function readJson(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 350_000) throw new Error("Request is too large.");
  return request.json();
}
async function requestPlayerLink(request, env, auth) {
  const body = await readJson(request);
  const playerName = String(body.playerName || "").trim();
  if (!playerName || playerName.length > 80) return json({ error: "Choose a valid Stats Viewer name." }, 400);
  if (auth.account?.link_status === "approved" && auth.account?.linked_player_name) {
    return json({ error: "Your player name is already approved." }, 409);
  }
  const claimed = await env.DB.prepare(
    "SELECT discord_id FROM roulette_accounts WHERE lower(linked_player_name) = lower(?) AND link_status IN ('pending', 'approved') AND discord_id <> ?"
  ).bind(playerName, auth.session.sub).first();
  if (claimed) return json({ error: "That player name already has a link request or approved account." }, 409);
  await env.DB.prepare(
    "UPDATE roulette_accounts SET linked_player_name = ?, link_status = 'pending', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE discord_id = ?"
  ).bind(playerName, auth.session.sub).run();
  return json({ ok: true, linkStatus: "pending", playerName });
}
async function adminLinkRequests(request, env, auth, path) {
  if (!adminIds(env).has(auth.session.sub)) return json({ error: "Admin access required." }, 403);
  if (request.method === "GET" && path === "/api/admin/link-requests") {
    const rows = await env.DB.prepare(
      "SELECT discord_id, discord_username, discord_avatar, linked_player_name, created_at FROM roulette_accounts WHERE link_status = 'pending' ORDER BY created_at ASC"
    ).all();
    return json({ requests: rows.results || [] });
  }
  if (request.method === "POST" && path === "/api/admin/link-requests") {
    const body = await readJson(request);
    const discordId = String(body.discordId || "");
    const decision = String(body.decision || "");
    if (!/^\d{15,25}$/.test(discordId) || !["approved", "rejected"].includes(decision)) {
      return json({ error: "Invalid account-link decision." }, 400);
    }
    try {
      const result = await env.DB.prepare(
        "UPDATE roulette_accounts SET link_status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE discord_id = ? AND link_status = 'pending'"
      ).bind(decision, discordId).run();
      if (!result.meta?.changes) return json({ error: "That request is no longer pending." }, 404);
    } catch {
      return json({ error: "That Stats Viewer name is already linked to another Discord account." }, 409);
    }
    return json({ ok: true });
  }
  return json({ error: "Admin route not found." }, 404);
}
async function currentRanks() {
  const response = await fetch(SRDL_LIST_URL, { cf: { cacheTtl: 300, cacheEverything: true } });
  if (!response.ok) throw new Error("Could not read the current SRDL list.");
  const paths = await response.json();
  if (!Array.isArray(paths)) throw new Error("The SRDL list format was unexpected.");
  return new Map(paths.map((path, index) => [String(path), index + 1]));
}
async function saveRun(request, env, auth) {
  if (!auth.account || auth.account.link_status !== "approved" || !auth.account.linked_player_name) {
    return json({ error: "Your Stats Viewer name must be approved before submitting runs." }, 403);
  }
  const body = await readJson(request);
  const run = body.run;
  if (!run || !/^[a-zA-Z0-9_-]{6,80}$/.test(String(run.id || ""))) return json({ error: "Run data is invalid." }, 400);
  if (!["complete", "gave-up", "exhausted"].includes(run.status) || !Array.isArray(run.history) || !run.history.length || run.history.length > 100) {
    return json({ error: "Submit a finished run with 1–100 recorded levels." }, 400);
  }
  const ranks = await currentRanks();
  const seen = new Set();
  const entries = [];
  let expectedTarget = 1;
  for (let index = 0; index < run.history.length; index++) {
    const entry = run.history[index];
    const path = String(entry.path || "");
    const rank = ranks.get(path);
    const target = Number(entry.target);
    const achieved = Number(entry.achieved);
    if (!rank || seen.has(path)) return json({ error: "A level is missing from the current list or repeated in this run." }, 400);
    if (!Number.isInteger(target) || target !== expectedTarget || !Number.isInteger(achieved) || achieved < 0 || achieved > 100) {
      return json({ error: "The run has an invalid target or progress value." }, 400);
    }
    const cleared = achieved >= target;
    if (!cleared && index !== run.history.length - 1) return json({ error: "A run cannot continue after a failed target." }, 400);
    const id = String(entry.id || path).slice(0, 32);
    const name = String(entry.name || path).slice(0, 100);
    const pool = rank <= 100 ? "main" : rank <= 300 ? "extended" : "legacy";
    entries.push({ path, id, name, rank, pool, target, achieved, cleared, difficulty: 1 / rank });
    seen.add(path);
    if (cleared && achieved < 100) expectedTarget = achieved + 1;
  }
  if (run.status === "complete" && entries.at(-1).achieved !== 100) return json({ error: "A completed run must include a 100% clear." }, 400);
  if (run.status !== "complete" && entries.at(-1).achieved === 100) return json({ error: "A run that reached 100% should be marked complete." }, 400);

  const finishedAt = new Date(Number(run.endedAt) || Date.now()).toISOString();
  const startedAt = new Date(Number(run.startedAt) || Date.now()).toISOString();
  const furthest = Math.max(1, ...entries.map((entry) => entry.achieved));
  const passed = entries.filter((entry) => entry.cleared).length;
  const clearedRanks = entries.filter((entry) => entry.cleared).map((entry) => entry.rank);
  const averageClearedRank = clearedRanks.length
    ? clearedRanks.reduce((sum, rank) => sum + rank, 0) / clearedRanks.length
    : null;
  const difficultyScore = averageClearedRank === null
    ? 0
    : ranks.size <= 1
      ? 100
      : Math.max(0, Math.min(100, 100 * (ranks.size - averageClearedRank) / (ranks.size - 1)));
  const score = 0.5 * furthest + 0.3 * Math.min(100, passed) + 0.2 * difficultyScore;
  const runInsert = env.DB.prepare(
    "INSERT INTO roulette_runs (id, discord_id, player_name, result, started_at, finished_at, furthest_target, levels_passed, score, score_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 2)"
  ).bind(String(run.id), auth.session.sub, auth.account.linked_player_name, run.status === "complete" ? "completed" : "gave_up", startedAt, finishedAt, furthest, passed, score);
  try {
    await env.DB.batch([runInsert]);
    for (let offset = 0; offset < entries.length; offset += 40) {
      const batch = entries.slice(offset, offset + 40).map((entry, i) => env.DB.prepare(
        "INSERT INTO roulette_run_levels (run_id, step_number, level_id, level_name, level_rank, pool, target_percent, achieved_percent, passed, difficulty_value) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(String(run.id), offset + i + 1, entry.id, entry.name, entry.rank, entry.pool, entry.target, entry.achieved, entry.cleared ? 1 : 0, entry.difficulty));
      await env.DB.batch(batch);
    }
  } catch {
    return json({ error: "This run may already have been submitted. Refresh the leaderboard to check." }, 409);
  }
  return json({ ok: true, runId: String(run.id), furthestPercent: furthest, levelsPassed: passed, score: Number(score.toFixed(2)) }, 201);
}
async function leaderboard(request, env) {
  const ranks = await currentRanks();
  const result = await env.DB.prepare(`
    WITH run_metrics AS (
      SELECT r.id, r.discord_id, r.player_name, r.result, r.started_at, r.finished_at,
             r.furthest_target, r.levels_passed, r.score,
             AVG(CASE WHEN l.passed = 1 THEN l.level_rank END) AS average_cleared_rank,
             MIN(l.level_rank) AS hardest_rank,
             COUNT(l.step_number) AS levels_attempted
      FROM roulette_runs r
      LEFT JOIN roulette_run_levels l ON l.run_id = r.id
      GROUP BY r.id
    ),
    scored_runs AS (
      SELECT *,
        CASE WHEN average_cleared_rank IS NULL THEN 0
             WHEN ? <= 1 THEN 100
             ELSE MAX(0, MIN(100, 100.0 * (? - average_cleared_rank) / (? - 1)))
        END AS difficulty_score
      FROM run_metrics
    ),
    calculated_runs AS (
      SELECT *, COALESCE(score,
        0.50 * furthest_target + 0.30 * MIN(100, levels_passed) + 0.20 * difficulty_score
      ) AS final_score
      FROM scored_runs
    ),
    personal_best AS (
      SELECT *, ROW_NUMBER() OVER (
        PARTITION BY discord_id
        ORDER BY final_score DESC, furthest_target DESC, average_cleared_rank ASC, levels_passed DESC, finished_at ASC
      ) AS player_order
      FROM calculated_runs
    ),
    ranked_players AS (
      SELECT *, ROW_NUMBER() OVER (
        ORDER BY final_score DESC, furthest_target DESC, average_cleared_rank ASC, levels_passed DESC, finished_at ASC
      ) AS overall_rank
      FROM personal_best
      WHERE player_order = 1
    )
    SELECT id, discord_id, player_name, result, started_at, finished_at, furthest_target,
           levels_passed, average_cleared_rank, hardest_rank, levels_attempted,
           final_score AS score, difficulty_score, overall_rank
    FROM ranked_players
    ORDER BY overall_rank
  `).bind(ranks.size, ranks.size, ranks.size).all();
  const allPlayers = result.results || [];
  const top20 = allPlayers.filter((entry) => Number(entry.overall_rank) <= 20);
  const session = await readSession(request, env.SESSION_SECRET);
  const account = session ? await accountFor(env, session.sub) : null;
  const viewerBest = account?.link_status === "approved" && account?.linked_player_name
    ? allPlayers.find((entry) => entry.discord_id === session.sub) || null
    : null;
  const personalBest = viewerBest && Number(viewerBest.overall_rank) > 20 ? viewerBest : null;
  return json({
    entries: top20,
    personalBest,
    totalPlayers: allPlayers.length,
    ordering: ["50% highest percentage", "30% levels passed out of 100", "20% average cleared-level difficulty"],
  });
}
async function runDetails(env, runId) {
  const run = await env.DB.prepare(
    "SELECT id, player_name, result, started_at, finished_at, furthest_target, levels_passed, score, score_version FROM roulette_runs WHERE id = ?"
  ).bind(runId).first();
  if (!run) return json({ error: "Run not found." }, 404);
  const levels = await env.DB.prepare(
    "SELECT step_number, level_id, level_name, level_rank, pool, target_percent, achieved_percent, passed FROM roulette_run_levels WHERE run_id = ? ORDER BY step_number"
  ).bind(runId).all();
  const rows = levels.results || [];
  const clearedRanks = rows.filter((level) => Number(level.passed) === 1).map((level) => Number(level.level_rank));
  const averageClearedRank = clearedRanks.length ? clearedRanks.reduce((sum, rank) => sum + rank, 0) / clearedRanks.length : null;
  const totalRanks = (await currentRanks()).size;
  const difficultyScore = averageClearedRank === null
    ? 0
    : totalRanks <= 1
      ? 100
      : Math.max(0, Math.min(100, 100 * (totalRanks - averageClearedRank) / (totalRanks - 1)));
  const score = run.score == null
    ? 0.5 * Number(run.furthest_target) + 0.3 * Math.min(100, Number(run.levels_passed)) + 0.2 * difficultyScore
    : Number(run.score);
  return json({ run: { ...run, average_cleared_rank: averageClearedRank, difficulty_score: difficultyScore, score }, levels: rows });
}
async function route(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;

  if (pathname === "/api/health" && request.method === "GET") return json({ ok: true, databaseBound: Boolean(env.DB) });
  if (pathname === "/api/db-check" && request.method === "GET") {
    try {
      const result = await env.DB.prepare("SELECT 1 AS ok").first();
      return json({ ok: result?.ok === 1 });
    } catch {
      return json({ ok: false, error: "D1 query failed." }, 500);
    }
  }

  if (pathname === "/api/auth/discord" && request.method === "GET") return beginDiscordLogin(request, env);
  if (pathname === "/api/auth/discord/callback" && request.method === "GET") return finishDiscordLogin(request, env);

  if (pathname === "/api/auth/logout" && request.method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": cleanSession });
  }
  if (pathname === "/api/auth/me" && request.method === "GET") {
    const auth = await requireUser(request, env);
    if (!auth) return json({ user: null, isAdmin: false });
    const submitted = await env.DB.prepare(
      "SELECT id FROM roulette_runs WHERE discord_id = ?"
    ).bind(auth.session.sub).all();
    return json({
      user: { id: auth.session.sub, username: auth.session.username, avatar: auth.session.avatar },
      account: auth.account,
      isAdmin: adminIds(env).has(auth.session.sub),
      submittedRunIds: (submitted.results || []).map((row) => String(row.id)),
    });
  }

  if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  if (pathname === "/api/account/link" && request.method === "POST") {
    const auth = await requireUser(request, env);
    return auth ? requestPlayerLink(request, env, auth) : json({ error: "Sign in with Discord first." }, 401);
  }
  if (pathname === "/api/admin/link-requests") {
    const auth = await requireUser(request, env);
    return auth ? adminLinkRequests(request, env, auth, pathname) : json({ error: "Sign in with Discord first." }, 401);
  }
  if (pathname === "/api/runs" && request.method === "POST") {
    const auth = await requireUser(request, env);
    return auth ? saveRun(request, env, auth) : json({ error: "Sign in with Discord first." }, 401);
  }
  if (pathname === "/api/leaderboard" && request.method === "GET") return leaderboard(request, env);
  const detailMatch = pathname.match(/^\/api\/runs\/([a-zA-Z0-9_-]{6,80})$/);
  if (detailMatch && request.method === "GET") return runDetails(env, detailMatch[1]);
  return json({ error: "API route not found." }, 404);
}

export default {
  async fetch(request, env) {
    try {
      if (new URL(request.url).pathname.startsWith("/api/")) return await route(request, env);
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error("SRDL roulette API error:", error);
      return json({ error: "The request could not be completed." }, 500);
    }
  },
};

