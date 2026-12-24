/**
 * Where the leaderboard API lives (the Cloudflare Worker in leaderboard/). Empty = leaderboards switched off:
 * the game still runs and keeps local personal bests. For local testing, add ?lb=http://localhost:8787 to the
 * page URL (see leaderboard/README.md); ?lb=off switches the leaderboards off (the footage capture uses it, so
 * recording never touches the live boards).
 */
export const LEADERBOARD_API = 'https://starfighter-leaderboard.starfighter-leaderboard.workers.dev';

export function leaderboardApi() {
  try {
    const override = new URLSearchParams(window.location.search).get('lb');
    if (override === 'off') return '';
    if (override && /^https?:\/\/[^\s]+$/.test(override)) return override.replace(/\/+$/, '');
  } catch {
    /* no window.location in tests */
  }
  return LEADERBOARD_API.replace(/\/+$/, '');
}
