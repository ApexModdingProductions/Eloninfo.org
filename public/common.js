/* Shared helpers for The Musk Signal (front page, archive, article). */
(function () {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  function safeHttpUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      const parsed = new URL(raw, window.location.href);
      return (parsed.protocol === "http:" || parsed.protocol === "https:") ? parsed.href : "";
    } catch (_) { return ""; }
  }

  const FALLBACKS = { spacex: "assets/fallback-spacex.svg", tesla: "assets/fallback-tesla.svg", xai: "assets/fallback-xai.svg" };
  const fallbackImageFor = story => FALLBACKS[String(story?.category || "").toLowerCase()] || "assets/story-fallback.svg";

  function safeImageUrl(value, story) {
    const raw = String(value || "").trim();
    const remote = safeHttpUrl(raw);
    if (remote && /^https?:/i.test(raw)) return remote;
    if (/^assets\/(?:news\/[a-f0-9]{8,40}\.webp|fallback-[a-z]+\.svg|story-fallback\.svg)$/.test(raw)) return raw;
    return fallbackImageFor(story);
  }

  function imageMarkup(story, className, priority = false) {
    const fallback = fallbackImageFor(story);
    const alt = story.title ? `Image for ${story.title}` : "Story image";
    return `<div class="${className}"><img src="${esc(safeImageUrl(story.image_url, story))}" alt="${esc(alt)}" loading="${priority ? "eager" : "lazy"}" decoding="async" ${priority ? 'fetchpriority="high"' : ""} onerror="this.onerror=null;this.src='${fallback}'"></div>`;
  }

  function dateFmt(value, long = false) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return "Recent";
    return new Intl.DateTimeFormat("en-US", {
      month: long ? "long" : "short", day: "numeric", year: "numeric", timeZone: "America/New_York"
    }).format(date);
  }

  function timeAgo(value) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return "";
    const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
    if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `${hours}h ago`;
    return `${Math.round(hours / 24)}d ago`;
  }

  const storyId = story => String(story.id || story.url || story.title || "");
  const articleHref = story => `article.html?id=${encodeURIComponent(storyId(story))}`;

  /* ---- Bias and coverage ------------------------------------------------------------- */
  const LEANS = ["Left", "Lean Left", "Center", "Lean Right", "Right"];
  const LEAN_CLASS = {
    "Left": "l2", "Lean Left": "l1", "Center": "c0", "Lean Right": "r1", "Right": "r2",
    "Balanced": "bal", "Unrated": "un"
  };
  const LEAN_TEXT = {
    "Left": "Left", "Lean Left": "Leans left", "Center": "Center", "Lean Right": "Leans right",
    "Right": "Right", "Balanced": "Balanced", "Unrated": "Unrated"
  };
  const leanClass = lean => LEAN_CLASS[lean] || "un";
  const leanText = lean => LEAN_TEXT[lean] || "Unrated";

  /** Which side group a story belongs to for the bias filter. */
  function leanGroup(story) {
    const lean = story?.bias?.overall_lean;
    if (lean === "Left" || lean === "Lean Left") return "left";
    if (lean === "Right" || lean === "Lean Right") return "right";
    if (lean === "Center" || lean === "Balanced") return "center";
    return "unrated";
  }

  function spectrumMarkup(coverage, large = false) {
    const counts = coverage?.lean_counts || {};
    const rated = LEANS.reduce((sum, lean) => sum + Number(counts[lean] || 0), 0);
    if (!rated) {
      return `<div class="spectrum-empty">No outlets in the lean table covered this yet</div>`;
    }
    const label = LEANS.map(lean => `${lean} ${Number(counts[lean] || 0)}`).join(", ");
    const segments = LEANS.filter(lean => Number(counts[lean] || 0) > 0).map(lean =>
      `<span class="seg ${leanClass(lean)}" style="flex:${Number(counts[lean])}" title="${esc(lean)}: ${Number(counts[lean])} outlet${Number(counts[lean]) === 1 ? "" : "s"}"></span>`
    ).join("");
    const legend = large ? `<div class="spectrum-legend">${LEANS.map(lean =>
      `<span class="${Number(counts[lean] || 0) ? "" : "zero"}"><i class="dot ${leanClass(lean)}"></i>${esc(lean)} <b>${Number(counts[lean] || 0)}</b></span>`).join("")}${Number(counts.Unrated || 0) ? `<span><i class="dot un"></i>Unrated <b>${Number(counts.Unrated)}</b></span>` : ""}</div>` : "";
    return `<div class="spectrum${large ? " large" : ""}" role="img" aria-label="Outlet mix by leaning: ${esc(label)}">${segments}</div>${legend}`;
  }

  function outletChips(story, max = 4) {
    const sources = Array.isArray(story.sources) ? story.sources : [];
    const shown = sources.slice(0, max);
    if (!shown.length) return "";
    const more = (story.coverage?.outlet_count || sources.length) - shown.length;
    return `<div class="outlet-row">${shown.map(source =>
      `<span class="chip"><i class="dot ${leanClass(source.lean)}"></i>${esc(source.publisher || "Outlet")}</span>`).join("")}${more > 0 ? `<span class="chip more">+${more} more</span>` : ""}</div>`;
  }

  /** Compact bias block used on every card; the large variant is used for the headliner. */
  function biasMarkup(story, large = false) {
    const bias = story.bias;
    const coverage = story.coverage;
    if (!bias || !coverage) return "";
    const lean = bias.overall_lean || "Unrated";
    const tone = bias.tone_toward_musk && bias.tone_toward_musk !== "Not assessed" ? bias.tone_toward_musk : "";
    const count = Number(coverage.outlet_count || 0);
    return `<div class="bias${large ? " bias-large" : ""}">
      <div class="bias-head">
        <span class="lean-pill ${leanClass(lean)}">${esc(leanText(lean))}</span>
        ${tone ? `<span class="tone">Tone toward Musk: <b>${esc(tone)}</b></span>` : ""}
        <span class="outlet-count">${count} outlet${count === 1 ? "" : "s"}</span>
      </div>
      ${spectrumMarkup(coverage, large)}
      ${coverage.headline ? `<p class="bias-cover">${esc(coverage.headline)}</p>` : ""}
      ${large && bias.framing_note ? `<p class="bias-note">${esc(bias.framing_note)}</p>` : ""}
      ${outletChips(story, large ? 8 : 4)}
    </div>`;
  }

  function storyCard(story) {
    const lean = story.bias?.overall_lean;
    return `<a class="story story-link" href="${esc(articleHref(story))}" aria-label="Read briefing: ${esc(story.title)}" data-group="${leanGroup(story)}">
      <div class="story-meta"><span>${esc(story.category || "Musk watch")}</span><span>${esc(dateFmt(story.published_at))}</span></div>
      ${imageMarkup(story, "story-image")}
      <h3>${esc(story.title || "Untitled briefing")}</h3>
      <p>${esc(story.summary || story.dek || "Open this briefing for the full report.")}</p>
      ${biasMarkup(story)}
      <div class="story-bottom"><span class="confidence">${esc(story.confidence || "Developing")}</span><span class="read-label">Read briefing ↗</span></div>
    </a>`;
  }

  /** Time until the next midnight/noon Eastern edition, as text. */
  function nextEditionText() {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date());
    const get = type => Number(parts.find(part => part.type === type)?.value || 0);
    const seconds = get("hour") * 3600 + get("minute") * 60 + get("second");
    const target = seconds < 43200 ? 43200 : 86400;
    const diff = target - seconds;
    const h = Math.floor(diff / 3600), m = Math.floor((diff % 3600) / 60);
    return `${h}h ${String(m).padStart(2, "0")}m`;
  }

  window.MS = {
    esc, safeHttpUrl, safeImageUrl, fallbackImageFor, imageMarkup, dateFmt, timeAgo, storyId, articleHref,
    LEANS, leanClass, leanText, leanGroup, spectrumMarkup, outletChips, biasMarkup, storyCard, nextEditionText
  };
})();
