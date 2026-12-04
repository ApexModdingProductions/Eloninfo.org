/* Minimal anonymous readership measurement. No names, email addresses,
   cookies, IP addresses, referrers, or user-agent strings are stored by the app. */
(() => {
  const base = String(window.MUSK_SIGNAL_API_BASE || "").replace(/\/+$/, "");
  if (!base) return;
  window.muskSignalTrack = (type, path, articleId = "") => {
    const allowed = type === "page_view" || type === "article_view";
    if (!allowed) return;
    const payload = {
      type,
      path: String(path || "/").slice(0, 120),
      article_id: String(articleId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48),
      day: new Date().toISOString().slice(0, 10)
    };
    fetch(`${base}/api/track`, {
      method: "POST",
      mode: "cors",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {});
  };
})();
