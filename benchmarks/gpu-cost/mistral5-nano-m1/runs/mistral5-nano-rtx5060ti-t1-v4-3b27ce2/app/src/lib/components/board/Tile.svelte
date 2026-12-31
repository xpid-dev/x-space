<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import type { FlightState, SpecialFx } from './choreography';
	import CelestialIcon from './CelestialIcon.svelte';
	import ShipToken from './ShipToken.svelte';

	let {
		space,
		players,
		activePlayerId,
		row,
		column,
		mobileRow,
		mobileColumn,
		fx,
		earthFx,
		flight,
	}: {
		space: Space;
		players: readonly Player[];
		activePlayerId?: number;
		row: number;
		column: number;
		mobileRow: number;
		mobileColumn: number;
		fx: SpecialFx;
		earthFx: boolean;
		flight: FlightState | null;
	} = $props();

	let dockPlayers = $derived(players.filter((player) => player.position === space.index));
	let activeHere = $derived(dockPlayers.some((player) => player.id === activePlayerId));
	let displayName = $derived(space.name.replace(' (GO)', '').replace(' (Jail)', ''));
	let readout = $derived.by(() => {
		if (space.kind === 'property' || space.kind === 'galaxy') return `${space.price} CR`;
		if (space.kind === 'card') return space.deck === 'anomaly' ? 'ANOMALY DECK' : 'SIGNAL DECK';
		if (space.corner === 'earth') return '+200 CR GRANT';
		if (space.corner === 'black-hole') return 'TRAP / ESCAPE';
		return 'WARP · 14 SPACES';
	});
	let kindLabel = $derived.by(() => {
		if (space.kind === 'property') return space.colorGroup.toUpperCase();
		if (space.kind === 'galaxy') return 'WARP GATE';
		if (space.kind === 'card') return space.deck === 'anomaly' ? 'COSMIC EVENT' : 'SUBSPACE';
		if (space.corner === 'earth') return 'MISSION GRANT';
		if (space.corner === 'black-hole') return 'EVENT HORIZON';
		return 'LINKED PORTAL';
	});
</script>

<article
	class="board-tile tile-{space.kind}"
	class:active-space={activeHere}
	class:earth-pulse={earthFx && space.index === 0}
	class:black-hole-pulse={fx?.kind === 'black-hole' && space.index === 14}
	data-space-index={space.index}
	aria-label="{space.name}, sector {space.index}"
	style:--tile-row={row}
	style:--tile-column={column}
	style:--mobile-row={mobileRow}
	style:--mobile-column={mobileColumn}
	style:--tile-color={space.color}
>
	<div class="tile-ribbon">
		<span class="orbital-index">{String(space.index).padStart(2, '0')}</span>
		<div class="celestial-emblem"><CelestialIcon {space} /></div>
		<span class="tile-kind">{kindLabel}</span>
	</div>
	<div class="tile-copy">
		<h3>{displayName}</h3>
		<p>{readout}</p>
	</div>
	<div class="token-dock" role="group" aria-label="2 by 2 ship docking bay">
		{#each dockPlayers as player (player.id)}
			<ShipToken
				hull={player.hull}
				livery={player.livery}
				callsign={player.callsign}
				playerId={player.id}
				position={player.position}
				active={player.id === activePlayerId}
				captured={player.inBlackHole && player.position === 14}
				hidden={flight?.playerId === player.id || ((fx?.kind === 'warp' || fx?.kind === 'black-hole') && player.id === activePlayerId && !flight)}
			/>
		{/each}
	</div>
	{#if fx?.kind === 'black-hole' && space.index === 14}
		<div class="accretion-fx" aria-hidden="true"><i></i><i></i><i></i></div>
	{/if}
	{#if earthFx && space.index === 0}
		<div class="earth-grant" aria-hidden="true">+200 CR</div>
	{/if}
</article>

<style>
	.board-tile {
		position: relative;
		grid-row: var(--tile-row);
		grid-column: var(--tile-column);
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		padding: 5px;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: linear-gradient(145deg, var(--surface-elevated), var(--card) 72%);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 7%), 0 4px 8px rgb(0 0 0 / 28%);
		transform-style: preserve-3d;
		transition: transform 160ms ease, border-color 160ms ease;
	}
	.board-tile:hover { transform: translateZ(5px); border-color: var(--tile-color); }
	.active-space { border-color: var(--signal-ion); box-shadow: inset 0 1px 0 rgb(233 238 251 / 10%), 0 0 10px rgb(75 225 255 / 18%); }
	.tile-ribbon {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 20px;
		margin: -5px -5px 4px;
		padding: 3px 5px;
		border-bottom: 1px solid color-mix(in srgb, var(--tile-color) 55%, transparent);
		background: color-mix(in srgb, var(--tile-color) 14%, var(--card));
		color: var(--tile-color);
	}
	.orbital-index { font: 600 9px/1 var(--font-mono); letter-spacing: .08em; }
	.celestial-emblem { width: 17px; height: 17px; flex: 0 0 17px; }
	.tile-kind { margin-left: auto; overflow: hidden; font: 500 7px/1 var(--font-mono); letter-spacing: .08em; text-overflow: ellipsis; white-space: nowrap; }
	.tile-copy { min-width: 0; }
	.tile-copy h3 { margin: 0; overflow: hidden; color: var(--foreground); font: 600 11px/1.05 var(--font-sans); text-overflow: ellipsis; white-space: nowrap; }
	.tile-copy p { margin: 3px 0 0; color: var(--tile-color); font: 500 8px/1 var(--font-mono); letter-spacing: .04em; white-space: nowrap; }
	.token-dock {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: 1px;
		width: 42px;
		height: 42px;
		margin: auto auto 0;
		padding: 2px;
		border: 1px solid rgb(42 56 82 / 65%);
		border-radius: 3px;
		background: rgb(3 8 16 / 55%);
	}
	.token-dock:empty { opacity: .35; }
	.accretion-fx, .accretion-fx i { position: absolute; inset: 0; pointer-events: none; }
	.accretion-fx i { display: block; margin: auto; border: 2px solid var(--signal-crimson); border-radius: 50%; animation: accretion 800ms ease-out both; }
	.accretion-fx i:nth-child(1) { width: 70%; height: 24%; transform: rotate(-18deg); }
	.accretion-fx i:nth-child(2) { width: 45%; height: 16%; transform: rotate(22deg); animation-delay: 100ms; }
	.accretion-fx i:nth-child(3) { width: 20%; height: 20%; background: var(--signal-crimson); animation-delay: 180ms; }
	.earth-grant { position: absolute; left: 50%; top: 35%; z-index: 4; transform: translate(-50%, -50%); color: var(--signal-mint); font: 700 12px/1 var(--font-mono); text-shadow: 0 0 8px var(--signal-mint); animation: grant-drift 650ms ease-out both; pointer-events: none; }
	.earth-pulse { border-color: var(--signal-mint); }
	@keyframes accretion { from { opacity: 0; scale: .3; } 40% { opacity: 1; } to { opacity: 0; scale: 1.5; } }
	@keyframes grant-drift { from { opacity: 0; transform: translate(-50%, 0) rotateX(35deg); } 30% { opacity: 1; } to { opacity: 0; transform: translate(-50%, -35px) rotateX(0); } }
	@media (max-width: 1000px) and (min-width: 601px) {
		.tile-kind { display: none; }
		.tile-copy h3 { overflow: visible; font-size: 10px; text-overflow: clip; white-space: normal; }
		.token-dock { width: 38px; height: 38px; }
	}
	@media (max-width: 600px) {
		.board-tile { grid-row: var(--mobile-row); grid-column: var(--mobile-column); min-height: 96px; padding: 5px; }
		.tile-ribbon { margin: -6px -6px 5px; padding: 4px 6px; }
		.tile-copy h3 { overflow: visible; font-size: 12px; line-height: 1.1; text-overflow: clip; white-space: normal; }
		.tile-copy p { font-size: 9px; white-space: normal; }
		.tile-kind { display: none; }
		.token-dock { width: 38px; height: 38px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.board-tile, .accretion-fx i, .earth-grant { animation: none; transition: none; transform: none; }
		.earth-grant { display: none; }
	}
</style>
