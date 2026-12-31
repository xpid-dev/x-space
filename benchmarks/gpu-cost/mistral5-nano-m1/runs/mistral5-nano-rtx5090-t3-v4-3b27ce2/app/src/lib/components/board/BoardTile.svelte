<script lang="ts">
	import { FLYBY_MS, WARP_EXIT_MS } from '$lib/choreography';
	import { EARTH_GRANT, EARTH_INDEX, WARP_DISTANCE } from '$lib/engine/types';
	import type { BoardSpace } from '$lib/engine/types';
	import type { SpecialEffect } from '$lib/stores/game.svelte';
	import type { BoardCell } from './layout';
	import SpaceIcon from './SpaceIcon.svelte';

	interface Props {
		space: BoardSpace;
		cell: BoardCell;
		active: boolean;
		special: SpecialEffect | null;
		flybyNonce: number | null;
	}

	let { space, cell, active, special, flybyNonce }: Props = $props();

	function readout(space: BoardSpace): string {
		if (space.price !== null) return `${space.price} CR`;
		if (space.kind === 'card') return space.deck === 'anomaly' ? 'ANOMALY DECK' : 'SUBSPACE DECK';
		if (space.kind === 'corner' && space.corner === 'earth') return `+${EARTH_GRANT} CR GRANT`;
		if (space.kind === 'corner' && space.group === 'wormhole') return `WARP ${WARP_DISTANCE} SECTORS`;
		return 'EVENT HORIZON';
	}
</script>

<article
	class={`board-tile group-${space.group} ${active ? 'has-active' : ''}`}
	data-space={space.index}
	data-position={space.index}
	style:grid-row={cell.row + 1}
	style:grid-column={cell.column + 1}
>
	<header class="tile-ribbon">
		<span class="orbital-index">{String(space.index).padStart(2, '0')}</span>
		<span class="space-icon-wrap"><SpaceIcon {space} /></span>
	</header>
	<div class="tile-copy">
		<h3>{space.name}</h3>
		<span class="tile-readout">{readout(space)}</span>
	</div>
	<div class="token-dock" role="group" aria-label={`${space.name} ship docking bay`}>
		{#each [0, 1, 2, 3] as slot (slot)}
			<div class="dock-slot" data-dock-slot={slot}></div>
		{/each}
	</div>
	{#if flybyNonce !== null && space.index === EARTH_INDEX}
		{#key flybyNonce}
			<div
				class="flyby-badge"
				style:--flyby-duration={`${FLYBY_MS}ms`}
				aria-hidden="true"
			>
				{`+${EARTH_GRANT} CR`}
			</div>
		{/key}
	{/if}
	{#if special?.type === 'warp' && special.from === space.index}
		{#key special.nonce}
			<div
				class="warp-fx warp-entry"
				style:--fx-delay="0ms"
				style:--fx-duration={`${Math.max(1, special.approachMs)}ms`}
				aria-hidden="true"
			>
				<span class="warp-ring"></span>
				<span class="fx-label">WORMHOLE</span>
			</div>
		{/key}
	{/if}
	{#if special?.type === 'warp' && special.to === space.index}
		{#key special.nonce}
			<div
				class="warp-fx warp-exit"
				style:--fx-delay={`${special.exitDelay}ms`}
				style:--fx-duration={`${WARP_EXIT_MS}ms`}
				aria-hidden="true"
			>
				<span class="warp-ring"></span>
				<span class="fx-label">WARP EXIT</span>
			</div>
		{/key}
	{/if}
	{#if special?.type === 'capture' && special.position === space.index}
		{#key special.nonce}
			<div
				class="capture-fx"
				style:--fx-delay="0ms"
				style:--fx-duration={`${special.duration}ms`}
				aria-hidden="true"
			>
				<span class="capture-ring"></span>
				<span class="fx-label">EVENT HORIZON</span>
			</div>
		{/key}
	{/if}
</article>

<style>
	.board-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: linear-gradient(145deg, var(--surface-elevated), var(--card) 72%);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 4px 10px rgb(0 0 0 / 25%);
		color: var(--space-color, var(--foreground));
		perspective: 500px;
		transition: border-color 160ms ease, transform 160ms ease;
	}
	.board-tile:hover { border-color: var(--space-color); transform: translateZ(3px); }
	.board-tile.has-active { border-color: var(--signal-ion); }
	.tile-ribbon { display: flex; flex: 0 0 20px; align-items: center; justify-content: space-between; gap: 3px; padding: 0 5px; border-bottom: 1px solid color-mix(in srgb, var(--space-color) 45%, var(--border)); background: color-mix(in srgb, var(--space-color) 18%, var(--card)); }
	.orbital-index { color: var(--space-color); font: 600 9px/1 var(--font-mono); letter-spacing: 0.12em; }
	.space-icon-wrap { width: 17px; height: 17px; flex: 0 0 17px; }
	.tile-copy { flex: 0 0 auto; min-width: 0; padding: 4px 5px 0; }
	.tile-copy h3 { overflow-wrap: normal; word-break: normal; hyphens: none; margin: 0; color: var(--foreground); font: 600 10px/1.05 var(--font-sans); letter-spacing: 0.025em; text-transform: uppercase; }
	.tile-readout { display: block; margin-top: 3px; color: var(--space-color); font: 500 7px/1.1 var(--font-mono); letter-spacing: 0.04em; white-space: nowrap; }
	.token-dock { display: grid; flex: 0 0 42px; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 1px; width: calc(100% - 8px); height: 42px; min-height: 42px; margin: auto 4px 4px; padding: 2px; border: 1px solid color-mix(in srgb, var(--space-color) 25%, var(--border)); border-radius: 3px; background: rgb(3 8 17 / 65%); }
	.dock-slot { min-width: 0; min-height: 0; }
	.flyby-badge { position: absolute; z-index: 8; top: 24px; left: 50%; padding: 3px 5px; border: 1px solid var(--signal-mint); border-radius: 3px; background: var(--card); color: var(--signal-mint); font: 700 9px/1 var(--font-mono); white-space: nowrap; animation: flyby var(--flyby-duration, 650ms) ease-out both; pointer-events: none; }
	.warp-fx, .capture-fx { position: absolute; z-index: 7; inset: 0; display: grid; place-items: center; pointer-events: none; }
	.warp-ring, .capture-ring { width: 70%; aspect-ratio: 1; border: 2px solid var(--signal-violet); border-radius: 50%; box-shadow: 0 0 14px var(--signal-violet), inset 0 0 12px var(--signal-violet); animation: warp-ring var(--fx-duration, 300ms) ease-out var(--fx-delay, 0ms) both; }
	.warp-exit .warp-ring { border-color: var(--signal-ion); box-shadow: 0 0 14px var(--signal-ion); animation-name: warp-exit; }
	.capture-ring { border-color: var(--signal-crimson); box-shadow: 0 0 16px var(--signal-crimson), inset 0 0 12px var(--signal-amber); animation: capture-ring var(--fx-duration, 540ms) ease-in var(--fx-delay, 0ms) both; }
	.fx-label { position: absolute; bottom: 5px; padding: 2px 3px; background: var(--card); color: var(--signal-violet); font: 700 7px/1 var(--font-mono); letter-spacing: 0.08em; }
	.capture-fx .fx-label { color: var(--signal-crimson); }
	.warp-exit .fx-label { animation: warp-exit-label var(--fx-duration, 180ms) ease-out var(--fx-delay, 0ms) both; }
	.group-inner-rock { --space-color: var(--sector-inner-rock); }
	.group-red-frontier { --space-color: var(--sector-red-frontier); }
	.group-asteroid-belt { --space-color: var(--sector-asteroid-belt); }
	.group-jovian-system { --space-color: var(--sector-jovian-system); }
	.group-ringed-sector { --space-color: var(--sector-ringed-sector); }
	.group-ice-giants { --space-color: var(--sector-ice-giants); }
	.group-kuiper-edge { --space-color: var(--sector-kuiper-edge); }
	.group-home-orbit { --space-color: var(--sector-home-orbit); }
	.group-galaxy { --space-color: var(--space-galaxy); }
	.group-anomaly { --space-color: var(--space-anomaly); }
	.group-subspace { --space-color: var(--space-subspace); }
	.group-earth { --space-color: var(--corner-earth); }
	.group-wormhole { --space-color: var(--corner-wormhole); }
	.group-black-hole { --space-color: var(--corner-blackhole); }
	.group-red-frontier .orbital-index { color: var(--foreground); }
	@keyframes flyby { 0% { opacity: 0; transform: translate(-50%, 8px) rotateX(35deg); } 25% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -28px) rotateX(0); } }
	@keyframes warp-ring { 0% { opacity: 0; transform: rotateX(65deg) scale(0.25) rotateZ(0); } 35% { opacity: 1; } 100% { opacity: 0; transform: rotateX(20deg) scale(1.35) rotateZ(220deg); } }
	@keyframes warp-exit { 0% { opacity: 0; transform: scale(0.2); } 30% { opacity: 1; } 100% { opacity: 0; transform: scale(1.5); } }
	@keyframes capture-ring { 0% { opacity: 0; transform: rotateX(65deg) scale(1.5); } 40% { opacity: 1; } 100% { opacity: 0; transform: rotateX(25deg) scale(0.2); } }
	@keyframes warp-exit-label { 0% { opacity: 0; } 20% { opacity: 1; } 100% { opacity: 0; } }
	@media (max-width: 699px) {
		.board-tile:hover { transform: none; }
		.tile-ribbon { flex-basis: 17px; padding: 0 4px; }
		.orbital-index { font-size: 8px; }
		.space-icon-wrap { width: 14px; height: 14px; flex-basis: 14px; }
		.tile-copy { padding: 3px 4px 0; }
		.tile-copy h3 { font-size: 10px; line-height: 1.05; }
		.tile-readout { margin-top: 2px; font-size: 7px; }
		.token-dock { width: calc(100% - 6px); height: 42px; min-height: 42px; margin: auto 3px 3px; }
		.fx-label { font-size: 6px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.board-tile, .flyby-badge, .warp-ring, .capture-ring { animation: none; transition: none; transform: none; }
		.flyby-badge, .warp-fx, .capture-fx { display: none; }
	}
</style>
