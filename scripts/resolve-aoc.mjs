/**
 * Build-time Advent of Code resolver.
 *
 * Writes src/lib/data/aoc.generated.json: the stars the page is prerendered
 * with. In the browser the tree then swaps in live stars from the Pages
 * Function at /api/aoc (functions/api/aoc.js), so this is only the starting
 * point (and what visitors without JS see). Fetch logic: src/lib/aoc/core.js.
 *
 * Env: see core.js. Put them in .env locally, and in the Cloudflare Pages
 * project's variables for deploys.
 *
 * Traffic: at most one AoC request per run, and never more often than every
 * 15 min (AoC's guidance); the last result is reused inside that window. If
 * AoC fails, the last known stars are kept, so a build never breaks on it.
 *
 *   node scripts/resolve-aoc.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { resolveAoc, toAocData, DAYS, YEAR } from '../src/lib/aoc/core.js';

const MIN_INTERVAL_MS = 15 * 60 * 1000;

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(__dirname, '../src/lib/data/aoc.generated.json');

// Load .env when running locally (on Cloudflare the vars come from the project
// settings and there's no .env). process.loadEnvFile needs Node ≥ 20.12.
try {
	process.loadEnvFile?.(resolve(__dirname, '../.env'));
} catch {
	// no .env — fine
}

/** @returns {Promise<any | null>} */
async function readPrevious() {
	try {
		return JSON.parse(await readFile(outPath, 'utf8'));
	} catch {
		return null;
	}
}

const prev = await readPrevious();
const fresh = prev?.fetchedAt && Date.now() - Date.parse(prev.fetchedAt) < MIN_INTERVAL_MS;

let result;
if (fresh) {
	console.log('aoc: last fetch < 15 min ago, reusing it');
	// still recompute so newly unlocked days show up
	result = {
		...toAocData(prev.raw?.stars ?? {}, prev.raw?.solutionDays ?? null, prev.fetchedAt),
		raw: prev.raw
	};
} else {
	try {
		const { data, stars, solutionDays } = await resolveAoc(process.env);
		result = { ...data, raw: { stars, solutionDays } };
		console.log('✓  aoc stars fetched');
	} catch (err) {
		console.warn(`⚠︎  aoc: ${/** @type {Error} */ (err).message} — keeping the last known stars`);
		const raw = prev?.raw ?? { stars: {}, solutionDays: null };
		result = { ...toAocData(raw.stars, raw.solutionDays, prev?.fetchedAt ?? null), raw };
	}
}

await writeFile(outPath, JSON.stringify(result, null, '\t') + '\n');
const total = result.days.reduce((/** @type {number} */ n, /** @type {any} */ d) => n + d.stars, 0);
console.log(`wrote aoc ${YEAR}: ${total}/${DAYS * 2} stars → src/lib/data/aoc.generated.json`);
