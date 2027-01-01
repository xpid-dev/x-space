<script lang="ts">
	import type { BoardFx } from "$lib/choreography";
	import type { Player, Space } from "$lib/engine/types";
	import "./tile-fx.css";
	import ShipToken from "./ShipToken.svelte";
	import SpaceEmblem from "./SpaceEmblem.svelte";

	let {
		space,
		players,
		activePlayerId,
		fx = null,
	}: { space: Space; players: Player[]; activePlayerId: number; fx?: BoardFx } = $props();

	const fxRole = $derived(
		fx?.kind === "warp" && (space.index === fx.from || space.index === fx.to)
			? (space.index === fx.to ? "warp-exit" : "warp")
			: fx && fx.kind !== "warp" && fx.space === space.index
				? fx.kind
				: null,
	);

	function readout(space: Space): string | null {
		if (space.kind === "property" || space.kind === "galaxy") return `${space.price} CR`;
		if (space.kind === "card") return space.deck === "anomaly" ? "EVENT" : "GRANT";
		if (space.corner === "earth") return "+200 CR";
		if (space.corner === "black-hole") return "TRAP";
		return "WARP";
	}

	const SECTOR_VARS: Record<string, string> = {
		"inner-rock": "var(--sector-inner-rock)",
		"red-frontier": "var(--sector-red-frontier)",
		"asteroid-belt": "var(--sector-asteroid-belt)",
		"jovian-system": "var(--sector-jovian-system)",
		"ringed-sector": "var(--sector-ringed-sector)",
		"ice-giants": "var(--sector-ice-giants)",
		"kuiper-edge": "var(--sector-kuiper-edge)",
		"home-orbit": "var(--sector-home-orbit)",
	};

	function ribbonColor(space: Space): string {
		if (space.kind === "corner") {
			if (space.corner === "earth") return "var(--corner-earth)";
			if (space.corner === "black-hole") return "var(--corner-blackhole)";
			return "var(--corner-wormhole)";
		}
		if (space.kind === "galaxy") return "var(--space-galaxy)";
		if (space.kind === "card") return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
		return SECTOR_VARS[space.sectorId] ?? "var(--signal-ion)";
	}
</script>

<div
	class="board-tile {fxRole ? `tile-fx--${fxRole}` : ''}"
	data-space={space.index}
	data-testid="tile-{space.index}"
	style="--tile-accent: {ribbonColor(space)}"
>
	<div class="tile-ribbon">
		<span class="tile-index">{String(space.index).padStart(2, "0")}</span>
		<SpaceEmblem {space} />
	</div>
	<p class="tile-name">{space.name}</p>
	{#if readout(space)}
		<p class="tile-readout">{readout(space)}</p>
	{/if}
	{#if fxRole === "warp"}
		<div class="tile-fx" aria-hidden="true"><div class="tile-portal"></div></div>
	{:else if fxRole === "warp-exit"}
		<div class="tile-fx" aria-hidden="true"><div class="tile-shockwave"></div></div>
	{:else if fxRole === "capture"}
		<div class="tile-fx" aria-hidden="true"><div class="tile-accretion"></div></div>
	{:else if fxRole === "earth"}
		<div class="tile-fx" aria-hidden="true">
			<div class="tile-earth-ring"></div>
			<span class="tile-earth-badge">+200 CR</span>
		</div>
	{/if}
	<div class="tile-dock">
		{#each players as player (player.id)}
			{#key player.position}
				<div class="dock-cell ship-hop">
					<ShipToken {player} active={player.id === activePlayerId} />
				</div>
			{/key}
		{/each}
		{#each Array.from({ length: Math.max(0, 4 - players.length) }, (_, i) => i) as slotIndex (slotIndex)}
			<div class="dock-cell dock-cell--empty"></div>
		{/each}
	</div>
</div>
