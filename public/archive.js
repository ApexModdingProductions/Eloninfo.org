(() => {
  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
  const safeHttpUrl = value => {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      const parsed = new URL(raw, window.location.href);
      return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "";
    } catch (_) { return ""; }
  };
  const fallbackFor = story => {
    const category = String(story.category || "").toLowerCase();
    if (category === "spacex") return "assets/fallback-spacex.svg";
    if (category === "tesla") return "assets/fallback-tesla.svg";
    if (category === "xai") return "assets/fallback-xai.svg";
    return "assets/story-fallback.svg";
  };
  const imageFor = story => {
    const raw = String(story.image_url || "").trim();
    const remote = safeHttpUrl(raw);
    if (remote) return remote;
    if (/^assets\/news\/[a-f0-9]{8,40}\.webp$/.test(raw)) return raw;
    return fallbackFor(story);
  };
  const dateLabel = value => {
    if (!value || Number.isNaN(new Date(value).getTime())) return "DATE UNAVAILABLE";
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }).format(new Date(value)).toUpperCase();
  };
  let stories = [];
  function render() {
    const query = String($("#archive-search").value || "").trim().toLowerCase();
    const filtered = stories.filter(story => `${story.title || ""} ${story.summary || ""} ${story.category || ""}`.toLowerCase().includes(query));
    $("#archive-count").textContent = `${filtered.length} STORIES IN THE RECORD`;
    if (!filtered.length) {
      $("#archive-stories").innerHTML = stories.length
        ? '<div class="empty-state">No archived stories match that search.</div>'
        : '<div class="empty-state">The archive is being established. The first edition will appear here after the newsroom publishes its opening briefing.</div>';
      return;
    }
    $("#archive-stories").innerHTML = filtered.map(story => {
      const id = String(story.id || "");
      const href = `article.html?id=${encodeURIComponent(id)}`;
      const fallback = fallbackFor(story);
      const image = imageFor(story);
      return `<a class="story story-link" href="${esc(href)}" aria-label="Read briefing: ${esc(story.title || "")}">
        <div class="story-meta"><span>${esc(story.category || "MUSK WATCH").toUpperCase()}</span><span>${dateLabel(story.published_at)}</span></div>
        <div class="story-image"><img src="${esc(image)}" alt="Illustration for ${esc(story.title || "The Musk Signal story")}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${fallback}'"></div>
        <h3>${esc(story.title || "Untitled report")}</h3><p>${esc(story.summary || story.dek || "")}</p>
        <div class="story-bottom"><span class="confidence">${esc((story.confidence || "DEVELOPING").toUpperCase())}</span><span class="read-label">READ BRIEFING ↗</span></div>
      </a>`;
    }).join("");
  }
  async function init() {
    $("#year").textContent = new Date().getFullYear();
    $("#archive-search").addEventListener("input", render);
    try {
      const response = await fetch(`data/news.json?v=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Archive unavailable");
      const data = await response.json();
      stories = Array.isArray(data.stories) ? data.stories.slice().sort((a, b) => String(b.published_at || b.updated_at || "").localeCompare(String(a.published_at || a.updated_at || ""))) : [];
      render();
    } catch (_) {
      $("#archive-count").textContent = "ARCHIVE TEMPORARILY UNAVAILABLE";
      $("#archive-stories").innerHTML = '<div class="empty-state">The story archive is temporarily unavailable. Please try again shortly.</div>';
    }
  }
  init();
  window.muskSignalTrack?.("page_view", "/archive.html");
})();
