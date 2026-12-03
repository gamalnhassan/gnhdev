/**
 * Advent of Code stars → the AocData the tree renders.
 *
 * Shared by the build script (scripts/resolve-aoc.mjs, for the prerendered
 * starting values) and the Cloudflare Pages Function (functions/api/aoc.js,
 * for live values). Plain JS + JSDoc so Node, the Workers runtime and Svelte
 * can all import it without a compile step.
 *
 * Config (env vars):
 *   AOC_LEADERBOARD_ID  a private leaderboard I'm on (my own one's ID is my user ID)
 *   AOC_VIEW_KEY        the `view_key` from that board's read-only link
 *   AOC_USER_ID         my member ID on that leaderboard (defaults to AOC_LEADERBOARD_ID)
 *   GITHUB_TOKEN        optional, avoids GitHub's per-IP rate limit on shared machines
 */

/** @typedef {import('$lib/types').AocData} AocData */
/** @typedef {import('$lib/types').AocDay} AocDay */
/** stars per day → part → unix timestamp it was earned, e.g. { 1: { 1: 1764…, 2: 1764… } } */
/** @typedef {Record<string, Record<string, number>>} Stars */
/**
 * @typedef {object} AocEnv
 * @property {string} [AOC_LEADERBOARD_ID]
 * @property {string} [AOC_VIEW_KEY]
 * @property {string} [AOC_USER_ID]
 * @property {string} [GITHUB_TOKEN]
 */

export const YEAR = 2026;
export const DAYS = 12; // AoC runs 12 puzzles a year since 2025
export const REPO = 'gamalnhassan/aoc';
const USER_AGENT = 'gnhdev-aoc-stars (personal site)';

/**
 * My stars from the private leaderboard JSON, via its read-only view key
 * (never expires, and can only read this one board).
 * @param {AocEnv} env
 * @returns {Promise<Stars>}
 */
export async function fetchStars(env) {
	const board = env.AOC_LEADERBOARD_ID;
	const user = env.AOC_USER_ID || board;
	if (!board || !env.AOC_VIEW_KEY) throw new Error('AOC_LEADERBOARD_ID / AOC_VIEW_KEY not set');

	const url = new URL(`https://adventofcode.com/${YEAR}/leaderboard/private/view/${board}.json`);
	url.searchParams.set('view_key', env.AOC_VIEW_KEY);

	const res = await fetch(url, {
		headers: { 'user-agent': USER_AGENT },
		redirect: 'manual' // a bad key redirects to the login page instead of a 401
	});
	if (!res.ok) throw new Error(`HTTP ${res.status} from AoC (bad view key?)`);
	const data = await res.json().catch(() => {
		throw new Error('AoC did not return JSON (bad view key?)');
	});
	const me = data.members?.[/** @type {string} */ (user)];
	if (!me) throw new Error(`member ${user} not on leaderboard ${board}`);

	/** @type {Stars} */
	const out = {};
	for (const [day, parts] of Object.entries(me.completion_day_level ?? {})) {
		out[day] = {};
		for (const [part, info] of Object.entries(/** @type {Record<string, any>} */ (parts)))
			out[day][part] = info.get_star_ts;
	}
	return out;
}

/**
 * Which `YEAR/day-N` folders exist in the solutions repo.
 * @param {AocEnv} env
 * @returns {Promise<number[]>}
 */
export async function fetchSolutionDays(env) {
	/** @type {Record<string, string>} */
	const headers = { 'user-agent': USER_AGENT, accept: 'application/vnd.github+json' };
	if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
	const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${YEAR}`, { headers });
	if (!res.ok) throw new Error(`HTTP ${res.status} from GitHub`);
	/** @type {{ name: string; type: string }[]} */
	const entries = await res.json();
	const days = [];
	for (const e of entries) {
		const m = e.type === 'dir' ? /^day-(\d+)$/.exec(e.name) : null;
		if (m) days.push(Number(m[1]));
	}
	return days.sort((a, b) => a - b);
}

/**
 * @param {Stars} stars
 * @param {number[] | null} solutionDays null = unknown: link every solved day by the day-N convention
 * @param {string | null} fetchedAt
 * @param {number} [now]
 * @returns {AocData}
 */
export function toAocData(stars, solutionDays, fetchedAt, now = Date.now()) {
	const days = Array.from({ length: DAYS }, (_, i) => {
		const day = i + 1;
		const s = stars[day] ?? {};
		const hasSolution = solutionDays ? solutionDays.includes(day) : s[1] != null;
		return /** @type {AocDay} */ ({
			day,
			// puzzles unlock at midnight US Eastern = 05:00 UTC
			unlocked: now >= Date.UTC(YEAR, 11, day, 5),
			stars: (s[1] ? 1 : 0) + (s[2] ? 1 : 0),
			solution: hasSolution ? `https://github.com/${REPO}/tree/main/${YEAR}/day-${day}` : null
		});
	});
	return { year: YEAR, fetchedAt, repo: `https://github.com/${REPO}/tree/main/${YEAR}`, days };
}

/**
 * Fetch everything and build the AocData. Stars must succeed; the solution
 * list is best-effort (falls back to linking every solved day).
 * @param {AocEnv} env
 * @returns {Promise<{ data: AocData; stars: Stars; solutionDays: number[] | null }>}
 */
export async function resolveAoc(env) {
	const [starsResult, solutionsResult] = await Promise.allSettled([
		fetchStars(env),
		fetchSolutionDays(env)
	]);
	if (starsResult.status === 'rejected') throw starsResult.reason;
	const stars = starsResult.value;
	const solutionDays = solutionsResult.status === 'fulfilled' ? solutionsResult.value : null;
	if (solutionsResult.status === 'rejected')
		console.warn(`⚠︎  aoc: couldn't list solutions (${solutionsResult.reason?.message})`);
	return {
		data: toAocData(stars, solutionDays, new Date().toISOString()),
		stars,
		solutionDays
	};
}
