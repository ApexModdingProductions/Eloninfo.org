const DATA_URL = "data/news.json";
let allStories = [];
let currentFilter = "all";

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

function safeHttpUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw, window.location.href);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") ? parsed.href : "";
  } catch (_) {
    return "";
  }
}

function storyId(story) {
  return String(story.id || story.url || story.title || "");
}

function articleHref(story) {
  return `article.html?id=${encodeURIComponent(storyId(story))}`;
}

function dateFmt(value) {
  if (!value) return "RECENT";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "RECENT" : date.toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric"
  }).toUpperCase();
}

function fallbackImageFor(story) {
  const category = String(story?.category || "").toLowerCase();
  if (category === "spacex") return "assets/fallback-spacex.svg";
  if (category === "tesla") return "assets/fallback-tesla.svg";
  if (category === "xai") return "assets/fallback-xai.svg";
  return "assets/story-fallback.svg";
}

function safeImageUrl(value, story) {
  const raw = String(value || "").trim();
  const remote = safeHttpUrl(raw);
  if (remote) return remote;
  if (/^assets\/(?:news\/[a-f0-9]{8,40}\.webp|fallback-[a-z]+\.svg|story-fallback\.svg)$/.test(raw)) return raw;
  return fallbackImageFor(story);
}

function imageMarkup(story, className, priority = false) {
  const fallback = fallbackImageFor(story);
  const imageUrl = safeImageUrl(story.image_url, story);
  const alt = story.title ? `Illustration for ${story.title}` : "The Musk Signal story artwork";
  const loading = priority ? "eager" : "lazy";
  const fetchPriority = priority ? 'fetchpriority="high"' : '';
  return `<div class="${className}"><img src="${esc(imageUrl)}" alt="${esc(alt)}" loading="${loading}" decoding="async" ${fetchPriority} onerror="this.onerror=null;this.src='${fallback}'"></div>`;
}

function card(story) {
  return `<a class="story story-link" href="${esc(articleHref(story))}" aria-label="Read briefing: ${esc(story.title)}">
    <div class="story-meta"><span>${esc(story.category || "MUSK WATCH").toUpperCase()}</span><span>${dateFmt(story.published_at)}</span></div>
    ${imageMarkup(story, "story-image")}
    <h3>${esc(story.title || "Untitled briefing")}</h3>
    <p>${esc(story.summary || story.dek || "Open this briefing for the full report.")}</p>
    <div class="story-bottom"><span class="confidence">${esc((story.confidence || "DEVELOPING").toUpperCase())}</span><span class="read-label">READ BRIEFING ↗</span></div>
  </a>`;
}

function render() {
  const filtered = allStories.filter(story => currentFilter === "all" || story.category === currentFilter);
  const lead = document.querySelector("#lead");
  const grid = document.querySelector("#stories");
  const empty = document.querySelector("#empty");

  if (filtered.length > 0) {
    const featured = filtered[0];
    lead.className = "lead-card featured";
    lead.innerHTML = `<a class="lead-hitarea" href="${esc(articleHref(featured))}" aria-label="Read briefing: ${esc(featured.title)}">
      <div class="story-meta"><span><span class="mini-asterisk" aria-hidden="true">✳</span> TOP SIGNAL / ${esc(featured.category || "MUSK WATCH").toUpperCase()}</span><span>${dateFmt(featured.published_at)}</span></div>
      ${imageMarkup(featured, "lead-image-wrap", true)}
      <h3>${esc(featured.title || "Untitled briefing")}</h3>
      <p>${esc(featured.dek || featured.summary || "Open the full briefing for details.")}</p>
      <div class="story-meta lead-bottom"><span>ASSESSMENT: ${esc((featured.confidence || "DEVELOPING").toUpperCase())}</span><span class="read-label">READ FULL BRIEFING ↗</span></div>
    </a>`;
    // All remaining stories appear as supporting cards (minimum design target is 6 supporting + 1 lead).
    grid.innerHTML = filtered.slice(1).map(card).join("");
    empty.hidden = true;
  } else {
    lead.className = "lead-card";
    lead.innerHTML = "<p>No stories are available in this category yet.</p>";
    grid.innerHTML = "";
    empty.hidden = false;
  }

  document.querySelector("#story-count").textContent = `${filtered.length} STORIES INDEXED`;
}

function setFilter(value) {
  currentFilter = value;
  document.querySelectorAll(".filter").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === value);
  });
  render();
}

async function boot() {
  document.getElementById("year").textContent = new Date().getFullYear();

  document.querySelectorAll(".filter").forEach(btn => {
    btn.addEventListener("click", () => setFilter(btn.dataset.filter));
  });

  try {
    const response = await fetch(DATA_URL, { cache: "no-store" });
    if (!response.ok) throw new Error("Failed to load news index");
    const data = await response.json();
    allStories = Array.isArray(data.stories) ? data.stories : [];
    allStories.sort((a, b) => {
      const da = new Date(a.published_at || 0).getTime();
      const db = new Date(b.published_at || 0).getTime();
      return db - da;
    });

    const status = document.getElementById("ticker-status");
    if (status) {
      const count = allStories.length;
      status.textContent = count
        ? `${count} STORIES · LAST UPDATE ${dateFmt(data.generated_at || allStories[0]?.published_at)}`
        : "AWAITING FIRST EDITION";
    }

    render();
  } catch (err) {
    console.error(err);
    document.querySelector("#lead").innerHTML = "<p>Unable to load the briefing. Please refresh.</p>";
    const status = document.getElementById("ticker-status");
    if (status) status.textContent = "SIGNAL INTERRUPTED";
  }
}

boot();
