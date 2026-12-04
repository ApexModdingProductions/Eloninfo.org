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
  if (!Array.isArray(sources) || !sources.length) {
    return "<p>No source links were attached to this briefing.</p>";
  }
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
  const timeline = timelineItems.length
    ? `<section class="article-section"><h2>Timeline</h2><ol class="timeline">${timelineItems.map(item =>
        `<li><time>${esc(item.date || "Reported sequence")}</time><p>${esc(item.event || "")}</p></li>`
      ).join("")}</ol></section>`
    : "";

  const points = safeTextList(data.key_points);
  const keyPoints = points.length
    ? `<section class="article-callout"><h2>Key points</h2><ul>${points.map(point => `<li>${esc(point)}</li>`).join("")}</ul></section>`
    : "";

  const watchItems = safeTextList(data.what_to_watch);
  const whatToWatch = watchItems.length
    ? `<section class="article-section"><h2>What to watch next</h2><ul>${watchItems.map(item => `<li>${esc(item)}</li>`).join("")}</ul></section>`
    : "";

  // Why it matters — the importance summary the user asked for at the bottom
  const whyItMatters = data.why_it_matters || data.importance || data.impact || "";
  const importanceBlock = whyItMatters
    ? `<div class="article-importance"><h2>Why it matters</h2><p>${esc(whyItMatters)}</p></div>`
    : "";

  const category = String(data.category || story.category || "").toLowerCase();
  const fallbackImage = category === "spacex" ? "assets/fallback-spacex.svg"
    : category === "tesla" ? "assets/fallback-tesla.svg"
    : category === "xai" ? "assets/fallback-xai.svg"
    : "assets/story-fallback.svg";

  const rawImage = String(data.image_url || story.image_url || "").trim();
  const imageUrl = safeHttpUrl(rawImage) || (/^assets\/(?:news\/[a-f0-9]{8,40}\.webp|fallback-[a-z]+\.svg|story-fallback\.svg)$/.test(rawImage) ? rawImage : fallbackImage);
  const imageCredit = data.image_credit || story.image_credit || "The Musk Signal editorial artwork";
  const imageSource = safeHttpUrl(data.image_source_url || story.image_source_url);
  const imageCaption = imageSource
    ? `Image: ${esc(imageCredit)} · <a href="${esc(imageSource)}" target="_blank" rel="noopener noreferrer">Image source ↗</a>`
    : `Image: ${esc(imageCredit)}`;

  // Image placed directly under title/deck/byline (top third of the reading experience)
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
    <div class="article-byline">
      <span>THE MUSK SIGNAL EDITORIAL DESK</span>
      <span>ASSESSMENT: ${esc((data.confidence || story.confidence || "DEVELOPING").toUpperCase())}</span>
      ${data.word_count ? `<span>${Number(data.word_count).toLocaleString()} WORDS</span>` : ""}
    </div>
    ${image}
    <div class="article-intro">${esc(intro)}</div>
    ${shortNotice}
    ${keyPoints}
    ${sections}
    ${timeline}
    ${whatToWatch}
    ${importanceBlock}
    <section class="article-section">
      <h2>Sources</h2>
      ${sources}
    </section>
    <p class="article-disclaimer">The Musk Signal is an independent, unofficial news aggregation project. It is not affiliated with Elon Musk or any company associated with him. AI-generated summaries can contain errors; always consult the linked original reporting.</p>
  `;
}

async function boot() {
  document.getElementById("year").textContent = new Date().getFullYear();

  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  if (!id) {
    document.querySelector("#article").innerHTML = "<p>No story selected. <a href='index.html'>Return to the front page</a>.</p>";
    return;
  }

  try {
    const indexRes = await fetch("data/news.json", { cache: "no-store" });
    if (!indexRes.ok) throw new Error("Index unavailable");
    const index = await indexRes.json();
    const stories = Array.isArray(index.stories) ? index.stories : [];
    const story = stories.find(s => String(s.id || s.url || s.title) === id);

    if (!story) {
      document.querySelector("#article").innerHTML = "<p>Story not found. <a href='index.html'>Return to the front page</a>.</p>";
      return;
    }

    let packageData = null;
    if (story.article_path) {
      try {
        const pkgRes = await fetch(story.article_path, { cache: "no-store" });
        if (pkgRes.ok) packageData = await pkgRes.json();
      } catch (_) { /* fall back to index data */ }
    }

    renderArticle(story, packageData);
  } catch (err) {
    console.error(err);
    document.querySelector("#article").innerHTML = "<p>Unable to load this briefing. <a href='index.html'>Return to the front page</a>.</p>";
  }
}

boot();
