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

function dateFmt(value) {
  if (!value) return "RECENT";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "RECENT" : date.toLocaleDateString("en-US", {
    month: "long", day: "numeric", year: "numeric"
  });
}

function safeTextList(items) {
  return Array.isArray(items) ? items.filter(Boolean) : [];
}

function sourceMarkup(sources) {
  if (!Array.isArray(sources) || !sources.length) return "<p>No source links were attached to this briefing.</p>";
  return sources.map(source => {
    const url = safeHttpUrl(source.url);
    if (!url) return "";
    return `<a class="source-item" href="${esc(url)}" target="_blank" rel="noopener noreferrer"><span>${esc(source.publisher || "Original reporting")}</span><span>OPEN SOURCE ↗</span></a>`;
  }).join("");
}

function renderArticle(story, packageData) {
  const data = packageData || story;
  const sections = safeTextList(data.sections).map(section => {
    const paragraphs = safeTextList(section.paragraphs).map(paragraph => `<p>${esc(paragraph)}</p>`).join("");
    return paragraphs ? `<section class="article-section"><h2>${esc(section.heading || "Reporting details")}</h2>${paragraphs}</section>` : "";
  }).join("");

  const timelineItems = safeTextList(data.timeline);
  const timeline = timelineItems.length ? `<section class="article-section"><h2>Timeline</h2><ol class="timeline">${timelineItems.map(item =>
    `<li><time>${esc(item.date || "Reported sequence")}</time><p>${esc(item.event || "")}</p></li>`
  ).join("")}</ol></section>` : "";

  const points = safeTextList(data.key_points);
  const keyPoints = points.length ? `<section class="article-callout"><h2>Key points</h2><ul>${points.map(point => `<li>${esc(point)}</li>`).join("")}</ul></section>` : "";

  const watchItems = safeTextList(data.what_to_watch);
  const whatToWatch = watchItems.length ? `<section class="article-section"><h2>What to watch next</h2><ul>${watchItems.map(item => `<li>${esc(item)}</li>`).join("")}</ul></section>` : "";

  const category = String(data.category || story.category || "").toLowerCase();
  const fallbackImage = category === "spacex" ? "assets/fallback-spacex.svg" : category === "tesla" ? "assets/fallback-tesla.svg" : category === "xai" ? "assets/fallback-xai.svg" : "assets/story-fallback.svg";
  const rawImage = String(data.image_url || story.image_url || "").trim();
  const imageUrl = safeHttpUrl(rawImage) || (/^assets\/(?:news\/[a-f0-9]{8,40}\.webp|fallback-[a-z]+\.svg|story-fallback\.svg)$/.test(rawImage) ? rawImage : fallbackImage);
  const imageCredit = data.image_credit || story.image_credit || "The Musk Signal editorial artwork";
  const imageSource = safeHttpUrl(data.image_source_url || story.image_source_url);
  const imageCaption = imageSource ? `Image: ${esc(imageCredit)} · <a href="${esc(imageSource)}" target="_blank" rel="noopener noreferrer">Image source ↗</a>` : `Image: ${esc(imageCredit)}`;
  const image = `<figure class="article-image"><img src="${esc(imageUrl)}" alt="${esc(data.title || story.title || "The Musk Signal story artwork")}" loading="eager" decoding="async" fetchpriority="high" onerror="this.onerror=null;this.src='${fallbackImage}'"><figcaption>${imageCaption}</figcaption></figure>`;
  const sources = sourceMarkup(data.sources || story.sources);
  const isLongForm = Array.isArray(data.sections) && data.sections.length > 0;
  const intro = data.summary || story.summary || story.dek || "No summary is available for this archived item.";
  const shortNotice = isLongForm ? "" : `<div class="article-callout"><h2>Archived briefing</h2><p>This story was saved before the long-form newsroom format was introduced. Its original summary and source links are preserved. Future coverage can add a full article package when more source material becomes available.</p></div>`;

  document.title = `${story.title || "Story briefing"} — The Musk Signal`;
  document.querySelector("#article").innerHTML = `
    <div class="article-kicker">${esc(data.category || story.category || "MUSK WATCH").toUpperCase()} · ${dateFmt(data.published_at || story.published_at).toUpperCase()}</div>
    <h1>${esc(data.title || story.title || "Untitled briefing")}</h1>
    <p class="article-deck">${esc(data.dek || story.dek || intro)}</p>
    <div class="article-byline"><span>THE MUSK SIGNAL EDITORIAL DESK</span><span>ASSESSMENT: ${esc((data.confidence || story.confidence || "DEVELOPING").toUpperCase())}</span>${data.word_count ? `<span>${Number(data.word_count).toLocaleString()} WORDS</span>` : ""}</div>
    ${image}
    <section class="article-intro"><p>${esc(intro)}</p></section>
    ${data.why_it_matters || story.why_it_matters ? `<section class="article-callout"><h2>Why it matters</h2><p>${esc(data.why_it_matters || story.why_it_matters)}</p></section>` : ""}
    ${sections}${timeline}${keyPoints}${whatToWatch}${shortNotice}
    <section class="article-section"><h2>Reporting & sources</h2><p class="editorial-note">${esc(data.corroboration_note || story.corroboration_note || "Review the linked publishers for the original reporting and full context.")}</p>${sources}</section>
    <p class="article-disclaimer">Editorial note: This is an AI-assisted synthesis of the linked reporting, not a reproduction of any publisher's article. It may omit context or contain errors. Follow the original sources for full reporting. “Corroborated” describes agreement among the supplied sources; it is not a guarantee of truth.</p>`;
}

async function loadArticle() {
  const id = new URLSearchParams(window.location.search).get("id");
  if (!id) throw new Error("No story ID was provided in this link.");
  const indexResponse = await fetch(`data/news.json?v=${Date.now()}`, { cache: "no-store" });
  if (!indexResponse.ok) throw new Error("The story archive is not available right now.");
  const index = await indexResponse.json();
  const stories = Array.isArray(index.stories) ? index.stories : [];
  const story = stories.find(item => String(item.id || item.url || item.title || "") === id);
  if (!story) throw new Error("This story is not in the current archive.");

  let packageData = story;
  const articlePath = String(story.article_path || "");
  // Only allow the generated data/articles/<hex-id>.json pattern.
  if (/^data\/articles\/[a-f0-9]{8,40}\.json$/.test(articlePath)) {
    try {
      const response = await fetch(`${articlePath}?v=${Date.now()}`, { cache: "no-store" });
      if (response.ok) packageData = await response.json();
    } catch (_) {
      // The archive metadata below remains a useful fallback for older entries.
    }
  }
  renderArticle(story, packageData);
  window.muskSignalTrack?.("article_view", "/article.html", story.id || id);
}

document.querySelector("#year").textContent = new Date().getFullYear();
loadArticle().catch(error => {
  document.querySelector("#article").innerHTML = `<div class="eyebrow">BRIEFING UNAVAILABLE</div><h1>This story is temporarily unavailable.</h1><p class="article-deck">Please return to the front page and try again shortly.</p><a class="back-link" href="index.html#latest">← RETURN TO THE FRONT PAGE</a>`;
});
