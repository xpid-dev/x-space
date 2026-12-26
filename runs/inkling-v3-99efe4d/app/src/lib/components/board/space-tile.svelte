<script lang="ts">
	import { Eclipse, Globe, Sparkles, Star } from "@lucide/svelte";
	import { PROPERTY_GROUP_COLORS } from "$lib/engine/board";
	import type { PlayerState, Space, SpaceOwnership } from "$lib/engine/types";
	import { PLAYER_COLORS, spaceCell, tokenCell } from "./geometry";

	let {
		space,
		players,
		animatingPlayerId,
		ownership,
		playerColors = [],
		onTileClick,
	}: {
		space: Space;
		players: PlayerState[];
		animatingPlayerId: number | null;
		ownership: SpaceOwnership | undefined;
		playerColors?: string[];
		/** When set, the tile is an interactive inspector trigger. */
		onTileClick?: (index: number) => void;
	} = $props();

	const colorFor = (id: number) => playerColors[id] ?? PLAYER_COLORS[id % 4];

	const cell = $derived(spaceCell(space.index));
	const accent = $derived(accentFor(space));
	const ownerColor = $derived(ownership ? colorFor(ownership.ownerId) : null);
	const tokens = $derived(players.filter((p) => p.position === space.index));

	function accentFor(s: Space): string {
		if (s.type === "property") return PROPERTY_GROUP_COLORS[s.group] ?? "#7dd3fc";
		if (s.type === "galaxy") return "#c084fc";
		if (s.type === "card") return s.deck === "anomaly" ? "#f0abfc" : "#67e8f9";
		if (s.mechanic === "earth") return "#4ade80";
		if (s.mechanic === "black-hole") return "#fb7185";
		return "#a78bfa";
	}

	const kindClass = $derived(
		space.type === "corner" ? `corner-${space.mechanic}` : space.type,
	);

	// Width of each uppercase word in the board's names, measured in px at the
	// 8px tier in the mobile tile (800 weight, letter-spacing 0). Used to pick
	// a size tier that fits the ~44px inner width of a mobile tile — long
	// words must never be clipped or broken mid-word.
	const WORD_PX_AT_8PX: Record<string, number> = {
		earth: 28,
		mercury: 41,
		venus: 28,
		andromeda: 53,
		cosmic: 32,
		anomaly: 40,
		mars: 24,
		phobos: 35,
		wormhole: 49,
		alpha: 28,
		ceres: 28,
		vesta: 27,
		whirlpool: 49,
		subspace: 44,
		transmission: 62,
		jupiter: 34,
		europa: 34,
		black: 28,
		hole: 23,
		saturn: 33,
		titan: 23,
		sombrero: 48,
		uranus: 35,
		neptune: 39,
		beta: 22,
		pluto: 27,
		eris: 19,
		triangulum: 54,
		orbital: 35,
		gateway: 40,
		the: 16,
		moon: 25,
	};

	// Mobile tile has ~44px of usable inner width; tiers descending by size.
	const NAME_FIT_TIERS: ReadonlyArray<{ cls: string; px: number }> = [
		{ cls: "lg", px: 8.64 },
		{ cls: "md", px: 8.0 },
		{ cls: "fit-sm", px: 7.04 },
		{ cls: "fit-xs", px: 6.4 },
		{ cls: "fit-xxs", px: 5.44 },
	];

	const nameTier = $derived.by(() => {
		const words = space.name.toUpperCase().split(/\s+/);
		const longest = Math.max(
			...words.map((word) => WORD_PX_AT_8PX[word.toLowerCase()] ?? word.length * 4.4),
		);
		for (const { cls, px } of NAME_FIT_TIERS) {
			if (longest * (px / 8) <= 44) return cls;
		}
		return "fit-xxs";
	});

	const tagText = $derived(
		space.type === "property"
			? space.group
			: space.type === "galaxy"
				? "Galaxy"
				: space.type === "card"
					? space.deck === "anomaly"
						? "Anomaly"
						: "Transmission"
				: "",
	);

	// Single-word tag labels ("Transmission") must shrink to fit the narrow
	// mobile tile; multi-word tags wrap at the word boundary at the standard floor.
	const tagClass = $derived(tagText.includes(" ") ? "" : tagText.length > 10 ? "tile-tag--fit" : "");

	// Token cluster footprint: ≤2 tokens fit a single row; 3+ need a two-row
	// reserve — the CSS tiers are tile--tokens / tile--tokens-full.
	const hasTokens = $derived(tokens.length > 0);
	const tokensFull = $derived(tokens.length >= 3);
	const tokenClasses = $derived(!hasTokens ? "" : tokensFull ? " tile--tokens tile--tokens-full" : " tile--tokens");

	const cornerName = $derived(
		space.type === "corner" ? (space.mechanic === "black-hole" ? "Event Horizon" : space.mechanic === "earth" ? "+200 grant" : "Warp · 14 spaces") : null,
	);

	const tileStyle = $derived(
		`grid-row: ${cell.row + 1}; grid-column: ${cell.col + 1}; --tile-accent: ${accent};${ownerColor ? ` --tile-owner: ${ownerColor};` : ""}`,
	);
</script>

{#snippet tileInner()}
	{#if space.type !== "corner"}
		<span class="tile-group-bar" aria-hidden="true"></span>
		<span class="tile-index" aria-hidden="true">{String(space.index).padStart(2, "0")}</span>
	{/if}

	{#if ownership}
		<span class="tile-owner-chip" aria-hidden="true" title="Owned by Player {ownership.ownerId + 1}">
			P{ownership.ownerId + 1}
		</span>
	{/if}

	{#if space.type === "corner"}
		<span class="corner-glyph" aria-hidden="true">
			{#if space.mechanic === "earth"}
				<Globe size={14} strokeWidth={2.2} />
			{:else if space.mechanic === "black-hole"}
				<Eclipse size={15} strokeWidth={2.2} />
			{:else}
				<Sparkles size={14} strokeWidth={2.2} />
			{/if}
		</span>
	{/if}

	<p class="tile-name tile-name--{nameTier}">{space.name}</p>

	{#if space.type === "corner"}
		<span class={["tile-hint", { "tile-hint--earth": space.mechanic === "earth" }]}>
			{cornerName}
		</span>
	{:else}
		<span class={["tile-tag", tagClass]}>{tagText}</span>
	{/if}

	{#if ownership && (ownership.outposts > 0 || ownership.starbase)}
		<span class="tile-upgrades" aria-label="Upgrades">
			{#if ownership.starbase}
				<span class="tile-starbase-pip" title="Starbase"><Star size={9} strokeWidth={2.6} /></span>
			{:else}
				{#each Array(ownership.outposts) as _, i (i)}
					<span class="tile-outpost-pip"></span>
				{/each}
			{/if}
		</span>
	{/if}

	<span class="token-grid" aria-hidden="false">
		{#each players as player (player.id)}
			{#if player.position === space.index}
				{@const pos = tokenCell(player.id)}
				<span
					class="token"
					style="--token: {colorFor(player.id)}; grid-row: {pos.row + 1}; grid-column: {pos.col + 1};"
					data-animating={animatingPlayerId === player.id ? "true" : "false"}
					data-testid="token-{player.id}"
					data-space={space.index}
					data-player-id={player.id}
					title={player.name}
				>{player.id + 1}</span
				>
			{/if}
		{/each}
	</span>
{/snippet}

{#if onTileClick}
	<button
		type="button"
		class="tile tile-kind-{kindClass} tile--inspectable{tokenClasses}"
		style={tileStyle}
		data-tile-index={space.index}
		data-type={space.type}
		data-kind={space.type === "corner" ? space.mechanic : space.type}
		data-owner={ownership ? ownership.ownerId : undefined}
		data-testid="tile-{space.index}"
		aria-label="{space.name} (space {space.index}) — inspect"
		onclick={() => onTileClick(space.index)}
	>
		{@render tileInner()}
	</button>
{:else}
	<div
		class="tile tile-kind-{kindClass}{tokenClasses}"
		role="presentation"
		style={tileStyle}
		data-tile-index={space.index}
		data-type={space.type}
		data-kind={space.type === "corner" ? space.mechanic : space.type}
		data-owner={ownership ? ownership.ownerId : undefined}
		data-testid="tile-{space.index}"
		aria-label="{space.name} (space {space.index}){ownership ? `, owned by Player ${ownership.ownerId + 1}` : ''}"
	>
		{@render tileInner()}
	</div>
{/if}
