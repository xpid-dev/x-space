<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import type { DockToken } from "./dock";
	import { hopStyle, type BoardLayout } from "./geometry";
	import type { MotionKind, SpecialBeat } from "./motion";
	import SectorIcon from "./SectorIcon.svelte";
	import ShipToken from "./ShipToken.svelte";

	interface Props {
		space: Space;
		tokens: DockToken[];
		activePlayerId: string;
		movingPlayerId: string | null;
		hopFrom: number | null;
		layout: BoardLayout;
		motionDuration: number;
		effectKind: SpecialBeat;
		effectIndex: number | null;
		arrivalIndex: number | null;
		trappedPlayerId: string | null;
		earthPulse: boolean;
		motionKind: MotionKind;
	}

	let {
		space,
		tokens,
		activePlayerId,
		movingPlayerId,
		hopFrom,
		layout,
		motionDuration,
		effectKind,
		effectIndex,
		arrivalIndex,
		trappedPlayerId,
		earthPulse,
		motionKind,
	}: Props = $props();

	function readout(value: Space): string {
		if (value.kind === "property" || value.kind === "galaxy") return `${value.price} CR`;
		if (value.kind === "card") {
			return value.deck === "anomaly" ? "ANOMALY DECK" : "SUBSPACE LINK";
		}
		if (value.corner === "earth") return "+200 CR GRANT";
		if (value.corner === "black-hole") return "EVENT HORIZON";
		return "WORMHOLE LINK";
	}

	function tokenHop(player: Player): string {
		if (
			player.id !== movingPlayerId ||
			player.id !== activePlayerId ||
			hopFrom === null
		) {
			return "";
		}
		return hopStyle(hopFrom, space.index, layout);
	}

	function isTrapped(player: Player): boolean {
		return player.status.kind === "black-hole" || player.id === trappedPlayerId;
	}
</script>

<article
	class="space-tile"
	class:active={tokens.some((token) => token.player.id === activePlayerId)}
	class:earth-active={earthPulse}
	class:warp-active={effectKind === "warp" && space.index === effectIndex}
	class:warp-exit-active={effectKind === "warp" && arrivalIndex === space.index}
	class:capture-active={effectKind === "capture" && space.index === effectIndex}
	class:arrival-active={arrivalIndex === space.index}
	data-space-index={space.index}
	data-position={space.index}
	data-effect-index={effectIndex}
	style={`--sector-color:${space.color}`}
	aria-label={`Sector ${space.index}: ${space.name}`}
>
	<div class="tile-ribbon">
		<span class="tile-index">{String(space.index).padStart(2, "0")}</span>
		<SectorIcon {space} />
	</div>
	<div class="tile-copy">
		<h3>{space.name}</h3>
		<span class="tile-readout">{readout(space)}</span>
	</div>
	<div class="token-dock" role="group" aria-label={`Ship docking bay ${space.index}`}>
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const token = tokens.find((candidate) => candidate.slot === slot)}
			<div
				class="dock-slot"
				data-slot={slot}
				style={`grid-column:${(slot % 2) + 1};grid-row:${Math.floor(slot / 2) + 1}`}
			>
				{#if token}
					{@const player = token.player}
					<ShipToken
						hull={player.hull}
						color={player.color}
						label={`${player.callsign} at sector ${space.index}`}
						playerId={player.id}
						position={space.index}
						moving={player.id === movingPlayerId}
						hopStyle={tokenHop(player)}
						{motionKind}
						{motionDuration}
						effectKind={effectKind}
						trapped={isTrapped(player)}
					/>
				{/if}
			</div>
		{/each}
	</div>
	{#if earthPulse}
		<span class="earth-grant">+200 CR</span>
	{/if}
</article>

<style>
	.space-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		height: 100%;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: linear-gradient(145deg, var(--surface-elevated), var(--card));
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 5px 12px rgb(0 0 0 / 35%);
		transition: transform 160ms ease, border-color 160ms ease;
	}
	.space-tile.active {
		border-color: var(--signal-ion);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 12%), 0 0 0 1px rgb(75 225 255 / 18%);
	}
	.space-tile.earth-active { border-color: var(--signal-mint); }
	.space-tile.warp-active {
		overflow: visible;
		z-index: 14;
	}
	.space-tile.warp-exit-active {
		overflow: visible;
		z-index: 13;
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 27px;
		padding: 2px 6px;
		border-bottom: 1px solid color-mix(in srgb, var(--sector-color) 55%, transparent);
		background: color-mix(in srgb, var(--sector-color) 12%, var(--card));
		color: var(--sector-color);
	}
	.tile-index,
	.tile-readout {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.08em;
	}
	.tile-index { font-size: 10px; font-weight: 700; }
	.tile-copy { min-width: 0; padding: 5px 6px 2px; }
	.tile-copy h3 {
		margin: 0;
		overflow-wrap: normal;
		word-break: normal;
		font-size: 12px;
		font-weight: 600;
		line-height: 1.05;
	}
	.tile-readout {
		display: block;
		margin-top: 3px;
		color: var(--muted-foreground);
		font-size: 8px;
		line-height: 1.1;
		white-space: nowrap;
	}
	.token-dock {
		position: relative;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 18px);
		gap: 1px;
		place-items: center;
		min-height: 42px;
		margin: auto 5px 4px;
		padding: 2px;
		border: 1px solid var(--border);
		border-radius: 3px;
		background: rgb(3 8 17 / 55%);
	}
	.dock-slot {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
	}
	.token-dock :global(.ship-token) { width: 18px; height: 18px; }
	.space-tile.warp-active::after,
	.space-tile.capture-active::after {
		content: "";
		position: absolute;
		inset: 18%;
		z-index: 7;
		border: 2px solid var(--signal-violet);
		border-radius: 50%;
		pointer-events: none;
		transform-style: preserve-3d;
	}
	.space-tile.warp-active::after {
		animation: portal-open var(--motion-warp) ease-out both;
	}
	.space-tile.capture-active::after {
		inset: 8%;
		border-color: var(--signal-crimson);
		animation: accretion-flare var(--motion-capture) ease-in both;
	}
	.space-tile.warp-exit-active::before {
		content: "";
		position: absolute;
		inset: 12%;
		z-index: 8;
		border: 2px solid var(--signal-ion);
		border-radius: 50%;
		pointer-events: none;
		animation: exit-shockwave var(--motion-arrival) ease-out both;
	}
	.space-tile.arrival-active .token-dock::after {
		content: "";
		position: absolute;
		inset: -5px;
		border: 1px solid var(--signal-ion);
		border-radius: 5px;
		pointer-events: none;
		animation: arrival-pulse var(--motion-arrival) ease-out both;
	}
	.earth-grant {
		position: absolute;
		right: 4px;
		bottom: 34px;
		z-index: 8;
		padding: 3px 5px;
		border: 1px solid var(--signal-mint);
		border-radius: 3px;
		background: var(--card);
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		animation: grant-float var(--motion-earth) ease-out both;
		pointer-events: none;
	}
	@keyframes portal-open {
		0% { opacity: 0; transform: rotateX(65deg) rotateZ(0) scale(0.25); }
		65.333% { opacity: 1; }
		100% { opacity: 0.25; transform: rotateX(20deg) rotateZ(270deg) scale(1.4); }
	}
	@keyframes accretion-flare {
		0% { opacity: 0.4; transform: rotateX(65deg) rotateZ(0) scale(1.5); }
		100% { opacity: 0.8; transform: rotateX(25deg) rotateZ(420deg) scale(0.35); }
	}
	@keyframes exit-shockwave {
		0% { opacity: 0.9; transform: scale(0.25); }
		100% { opacity: 0; transform: scale(1.5); }
	}
	@keyframes arrival-pulse {
		0% { opacity: 0.9; transform: scale(0.8); }
		100% { opacity: 0; transform: scale(1.25); }
	}
	@keyframes grant-float {
		0% { opacity: 0; transform: translateY(8px) rotateX(35deg); }
		25% { opacity: 1; }
		100% { opacity: 0; transform: translateY(-18px) rotateX(0); }
	}
	@media (max-width: 600px) {
		.tile-copy h3 { font-size: 10px; }
		.token-dock {
			grid-template-rows: repeat(2, 24px);
			min-height: 54px;
		}
		.token-dock :global(.ship-token) { width: 24px; height: 24px; }
	}
</style>
