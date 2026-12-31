<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import FleetToken from "./FleetToken.svelte";
	import SpaceEmblem from "./SpaceEmblem.svelte";
	import { isCapturing, type ChoreographyFrame } from "./choreography";

	let {
		space,
		players,
		frame,
		activePlayerId = null,
	}: {
		space: Space;
		players: readonly Player[];
		frame: ChoreographyFrame;
		activePlayerId?: number | null;
	} = $props();

	const docked = $derived(players.filter((player) => frame.positions[player.id] === space.index));
	const arriving = $derived(frame.arrival === space.index);
	const earthAmount = $derived(space.index === 0 ? frame.earthAmount : null);
	const captureEffect = $derived(frame.effect === "black-hole" && space.index === 14);

	function readout(space: Space): string {
		if (space.kind === "property") return `${space.price} CR`;
		if (space.kind === "galaxy") return `${space.price} CR · GATE`;
		if (space.kind === "card") return space.deck === "anomaly" ? "ANOMALY DECK" : "TRANSMISSION";
		if (space.mechanic === "earth") return "+200 CR FLYBY";
		if (space.mechanic === "black-hole") return "50 CR · 2×";
		return "WARP +14";
	}
</script>

<article
	class="board-tile"
	class:is-corner={space.kind === "corner"}
	class:is-arriving={arriving}
	data-space-index={space.index}
	data-space-kind={space.kind}
	style={`--tile-accent: ${space.accent}`}
>
	{#if captureEffect}
		<div class="black-hole-effect" aria-hidden="true">
			<span class="accretion-ring accretion-ring-one"></span>
			<span class="accretion-ring accretion-ring-two"></span>
			<span class="event-horizon"></span>
		</div>
	{/if}
	{#if earthAmount !== null}
		<div class="earth-effect" aria-hidden="true">
			<span class="earth-ring"></span>
			<span class="earth-badge">+{earthAmount} CR</span>
		</div>
	{/if}
	<div class="tile-ribbon">
		<span class="tile-index">{String(space.index).padStart(2, "0")}</span>
		<SpaceEmblem {space} />
	</div>
	<div class="tile-copy">
		<h3>{space.label}</h3>
		<p>{readout(space)}</p>
	</div>
	<div class="token-dock" role="group" aria-label={`Fleet docking bay for sector ${space.index}`}>
		{#each docked as player (player.id)}
			<FleetToken
				{player}
				position={frame.positions[player.id] ?? space.index}
				active={activePlayerId === player.id}
				hopping={frame.hopping && activePlayerId === player.id}
				warping={frame.warping && activePlayerId === player.id}
				capturing={isCapturing(frame, player.id, activePlayerId, space.index)}
				captured={frame.capturedPlayerIds.includes(player.id)}
			/>
		{/each}
	</div>
	{#if arriving}<span class="arrival-pulse" aria-hidden="true"></span>{/if}
</article>
