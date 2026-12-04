(() => {
  const { esc, imageMarkup, dateFmt, timeAgo, articleHref, biasMarkup, storyCard, leanGroup, nextEditionText } = window.MS;
  const PAGE_SIZE = 12;
  const $ = selector => document.querySelector(selector);
  let stories = [];
  let category = "all";
  let side = "all";
  let visible = PAGE_SIZE;

  function filtered() {
    return stories.filter(story =>
      (category === "all" || story.category === category) &&
      (side === "all" || leanGroup(story) === side));
  }

  function leadMarkup(story) {
    return `<a class="lead-hitarea" href="${esc(articleHref(story))}" aria-label="Read briefing: ${esc(story.title)}">
      <div class="lead-text">
        <div class="story-meta"><span><span class="mini-asterisk" aria-hidden="true">✳</span> Top signal · ${esc(story.category || "Musk watch")}</span><span>${esc(dateFmt(story.published_at))}${story.published_at ? ` · ${esc(timeAgo(story.published_at))}` : ""}</span></div>
        <h3>${esc(story.title || "Untitled briefing")}</h3>
        <p class="lead-dek">${esc(story.dek || story.summary || "Open the full briefing for details.")}</p>
        ${biasMarkup(story, true)}
        <div class="story-meta lead-bottom"><span class="confidence">${esc(story.confidence || "Developing")}</span><span class="read-label">Read full briefing ↗</span></div>
      </div>
      ${imageMarkup(story, "lead-image-wrap", true)}
    </a>`;
  }

  function render() {
    const list = filtered();
    const lead = $("#lead");
    const grid = $("#stories");
    const more = $("#more");
    const empty = $("#empty");

    if (!list.length) {
      lead.className = "lead-card";
      lead.innerHTML = stories.length
        ? "<p>No stories match these filters. Try another category or lean.</p>"
        : `<p>The first briefing is being prepared. Check back soon; the next one lands in ${esc(nextEditionText())}.</p>`;
      grid.innerHTML = "";
      more.hidden = true;
      empty.hidden = true;
      $("#story-count").textContent = "0 stories indexed";
      return;
    }
    lead.className = "lead-card featured";
    lead.innerHTML = leadMarkup(list[0]);
    const rest = list.slice(1);
    grid.innerHTML = rest.slice(0, visible).map(storyCard).join("");
    more.hidden = rest.length <= visible;
    more.textContent = `Show more stories (${rest.length - visible} left)`;
    empty.hidden = true;
    $("#story-count").textContent = `${list.length} ${list.length === 1 ? "story" : "stories"} indexed`;
    if (rest.length < 6 && side === "all" && category === "all") {
      empty.hidden = false;
      empty.textContent = `More stories are on the way. The next briefing publishes in ${nextEditionText()}.`;
    }
  }

  function bindFilters(containerId, onChange) {
    $(containerId).addEventListener("click", event => {
      const button = event.target.closest("button[data-filter]");
      if (!button) return;
      $(containerId).querySelectorAll(".filter").forEach(item => {
        item.classList.toggle("active", item === button);
        item.setAttribute("aria-pressed", item === button ? "true" : "false");
      });
      onChange(button.dataset.filter);
      visible = PAGE_SIZE;
      render();
    });
  }
  bindFilters("#filters", value => { category = value; });
  bindFilters("#side-filters", value => { side = value; });
  $("#more").addEventListener("click", () => { visible += PAGE_SIZE; render(); });

  function tickCountdown() {
    const node = $("#next-edition");
    if (node) node.textContent = `Next briefing in ${nextEditionText()}`;
  }

  async function load() {
    try {
      const response = await fetch(`data/news.json?v=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("No briefing data is published yet.");
      const data = await response.json();
      stories = Array.isArray(data.stories) ? data.stories : [];
      $("#status").textContent = "Signal online";
      $("#updated").textContent = data.generated_at
        ? `Last briefing: ${dateFmt(data.generated_at)} · ${timeAgo(data.generated_at)}`
        : "Awaiting first briefing";
      if (data.ai_status && data.ai_status !== "ok" && stories.length) {
        const note = $("#edition-note");
        note.hidden = false;
        note.textContent = "AI tone analysis was limited in the latest edition. Cards show outlet-based lean ratings only.";
      }
      render();
    } catch (error) {
      $("#status").textContent = "Edition in progress";
      $("#lead").className = "lead-card";
      $("#lead").innerHTML = `<p>The next edition is being prepared. <button class="filter" id="retry" type="button">Try again</button></p>`;
      $("#stories").innerHTML = "";
      $("#retry")?.addEventListener("click", load);
    }
  }

  tickCountdown();
  setInterval(tickCountdown, 30000);
  load();
  window.muskSignalTrack?.("page_view", "/");
  $("#year").textContent = new Date().getFullYear();
})();
