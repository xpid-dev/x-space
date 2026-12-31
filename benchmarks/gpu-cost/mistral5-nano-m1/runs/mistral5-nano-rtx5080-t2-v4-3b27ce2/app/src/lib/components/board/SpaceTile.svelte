<script lang="ts">
	import { EARTH_GRANT } from '$lib/engine/board';
	import type { Player, Space } from '$lib/engine/types';
	import { choreography, type SpecialEffect } from '$lib/stores/choreography.svelte';
	import ShipToken from './ShipToken.svelte';
	import SpaceGlyph from './SpaceGlyph.svelte';

	interface Occupant {
		player: Player;
		settled: boolean;
	}

	let {
		space,
		occupants,
		activePlayerId,
		flightPlayer,
		special,
		warpExit,
		earthPulse,
		arrivalPulse,
	}: {
		space: Space;
		occupants: Occupant[];
		activePlayerId: number;
		flightPlayer: number | null;
		special: SpecialEffect | null;
		warpExit: boolean;
		earthPulse: boolean;
		arrivalPulse: number | null;
	} = $props();

	const slots = [0, 1, 2, 3] as const;

	function occupantFor(slot: number): Occupant | undefined {
		return occupants.find((occupant) => occupant.player.id === slot);
	}

	function visualPosition(playerId: number): number {
		return choreography.positions[playerId] ?? space.position;
	}
</script>

<div
	role="gridcell"
	class="space-tile"
	class:corner={space.kind === 'corner'}
	class:earth-pulse={earthPulse && space.position === 0}
	class:warp-active={special?.from === space.position || special?.to === space.position}
	class:capture-active={space.position === 14 && (special?.kind === 'capture' || occupants.some((occupant) => occupant.player.inBlackHole))}
	class:arrival-active={arrivalPulse !== null && occupants.some((occupant) => occupant.player.id === arrivalPulse)}
	data-space-tile={space.position}
	style={`--tile-color: ${space.color}`}
>
	<header class="tile-ribbon">
		<span class="orbital-index">{String(space.position).padStart(2, '0')}</span>
		<span class="tile-glyph"><SpaceGlyph emblem={space.emblem} /></span>
	</header>
	<div class="tile-copy">
		<h3>{space.name}</h3>
		<p>{space.readout}</p>
	</div>
	<div class="token-dock" role="group" aria-label={`Ship docking bay for ${space.name}`}>
		{#each slots as slot (slot)}
			{@const occupant = occupantFor(slot)}
			<div class="dock-slot">
				{#if occupant && occupant.player.id !== flightPlayer}
					<div
						class="token-shell"
						class:active={occupant.player.id === activePlayerId}
						class:captured={occupant.player.inBlackHole}
						data-player-id={occupant.player.id}
						data-position={visualPosition(occupant.player.id)}
						data-settled={occupant.settled ? 'true' : 'false'}
						data-captured={occupant.player.inBlackHole ? 'true' : 'false'}
					>
						<ShipToken
							hull={occupant.player.hull}
							color={occupant.player.livery}
							label={`${occupant.player.name} ${occupant.player.hull} ship`}
							active={occupant.player.id === activePlayerId}
						/>
					</div>
				{/if}
			</div>
		{/each}
	</div>
	{#if special?.kind === 'warp' && (special.from === space.position || special.to === space.position)}
		<span
			class="portal-fx"
			class:exit={special.to === space.position}
			class:waiting={special.to === space.position && !warpExit}
			aria-hidden="true"
		></span>
	{:else if special?.kind === 'capture' && special.from === space.position}
		<span class="portal-fx capture" aria-hidden="true"></span>
	{/if}
	{#if earthPulse && space.position === 0}
		<span class="earth-grant" aria-hidden="true">+{EARTH_GRANT} CR</span>
	{/if}
</div>

<style>
	.space-tile {
		position: relative;
		display: flex;
		min-width: 0;
		min-height: 0;
		flex-direction: column;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background:
			linear-gradient(145deg, rgb(255 255 255 / 3%), transparent 45%),
			var(--card);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 7%), 0 4px 12px rgb(0 0 0 / 25%);
		color: var(--foreground);
		transition: border-color 160ms ease, transform 160ms ease, box-shadow 160ms ease;
	}
	.space-tile:hover {
		z-index: 2;
		border-color: var(--tile-color);
		transform: translateZ(8px);
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 22px;
		padding: 2px 6px;
		background: color-mix(in srgb, var(--tile-color) 22%, var(--surface-elevated));
		border-bottom: 1px solid color-mix(in srgb, var(--tile-color) 65%, var(--border));
		color: var(--tile-color);
	}
	.orbital-index {
		color: var(--foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		letter-spacing: .12em;
	}
	.tile-glyph { width: 18px; height: 18px; }
	.tile-copy { min-height: 0; padding: 4px 6px 2px; }
	.tile-copy h3 {
		margin: 0;
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 600;
		line-height: 1.05;
		letter-spacing: .01em;
	}
	.tile-copy p {
		margin: 3px 0 0;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.15;
		overflow-wrap: anywhere;
		white-space: normal;
	}
	.token-dock {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: 2px;
		min-height: 28px;
		margin: auto 5px 3px;
		padding: 2px;
		border: 1px solid var(--border);
		border-radius: 3px;
		background: rgb(3 8 17 / 65%);
	}
	.dock-slot {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 14px;
	}
	.token-shell { width: 21px; height: 21px; transform-style: preserve-3d; }
	.token-shell.captured { animation: orbital-hover 1800ms ease-in-out infinite; }
	.portal-fx {
		position: absolute;
		inset: 18%;
		border: 2px solid var(--corner-wormhole);
		border-radius: 50%;
		pointer-events: none;
		animation: portal-spin 750ms linear infinite;
		box-shadow: 0 0 14px var(--corner-wormhole);
	}
	.portal-fx.exit {
		inset: 12%;
		visibility: hidden;
		animation: warp-exit 180ms ease-out both;
	}
	.portal-fx.exit.waiting { animation-play-state: paused; }
	.portal-fx.exit:not(.waiting) { visibility: visible; animation-play-state: running; }
	.portal-fx.capture {
		border-color: var(--corner-blackhole);
		box-shadow: 0 0 18px var(--corner-blackhole);
		animation: capture-ring 800ms ease-out both;
	}
	.earth-pulse {
		border-color: var(--corner-earth);
		box-shadow: 0 0 18px color-mix(in srgb, var(--corner-earth) 55%, transparent);
	}
	.warp-active { border-color: var(--corner-wormhole); }
	.capture-active { border-color: var(--corner-blackhole); }
	.arrival-active { animation: arrival-pulse 180ms ease-out; }
	.earth-grant {
		position: absolute;
		z-index: 20;
		top: 26px;
		right: 4px;
		padding: 3px 5px;
		border: 1px solid var(--corner-earth);
		border-radius: 3px;
		background: var(--card);
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		pointer-events: none;
		animation: earth-fly 700ms ease-out both;
	}
	@keyframes portal-spin { to { transform: rotate(360deg) scale(1.08); } }
	@keyframes warp-exit {
		from { opacity: 1; transform: scale(.3); }
		to { opacity: 0; transform: scale(1.55); }
	}
	@keyframes capture-ring {
		0% { opacity: .25; transform: rotate(0deg) scale(.55); }
		45% { opacity: 1; transform: rotate(240deg) scale(1.15); }
		100% { opacity: .65; transform: rotate(720deg) scale(.9); }
	}
	@keyframes orbital-hover {
		0%, 100% { transform: translateY(-2px) rotate(-12deg) translateZ(8px); }
		50% { transform: translateY(2px) rotate(12deg) translateZ(14px); }
	}
	@keyframes earth-fly {
		0% { opacity: 0; transform: translateY(8px) rotateX(15deg); }
		20% { opacity: 1; }
		100% { opacity: 0; transform: translateY(-26px) rotateX(25deg); }
	}
	@keyframes arrival-pulse {
		50% { box-shadow: inset 0 0 20px color-mix(in srgb, var(--tile-color) 35%, transparent); }
	}
	@media (max-width: 899px) {
		.tile-ribbon { min-height: 20px; }
		.tile-copy { padding: 3px 5px 2px; }
		.tile-copy h3 { font-size: 11px; line-height: 1; }
		.tile-copy p { font-size: 9px; line-height: 1.1; }
		.orbital-index { font-size: 10px; }
		.token-dock { min-height: 24px; margin-bottom: 3px; }
	}
	@media (max-width: 599px) {
		.tile-copy h3 { font-size: 12px; }
		.tile-copy p { font-size: 10px; line-height: 1.15; }
		.token-dock { min-height: 32px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.space-tile, .portal-fx, .arrival-active, .token-shell.captured, .earth-grant {
			animation: none;
			transition: none;
		}
		.earth-grant { display: none; }
	}
</style>
