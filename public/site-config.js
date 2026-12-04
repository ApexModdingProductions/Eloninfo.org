/* Public website configuration. Everything in this file is visible to site visitors.
   Never put API keys, passwords, GitHub tokens, or other secrets here.

   To add your community invite, set discordInviteUrl to your real Discord invite URL,
   for example: https://discord.gg/your-invite-code
*/
window.MUSK_SIGNAL_API_BASE = "";

window.MUSK_SIGNAL_PUBLIC_CONFIG = Object.freeze({
  // Public operator attribution shown on the About page.
  runBy: "Elon Info",

  // The Discord invite is optional until you are ready to publish it.
  // Accepted invite hosts: discord.gg and discord.com/invite.
  discordInviteUrl: "https://discord.gg/aPzK7J92ye",

  discordButtonLabel: "Join the Discord",

  aboutText: "The Musk Signal is an independent, unofficial news briefing focused on Elon Musk and the companies, products, and decisions connected to him. We bring together reporting from publishers and news indexes, organize related coverage, and publish AI-assisted explainers with links to original sources."
});
