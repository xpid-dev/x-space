<script lang="ts">
	import { MOTION, type SpecialEffect } from '$lib/choreography';
	import { formatIndex } from '$lib/format';
	import type { Player, Space } from '$lib/engine/types';
	import CelestialIcon from './CelestialIcon.svelte';
	import { getEarthGrantLabel, getSpaceReadout } from './presentation';
	import { sectorColor } from './sector';

	interface Props {
		space: Space;
		players: readonly Player[];
		activePlayerId: number;
		layoutStyle: string;
		effect?: SpecialEffect | null;
		effectPhase?: 'pre' | 'post' | null;
		exitEffect?: SpecialEffect | null;
		flyby?: boolean;
		flightDuration?: number;
		flybyDuration?: number;
	}

	let {
		space,
		players,
		activePlayerId,
		layoutStyle,
		effect = null,
		effectPhase = null,
		exitEffect = null,
		flyby = false,
		flightDuration = MOTION.hop,
		flybyDuration = MOTION.flyby,
	}: Props = $props();
</script>

<article
	class="board-tile"
	class:active={players.some((player) => player.id === activePlayerId)}
	class:captured={effect === 'capture'}
	style={`${layoutStyle};--sector-color:${sectorColor(space.sector)};--flight-duration:${flightDuration}ms;--flyby-duration:${flybyDuration}ms`}
	data-tile-index={space.index}
	data-token-count={players.length}
	aria-label={`Sector ${formatIndex(space.index)}: ${space.name}`}
>
	<div class="tile-ribbon">
		<span class="tile-index">{formatIndex(space.index)}</span>
		<CelestialIcon {space} />
	</div>
	<div class="tile-name">{space.name}</div>
	<div class="tile-readout">{getSpaceReadout(space)}</div>
	<div class="token-dock" role="group" aria-label="2×2 ship docking bay">
		{#each [0, 1, 2, 3] as slot (slot)}
			<span class="dock-slot" data-slot={slot}></span>
		{/each}
	</div>
	{#if effect}
		<div class={`space-effect ${effect} ${effectPhase ?? 'pre'}`} aria-hidden="true">
			<span></span><span></span><span></span>
		</div>
	{/if}
	{#if exitEffect === 'warp'}
		<div class="warp-exit" aria-hidden="true"></div>
	{/if}
	{#if flyby}
		<div class="earth-flyby" aria-hidden="true">{getEarthGrantLabel()}</div>
	{/if}
</article>

<style>
	.board-tile {
		position: relative;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		padding: 5px 5px 6px;
		border: 1px solid var(--border-strong);
		background:
			linear-gradient(135deg, rgba(255, 255, 255, 0.035), transparent 45%),
			var(--card);
		box-shadow: inset 0 1px rgba(233, 238, 251, 0.06), 0 4px 10px rgba(0, 0, 0, 0.25);
		color: var(--foreground);
		isolation: isolate;
	}
	.board-tile::after {
		content: '';
		position: absolute;
		inset: 3px;
		border: 1px solid transparent;
		pointer-events: none;
	}
	.board-tile.active::after {
		border-color: color-mix(in srgb, var(--sector-color) 65%, transparent);
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 19px;
		margin: -1px -1px 3px;
		padding: 1px 4px;
		color: var(--sector-color);
		background: color-mix(in srgb, var(--sector-color) 13%, var(--surface-elevated));
		border-bottom: 1px solid color-mix(in srgb, var(--sector-color) 55%, transparent);
	}
	.tile-index {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.12em;
		font-variant-numeric: tabular-nums;
	}
	.tile-name {
		min-height: 1.1em;
		font-size: 11px;
		font-weight: 600;
		line-height: 1.05;
		overflow-wrap: anywhere;
	}
	.tile-readout {
		margin-top: 2px;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		line-height: 1.1;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.token-dock {
		display: grid;
		grid-template-columns: repeat(2, 24px);
		grid-template-rows: repeat(2, 24px);
		width: 48px;
		height: 48px;
		margin: auto auto 0;
		flex: none;
		opacity: 0.65;
	}
	.dock-slot {
		display: block;
		width: 24px;
		height: 24px;
		border: 1px solid color-mix(in srgb, var(--sector-color) 28%, var(--border));
		background: rgba(3, 8, 17, 0.35);
	}
	.space-effect,
	.warp-exit,
	.earth-flyby {
		position: absolute;
		z-index: 5;
		pointer-events: none;
	}
	.space-effect {
		inset: 0;
		display: grid;
		place-items: center;
	}
	.space-effect span {
		position: absolute;
		width: 42px;
		height: 42px;
		border: 2px solid var(--signal-violet);
		border-radius: 50%;
		animation: effect-ring 750ms ease-out infinite;
	}
	.space-effect.capture span {
		border-color: var(--signal-crimson);
		border-radius: 45%;
		transform: rotate(-20deg);
		animation-duration: 800ms;
	}
	.space-effect span:nth-child(2) { animation-delay: 180ms; }
	.space-effect span:nth-child(3) { animation-delay: 360ms; }
	.space-effect.post span { animation-duration: var(--flight-duration, 250ms); }
	.warp-exit {
		inset: 0;
		border: 2px solid var(--signal-ion);
		border-radius: 50%;
		opacity: 0;
		animation: exit-shock var(--flight-duration, 250ms) ease-out forwards;
	}
	.earth-flyby {
		right: 4px;
		top: 28px;
		padding: 3px 5px;
		color: var(--signal-mint);
		border: 1px solid var(--signal-mint);
		background: var(--card);
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		opacity: 0;
		transform: rotateX(18deg);
		animation: grant-float var(--flyby-duration, 600ms) ease-out forwards;
	}
	@media (max-width: 700px) {
		.board-tile {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 48px;
			grid-template-rows: 17px auto auto;
			align-items: center;
			column-gap: 6px;
			padding: 4px;
		}
		.tile-ribbon {
			grid-column: 1;
			grid-row: 1;
			min-height: 17px;
			margin: 0;
			padding: 1px 3px;
		}
		.tile-name {
			grid-column: 1;
			grid-row: 2;
			min-height: 0;
			font-size: 11px;
			line-height: 1.05;
		}
		.tile-readout {
			grid-column: 1;
			grid-row: 3;
			margin-top: 2px;
			font-size: 9px;
		}
		.tile-index {
			font-size: 10px;
		}
		.token-dock {
			grid-column: 2;
			grid-row: 1 / 4;
			align-self: center;
			margin: 0;
		}
		.earth-flyby {
			right: 52px;
			top: 4px;
			font-size: 9px;
		}
	}
	@keyframes effect-ring {
		from { opacity: 0.9; transform: scale(0.35) rotate(0deg); }
		to { opacity: 0; transform: scale(1.35) rotate(180deg); }
	}
	@keyframes exit-shock {
		from { opacity: 1; transform: scale(0.2); }
		to { opacity: 0; transform: scale(1.2); }
	}
	@keyframes grant-float {
		0% { opacity: 0; transform: translateY(8px) rotateX(18deg); }
		20% { opacity: 1; }
		70% { opacity: 1; transform: translateY(-3px) rotateX(18deg); }
		100% { opacity: 0; transform: translateY(-12px) rotateX(18deg); }
	}
</style>
