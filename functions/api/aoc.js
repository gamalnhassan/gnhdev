/**
 * GET /api/aoc — live Advent of Code stars for the tree (Cloudflare Pages Function).
 *
 * The browser can't call AoC itself (no CORS, and the view key must stay
 * secret), so this does it server-side with the key from the project's
 * environment variables, and caches the answer for 15 minutes (AoC's
 * guidance) in Cloudflare's cache, so visitors don't turn into AoC traffic.
 * The cache is per data centre, which is fine for a personal site.
 *
 * Env (Pages project → Settings → Variables and Secrets): AOC_LEADERBOARD_ID,
 * AOC_VIEW_KEY, optional AOC_USER_ID and GITHUB_TOKEN — see src/lib/aoc/core.js.
 */
import { resolveAoc } from '../../src/lib/aoc/core.js';

const TTL = 15 * 60; // seconds — AoC asks for at most one request per 15 min
const ERROR_TTL = 5 * 60; // also cache failures briefly, so a bad key doesn't hit AoC per visit

/**
 * @param {{ request: Request; env: Record<string, string>; waitUntil: (p: Promise<unknown>) => void }} ctx
 */
export async function onRequestGet({ request, env, waitUntil }) {
	// one cache entry regardless of query string
	const cacheKey = new Request(new URL('/api/aoc', request.url).toString(), { method: 'GET' });
	// @ts-expect-error — `caches.default` is Cloudflare's edge cache
	const cache = /** @type {Cache} */ (caches.default);

	const hit = await cache.match(cacheKey);
	if (hit) return hit;

	let res;
	try {
		const { data } = await resolveAoc(env);
		res = Response.json(data, {
			headers: { 'cache-control': `public, max-age=60, s-maxage=${TTL}` }
		});
	} catch (err) {
		console.error('aoc:', /** @type {Error} */ (err).message);
		res = Response.json(
			{ error: 'stars unavailable' },
			{ status: 503, headers: { 'cache-control': `public, max-age=60, s-maxage=${ERROR_TTL}` } }
		);
	}
	waitUntil(cache.put(cacheKey, res.clone()));
	return res;
}
