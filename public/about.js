(() => {
  const config = window.MUSK_SIGNAL_PUBLIC_CONFIG || {};
  const byline = document.getElementById("about-run-by");
  const description = document.getElementById("about-description");
  const invite = document.getElementById("discord-invite");
  const inviteNote = document.getElementById("discord-unconfigured");
  const buttonLabel = document.getElementById("discord-button-label");
  const year = document.getElementById("year");

  const textValue = (value, fallback) => {
    const text = String(value ?? "").trim();
    return text || fallback;
  };

  function validDiscordInvite(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      const url = new URL(raw);
      const host = url.hostname.toLowerCase();
      const allowedHost = host === "discord.gg" || host === "discord.com";
      const invitePath = host === "discord.gg"
        ? /^\/[A-Za-z0-9-]+\/?$/.test(url.pathname)
        : /^\/invite\/[A-Za-z0-9-]+\/?$/.test(url.pathname);
      return url.protocol === "https:" && allowedHost && invitePath ? url.href : "";
    } catch (_) {
      return "";
    }
  }

  byline.textContent = textValue(config.runBy, "Independent publication");
  description.textContent = textValue(config.aboutText, "The Musk Signal is an independent, unofficial news briefing focused on Elon Musk and the companies connected to him.");
  const discordUrl = validDiscordInvite(config.discordInviteUrl);
  if (discordUrl) {
    invite.href = discordUrl;
    buttonLabel.textContent = textValue(config.discordButtonLabel, "Join the Discord");
    invite.hidden = false;
    inviteNote.hidden = true;
  } else {
    invite.hidden = true;
    inviteNote.hidden = false;
  }

  if (year) year.textContent = String(new Date().getFullYear());
  window.muskSignalTrack?.("page_view", "/about.html");
})();
