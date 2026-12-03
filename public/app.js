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
  // Only allow known same-site asset folders; do not accept arbitrary schemes or traversal.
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
    // No six-card limit: every archived story is rendered below the featured item.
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

document.querySelector("#filters").addEventListener("click", event => {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;
  currentFilter = button.dataset.filter;
  document.querySelectorAll(".filter").forEach(item => item.classList.toggle("active", item === button));
  render();
});

fetch(`${DATA_URL}?v=${Date.now()}`, { cache: "no-store" })
  .then(response => {
    if (!response.ok) throw new Error("No briefing data is published yet.");
    return response.json();
  })
  .then(data => {
    allStories = Array.isArray(data.stories) ? data.stories : [];
    document.querySelector("#status").textContent = "SIGNAL ONLINE";
    document.querySelector("#updated").textContent = data.generated_at
      ? `LAST BRIEFING: ${dateFmt(data.generated_at)}`
      : "AWAITING FIRST BRIEFING";
    render();
  })
  .catch(error => {
    document.querySelector("#status").textContent = "EDITION IN PROGRESS";
    document.querySelector("#lead").innerHTML = "<p>The next edition is being prepared. Please check back shortly.</p>";
    document.querySelector("#stories").innerHTML = "";
  });

window.muskSignalTrack?.("page_view", "/");
document.querySelector("#year").textContent = new Date().getFullYear();
