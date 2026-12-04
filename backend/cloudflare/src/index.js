const SESSION_TTL_SECONDS = 6 * 60 * 60;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_MAX_ATTEMPTS = 8;
const SCHEDULE_PREFIX = "scheduled-run:";
const AUDIT_PREFIX = "admin-audit:";

const json = (data, status = 200, extraHeaders = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders }
});

function allowedOrigins(env) {
  const origins = new Set();
  const add = value => {
    const text = String(value || "").trim().replace(/\/$/, "");
    if (!text) return;
    origins.add(text);
    try {
      const url = new URL(text);
      // Treat apex and www as the same website so the owner console works from either.
      const host = url.hostname.startsWith("www.") ? url.hostname.slice(4) : `www.${url.hostname}`;
      if (host.split(".").length >= 2) origins.add(`${url.protocol}//${host}${url.port ? `:${url.port}` : ""}`);
    } catch (_) { /* ignore malformed entries */ }
  };
  add(env.SITE_ORIGIN);
  String(env.ALLOWED_ORIGINS || "").split(",").forEach(add);
  return origins;
}

function allowedOrigin(request, env) {
  const origin = (request.headers.get("Origin") || "").replace(/\/$/, "");
  return Boolean(origin && allowedOrigins(env).has(origin));
}

function corsHeaders(request, env) {
  const headers = { "Vary": "Origin" };
  if (allowedOrigin(request, env)) {
    headers["Access-Control-Allow-Origin"] = request.headers.get("Origin").replace(/\/$/, "");
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function decodeB64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function hmac(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return b64url(new Uint8Array(digest));
}
function timingSafeEqual(a, b) {
  const left = new TextEncoder().encode(String(a));
  const right = new TextEncoder().encode(String(b));
  const length = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let i = 0; i < length; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}
async function issueSession(env) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { sub: "owner", iat: now, exp: now + SESSION_TTL_SECONDS, jti: crypto.randomUUID() };
  const encoded = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = b64url(await hmac(encoded, env.SESSION_SECRET));
  return { token: `${encoded}.${signature}`, expires_at: new Date(payload.exp * 1000).toISOString() };
}
async function verifySession(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const [encoded, suppliedSignature, extra] = token.split(".");
  if (!encoded || !suppliedSignature || extra) return null;
  const expected = b64url(await hmac(encoded, env.SESSION_SECRET));
  if (!timingSafeEqual(suppliedSignature, expected)) return null;
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(decodeB64url(encoded))); } catch (_) { return null; }
  if (payload.sub !== "owner" || !payload.exp || payload.exp <= Math.floor(Date.now() / 1000) || !payload.jti) return null;
  if (await env.ADMIN_KV.get(`revoked:${payload.jti}`)) return null;
  return payload;
}
async function requestBody(request) {
  try { return await request.json(); } catch (_) { return {}; }
}
async function audit(env, event) {
  const record = { at: new Date().toISOString(), ...event };
  await env.ADMIN_KV.put(`${AUDIT_PREFIX}${Date.now()}-${crypto.randomUUID()}`, JSON.stringify(record), { expirationTtl: 60 * 60 * 24 * 30 });
}

async function login(request, env) {
  if (!allowedOrigin(request, env)) return json({ error: "This sign-in request is not permitted." }, 403);
  if (!env.ADMIN_PASSCODE || String(env.ADMIN_PASSCODE).length < 14 || !env.SESSION_SECRET || String(env.SESSION_SECRET).length < 32 || !env.ADMIN_KV) return json({ error: "Sign-in is temporarily unavailable." }, 503);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const throttleId = await sha256(`${ip}:${env.SESSION_SECRET}`);
  const throttleKey = `login-attempts:${throttleId}`;
  const current = await env.ADMIN_KV.get(throttleKey, "json") || { count: 0 };
  if (current.count >= LOGIN_MAX_ATTEMPTS) return json({ error: "Too many sign-in attempts. Try again in 15 minutes." }, 429);
  const body = await requestBody(request);
  const candidate = typeof body.passcode === "string" ? body.passcode : "";
  if (!timingSafeEqual(candidate, env.ADMIN_PASSCODE)) {
    await env.ADMIN_KV.put(throttleKey, JSON.stringify({ count: current.count + 1 }), { expirationTtl: LOGIN_WINDOW_SECONDS });
    return json({ error: "The passcode was not accepted." }, 401);
  }
  await env.ADMIN_KV.delete(throttleKey);
  const session = await issueSession(env);
  await audit(env, { event: "owner_login" });
  return json(session);
}

function analyticsStub(env) {
  const id = env.ANALYTICS.idFromName("musk-signal-global");
  return env.ANALYTICS.get(id);
}
async function track(request, env) {
  if (!allowedOrigin(request, env)) return json({ ok: false }, 403);
  const body = await requestBody(request);
  const type = body.type;
  if (!(["page_view", "article_view"].includes(type))) return json({ ok: false }, 400);
  const path = typeof body.path === "string" ? body.path.slice(0, 120) : "/";
  const articleId = typeof body.article_id === "string" ? body.article_id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) : "";
  if (type === "article_view" && !articleId) return json({ ok: false }, 400);
  const stub = analyticsStub(env);
  const response = await stub.fetch("https://analytics.internal/record", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, path, article_id: articleId, date: new Date().toISOString().slice(0, 10) })
  });
  return json({ ok: response.ok }, response.ok ? 202 : 500);
}

async function githubApi(path, env, options = {}) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO) throw new Error("GitHub connection is not configured in the Worker secrets and variables.");
  const response = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "The-Musk-Signal-Owner-Console",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub API ${response.status}: ${detail.slice(0, 260)}`);
  }
  if (response.status === 204) return {};
  return response.json();
}
async function dispatchWorkflow(env, requestedBy, scheduledRunId = "") {
  const owner = encodeURIComponent(env.GITHUB_OWNER);
  const repo = encodeURIComponent(env.GITHUB_REPO);
  const workflow = encodeURIComponent(env.GITHUB_WORKFLOW || "daily-briefing.yml");
  const ref = env.GITHUB_REF || "main";
  await githubApi(`/repos/${owner}/${repo}/actions/workflows/${workflow}/dispatches`, env, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref, inputs: { requested_by: requestedBy, scheduled_run_id: scheduledRunId } })
  });
  await audit(env, { event: "workflow_dispatch", requested_by: requestedBy, scheduled_run_id: scheduledRunId || null });
}

async function getScheduledRuns(env) {
  const listed = await env.ADMIN_KV.list({ prefix: SCHEDULE_PREFIX, limit: 100 });
  const runs = [];
  for (const key of listed.keys) {
    const item = await env.ADMIN_KV.get(key.name, "json");
    if (item && item.run_at && Date.parse(item.run_at) > Date.now()) runs.push(item);
  }
  runs.sort((a, b) => Date.parse(a.run_at) - Date.parse(b.run_at));
  return runs;
}
async function scheduleRun(body, env) {
  const delay = Number(body.delay_minutes);
  if (![15, 30, 60, 120].includes(delay)) throw new Error("Choose a supported delay: 15, 30, 60, or 120 minutes.");
  const id = crypto.randomUUID();
  const runAt = new Date(Date.now() + delay * 60_000).toISOString();
  const record = { id, run_at: runAt, delay_minutes: delay, created_at: new Date().toISOString(), attempts: 0 };
  await env.ADMIN_KV.put(`${SCHEDULE_PREFIX}${id}`, JSON.stringify(record), { expirationTtl: 60 * 60 * 30 });
  await audit(env, { event: "workflow_scheduled", scheduled_run_id: id, run_at: runAt });
  return record;
}

async function checkPublicSite(env) {
  const checks = [];
  let summary = { story_count: 0, generated_at: null };
  if (!env.SITE_URL) return { checks: [{ label: "Public website", status: "error", detail: "SITE_URL is missing in Worker variables." }], summary };
  const base = String(env.SITE_URL).replace(/\/$/, "");
  let response;
  try {
    response = await fetch(`${base}/data/news.json`, { headers: { "User-Agent": "The-Musk-Signal-Health-Check/1.0" }, signal: AbortSignal.timeout(9000), cf: { cacheTtl: 0, cacheEverything: false } });
    if (!response.ok) {
      checks.push({ label: "Public news index", status: "error", detail: `The published news index returned HTTP ${response.status}.` });
    } else {
      const index = await response.json();
      summary.story_count = Array.isArray(index.stories) ? index.stories.length : 0;
      summary.generated_at = index.generated_at || null;
      checks.push({ label: "Public news index", status: "ok", detail: `${summary.story_count} stories returned by the live site.` });
      if (summary.generated_at) {
        const ageHours = (Date.now() - Date.parse(summary.generated_at)) / 3_600_000;
        checks.push({ label: "Latest edition", status: ageHours > 22 ? "warning" : "ok", detail: `Last generated ${Number.isFinite(ageHours) ? `${Math.max(0, ageHours).toFixed(1)} hours ago` : "date unavailable"}.` });
      } else {
        checks.push({ label: "Latest edition", status: "warning", detail: "The news index does not contain a generated_at timestamp." });
      }
      const articlePaths = (index.stories || []).slice(0, 3).map(story => story.article_path).filter(path => /^data\/articles\/[a-f0-9]{8,40}\.json$/.test(path || ""));
      if (articlePaths.length) {
        const articleChecks = await Promise.all(articlePaths.map(async path => {
          try {
            const r = await fetch(`${base}/${path}`, { signal: AbortSignal.timeout(7000), cf: { cacheTtl: 0 } });
            return r.ok;
          } catch (_) { return false; }
        }));
        const broken = articleChecks.filter(ok => !ok).length;
        checks.push({ label: "Article package files", status: broken ? "warning" : "ok", detail: `${articleChecks.length - broken} of ${articleChecks.length} recently linked article files are reachable.` });
      }
    }
  } catch (error) {
    checks.push({ label: "Public news index", status: "error", detail: `Could not fetch the published index: ${String(error.message || error).slice(0, 160)}` });
  }
  return { checks, summary };
}

async function recentWorkflowRuns(env) {
  const owner = encodeURIComponent(env.GITHUB_OWNER);
  const repo = encodeURIComponent(env.GITHUB_REPO);
  const workflow = encodeURIComponent(env.GITHUB_WORKFLOW || "daily-briefing.yml");
  const result = await githubApi(`/repos/${owner}/${repo}/actions/workflows/${workflow}/runs?per_page=8`, env);
  return (result.workflow_runs || []).map(run => ({
    run_number: run.run_number, status: run.status, conclusion: run.conclusion,
    created_at: run.created_at, updated_at: run.updated_at, html_url: run.html_url
  }));
}

async function overview(env) {
  const [analyticsResponse, site, scheduled, runsResult] = await Promise.allSettled([
    analyticsStub(env).fetch("https://analytics.internal/stats"),
    checkPublicSite(env),
    getScheduledRuns(env),
    recentWorkflowRuns(env)
  ]);
  let analytics = { today: {}, week: {}, days: [], top_articles: [] };
  if (analyticsResponse.status === "fulfilled" && analyticsResponse.value.ok) analytics = await analyticsResponse.value.json();
  const siteValue = site.status === "fulfilled" ? site.value : { checks: [{ label: "Public website", status: "error", detail: String(site.reason) }], summary: {} };
  const scheduledValue = scheduled.status === "fulfilled" ? scheduled.value : [];
  const runsValue = runsResult.status === "fulfilled" ? runsResult.value : [];
  if (runsResult.status === "rejected") siteValue.checks.push({ label: "GitHub Actions connection", status: "error", detail: String(runsResult.reason).slice(0, 180) });
  const storyIndex = await fetch(`${String(env.SITE_URL || "").replace(/\/$/, "")}/data/news.json`, { signal: AbortSignal.timeout(8000) }).then(r => r.ok ? r.json() : null).catch(() => null);
  const titles = new Map(((storyIndex && storyIndex.stories) || []).map(story => [String(story.id), story.title]));
  analytics.top_articles = (analytics.top_articles || []).map(item => ({ ...item, title: titles.get(String(item.id)) || `Story ${String(item.id).slice(0, 8)}` }));
  return {
    checked_at: new Date().toISOString(), analytics,
    health: siteValue.checks,
    health_summary: siteValue.summary,
    scheduled_runs: scheduledValue,
    recent_runs: runsValue
  };
}

async function adminRoute(request, env, pathname) {
  if (!allowedOrigin(request, env)) return json({ error: "This request origin is not permitted." }, 403);
  if (pathname === "/api/admin/login" && request.method === "POST") return login(request, env);
  const session = await verifySession(request, env);
  if (!session) return json({ error: "Your owner session has expired. Please sign in again." }, 401);

  if (pathname === "/api/admin/logout" && request.method === "POST") {
    await env.ADMIN_KV.put(`revoked:${session.jti}`, "1", { expirationTtl: SESSION_TTL_SECONDS });
    await audit(env, { event: "owner_logout" });
    return json({ ok: true });
  }
  if (pathname === "/api/admin/overview" && request.method === "GET") return json(await overview(env));
  if (pathname === "/api/admin/trigger" && request.method === "POST") {
    try {
      await dispatchWorkflow(env, "owner-console");
      return json({ ok: true, message: "The newsroom run has been dispatched to GitHub Actions." }, 202);
    } catch (error) {
      await audit(env, { event: "workflow_dispatch_failed", error: String(error.message || error).slice(0, 240) });
      return json({ error: `The run could not be started: ${String(error.message || error).slice(0, 240)}` }, 502);
    }
  }
  if (pathname === "/api/admin/schedule" && request.method === "POST") {
    try {
      const record = await scheduleRun(await requestBody(request), env);
      return json({ ok: true, id: record.id, run_at: record.run_at, message: `One-time run queued for ${record.run_at}.` }, 201);
    } catch (error) { return json({ error: error.message }, 400); }
  }
  if (pathname === "/api/admin/cancel-scheduled" && request.method === "POST") {
    const body = await requestBody(request);
    const id = String(body.id || "");
    if (!/^[a-f0-9-]{36}$/i.test(id)) return json({ error: "Invalid scheduled run identifier." }, 400);
    await env.ADMIN_KV.delete(`${SCHEDULE_PREFIX}${id}`);
    await audit(env, { event: "scheduled_run_cancelled", scheduled_run_id: id });
    return json({ ok: true });
  }
  return json({ error: "Owner endpoint not found." }, 404);
}

async function dispatchDueRuns(env) {
  if (!env.ADMIN_KV) return;
  const pending = await env.ADMIN_KV.list({ prefix: SCHEDULE_PREFIX, limit: 100 });
  for (const key of pending.keys) {
    const record = await env.ADMIN_KV.get(key.name, "json");
    if (!record || Date.parse(record.run_at) > Date.now()) continue;
    try {
      await dispatchWorkflow(env, "owner-scheduled", record.id);
      await env.ADMIN_KV.delete(key.name);
      await audit(env, { event: "scheduled_run_dispatched", scheduled_run_id: record.id });
    } catch (error) {
      record.attempts = Number(record.attempts || 0) + 1;
      if (record.attempts >= 3) {
        await env.ADMIN_KV.delete(key.name);
        await audit(env, { event: "scheduled_run_failed", scheduled_run_id: record.id, error: String(error.message || error).slice(0, 240) });
      } else {
        record.run_at = new Date(Date.now() + 5 * 60_000).toISOString();
        await env.ADMIN_KV.put(key.name, JSON.stringify(record), { expirationTtl: 60 * 60 * 30 });
      }
    }
  }
}

// ---- Automatic midnight / noon editions (Eastern Time) -------------------------------------
// GitHub's own cron is best-effort and is often delayed or skipped. This Worker already wakes
// every five minutes, so it also asks GitHub to start the newsroom at the top of each
// midnight and noon window. The Python newsroom publishes each edition once, so a late GitHub
// cron tick after this dispatch is skipped instead of producing a duplicate.
export function easternParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const get = type => parts.find(part => part.type === type)?.value || "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), minute: Number(get("minute")) };
}

export function editionSlot(date = new Date()) {
  const eastern = easternParts(date);
  if (eastern.hour === 0) return `${eastern.date}-00`;
  if (eastern.hour === 12) return `${eastern.date}-12`;
  return "";
}

export async function runAutoEdition(env, now = new Date()) {
  if (!env.ADMIN_KV || String(env.AUTO_EDITIONS || "true").toLowerCase() === "false") return "disabled";
  const slot = editionSlot(now);
  if (!slot) return "outside-window";
  const key = `auto-edition:${slot}`;
  if (await env.ADMIN_KV.get(key)) return "already-dispatched";
  // Claim the slot first so overlapping ticks cannot double-dispatch; release it on failure to retry.
  await env.ADMIN_KV.put(key, new Date().toISOString(), { expirationTtl: 60 * 60 * 30 });
  try {
    await dispatchWorkflow(env, "worker-cron");
    await audit(env, { event: "auto_edition_dispatched", slot });
    return "dispatched";
  } catch (error) {
    await env.ADMIN_KV.delete(key);
    await audit(env, { event: "auto_edition_failed", slot, error: String(error.message || error).slice(0, 240) });
    return "failed";
  }
}

function healthReport(env) {
  return {
    ok: true,
    service: "musk-signal-owner-api",
    time: new Date().toISOString(),
    // Booleans only: this shows what is configured, never any secret value.
    configured: {
      admin_passcode: Boolean(env.ADMIN_PASSCODE && String(env.ADMIN_PASSCODE).length >= 14),
      session_secret: Boolean(env.SESSION_SECRET && String(env.SESSION_SECRET).length >= 32),
      github_token: Boolean(env.GITHUB_TOKEN),
      kv: Boolean(env.ADMIN_KV),
      analytics: Boolean(env.ANALYTICS),
      site_origin: Boolean(env.SITE_ORIGIN),
      auto_editions: String(env.AUTO_EDITIONS || "true").toLowerCase() !== "false"
    }
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = corsHeaders(request, env);
    if (request.method === "OPTIONS") {
      if (!allowedOrigin(request, env)) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers });
    }
    let response;
    if ((url.pathname === "/" || url.pathname === "/api/health") && request.method === "GET") response = json(healthReport(env));
    else if (url.pathname === "/api/track" && request.method === "POST") response = await track(request, env);
    else if (url.pathname.startsWith("/api/admin/")) response = await adminRoute(request, env, url.pathname);
    else response = json({ error: "Not found." }, 404);
    const merged = new Headers(response.headers);
    for (const [key, value] of Object.entries(headers)) merged.set(key, value);
    return new Response(response.body, { status: response.status, headers: merged });
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(Promise.allSettled([runAutoEdition(env), dispatchDueRuns(env)]));
  }
};

export class AnalyticsDurableObject {
  constructor(state, env) { this.state = state; this.env = env; }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/record" && request.method === "POST") {
      const event = await request.json();
      const date = /^\d{4}-\d{2}-\d{2}$/.test(event.date || "") ? event.date : new Date().toISOString().slice(0, 10);
      const key = `day:${date}`;
      const day = await this.state.storage.get(key) || { date, page_views: 0, article_views: 0, pages: {}, articles: {} };
      if (event.type === "page_view") {
        day.page_views += 1;
        const page = String(event.path || "/").slice(0, 120);
        day.pages[page] = (day.pages[page] || 0) + 1;
      } else if (event.type === "article_view" && event.article_id) {
        day.page_views += 1;
        day.article_views += 1;
        const id = String(event.article_id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
        day.articles[id] = (day.articles[id] || 0) + 1;
      } else return json({ ok: false }, 400);
      await this.state.storage.put(key, day);
      const cutoff = new Date(Date.now() - 45 * 86400_000).toISOString().slice(0, 10);
      const old = await this.state.storage.list({ prefix: "day:" });
      for (const oldKey of old.keys()) if (oldKey.slice(4) < cutoff) await this.state.storage.delete(oldKey);
      return json({ ok: true }, 202);
    }
    if (url.pathname === "/stats" && request.method === "GET") {
      const today = new Date().toISOString().slice(0, 10);
      const records = await this.state.storage.list({ prefix: "day:" });
      const days = [...records.values()].sort((a, b) => a.date.localeCompare(b.date));
      const todayRecord = records.get(`day:${today}`) || { date: today, page_views: 0, article_views: 0 };
      const weekStart = new Date(Date.now() - 6 * 86400_000).toISOString().slice(0, 10);
      const week = days.filter(day => day.date >= weekStart);
      const top = {};
      for (const day of week) for (const [id, views] of Object.entries(day.articles || {})) top[id] = (top[id] || 0) + views;
      const topArticles = Object.entries(top).map(([id, views]) => ({ id, views })).sort((a, b) => b.views - a.views).slice(0, 10);
      return json({
        today: { date: today, page_views: todayRecord.page_views || 0, article_views: todayRecord.article_views || 0 },
        week: { page_views: week.reduce((sum, day) => sum + (day.page_views || 0), 0), article_views: week.reduce((sum, day) => sum + (day.article_views || 0), 0) },
        days: days.slice(-14).map(day => ({ date: day.date, page_views: day.page_views || 0, article_views: day.article_views || 0 })),
        top_articles: topArticles
      });
    }
    return json({ error: "Not found." }, 404);
  }
}
