<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import { cn, pad2 } from "$lib/utils";
	import { EMBLEMS, PLAYER_LIVERIES, emblemKindFor, ribbonVar } from "./art";
	import FleetToken from "./FleetToken.svelte";
	import { isCorner } from "./geometry";

	export type TileHighlight = "none" | "land" | "warp" | "capture";

	let {
		space,
		players,
		hidePlayerId = null,
		activePlayerId = null,
		highlight = "none",
		style,
	}: {
		space: Space;
		players: readonly Player[];
		hidePlayerId?: number | null;
		activePlayerId?: number | null;
		highlight?: TileHighlight;
		style?: string;
	} = $props();

	const emblem = $derived(EMBLEMS[emblemKindFor(space)]);
	const readout = $derived(readoutFor(space));
	const corner = $derived(isCorner(space.index));

	function occupantFor(slot: number): Player | undefined {
		return players.find((player) => player.pos === space.index && player.id === slot);
	}

	function liveryFor(playerId: number): string {
		return PLAYER_LIVERIES[playerId] ?? "var(--signal-ion)";
	}

	function readoutFor(target: Space): string {
		switch (target.kind) {
			case "earth":
				return "+200 CR GRANT";
			case "wormhole":
				return target.warpGrantsEarth
					? `WARP → ${pad2(target.warpTo)} · +200`
					: `WARP → ${pad2(target.warpTo)}`;
			case "blackhole":
				return "EVENT HORIZON";
			case "anomaly":
				return "ANOMALY DECK";
			case "subspace":
				return "SUBSPACE DECK";
			case "galaxy":
			case "property":
				return `${target.price} CR`;
		}
	}
</script>

<article
	class={cn(
		"tile h-full w-full",
		corner && "tile-corner",
		highlight === "land" && "tile-land",
		highlight === "warp" && "tile-warp",
		highlight === "capture" && "tile-capture",
	)}
	style="--sector: {ribbonVar(space)}; {style}"
	data-space={space.index}
	aria-label={`Sector ${pad2(space.index)} — ${space.name}`}
>
	<header class="tile-ribbon">
		<span class="tile-index">{pad2(space.index)}</span>
		<svg class="tile-emblem" viewBox="0 0 24 24" aria-hidden="true">
			{#each emblem.fills ?? [] as d (d)}
				<path d={d} fill="var(--sector)" opacity="0.9" />
			{/each}
			{#each emblem.strokes as d (d)}
				<path
					d={d}
					fill="none"
					stroke="var(--sector)"
					stroke-width="1.4"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			{/each}
		</svg>
	</header>
	<div class="tile-body">
		<div class="tile-names">
			<h3 class="tile-name">{space.name}</h3>
			<p class="tile-readout">{readout}</p>
		</div>
		<div class="tile-bay" role="group" aria-label={`Docking bay, sector ${pad2(space.index)}`}>
			{#each [0, 1, 2, 3] as slot (slot)}
				{@const occupant = occupantFor(slot)}
				<div class="bay-slot" data-slot={slot}>
					{#if occupant && occupant.id !== hidePlayerId}
						<div
							class="bay-token"
							class:bay-token-active={occupant.id === activePlayerId}
							data-player={occupant.id}
						>
							<FleetToken
								hullClass={occupant.hullClass}
								livery={liveryFor(occupant.id)}
								label={`${occupant.name} docked at sector ${pad2(space.index)}`}
							/>
						</div>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</article>

<style>
	.tile {
		--bay-slot: 11px;
		position: relative;
		container-type: size;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: linear-gradient(165deg, var(--surface-elevated), var(--card) 72%);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 2px 6px rgba(0, 0, 0, 0.45);
	}

	.tile-corner {
		border-color: var(--border-strong);
		background:
			radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--sector) 16%, transparent), transparent 60%),
			linear-gradient(165deg, var(--surface-elevated), var(--card) 72%);
	}

	.tile-ribbon {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		height: 22%;
		min-height: 13px;
		max-height: 24px;
		padding: 0 4px;
		background: color-mix(in srgb, var(--sector) 20%, var(--card));
		border-bottom: 1px solid color-mix(in srgb, var(--sector) 55%, transparent);
	}

	.tile-index {
		font-family: var(--font-mono);
		font-size: 8px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.14em;
		color: var(--foreground);
		opacity: 0.9;
	}

	.tile-emblem {
		height: 82%;
		aspect-ratio: 1;
		flex: none;
	}

	.tile-body {
		display: grid;
		flex: 1;
		min-height: 0;
		grid-template-rows: 1fr auto;
		gap: 2px;
		padding: 3px 4px 4px;
	}

	.tile-names {
		min-width: 0;
		align-self: center;
	}

	.tile-name {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		font-size: 8px;
		font-weight: 600;
		line-height: 1.15;
		letter-spacing: 0.02em;
		color: var(--foreground);
	}

	.tile-readout {
		margin-top: 1px;
		overflow: hidden;
		font-family: var(--font-mono);
		font-size: 7px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.08em;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--muted-foreground);
	}

	.tile-bay {
		display: grid;
		justify-self: end;
		align-self: end;
		grid-template-columns: repeat(2, var(--bay-slot));
		grid-template-rows: repeat(2, var(--bay-slot));
		gap: 1px;
		padding: 2px;
		border: 1px dashed color-mix(in srgb, var(--border-strong) 80%, transparent);
		border-radius: 3px;
		background: rgba(6, 10, 19, 0.35);
	}

	.bay-slot {
		display: grid;
		place-items: center;
		border-radius: 2px;
	}

	.bay-token {
		width: 100%;
		height: 100%;
		padding: 1px;
		filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6));
	}

	.bay-token-active {
		animation: token-breathe 2.4s ease-in-out infinite;
	}

	/* Tiny tiles (mobile ≈44–50px cells): one-line label + corner docking bay. */
	@container (max-width: 71px) {
		.tile-name {
			font-size: 7.5px;
			-webkit-line-clamp: 1;
			line-clamp: 1;
		}
		.tile-readout {
			font-size: 6px;
			letter-spacing: 0.03em;
		}
		.tile-body {
			padding: 2px 3px;
			grid-template-rows: 1fr;
			position: relative;
		}
		.tile-names {
			align-self: start;
		}
		.tile-bay {
			--bay-slot: 8px;
			padding: 1px;
			position: absolute;
			right: 2px;
			bottom: 2px;
			background: rgba(6, 10, 19, 0.55);
		}
	}

	/* Medium tiles (tablet ≈96px cells). */
	@container (min-width: 72px) {
		.tile-bay {
			--bay-slot: 15px;
		}
		.tile-index {
			font-size: 9px;
		}
		.tile-name {
			font-size: 10px;
		}
		.tile-readout {
			font-size: 8px;
		}
	}

	/* Wide tiles (desktop ≈180px cells): names left, bay right. */
	@container (min-width: 140px) {
		.tile-body {
			grid-template-rows: 1fr;
			grid-template-columns: 1fr auto;
			align-items: center;
			column-gap: 4px;
		}
		.tile-bay {
			--bay-slot: 19px;
			align-self: center;
		}
		.tile-index {
			font-size: 10px;
		}
		.tile-name {
			font-size: 12px;
		}
		.tile-readout {
			font-size: 9px;
		}
	}

	/* Highlight beats (view-layer choreography). */
	.tile-land {
		animation: tile-land-pulse 480ms ease-out both;
	}

	.tile-warp {
		animation: tile-warp-glow 800ms ease-in-out both;
	}

	.tile-capture {
		animation: tile-capture-flare 750ms ease-in-out both;
	}

	@media (prefers-reduced-motion: reduce) {
		.tile-land,
		.tile-warp,
		.tile-capture,
		.bay-token-active {
			animation: none;
		}
	}
</style>