(() => {
  const baseKey = "musk_signal_api_base";
  const cleanBase = value => String(value || "").trim().replace(/\/+$/, "");
  const validBase = value => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(value);
  let API_BASE = cleanBase(window.MUSK_SIGNAL_API_BASE) || (validBase(cleanBase(localStorage.getItem(baseKey))) ? cleanBase(localStorage.getItem(baseKey)) : "");
  const tokenKey = "musk_signal_owner_session";
  let token = sessionStorage.getItem(tokenKey) || "";
  const $ = selector => document.querySelector(selector);
  const loginPanel = $("#login-panel");
  const dashboard = $("#dashboard");

  function message(target, text, kind = "") {
    const node = $(target);
    if (!node) return;
    node.textContent = text || "";
    node.className = node.className.replace(/\b(error|success)\b/g, "").trim();
    if (kind) node.classList.add(kind);
  }
  function number(value) { return Number(value || 0).toLocaleString("en-US"); }
  function dateTime(value) {
    if (!value) return "Not available";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  }
  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function setSignedIn(signedIn) {
    loginPanel.hidden = signedIn;
    dashboard.hidden = !signedIn;
  }
  async function request(path, options = {}, useAuth = true) {
    if (!API_BASE) throw new Error("Enter the Worker URL above (or set MUSK_SIGNAL_API_BASE in site-config.js).");
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (useAuth && token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${API_BASE}${path}`, { ...options, headers, mode: "cors" });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && useAuth) signOut(false);
    if (!response.ok) throw new Error(data.error || `Owner service returned ${response.status}.`);
    return data;
  }
  function signOut(showMessage = true) {
    const oldToken = token;
    token = "";
    sessionStorage.removeItem(tokenKey);
    setSignedIn(false);
    if (showMessage) message("#login-message", "You have been signed out.");
    if (oldToken && API_BASE) fetch(`${API_BASE}/api/admin/logout`, {
      method: "POST", mode: "cors", headers: { "Content-Type": "application/json", Authorization: `Bearer ${oldToken}` }, body: "{}"
    }).catch(() => {});
  }

  async function login(passcode) {
    const typed = cleanBase($("#api-base")?.value);
    if (!API_BASE && typed) {
      if (!validBase(typed)) throw new Error("The Worker URL must start with https:// and contain no path.");
      API_BASE = typed;
      localStorage.setItem(baseKey, typed);
    }
    if (!API_BASE) throw new Error("Enter the Worker URL above (or set MUSK_SIGNAL_API_BASE in site-config.js).");
    const result = await request("/api/admin/login", { method: "POST", body: JSON.stringify({ passcode }) }, false);
    token = result.token;
    sessionStorage.setItem(tokenKey, token);
    setSignedIn(true);
    await refreshDashboard();
  }

  function renderHealth(checks = []) {
    const list = $("#health-list");
    if (!checks.length) {
      list.innerHTML = '<p class="muted">No health checks were returned.</p>';
      return;
    }
    list.innerHTML = checks.map(check => {
      const state = check.status === "ok" ? "ok" : (check.status === "warning" ? "warning" : "error");
      return `<div class="health-item"><div><span class="status-dot ${state === "ok" ? "" : state}"></span><div><strong>${escapeHTML(check.label || "System check")}</strong><small>${escapeHTML(check.detail || "")}</small></div></div><strong>${escapeHTML(String(check.status || "unknown").toUpperCase())}</strong></div>`;
    }).join("");
  }

  function renderScheduled(items = []) {
    const node = $("#scheduled-runs");
    if (!items.length) {
      node.innerHTML = '<p class="muted">No one-time runs are queued.</p>';
      return;
    }
    node.innerHTML = items.map(item => `<div class="scheduled-item"><div><strong>${dateTime(item.run_at)}</strong><small>One-time newsroom dispatch · ${escapeHTML(item.id.slice(0, 8))}</small></div><button class="small-action" data-cancel="${escapeHTML(item.id)}">CANCEL</button></div>`).join("");
  }

  function renderRuns(runs = []) {
    const node = $("#recent-runs");
    if (!runs.length) {
      node.innerHTML = '<p class="muted">No workflow runs have been found yet.</p>';
      return;
    }
    node.innerHTML = runs.map(run => {
      const conclusion = run.conclusion || run.status || "unknown";
      const state = conclusion === "success" ? "" : (conclusion === "failure" || conclusion === "cancelled" ? "error" : "warning");
      return `<div class="run-item"><div><strong><span class="status-dot ${state}"></span>Run #${escapeHTML(run.run_number || "—")} · ${escapeHTML(conclusion.toUpperCase())}</strong><small>${dateTime(run.created_at)}${run.updated_at ? ` · updated ${dateTime(run.updated_at)}` : ""}</small></div>${run.html_url ? `<a href="${escapeHTML(run.html_url)}" target="_blank" rel="noopener noreferrer">OPEN RUN ↗</a>` : ""}</div>`;
    }).join("");
  }

  function renderAnalytics(analytics = {}) {
    $("#views-today").textContent = number(analytics.today?.page_views);
    $("#views-week").textContent = number(analytics.week?.page_views);
    $("#article-week").textContent = number(analytics.week?.article_views);
    $("#today-label").textContent = `UTC · ${analytics.today?.date || "today"}`;
    const days = Array.isArray(analytics.days) ? analytics.days : [];
    const chart = $("#views-chart");
    if (!days.length) {
      chart.innerHTML = '<p class="muted">No readership events have been recorded yet.</p>';
    } else {
      const max = Math.max(1, ...days.map(d => Number(d.page_views || 0)));
      chart.innerHTML = days.map(day => {
        const width = Math.max(1, Math.round(Number(day.page_views || 0) / max * 100));
        const label = new Date(`${day.date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
        return `<div class="chart-row"><span>${label}</span><div class="chart-track"><div class="chart-bar" style="width:${width}%"></div></div><span class="chart-count">${number(day.page_views)}</span></div>`;
      }).join("");
    }
    const top = Array.isArray(analytics.top_articles) ? analytics.top_articles : [];
    $("#top-articles").innerHTML = top.length ? top.map((item, index) => `<div class="rank-item"><div><strong>${index + 1}. ${escapeHTML(item.title || item.id || "Untitled story")}</strong><small>${number(item.views)} article views</small></div></div>`).join("") : '<p class="muted">Story readership will appear here after visitors open articles.</p>';
  }

  async function refreshDashboard() {
    message("#dashboard-message", "Refreshing owner data…");
    const data = await request("/api/admin/overview");
    renderAnalytics(data.analytics || {});
    renderHealth(data.health || []);
    renderRuns(data.recent_runs || []);
    renderScheduled(data.scheduled_runs || []);
    $("#story-total").textContent = number(data.health_summary?.story_count);
    $("#edition-updated").textContent = data.health_summary?.generated_at ? `Last edition · ${dateTime(data.health_summary.generated_at)}` : "Edition date unavailable";
    $("#health-updated").textContent = `Last checked ${dateTime(data.checked_at)} · Status details are private.`;
    message("#dashboard-message", "Owner data refreshed.", "success");
  }

  $("#login-form").addEventListener("submit", async event => {
    event.preventDefault();
    const input = $("#passcode");
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true;
    message("#login-message", "Verifying passcode…");
    try {
      await login(input.value);
      input.value = "";
      message("#login-message", "");
    } catch (error) {
      message("#login-message", error.message, "error");
      setSignedIn(false);
    } finally {
      button.disabled = false;
    }
  });

  $("#refresh-button").addEventListener("click", async () => {
    const button = $("#refresh-button"); button.disabled = true;
    try { await refreshDashboard(); } catch (error) { message("#dashboard-message", error.message, "error"); }
    finally { button.disabled = false; }
  });

  $("#logout-button").addEventListener("click", () => signOut(true));

  $("#run-now").addEventListener("click", async () => {
    const button = $("#run-now"); button.disabled = true;
    message("#run-message", "Requesting an immediate newsroom run…");
    try {
      const result = await request("/api/admin/trigger", { method: "POST", body: JSON.stringify({ requested_by: "owner-console" }) });
      message("#run-message", result.message || "The newsroom run has been queued in GitHub Actions.", "success");
      await refreshDashboard();
    } catch (error) { message("#run-message", error.message, "error"); }
    finally { button.disabled = false; }
  });

  $("#schedule-run").addEventListener("click", async () => {
    const button = $("#schedule-run"); button.disabled = true;
    message("#run-message", "Saving the one-time run request…");
    try {
      const delay = Number($("#schedule-delay").value);
      const result = await request("/api/admin/schedule", { method: "POST", body: JSON.stringify({ delay_minutes: delay }) });
      message("#run-message", result.message || `One-time run scheduled for ${dateTime(result.run_at)}.`, "success");
      await refreshDashboard();
    } catch (error) { message("#run-message", error.message, "error"); }
    finally { button.disabled = false; }
  });

  $("#scheduled-runs").addEventListener("click", async event => {
    const button = event.target.closest("[data-cancel]");
    if (!button) return;
    button.disabled = true;
    try {
      await request("/api/admin/cancel-scheduled", { method: "POST", body: JSON.stringify({ id: button.dataset.cancel }) });
      await refreshDashboard();
    } catch (error) { message("#dashboard-message", error.message, "error"); }
  });

  /* Connection check: tells the owner what the Worker is missing before they try to sign in. */
  async function checkWorker() {
    if (!API_BASE) { $("#api-field").hidden = false; message("#worker-status", "No Worker URL is configured yet.", "error"); return; }
    try {
      const response = await fetch(`${API_BASE}/api/health`, { mode: "cors" });
      const data = await response.json();
      const missing = Object.entries(data.configured || {}).filter(([key, ok]) => !ok && key !== "analytics" ).map(([key]) => key.replace(/_/g, " "));
      message("#worker-status", missing.length ? `Worker is online but missing: ${missing.join(", ")}.` : "Worker is online and fully configured.", missing.length ? "error" : "success");
    } catch (_) {
      $("#api-field").hidden = false;
      message("#worker-status", "Could not reach the Worker. Check the URL and that the deploy workflow succeeded.", "error");
    }
  }
  checkWorker();

  if (token) {
    setSignedIn(true);
    refreshDashboard().catch(error => { signOut(false); message("#login-message", error.message, "error"); });
  } else {
    setSignedIn(false);
  }
})();
