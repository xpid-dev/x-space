<script lang="ts">
	import { Castle, Earth, Orbit, Radio, SatelliteDish, Sparkles, Tornado, Zap } from "@lucide/svelte";
	import type { Ownership, PlayerState, Space } from "$lib/engine/types";
	import { game } from "$lib/stores/game.svelte";
	import { innerEdge, tileGrid } from "./geometry";
	import { bandFor } from "./bands";

	let {
		space,
		ownership,
		owner,
	}: {
		space: Space;
		ownership?: Ownership;
		owner?: PlayerState;
	} = $props();

	const pos = $derived(tileGrid(space.index));
	const edge = $derived(innerEdge(pos));
	const isCorner = $derived(space.kind === "corner");
	// Long names get a tighter type tier so they never break mid-word on phones.
	const longName = $derived(space.name.length > 13);
	const isOwned = $derived(ownership !== undefined && owner !== undefined);

	const label = $derived.by(() => {
		let text = space.name;
		// Label-in-Name (axe label-content-name-mismatch): the accessible name
		// must contain the tile's visible text as a contiguous token
		// subsequence — for unclaimed tiles that includes the price/GO line
		// (rendered with a separating space so tokens stay word-aligned).
		if (!isOwned) {
			if (space.kind === "property" || space.kind === "galaxy") {
				text += ` ${String(space.price)} cr`;
			} else if (space.kind === "corner" && space.mechanic === "earth") {
				text += " +200 cr";
			}
		}
		if (isOwned && owner) {
			text += `, owned by ${owner.name}`;
			if (ownership?.mortgaged) text += ", mortgaged";
			if (ownership?.starbase) text += ", starbase";
			else if ((ownership?.outposts ?? 0) > 0) {
				text += `, ${String(ownership?.outposts)} outpost${(ownership?.outposts ?? 0) > 1 ? "s" : ""}`;
			}
		}
		return text;
	});

	const Icon = $derived.by(() => {
		if (space.kind === "corner") {
			switch (space.mechanic) {
				case "earth":
					return Earth;
				case "wormhole-alpha":
				case "wormhole-beta":
					return Orbit;
				case "black-hole":
					return Tornado;
			}
		}
		if (space.kind === "galaxy") return Sparkles;
		if (space.kind === "card") return space.deck === "anomaly" ? Zap : Radio;
		return null;
	});

	const band = $derived(bandFor(space));
</script>

<button
	type="button"
	class="tile tile--{space.kind} tile--edge-{edge} {longName ? 'tile--long' : ''} {isOwned
		? 'tile--owned'
		: ''} {ownership?.mortgaged ? 'tile--mortgaged' : ''}"
	style="grid-row: {pos.row + 1}; grid-column: {pos.col + 1}; --band: {band}; {isOwned && owner
		? `--owner: var(--ship-${owner.colorIndex + 1});`
		: ""}"
	data-space={space.index}
	data-kind={space.kind}
	data-owner={isOwned && owner ? owner.id : undefined}
	aria-label={label}
	onclick={() => game.openInspector(space.index)}
>
	{#if !isCorner}
		<span class="tile-band" aria-hidden="true"></span>
	{/if}
	<div class="tile-body">
		{#if Icon}
			<Icon class="tile-icon" size="1em" aria-hidden="true" />
		{/if}
		<span class="tile-name">{space.name}</span>
		{#if isOwned && owner}
			<span class="tile-owner-row">
				<span class="tile-owner-chip" aria-hidden="true" data-initial={owner.name.charAt(0)}></span>
				{#if space.kind === "property" && (ownership?.outposts || ownership?.starbase)}
					<span class="tile-structures" aria-hidden="true">
						{#if (ownership?.outposts ?? 0) >= 1}
							<SatelliteDish class="tile-structure-icon" size="1em" />
						{/if}
						{#if (ownership?.outposts ?? 0) >= 2}
							<SatelliteDish class="tile-structure-icon" size="1em" />
						{/if}
						{#if (ownership?.outposts ?? 0) >= 3}
							<SatelliteDish class="tile-structure-icon" size="1em" />
						{/if}
						{#if ownership?.starbase}
							<Castle class="tile-structure-icon tile-structure-icon--starbase" size="1em" />
						{/if}
					</span>
				{/if}
			</span>
		{:else if space.kind === "property" || space.kind === "galaxy"}
			<span class="tile-price">&#32;{space.price} cr</span>
		{:else if space.kind === "corner" && space.mechanic === "earth"}
			<span class="tile-price tile-price--go">&#32;+200 cr</span>
		{/if}
	</div>
	<span class="tile-slots" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
</button>
