(() => {
  const { esc, safeHttpUrl, safeImageUrl, fallbackImageFor, dateFmt, leanClass, leanText, spectrumMarkup } = window.MS;
  const list = items => Array.isArray(items) ? items.filter(Boolean) : [];

  function coverageTable(data, story) {
    const sources = list(data.sources || story.sources);
    if (!sources.length) return "<p>No source links were attached to this briefing.</p>";
    return `<div class="coverage-table" role="table" aria-label="Outlets covering this story">${sources.map(source => {
      const url = safeHttpUrl(source.url);
      if (!url) return "";
      const lean = source.lean || "Unrated";
      const detail = source.framing_note || source.title || "";
      return `<a class="coverage-row" role="row" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
        <span class="cr-name" role="cell"><b>${esc(source.publisher || "Original reporting")}</b>${source.note ? `<small>${esc(source.note)}</small>` : ""}</span>
        <span class="cr-lean" role="cell"><span class="lean-pill ${leanClass(lean)}">${esc(leanText(lean))}</span>${source.tone ? `<span class="tone-tag">${esc(source.tone)}</span>` : ""}</span>
        <span class="cr-detail" role="cell">${esc(detail)}</span>
        <span class="cr-open" role="cell" aria-hidden="true">↗</span>
      </a>`;
    }).join("")}</div>`;
  }

  function biasPanel(data, story) {
    const merged = { ...story, ...data, bias: data.bias || story.bias, coverage: data.coverage || story.coverage };
    if (!merged.bias || !merged.coverage) {
      return `<section class="article-callout"><h2>Coverage and bias</h2><p>This story was saved before bias analysis was added, so only its source links are available.</p></section>`;
    }
    const bias = merged.bias;
    const coverage = merged.coverage;
    const loaded = list(bias.loaded_language);
    const method = bias.method === "ai"
      ? "The overall lean and tone are an AI reading of the headlines and excerpts the newsroom collected, so they can be wrong."
      : "The AI analysis was unavailable for this story, so the lean shown comes only from the outlet ratings below.";
    return `<section class="bias-panel" aria-labelledby="bias-title">
      <h2 id="bias-title">Who is covering it, and how</h2>
      <div class="bias-panel-grid">
        <div>
          <div class="bias-kv"><span>Overall lean</span><span class="lean-pill ${leanClass(bias.overall_lean)}">${esc(leanText(bias.overall_lean))}</span></div>
          <div class="bias-kv"><span>Tone toward Musk</span><b>${esc(bias.tone_toward_musk || "Not assessed")}</b></div>
          <div class="bias-kv"><span>Analysis confidence</span><b>${esc(bias.confidence || "Low")}</b></div>
          <div class="bias-kv"><span>Outlets</span><b>${Number(coverage.outlet_count || 0)}</b></div>
        </div>
        <div>
          ${spectrumMarkup(coverage, true)}
          ${coverage.headline ? `<p class="bias-cover">${esc(coverage.headline)}</p>` : ""}
        </div>
      </div>
      ${bias.framing_note ? `<p class="bias-note"><b>How framing differs.</b> ${esc(bias.framing_note)}</p>` : ""}
      ${loaded.length ? `<p class="bias-note"><b>Loaded wording spotted.</b> ${loaded.map(p => `<span class="quote">“${esc(p)}”</span>`).join(" ")}</p>` : ""}
      <p class="method-note">${esc(method)} Outlet leanings are approximate ratings informed by public media-bias sources (AllSides, Ad Fontes Media, Media Bias/Fact Check). They describe an outlet's general positioning, not whether this story is accurate. Outlets that are not in the table are shown as unrated.</p>
    </section>`;
  }

  function renderArticle(story, packageData) {
    const data = packageData || story;
    const sections = list(data.sections).map(section => {
      const paragraphs = list(section.paragraphs).map(paragraph => `<p>${esc(paragraph)}</p>`).join("");
      return paragraphs ? `<section class="article-section"><h2>${esc(section.heading || "Reporting details")}</h2>${paragraphs}</section>` : "";
    }).join("");
    const timelineItems = list(data.timeline);
    const timeline = timelineItems.length ? `<section class="article-section"><h2>Timeline</h2><ol class="timeline">${timelineItems.map(item =>
      `<li><time>${esc(item.date || "Reported sequence")}</time><p>${esc(item.event || "")}</p></li>`).join("")}</ol></section>` : "";
    const points = list(data.key_points);
    const keyPoints = points.length ? `<section class="article-callout"><h2>Key points</h2><ul>${points.map(point => `<li>${esc(point)}</li>`).join("")}</ul></section>` : "";
    const watch = list(data.what_to_watch);
    const whatToWatch = watch.length ? `<section class="article-section"><h2>What to watch next</h2><ul>${watch.map(item => `<li>${esc(item)}</li>`).join("")}</ul></section>` : "";

    const fallbackImage = fallbackImageFor({ category: data.category || story.category });
    const imageUrl = safeImageUrl(data.image_url || story.image_url, story);
    const imageCredit = data.image_credit || story.image_credit || "The Musk Signal artwork";
    const imageSource = safeHttpUrl(data.image_source_url || story.image_source_url);
    const caption = imageSource ? `Image: ${esc(imageCredit)} · <a href="${esc(imageSource)}" target="_blank" rel="noopener noreferrer">Image source ↗</a>` : `Image: ${esc(imageCredit)}`;
    const intro = data.summary || story.summary || story.dek || "No summary is available for this archived item.";
    const hasBrief = list(data.sections).length > 0;
    const title = data.title || story.title || "Untitled briefing";

    document.title = `${title} — The Musk Signal`;
    document.querySelector("#article").innerHTML = `
      <div class="article-kicker">${esc(data.category || story.category || "Musk watch")} · ${esc(dateFmt(data.published_at || story.published_at, true))}</div>
      <h1>${esc(title)}</h1>
      <p class="article-deck">${esc(data.dek || story.dek || intro)}</p>
      <div class="article-byline"><span>The Musk Signal editorial desk</span><span>Assessment: ${esc(data.confidence || story.confidence || "Developing")}</span>${data.word_count ? `<span>${Number(data.word_count).toLocaleString()} words</span>` : ""}</div>
      <figure class="article-image"><img src="${esc(imageUrl)}" alt="${esc(title)}" loading="eager" decoding="async" fetchpriority="high" onerror="this.onerror=null;this.src='${fallbackImage}'"><figcaption>${caption}</figcaption></figure>
      <section class="article-intro"><p>${esc(intro)}</p></section>
      ${biasPanel(data, story)}
      ${data.why_it_matters || story.why_it_matters ? `<section class="article-callout"><h2>Why it matters</h2><p>${esc(data.why_it_matters || story.why_it_matters)}</p></section>` : ""}
      ${sections}${timeline}${keyPoints}${whatToWatch}
      ${hasBrief ? "" : `<div class="article-callout"><h2>Short briefing</h2><p>There was not enough source text to write a full briefing for this story. Open the outlets below for the original reporting.</p></div>`}
      <section class="article-section"><h2>Outlets and sources</h2>${data.corroboration_note || story.corroboration_note ? `<p class="editorial-note">${esc(data.corroboration_note || story.corroboration_note)}</p>` : ""}${coverageTable(data, story)}</section>
      <p class="article-disclaimer">Editorial note: this is an AI-assisted synthesis of the linked reporting, not a reproduction of any publisher's article. It may omit context or contain errors, so follow the original sources for full reporting. “Corroborated” means at least two distinct publishers reported the story; it is not a guarantee of truth.</p>`;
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
    if (/^data\/articles\/[a-f0-9]{8,40}\.json$/.test(articlePath)) {
      try {
        const response = await fetch(`${articlePath}?v=${Date.now()}`, { cache: "no-store" });
        if (response.ok) packageData = await response.json();
      } catch (_) { /* the index entry is a usable fallback */ }
    }
    renderArticle(story, packageData);
    window.muskSignalTrack?.("article_view", "/article.html", story.id || id);
  }

  document.querySelector("#year").textContent = new Date().getFullYear();
  loadArticle().catch(() => {
    document.querySelector("#article").innerHTML = `<div class="article-kicker">Briefing unavailable</div><h1>This story is temporarily unavailable.</h1><p class="article-deck">It may have rolled out of the archive, or the site is mid-update. Return to the front page and try again shortly.</p><a class="back-link" href="index.html#latest">← Back to the front page</a>`;
  });
})();
