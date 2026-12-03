<script lang="ts">
	import { onMount } from 'svelte';
	import Arrow from '$lib/components/Arrow.svelte';
	import type { AocData, AocDay } from '$lib/types';

	// A hand-drawn Christmas tree whose ornaments are my Advent of Code stars:
	// one ornament per day (silver = part 1, gold = both parts), each linking to
	// that day's solution. The topper lights up once every star is collected.
	//
	// It's prerendered with the stars from build time (`initial`), then swaps in
	// live ones from the Pages Function at /api/aoc (cached there for 15 min).
	// If that's unavailable (e.g. `vite dev`, or AoC is down) the build-time
	// stars simply stay.
	let { aoc: initial }: { aoc: AocData } = $props();

	let live = $state<AocData | null>(null);
	const aoc = $derived(live ?? initial);

	onMount(() => {
		const ctrl = new AbortController();
		fetch('/api/aoc', { signal: ctrl.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((data) => {
				if (Array.isArray(data?.days) && data.days.length) live = data;
			})
			.catch(() => {});
		return () => ctrl.abort();
	});

	const total = $derived(aoc.days.reduce((n, d) => n + d.stars, 0));
	const max = $derived(aoc.days.length * 2);
	const allDone = $derived(total === max);

	// tree drawing, in a 100×120 box: three zig-zag tiers, a base line and a trunk
	const TREE = [
		'M50 12 L 30 40 L 40 40 L 22 70 L 34 70 L 12 102',
		'M50 12 L 70 40 L 60 40 L 78 70 L 66 70 L 88 102',
		'M12 102 L 88 102',
		'M44 102 L 44 114 L 56 114 L 56 102'
	];

	// where each day's ornament hangs (same 100×120 box), top to bottom: 1, 2, 3, 3, 3
	const SPOTS: [number, number][] = [
		[50, 31],
		[43, 50],
		[58, 52],
		[36, 64],
		[50, 66],
		[64, 63],
		[34, 82],
		[50, 84],
		[66, 81],
		[26, 96],
		[50, 97],
		[74, 95]
	];

	const STAR =
		'M12 2 L14.9 8.6 L22 9.3 L16.6 14 L18.2 21 L12 17.3 L5.8 21 L7.4 14 L2 9.3 L9.1 8.6 Z';

	function label(d: AocDay) {
		if (!d.unlocked) return `day ${d.day} — not out yet`;
		if (d.stars === 0) return `day ${d.day} — not solved yet`;
		const parts = d.stars === 2 ? 'both parts' : 'part 1';
		return d.solution ? `day ${d.day} — ${parts}, see solution` : `day ${d.day} — ${parts}`;
	}
</script>

<div class="aoc-tree">
	<div class="note hover-accent">
		<!-- external link (GitHub), so there's no route to resolve() -->
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
		<a href={aoc.repo} target="_blank" rel="noopener noreferrer" class="note-text">
			advent of<br />code '{String(aoc.year).slice(2)}<br />
			<span class="count">{total}/{max} ★</span>
		</a>
		<Arrow
			class="note-arrow"
			viewBox="0 0 100 70"
			seed={3}
			scale={2.5}
			paths={[
				// swoops from the text into the branches, with a loop-de-loop on the way
				// (same twirl as the Oat compiler's arrow)
				'M4 50 C 20 50, 36 16, 52 28 C 64 38, 50 58, 38 48 C 26 38, 48 22, 66 28 C 76 32, 84 34, 94 33',
				'M94 33 L 79 26',
				'M94 33 L 80 42'
			]}
		/>
	</div>

	<div class="tree">
		<Arrow
			class="tree-art"
			viewBox="0 0 100 120"
			seed={12}
			scale={2}
			strokeWidth={2}
			paths={TREE}
		/>

		<a
			href="https://adventofcode.com/{aoc.year}"
			target="_blank"
			rel="noopener noreferrer"
			class="ornament topper"
			class:lit={allDone}
			style="left: 50%; top: {(7 / 120) * 100}%"
			aria-label="Advent of Code {aoc.year}"
		>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>
			<span class="tip">{allDone ? 'all stars collected!' : `${total}/${max} stars`}</span>
		</a>

		{#each aoc.days as d, i (d.day)}
			{@const [x, y] = SPOTS[i] ?? [50, 60]}
			{@const href = d.solution ?? undefined}
			<svelte:element
				this={href ? 'a' : 'span'}
				{href}
				target={href ? '_blank' : undefined}
				rel={href ? 'noopener noreferrer' : undefined}
				role={href ? undefined : 'img'}
				class="ornament"
				class:gold={d.stars === 2}
				class:silver={d.stars === 1}
				class:locked={!d.unlocked}
				style="left: {x}%; top: {(y / 120) * 100}%; --delay: {(d.day * 0.37) % 2}s"
				aria-label={label(d)}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>
				<span class="tip" aria-hidden="true">day {d.day}</span>
			</svelte:element>
		{/each}
	</div>
</div>

<style>
	/* Wide screens: hangs in the page's top-right corner, mirroring the tesseract
	   in the top-left. Narrow screens: sits centred above the intro instead. */
	.aoc-tree {
		position: absolute;
		top: 4rem;
		right: 5.5rem;
		display: flex;
		align-items: flex-start;
		gap: 0.25rem;
		color: #b9b6b0;
		z-index: 40;
	}

	@media (max-width: 1400px) {
		.aoc-tree {
			position: static;
			justify-content: center;
			margin: -3rem auto 3.5rem;
		}
	}

	.note {
		display: flex;
		align-items: center;
		gap: 0.1rem;
		margin-top: 3.5rem;
		margin-right: -2.6rem; /* tuck the arrowhead in against the tree's branches */
		transform: rotate(-3deg);
	}

	.note-text {
		font-family: 'Shadows Into Light', ui-sans-serif, cursive;
		font-size: 1.25rem;
		line-height: 1.05;
		text-align: right;
		white-space: nowrap;
		text-shadow: 0 1px 0 rgba(0, 0, 0, 0.4);
		color: inherit;
	}

	.count {
		font-size: 1.05rem;
	}

	.note :global(.note-arrow) {
		flex-shrink: 0;
		width: 78px;
		height: 56px;
	}

	.hover-accent {
		transition: color 0.2s ease;
	}

	.hover-accent:hover {
		color: var(--accent);
	}

	.tree {
		position: relative;
		width: 170px;
		aspect-ratio: 100 / 120;
		color: #6b8f71; /* muted pine, drawn in the same scribbly ink as the arrows */
	}

	.tree :global(.tree-art) {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	/* ornaments ------------------------------------------------------------ */
	.ornament {
		position: absolute;
		width: 17px;
		height: 17px;
		transform: translate(-50%, -50%);
		display: block;
		cursor: default;
	}

	a.ornament {
		cursor: pointer;
	}

	.ornament svg {
		width: 100%;
		height: 100%;
		overflow: visible;
		transition: transform 0.15s cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.ornament:hover svg {
		transform: scale(1.35) rotate(-8deg);
	}

	/* unsolved: an empty outline */
	.ornament path {
		fill: none;
		stroke: #71717a;
		stroke-width: 1.6;
		stroke-linejoin: round;
	}

	/* not released yet: barely there */
	.ornament.locked {
		opacity: 0.3;
	}

	/* AoC's own colours: silver = part 1, gold = both parts */
	.ornament.silver path {
		fill: #9999cc;
		stroke: #9999cc;
	}

	.ornament.gold path,
	.topper.lit path {
		fill: #ffff66;
		stroke: #ffff66;
	}

	.ornament.gold svg,
	.topper.lit svg {
		filter: drop-shadow(0 0 4px rgba(255, 255, 102, 0.6));
		animation: twinkle 2.4s ease-in-out infinite;
		animation-delay: var(--delay, 0s);
	}

	.topper {
		width: 24px;
		height: 24px;
	}

	@keyframes twinkle {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.6;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ornament svg {
			animation: none !important;
		}
	}

	/* hover label: pops out to the left (the tree sits at the right edge) */
	.tip {
		position: absolute;
		bottom: calc(100% + 0.1rem);
		right: calc(100% + 0.3rem);
		font-size: 0.65rem;
		letter-spacing: 0.04em;
		white-space: nowrap;
		color: white;
		text-shadow: 0 0 1px black;
		backdrop-filter: blur(3px) saturate(90%);
		pointer-events: none;
		transform-origin: bottom right;
		opacity: 0;
	}

	.ornament:hover .tip {
		animation: tip-pop 0.2s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
	}

	@keyframes tip-pop {
		from {
			opacity: 0;
			transform: rotate(0deg) translateY(2px);
		}
		to {
			opacity: 1;
			transform: rotate(12deg) translateY(0);
		}
	}
</style>
