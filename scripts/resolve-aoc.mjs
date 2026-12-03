/**
 * Build-time Advent of Code resolver.
 *
 * Fetches my stars from a private leaderboard's JSON (via its read-only link
 * key) and the list of solution folders from github.com/gamalnhassan/aoc,
 * then writes src/lib/data/aoc.generated.json, which the app imports.
 *
 * Env (put them in .env locally, in the Cloudflare Pages project's variables for deploys):
 *   AOC_LEADERBOARD_ID  a private leaderboard I'm on (my own one's ID is my user ID)
 *   AOC_VIEW_KEY        the `view_key` from that board's read-only link
 *   AOC_USER_ID         my member ID on that leaderboard (defaults to AOC_LEADERBOARD_ID)
 *   GITHUB_TOKEN        optional, avoids GitHub's per-IP rate limit on shared build machines
 *   AOC_STRICT=1        fail instead of falling back to the last result (set for production,
 *                       so a bad key fails the deploy and the live site keeps its stars)
 *
 * Traffic: at most one AoC request per run, and never more often than every 15 min
 * (AoC's guidance); the last result is reused inside that window. Plus one GitHub
 * contents call to see which day folders exist.
 *
 *   node scripts/resolve-aoc.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const YEAR = 2026;
const DAYS = 12; // AoC runs 12 puzzles a year since 2025
const REPO = 'gamalnhassan/aoc';
const MIN_INTERVAL_MS = 15 * 60 * 1000;
const USER_AGENT = 'gnhdev-aoc-stars (personal site build script)';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(__dirname, '../src/lib/data/aoc.generated.json');

// Load .env when running locally (on Cloudflare the vars come from the project
// settings and there's no .env). process.loadEnvFile needs Node ≥ 20.12.
try {
	process.loadEnvFile?.(resolve(__dirname, '../.env'));
} catch {
	// no .env — fine
}

const env = process.env;
const strict = env.AOC_STRICT === '1';

/** @returns {Promise<any | null>} */
async function readPrevious() {
	try {
		return JSON.parse(await readFile(outPath, 'utf8'));
	} catch {
		return null;
	}
}

/** stars per day from the private leaderboard JSON → { [day]: { 1?: ts, 2?: ts } } */
async function fetchStars() {
	const board = env.AOC_LEADERBOARD_ID;
	const user = env.AOC_USER_ID || board;
	if (!board || !env.AOC_VIEW_KEY) throw new Error('AOC_LEADERBOARD_ID / AOC_VIEW_KEY not set');

	// The leaderboard's read-only link key: it never expires and can only read this one board.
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
	const me = data.members?.[user];
	if (!me) throw new Error(`member ${user} not on leaderboard ${board}`);

	/** @type {Record<string, Record<string, number>>} */
	const out = {};
	for (const [day, parts] of Object.entries(me.completion_day_level ?? {})) {
		out[day] = {};
		for (const [part, info] of Object.entries(parts)) out[day][part] = info.get_star_ts;
	}
	return out;
}

/** which `YEAR/day-N` folders exist in the solutions repo → Set of day numbers */
async function fetchSolutionDays() {
	const headers = { 'user-agent': USER_AGENT, accept: 'application/vnd.github+json' };
	if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
	const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${YEAR}`, { headers });
	if (!res.ok) throw new Error(`HTTP ${res.status} from GitHub`);
	const entries = await res.json();
	const days = new Set();
	for (const e of entries) {
		const m = e.type === 'dir' && /^day-(\d+)$/.exec(e.name);
		if (m) days.add(Number(m[1]));
	}
	return days;
}

const prev = await readPrevious();
const now = Date.now();
const fresh = prev?.fetchedAt && now - Date.parse(prev.fetchedAt) < MIN_INTERVAL_MS;

let stars = prev?.raw?.stars ?? {};
/** @type {Set<number> | null} null = unknown: link every solved day by the day-N convention */
let solutionDays = prev?.raw?.solutionDays ? new Set(prev.raw.solutionDays) : null;
let fetchedAt = prev?.fetchedAt ?? null;

if (fresh) {
	console.log('aoc: last fetch < 15 min ago, reusing it');
} else {
	try {
		stars = await fetchStars();
		fetchedAt = new Date(now).toISOString();
		console.log('✓  aoc stars fetched');
	} catch (err) {
		if (strict) {
			console.error('✗  aoc:', err.message);
			process.exit(1);
		}
		console.warn(`⚠︎  aoc: ${err.message} — keeping the last known stars`);
	}
	try {
		solutionDays = await fetchSolutionDays();
	} catch (err) {
		// e.g. GitHub's unauthenticated rate limit on a shared CI IP
		console.warn(
			`⚠︎  aoc: couldn't list solutions (${err.message}) — ` +
				(solutionDays ? 'keeping the last list' : 'linking every solved day')
		);
	}
}

const days = Array.from({ length: DAYS }, (_, i) => {
	const day = i + 1;
	const s = stars[day] ?? {};
	return {
		day,
		// puzzles unlock at midnight US Eastern = 05:00 UTC
		unlocked: now >= Date.UTC(YEAR, 11, day, 5),
		stars: (s[1] ? 1 : 0) + (s[2] ? 1 : 0),
		solution: (solutionDays ? solutionDays.has(day) : s[1] != null)
			? `https://github.com/${REPO}/tree/main/${YEAR}/day-${day}`
			: null
	};
});

const result = {
	year: YEAR,
	fetchedAt,
	repo: `https://github.com/${REPO}/tree/main/${YEAR}`,
	days,
	raw: { stars, solutionDays: solutionDays && [...solutionDays].sort((a, b) => a - b) }
};

await writeFile(outPath, JSON.stringify(result, null, '\t') + '\n');
const total = days.reduce((n, d) => n + d.stars, 0);
console.log(`wrote aoc ${YEAR}: ${total}/${DAYS * 2} stars → src/lib/data/aoc.generated.json`);
