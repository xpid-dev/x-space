<script lang="ts">
	import { EARTH_GRANT } from '$lib/engine/game';
	import type { Space } from '$lib/engine/types';
	import type { MotionEffect } from './choreography';
	import SpaceIcon from './SpaceIcon.svelte';

	let {
		space,
		column,
		row,
		active = false,
		effect = 'none',
	}: {
		space: Space;
		column: number;
		row: number;
		active?: boolean;
		effect?: MotionEffect;
	} = $props();
	let words = $derived(space.name.split(' '));

	function readout(space: Space): string {
		if (space.type === 'property' || space.type === 'galaxy') return `${space.price} CR`;
		if (space.type === 'card') return space.deck === 'anomaly' ? 'ANOMALY DECK' : 'SUBSPACE FEED';
		if (space.corner === 'earth') return `+${EARTH_GRANT} MISSION GRANT`;
		if (space.corner === 'black-hole') return 'EVENT HORIZON';
		return 'LINKED WARP GATE';
	}
</script>

<article
	class="space-tile"
	class:active
	data-space={space.index}
	data-effect={effect}
	style={`grid-column: ${column}; grid-row: ${row}; --tile-accent: ${space.accent};`}
>
	<div class="tile-ribbon">
		<span class="tile-index">{String(space.index).padStart(2, '0')}</span>
		<SpaceIcon {space} />
	</div>
	<div class="tile-copy">
		<h3>
			{#each words as word, index (index)}
				<span class:long-word={word.length > 10}>{word}</span>{index < words.length - 1 ? ' ' : ''}
			{/each}
		</h3>
		<p>{readout(space)}</p>
	</div>
	<div
		class="token-dock"
		data-dock={space.index}
		role="group"
		aria-label={`Ship docking bay for ${space.name}`}
	>
		{#each [0, 1, 2, 3] as slot (slot)}
			<span class="dock-slot" data-dock-slot={slot} aria-hidden="true"></span>
		{/each}
	</div>
	{#if effect !== 'none'}
		<div class="tile-fx" aria-hidden="true"><span></span><b></b></div>
	{/if}
</article>

<style>
	.space-tile {
		position: relative;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		background: linear-gradient(145deg, rgba(17, 27, 47, 0.98), rgba(6, 10, 19, 0.98));
		box-shadow: inset 0 1px rgba(233, 238, 251, 0.07), 0 5px 12px rgba(0, 0, 0, 0.28);
		transition: transform 180ms ease, border-color 180ms ease;
	}
	.space-tile::after {
		content: '';
		position: absolute;
		inset: 3px;
		pointer-events: none;
		border-top: 1px solid color-mix(in srgb, var(--tile-accent) 45%, transparent);
	}
	.space-tile.active {
		border-color: var(--tile-accent);
		transform: translateZ(8px);
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 2rem;
		padding: 0 0.4rem;
		color: var(--tile-accent);
		background: color-mix(in srgb, var(--tile-accent) 13%, var(--card));
		border-bottom: 1px solid color-mix(in srgb, var(--tile-accent) 45%, var(--border));
	}
	.tile-index {
		font-family: var(--font-mono);
		font-size: 0.62rem;
		letter-spacing: 0.12em;
	}
	.tile-copy {
		padding: 0.3rem 0.25rem 0;
	}
	.tile-copy h3 {
		margin: 0;
		font-size: clamp(0.7rem, 0.85vw, 0.78rem);
		font-weight: 600;
		line-height: 1.05;
		overflow-wrap: normal;
		word-break: normal;
	}
	.tile-copy p {
		margin: 0.22rem 0 0;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: clamp(0.6rem, 0.62vw, 0.64rem);
		letter-spacing: 0.04em;
		line-height: 1.1;
	}
	.token-dock {
		position: absolute;
		right: 0.3rem;
		bottom: 0.28rem;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		gap: 2px;
		width: 2.15rem;
		height: 2.15rem;
		padding: 2px;
		border: 1px solid var(--border);
		background: rgba(3, 7, 14, 0.72);
	}
	.dock-slot {
		display: block;
		min-width: 0;
		min-height: 0;
	}
	.tile-fx {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.tile-fx {
		transform-style: preserve-3d;
	}
	.tile-fx span,
	.tile-fx b {
		position: absolute;
		inset: 15%;
		border: 2px solid var(--tile-accent);
		border-radius: 50%;
		opacity: 0;
	}
	.tile-fx b {
		display: none;
	}
	[data-effect='earth'] .tile-fx span {
		animation: sector-pulse 650ms ease-out 1;
	}
	[data-effect='wormhole'] .tile-fx span,
	[data-effect='black-hole'] .tile-fx span,
	[data-effect='black-hole-wait'] .tile-fx span {
		animation: sector-pulse 800ms ease-out infinite;
	}
	[data-effect='wormhole-exit'] .tile-fx span {
		animation: sector-pulse 180ms ease-out 1;
	}
	[data-effect='black-hole'] .tile-fx span,
	[data-effect='black-hole-wait'] .tile-fx span {
		border-color: var(--signal-crimson);
		transform: rotate(-25deg) scaleY(0.45);
	}
	[data-effect='wormhole'] .tile-fx b,
	[data-effect='wormhole-exit'] .tile-fx b,
	[data-effect='black-hole'] .tile-fx b,
	[data-effect='black-hole-wait'] .tile-fx b {
		display: block;
	}
	[data-effect='wormhole'] .tile-fx b,
	[data-effect='wormhole-exit'] .tile-fx b {
		border-color: var(--signal-violet);
		box-shadow: inset 0 0 12px var(--signal-ion), 0 0 12px var(--signal-violet);
		animation: wormhole-spin 850ms linear infinite;
	}
	[data-effect='black-hole'] .tile-fx b,
	[data-effect='black-hole-wait'] .tile-fx b {
		inset: 22% 8%;
		border-color: var(--signal-crimson);
		box-shadow: inset 0 0 10px var(--signal-amber), 0 0 10px var(--signal-crimson);
		animation: accretion-flare 800ms ease-in-out infinite;
	}
	@keyframes sector-pulse {
		0% { opacity: 0.9; transform: scale(0.45); }
		100% { opacity: 0; transform: scale(1.35); }
	}
	@keyframes wormhole-spin {
		0% { opacity: 0.35; transform: rotateX(62deg) rotateZ(0deg) scale(0.7); }
		50% { opacity: 1; transform: rotateX(62deg) rotateZ(180deg) scale(1.1); }
		100% { opacity: 0.35; transform: rotateX(62deg) rotateZ(360deg) scale(0.7); }
	}
	@keyframes accretion-flare {
		0%, 100% { opacity: 0.45; transform: rotate(-25deg) rotateX(58deg) scale(0.65); }
		50% { opacity: 1; transform: rotate(-25deg) rotateX(58deg) scale(1.15); }
	}

@media (max-width: 600px) {
	.space-tile {
		min-height: 7rem;
	}
	.tile-ribbon {
		height: 1.25rem;
		padding: 0 0.25rem;
	}
	.tile-index {
		font-size: 0.52rem;
	}
	.tile-copy {
		padding: 0.2rem 0.2rem 2.15rem;
	}
	.tile-copy h3 {
		font-size: 0.65rem;
		line-height: 1;
		overflow-wrap: anywhere;
		hyphens: auto;
	}
	.tile-copy h3 .long-word {
		font-size: 0.52rem;
	}
	.tile-copy p {
		margin-top: 0.15rem;
		font-size: 0.56rem;
		line-height: 1;
	}
	.token-dock {
		right: 0.2rem;
		bottom: 0.2rem;
		gap: 1px;
		width: 2.15rem;
		height: 2.15rem;
		padding: 1px;
	}
}

@media (prefers-reduced-motion: reduce) {
	.space-tile,
	.tile-fx span,
	.tile-fx b {
		animation: none;
		transition: none;
	}
}
</style>
