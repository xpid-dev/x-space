<script lang="ts">
	import { EARTH_INDEX } from '$lib/engine/board';
	import type { Player, Space } from '$lib/engine/types';
	import {
		EARTH_MS,
		WARP_EXIT_MS,
		type ChoreographyEffect,
	} from '$lib/components/game/choreography';
	import { ACCENT_VARS } from './accent';
	import CelestialIcon from './CelestialIcon.svelte';
	import type { TileLayout } from './layout';

	interface Props {
		space: Space;
		players: readonly Player[];
		visualPositions: readonly number[];
		activePlayerId: number;
		effect: ChoreographyEffect | null;
		earthEffect: ChoreographyEffect | null;
		layout: TileLayout;
	}

	let {
		space,
		players,
		visualPositions,
		activePlayerId,
		effect,
		earthEffect,
		layout,
	}: Props = $props();

	const DOCK_SLOTS = [0, 1, 2, 3] as const;
</script>

<article
	class="space-tile"
	class:active={players.some(
		(player) => player.id === activePlayerId && visualPositions[player.id] === space.index,
	)}
	style="--space-accent: {ACCENT_VARS[space.accent]}; --desktop-row: {layout.row}; --desktop-column: {layout.column}; --mobile-row: {layout.mobileRow}; --mobile-column: {layout.mobileColumn}; --earth-duration: {EARTH_MS}ms; --warp-exit-duration: {WARP_EXIT_MS}ms;"
	data-space-index={space.index}
	data-space-kind={space.kind}
>
	<header class="tile-header">
		<span class="orbital-index">{String(space.index).padStart(2, '0')}</span>
		<CelestialIcon {space} />
	</header>
	<div class="tile-copy">
		<h3 class:long-name={space.name.length > 13}>{space.name}</h3>
		<p class="readout">{space.readout}</p>
		{#if space.kind === 'property'}
			<span class="rent-line">BASE {space.rents[0]} CR</span>
		{:else if space.kind === 'galaxy'}
			<span class="rent-line">RENT {space.rents[0]}–{space.rents[3]} CR</span>
		{/if}
	</div>
	<div class="token-dock" role="group" aria-label="Ship docking bay">
		{#each DOCK_SLOTS as playerId (playerId)}
			<div class="dock-slot" data-dock-player={playerId}></div>
		{/each}
	</div>
	{#each [effect, earthEffect] as activeEffect, index (index)}
		{#if activeEffect && ((activeEffect.kind === 'warp' && ((activeEffect.phase === 'exit' && space.index === activeEffect.to) || (activeEffect.phase !== 'exit' && space.index === activeEffect.from))) || (activeEffect.kind === 'capture' && space.index === activeEffect.from) || (activeEffect.kind === 'earth' && space.index === activeEffect.from))}
			<div
				class="tile-effect"
				class:warp={activeEffect.kind === 'warp'}
				class:capture={activeEffect.kind === 'capture'}
				class:earth={activeEffect.kind === 'earth'}
				data-effect={activeEffect.kind}
				data-effect-phase={activeEffect.phase ?? 'none'}
				aria-hidden="true"
			>
				<span class="effect-ring"></span>
				<span class="effect-core"></span>
			</div>
		{/if}
	{/each}
	{#if earthEffect && space.index === EARTH_INDEX}
		<div class="earth-badge" aria-hidden="true">{space.readout.split('\n')[0]}</div>
	{/if}
</article>

<style>
	.space-tile {
		position: relative;
		display: flex;
		min-width: 0;
		min-height: 0;
		flex-direction: column;
		overflow: hidden;
		padding: 3px;
		border: 1px solid var(--border-strong);
		border-top: 3px solid var(--space-accent);
		border-radius: 3px;
		background:
			linear-gradient(135deg, rgb(255 255 255 / 3%), transparent 45%),
			var(--card);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 7%), 0 4px 10px rgb(0 0 0 / 25%);
		grid-row: var(--desktop-row);
		grid-column: var(--desktop-column);
		transition: transform 180ms ease, border-color 180ms ease;
	}
	.space-tile.active {
		border-color: var(--space-accent);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 10%), 0 0 0 1px color-mix(in srgb, var(--space-accent) 35%, transparent);
	}
	.tile-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 18px;
		color: var(--space-accent);
	}
	.orbital-index {
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.12em;
	}
	.tile-copy {
		display: flex;
		min-width: 0;
		flex-direction: column;
		gap: 1px;
	}
	h3 {
		margin: 0;
		overflow-wrap: anywhere;
		color: var(--foreground);
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 600;
		line-height: 1.05;
	}
	.readout,
	.rent-line {
		display: block;
		margin: 0;
		font-family: var(--font-mono);
		font-size: 10px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.04em;
		line-height: 1.1;
	}
	.readout {
		color: var(--space-accent);
		letter-spacing: 0;
		white-space: pre;
	}
	.rent-line {
		color: var(--micro-foreground);
		letter-spacing: 0;
		white-space: nowrap;
	}
	.token-dock {
		display: grid;
		grid-template-columns: repeat(2, 26px);
		grid-template-rows: repeat(2, 16px);
		gap: 1px;
		justify-content: center;
		margin-top: auto;
		padding-top: 2px;
		border-top: 1px solid color-mix(in srgb, var(--space-accent) 25%, transparent);
	}
	.dock-slot {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 16px;
	}
	.tile-effect {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
	}
	.effect-ring,
	.effect-core {
		position: absolute;
		border-radius: 50%;
	}
	.effect-ring {
		width: 42px;
		height: 20px;
		border: 2px solid var(--space-accent);
		transform: rotate(-20deg);
		animation: effect-orbit 700ms ease-in-out infinite;
	}
	.effect-core {
		width: 12px;
		height: 12px;
		background: var(--space-accent);
		box-shadow: 0 0 18px var(--space-accent);
		animation: effect-core 700ms ease-in-out infinite;
	}
	.tile-effect.warp .effect-ring {
		border-color: var(--signal-violet);
		box-shadow: 0 0 14px var(--signal-ion);
	}
	.tile-effect.capture .effect-ring {
		border-color: var(--signal-crimson);
		transform: rotate(18deg) scale(1.2);
	}
	.tile-effect.earth .effect-ring,
	.tile-effect.earth .effect-core {
		animation-duration: var(--earth-duration);
	}
	.tile-effect.warp[data-effect-phase='exit'] .effect-ring {
		border-color: var(--signal-ion);
		animation: warp-shockwave var(--warp-exit-duration) ease-out both;
	}
	.earth-badge {
		position: absolute;
		top: 24px;
		left: 50%;
		z-index: 4;
		padding: 3px 5px;
		border: 1px solid var(--signal-mint);
		border-radius: 2px;
		background: var(--card);
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 9px;
		white-space: nowrap;
		transform: translateX(-50%);
		animation: earth-rise var(--earth-duration) ease-out both;
		pointer-events: none;
	}
	@keyframes warp-shockwave {
		0% { opacity: 1; transform: scale(0.25) rotate(-20deg); }
		100% { opacity: 0; transform: scale(1.8) rotate(20deg); }
	}
	@keyframes effect-orbit {
		50% { transform: rotate(20deg) scale(1.15); }
	}
	@keyframes effect-core {
		50% { transform: scale(0.55); opacity: 0.55; }
	}
	@keyframes earth-rise {
		from { opacity: 0; transform: translate(-50%, 8px) rotateX(35deg); }
		30% { opacity: 1; }
		to { opacity: 0; transform: translate(-50%, -18px) rotateX(0); }
	}
	@media (min-width: 601px) and (max-height: 800px) {
		.space-tile { padding: 2px; border-top-width: 2px; }
		.tile-header { min-height: 12px; }
		.tile-header :global(.celestial-icon) { width: 14px; height: 14px; }
		.orbital-index { font-size: 9px; }
		.tile-copy { gap: 0; }
		h3, .readout, .rent-line { line-height: 1; }
		.token-dock { grid-template-rows: repeat(2, 12px); padding-top: 1px; }
		.dock-slot { height: 12px; }
	}
	@media (max-width: 600px) {
		.space-tile {
			min-height: 0;
			padding: 2px;
			border-top-width: 2px;
			grid-row: var(--mobile-row);
			grid-column: var(--mobile-column);
		}
		.tile-header { min-height: 14px; }
		.tile-header :global(.celestial-icon) { width: 15px; height: 15px; }
		.orbital-index { font-size: 9px; }
		h3 { font-size: 12px; line-height: 1; }
		h3.long-name { font-size: 11px; letter-spacing: -0.035em; }
		.tile-copy { gap: 1px; }
		.readout, .rent-line {
			display: block;
			margin: 0;
			font-size: 10px;
			line-height: 1;
		}
		.token-dock {
			grid-template-columns: repeat(2, 12px);
			grid-template-rows: repeat(2, 10px);
			gap: 1px;
			padding-top: 1px;
		}
		.dock-slot { width: 12px; height: 10px; }
		.earth-badge { top: 16px; font-size: 10px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.space-tile, .effect-ring, .effect-core, .earth-badge {
			animation: none;
			transition: none;
		}
		.earth-badge { opacity: 0; }
	}
</style>
