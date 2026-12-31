<script lang="ts">
	import type { Space } from '$lib/engine/types';
	import { earthGrant, spaceReadout } from './readout';
	import ShipToken from './ShipToken.svelte';
	import SpaceIcon from './SpaceIcon.svelte';
	import { fleetColor } from './fleet';
	import { mobileGridPosition, type EffectView, type TokenView } from './layout';

	let {
		space,
		tokens,
		row,
		column,
		active = false,
		effects = [],
		trapped = false,
	}: {
		space: Space;
		tokens: TokenView[];
		row: number;
		column: number;
		active?: boolean;
		effects?: EffectView[];
		trapped?: boolean;
	} = $props();

	function sectorLabel(space: Space): string {
		return space.colorGroup.replaceAll('-', ' ');
	}
</script>

<article
	class="board-tile"
	class:active
	style={`--row: ${row}; --col: ${column}; --mobile-row: ${mobileGridPosition(space.index).row}; --mobile-col: ${mobileGridPosition(space.index).column}; --space-color: ${space.colorToken};`}
	data-space={space.index}
	data-kind={space.kind}
	data-active={active}
	data-effect={effects.map((view) => view.kind).join(' ') || undefined}
	data-earth={effects.some((view) => view.kind === 'earth')}
	data-trapped={trapped}
>
	<header class="tile-ribbon">
		<span class="sector-index">{String(space.index).padStart(2, '0')}</span>
		<SpaceIcon {space} />
		<span class="sector-label">{sectorLabel(space)}</span>
	</header>
	<div class="tile-body">
		<div class="tile-copy">
			<span class="space-name">{space.name}</span>
			<span class="space-readout">{spaceReadout(space)}</span>
		</div>
		<div class="token-dock" role="group" aria-label={`${space.name} ship dock`}>
			{#each [0, 1, 2, 3] as playerId (playerId)}
				{@const token = tokens.find((candidate) => candidate.player.id === playerId)}
				<div
					class="dock-slot"
					data-dock-player={playerId}
					style={`grid-column: ${playerId % 2 + 1}; grid-row: ${Math.floor(playerId / 2) + 1};`}
				>
					{#if token?.moving}
						<span class="dock-placeholder" aria-hidden="true"></span>
					{:else if token}
						<ShipToken
							hull={token.player.hull}
							color={fleetColor(token.player.id)}
							label={token.player.name}
							playerId={token.player.id}
							position={token.position}
							trapped={token.player.inBlackHole}
							settled={true}
						/>
					{/if}
				</div>
			{/each}
		</div>
	</div>
	{#if active}<span class="active-reticle" aria-hidden="true"></span>{/if}
	{#each effects as view (view.id)}
		{#if view.kind === 'earth'}
			<span class="earth-grant" aria-hidden="true">+{earthGrant(space)} CR</span>
		{:else if view.kind === 'warp'}
			<span class="warp-fx" aria-hidden="true"><i></i><i></i></span>
		{:else if view.kind === 'capture' && !trapped}
			<span class="capture-fx" aria-hidden="true"><i></i></span>
		{:else if view.kind === 'arrival'}
			<span class="arrival-fx" aria-hidden="true"></span>
		{/if}
	{/each}
	{#if trapped}<span class="capture-fx persistent" aria-hidden="true"><i></i></span>{/if}
</article>

<style>
	.board-tile {
		position: relative;
		display: grid;
		grid-row: var(--row);
		grid-column: var(--col);
		grid-template-rows: 18px minmax(0, 1fr);
		min-width: 0;
		min-height: 0;
		padding: 4px;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-top-color: var(--space-color);
		border-radius: 3px;
		background:
			linear-gradient(135deg, rgb(255 255 255 / 4%), transparent 42%),
			var(--card);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 7%), 0 5px 12px rgb(0 0 0 / 28%);
		transform-style: preserve-3d;
		transition: border-color 160ms ease, transform 160ms ease, box-shadow 160ms ease;
	}
	.board-tile:hover {
		z-index: 2;
		border-color: var(--space-color);
		transform: translateZ(10px);
	}
	.board-tile.active {
		border-color: var(--signal-ion);
		box-shadow: inset 0 0 0 1px rgb(75 225 255 / 18%), 0 0 16px rgb(75 225 255 / 12%);
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		color: var(--space-color);
	}
	.sector-index,
	.space-readout {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		letter-spacing: .08em;
	}
	.sector-index {
		font-size: 9px;
		font-weight: 700;
	}
	.sector-label {
		min-width: 0;
		color: var(--micro-foreground);
		font-size: 7px;
		letter-spacing: .08em;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.tile-body {
		position: relative;
		display: block;
		min-width: 0;
		min-height: 0;
	}
	.tile-copy {
		display: flex;
		flex-direction: column;
		gap: 3px;
		width: 100%;
		height: 100%;
		min-width: 0;
		padding-bottom: 36px;
	}
	.space-name {
		color: var(--foreground);
		font-size: clamp(10px, .9vw, 12px);
		font-weight: 600;
		line-height: 1.05;
		overflow-wrap: normal;
		word-break: normal;
		hyphens: none;
	}
	.space-readout {
		color: var(--micro-foreground);
		font-size: 9px;
		line-height: 1.1;
		white-space: normal;
	}
	.token-dock {
		position: absolute;
		right: 0;
		bottom: 0;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		flex: none;
		width: 36px;
		height: 36px;
		padding: 2px;
		border: 1px solid var(--border);
		border-radius: 2px;
		background: rgb(3 8 17 / 65%);
	}
	.dock-slot {
		display: grid;
		place-self: center;
		width: 14px;
		height: 14px;
		perspective: 300px;
	}
	.dock-placeholder {
		display: block;
		width: 100%;
		height: 100%;
	}
	.token-dock :global(.ship-token) {
		place-self: center;
		width: 14px;
		height: 14px;
	}
	.active-reticle {
		position: absolute;
		inset: 2px;
		pointer-events: none;
		border: 1px solid rgb(75 225 255 / 45%);
		clip-path: polygon(0 0, 22% 0, 22% 2px, 0 2px, 0 100%, 2px 100%, 2px 78%, 0 78%, 100% 100%, 78% 100%, 78% calc(100% - 2px), 100% calc(100% - 2px));
	}
	.earth-grant {
		position: absolute;
		z-index: 5;
		top: 22px;
		left: 50%;
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		pointer-events: none;
		animation: earth-badge 650ms ease-out both;
	}
	.warp-fx, .capture-fx {
		position: absolute;
		z-index: 4;
		top: 50%;
		left: 50%;
		width: 54px;
		height: 54px;
		pointer-events: none;
		transform-style: preserve-3d;
	}
	.warp-fx { animation: warp-ring 750ms ease-in-out both; }
	.arrival-fx { position: absolute; inset: 4px; z-index: 3; pointer-events: none; border: 1px solid var(--signal-ion); border-radius: 50%; animation: arrival-pulse 180ms ease-out both; }
	.warp-fx i, .capture-fx i { position: absolute; inset: 0; border: 2px solid var(--signal-violet); border-radius: 50%; box-shadow: 0 0 12px var(--signal-violet); }
	.warp-fx i:last-child { inset: 8px; border-color: var(--signal-ion); }
	.capture-fx { animation: capture-ring 800ms ease-in-out both; }
	.capture-fx.persistent { opacity: .75; animation: capture-hover 4s ease-in-out infinite; }
	.capture-fx i { border-color: var(--signal-crimson); box-shadow: 0 0 14px var(--signal-crimson), inset 0 0 8px var(--signal-amber); }
	.board-tile[data-effect~='earth'], .board-tile[data-earth='true'] { animation: earth-pulse 650ms ease-out; }
	.board-tile[data-effect~='warp'] { animation: warp-pulse 750ms ease-in-out; }
	.board-tile[data-effect~='capture'] { animation: capture-pulse 800ms ease-in-out; }
	.board-tile[data-effect~='arrival'] { animation: arrival-tile 180ms ease-out; }
	@keyframes earth-pulse {
		50% { box-shadow: inset 0 0 22px rgb(79 227 165 / 28%), 0 0 18px rgb(79 227 165 / 25%); }
	}
	@keyframes warp-pulse {
		50% { box-shadow: inset 0 0 24px rgb(143 123 255 / 35%), 0 0 22px rgb(75 225 255 / 25%); }
	}
	@keyframes capture-pulse {
		50% { box-shadow: inset 0 0 26px rgb(255 92 119 / 32%), 0 0 20px rgb(255 184 77 / 22%); }
	}
	@keyframes arrival-pulse {
		0% { opacity: .9; transform: scale(.65); }
		100% { opacity: 0; transform: scale(1.25); }
	}
	@keyframes arrival-tile {
		50% { box-shadow: inset 0 0 18px rgb(75 225 255 / 24%), 0 0 14px rgb(75 225 255 / 20%); }
	}
	@keyframes capture-hover {
		0%, 100% { opacity: .55; transform: translate(-50%, -50%) rotateX(60deg) rotateZ(-20deg) scale(.8); }
		50% { opacity: .85; transform: translate(-50%, -50%) rotateX(60deg) rotateZ(20deg) scale(.9); }
	}
	@keyframes earth-badge {
		0% { opacity: 0; transform: translate(-50%, 8px) translateZ(30px) rotateX(25deg); }
		25% { opacity: 1; }
		100% { opacity: 0; transform: translate(-50%, -22px) translateZ(50px) rotateX(0); }
	}
	@keyframes warp-ring {
		0% { opacity: 0; transform: translate(-50%, -50%) rotateX(65deg) rotateZ(0) scale(.4); }
		40% { opacity: 1; }
		100% { opacity: 0; transform: translate(-50%, -50%) rotateX(65deg) rotateZ(540deg) scale(1.25); }
	}
	@keyframes capture-ring {
		0% { opacity: 0; transform: translate(-50%, -50%) rotateX(60deg) rotateZ(0) scale(1.3); }
		35% { opacity: 1; }
		100% { opacity: 0; transform: translate(-50%, -50%) rotateX(60deg) rotateZ(-420deg) scale(.35); }
	}
	@media (max-width: 599px) {
		.board-tile {
			grid-row: var(--mobile-row);
			grid-column: var(--mobile-col);
			grid-template-rows: 16px minmax(0, 1fr);
			min-height: 124px;
			padding: 3px;
		}
		.board-tile:hover { transform: none; }
		.sector-label { display: none; }
		.space-name { font-size: 10px; }
		.space-readout { font-size: 9px; }
		.tile-copy { padding-bottom: 44px; }
		.token-dock { width: 44px; height: 44px; }
		.dock-slot { width: 16px; height: 16px; }
		.token-dock :global(.ship-token) { width: 16px; height: 16px; }
	}
	@media (min-width: 600px) and (max-width: 999px) {
		.sector-label { display: none; }
	}
	@media (prefers-reduced-motion: reduce) {
		.board-tile,
		.board-tile:hover { transform: none; transition: none; }
		.board-tile[data-effect], .board-tile[data-earth='true'] { animation: none; }
		.earth-grant, .warp-fx, .arrival-fx, .capture-fx:not(.persistent) { display: none; }
		.capture-fx.persistent { display: none; animation: none; transform: none; }
	}
</style>
