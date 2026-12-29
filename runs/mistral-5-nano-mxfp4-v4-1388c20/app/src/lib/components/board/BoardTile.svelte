<script lang="ts">
	import { calculateRent } from "$lib/engine/economy";
	import { EARTH_GRANT, FUEL_COST, WORMHOLE_DISTANCE } from "$lib/engine/rules";
	import type { AssetState, BoardSpace, GameState, Player } from "$lib/engine/types";
	import { tierName } from "$lib/stores/controller-utils";

	let {
		game,
		space,
		occupants,
		asset,
		owner,
		onInspect,
		inspected,
	}: {
		game: GameState;
		space: BoardSpace;
		occupants: readonly Player[];
		asset: AssetState | null;
		owner: Player | null;
		onInspect: () => void;
		inspected: boolean;
	} = $props();

	function tileTitle(): string {
		if (space.kind === "corner" || space.kind === "card") return space.mechanic;
		const ownerLabel = owner?.name ?? "Unowned";
		if (asset?.mortgaged) return `${space.name} · ${ownerLabel} · Mortgaged`;
		if (owner && asset) {
			const upgrade = space.kind === "property" && asset.tier > 0 ? ` · ${tierName(asset.tier)}` : "";
			return `${space.name} · ${ownerLabel}${upgrade} · Rent ${calculateRent(game, space.index)} CR`;
		}
		return `${space.name} · Buy ${space.basePrice} CR`;
	}

	function tileNote(): string {
		if (space.kind === "corner") {
			if (space.corner === "earth") return `GO · +${EARTH_GRANT} CR`;
			if (space.corner === "black-hole") return `TRAP · ${FUEL_COST} CR`;
			if (space.corner === "wormhole-beta") {
				return `WARP · +${WORMHOLE_DISTANCE} · +${EARTH_GRANT} CR`;
			}
			return `WARP · +${WORMHOLE_DISTANCE}`;
		}
		if (space.kind === "card") {
			return space.cardType === "cosmic-anomaly" ? "EVENT CARD" : "RESOURCE CARD";
		}
		if (!owner || !asset) return `${space.basePrice} CR · BUY`;
		if (asset.mortgaged) return `${owner.name} · MORTGAGED`;
		const rent = calculateRent(game, space.index);
		return `${owner.name} · ${rent} CR RENT`;
	}
</script>

<button
	type="button"
	class="board-tile"
	onclick={onInspect}
	aria-haspopup="dialog"
	aria-expanded={inspected}
	data-space={space.index}
	data-space-name={space.name}
	data-group={space.colorGroup ?? space.kind}
	data-corner={space.kind === "corner" ? space.corner : undefined}
	data-owner={owner?.id}
	data-tier={asset?.tier ?? 0}
	data-mortgaged={asset?.mortgaged ? "true" : "false"}
	data-occupants={occupants.length}
	aria-label={`${space.index}. ${space.name}${owner ? `, owned by ${owner.name}` : ""}`}
>
	<div class="tile-surface" title={tileTitle()}>
		<div class="tile-heading">
			<span class="space-number">{String(space.index).padStart(2, "0")}</span>
			<span class="tile-flags">
				{#if owner}<span class="owner-badge">P{owner.id + 1}</span>{/if}
				{#if occupants.length > 0}<span class="occupant-count">{occupants.length}</span>{/if}
			</span>
		</div>
		<h3 class="space-name">{space.name}</h3>
		<p class="space-note">{tileNote()}</p>
		{#if owner && asset && space.kind === "property" && asset.tier > 0}
			<div class="upgrade-markers" aria-label={tierName(asset.tier)}>
				{#if asset.tier === 4}
					<svg class="upgrade-icon starbase-icon" data-testid="starbase-icon" viewBox="0 0 24 24" aria-hidden="true">
						<path d="m12 2 2.8 6.2L21 9l-4.5 4.2L18 20l-6-3.2L6 20l1.5-6.8L3 9l6.2-.8Z" />
					</svg>
				{:else}
					{#each [0, 1, 2] as slot (slot)}
						{#if slot < asset.tier}
							<svg class="upgrade-icon outpost-icon" data-testid="outpost-icon" viewBox="0 0 24 24" aria-hidden="true">
								<path d="M4 21V8l8-5 8 5v13M8 21v-7h8v7M8 10h8" />
							</svg>
						{/if}
					{/each}
				{/if}
			</div>
		{/if}
		<div class="token-dock" aria-hidden="true">
			{#each [0, 1, 2, 3] as slot (slot)}<span class="token-slot"></span>{/each}
		</div>
	</div>
</button>
