<script lang="ts">
	import { Lock, Rocket } from '@lucide/svelte';
	import { ESCAPE_THRUSTERS_KEY } from '$lib/engine/cards';
	import type { Player } from '$lib/engine/types';
	import { spaceNameAt } from '$lib/engine/game';
	import { SHIP_COLORS } from '$lib/ship-colors';
	import { SHIP_ICONS } from '$lib/ship-icons';

	let { player, isActive = false }: { player: Player; isActive?: boolean } = $props();

	const ship = $derived(SHIP_COLORS[player.shipColor]);
	const silhouette = $derived(SHIP_ICONS[player.shipIcon]);
	const Glyph = $derived(silhouette.Icon);
	const hasThrusters = $derived(player.keptCards.includes(ESCAPE_THRUSTERS_KEY));
</script>

<div
	class="panel"
	class:panel--active={isActive}
	class:panel--bankrupt={player.bankrupt}
	style="--ship: {ship.css}; --ship-glow: {ship.glow};"
	data-panel={player.id}
	data-bankrupt={player.bankrupt ? 'true' : null}
>
	<div class="panel__row">
		<span class="panel__dot" aria-hidden="true"></span>
		<span class="panel__glyph" aria-hidden="true"><Glyph size={10} /></span>
		<span class="panel__name">{player.name}</span>
		<span class="panel__credits">
			<span data-credits={player.id}>{player.bankrupt ? '—' : player.credits.toLocaleString('en-US')}</span>
			<span class="panel__unit">CR</span>
		</span>
	</div>
	<div class="panel__row panel__row--sub">
		{#if player.bankrupt}
			<span class="panel__out">Eliminated</span>
		{:else}
			<span class="panel__pos">{spaceNameAt(player.position)}</span>
		{/if}
		{#if hasThrusters && !player.bankrupt}
			<span class="panel__thrusters" data-thrusters title="Holding Escape Thrusters — play while trapped in the Black Hole">
				<Rocket size={9} aria-hidden="true" />
				Thrusters
			</span>
		{/if}
		{#if player.inBlackHole && !player.bankrupt}
			<span class="panel__trap">
				<Lock size={9} aria-hidden="true" />
				Trapped {player.blackHoleTurns}/3
			</span>
		{/if}
	</div>
</div>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding: 5px 8px;
		border: 1px solid oklch(0.32 0.035 262 / 0.8);
		border-radius: 9px;
		background: oklch(0.18 0.028 262 / 0.75);
		transition:
			border-color 0.2s ease,
			box-shadow 0.2s ease,
			background 0.2s ease;
	}

	.panel--active {
		border-color: color-mix(in srgb, var(--ship) 65%, transparent);
		background: color-mix(in srgb, var(--ship) 7%, oklch(0.18 0.028 262 / 0.85));
		box-shadow:
			0 0 14px -4px var(--ship-glow),
			inset 0 0 12px -8px var(--ship-glow);
	}

	.panel--bankrupt {
		opacity: 0.55;
		filter: grayscale(0.65);
	}

	.panel--bankrupt .panel__dot {
		box-shadow: none;
	}

	.panel__out {
		padding: 1px 6px;
		border: 1px solid oklch(0.55 0.16 25 / 0.6);
		border-radius: 999px;
		background: oklch(0.3 0.12 25 / 0.3);
		font-size: 8px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: oklch(0.8 0.14 25);
	}

	.panel__row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.panel__dot {
		width: 7px;
		height: 7px;
		flex-shrink: 0;
		border-radius: 999px;
		background: var(--ship);
		box-shadow: 0 0 6px var(--ship-glow);
	}

	.panel__name {
		overflow: hidden;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: oklch(0.93 0.01 240);
	}

	.panel__credits {
		margin-left: auto;
		display: inline-flex;
		align-items: baseline;
		gap: 3px;
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		color: oklch(0.88 0.06 145);
	}

	.panel__unit {
		font-size: 8px;
		letter-spacing: 0.08em;
		color: oklch(0.62 0.04 145);
	}

	.panel__row--sub {
		justify-content: space-between;
		gap: 4px;
	}

	.panel__pos {
		overflow: hidden;
		font-size: 9px;
		letter-spacing: 0.03em;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: oklch(0.66 0.02 250);
	}

	.panel__trap {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 5px;
		border: 1px solid oklch(0.55 0.16 300 / 0.55);
		border-radius: 999px;
		font-size: 8px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
		color: oklch(0.8 0.14 300);
		background: oklch(0.3 0.1 300 / 0.25);
	}

	.panel__glyph {
		display: inline-flex;
		flex-shrink: 0;
		color: var(--ship);
		opacity: 0.9;
	}

	.panel__thrusters {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 5px;
		border: 1px solid oklch(0.7 0.14 145 / 0.5);
		border-radius: 999px;
		font-size: 8px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
		color: oklch(0.85 0.12 145);
		background: oklch(0.28 0.08 145 / 0.25);
	}
</style>