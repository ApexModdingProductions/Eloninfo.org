(() => {
  const { storyCard, leanGroup } = window.MS;
  const $ = selector => document.querySelector(selector);
  const PAGE_SIZE = 24;
  let stories = [];
  let side = "all";
  let visible = PAGE_SIZE;

  function render() {
    const query = String($("#archive-search").value || "").trim().toLowerCase();
    const list = stories.filter(story =>
      (side === "all" || leanGroup(story) === side) &&
      `${story.title || ""} ${story.summary || ""} ${story.category || ""} ${(story.sources || []).map(s => s.publisher).join(" ")}`.toLowerCase().includes(query));
    $("#archive-count").textContent = `${list.length} ${list.length === 1 ? "story" : "stories"} in the record`;
    const more = $("#archive-more");
    if (!list.length) {
      $("#archive-stories").innerHTML = stories.length
        ? '<div class="empty-state">No archived stories match that search.</div>'
        : '<div class="empty-state">The archive is being established. The first edition will appear here after the newsroom publishes its opening briefing.</div>';
      more.hidden = true;
      return;
    }
    $("#archive-stories").innerHTML = list.slice(0, visible).map(storyCard).join("");
    more.hidden = list.length <= visible;
    more.textContent = `Show more (${list.length - visible} left)`;
  }

  async function init() {
    $("#year").textContent = new Date().getFullYear();
    $("#archive-search").addEventListener("input", () => { visible = PAGE_SIZE; render(); });
    $("#archive-more").addEventListener("click", () => { visible += PAGE_SIZE; render(); });
    $("#side-filters").addEventListener("click", event => {
      const button = event.target.closest("button[data-filter]");
      if (!button) return;
      $("#side-filters").querySelectorAll(".filter").forEach(item => {
        item.classList.toggle("active", item === button);
        item.setAttribute("aria-pressed", item === button ? "true" : "false");
      });
      side = button.dataset.filter;
      visible = PAGE_SIZE;
      render();
    });
    try {
      const response = await fetch(`data/news.json?v=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Archive unavailable");
      const data = await response.json();
      stories = Array.isArray(data.stories)
        ? data.stories.slice().sort((a, b) => String(b.published_at || b.updated_at || "").localeCompare(String(a.published_at || a.updated_at || "")))
        : [];
      render();
    } catch (_) {
      $("#archive-count").textContent = "Archive temporarily unavailable";
      $("#archive-stories").innerHTML = '<div class="empty-state">The story archive is temporarily unavailable. Please try again shortly.</div>';
    }
  }
  init();
  window.muskSignalTrack?.("page_view", "/archive.html");
})();
