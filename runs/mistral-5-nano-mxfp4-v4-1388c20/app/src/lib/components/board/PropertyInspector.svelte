<script lang="ts">
	import {
		Content as DialogContent,
		Dialog,
		DialogDescription,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";
	import { BOARD } from "$lib/engine/board";
	import { calculateRent, isBuyableSpace, rentEscalationMultiplier, rentTable } from "$lib/engine/economy";
	import {
		ASSET_TIERS,
		RENT_ESCALATION_START_ROUND,
		SYSTEM_BONUS_MULTIPLIER,
		upgradeCost,
	} from "$lib/engine/rules";
	import type { GameState } from "$lib/engine/types";
	import { tierName } from "$lib/stores/controller-utils";

	let {
		game,
		open,
		spaceIndex,
		onOpenChange,
		onSelect,
	}: {
		game: GameState;
		open: boolean;
		spaceIndex: number | null;
		onOpenChange: (open: boolean) => void;
		onSelect: (spaceIndex: number) => void;
	} = $props();

	const selectedIndex = $derived(spaceIndex ?? 0);
	const space = $derived(BOARD[selectedIndex]);
	const asset = $derived(game.assets.find((candidate) => candidate.spaceIndex === selectedIndex));
	const owner = $derived(
		asset?.ownerId == null ? null : game.players.find((player) => player.id === asset.ownerId) ?? null,
	);
	const currentRent = $derived(
		asset && owner && !asset.mortgaged && isBuyableSpace(space)
			? calculateRent(game, selectedIndex)
			: null,
	);
	const escalation = $derived(rentEscalationMultiplier(game.round));
	const rentRows = $derived(rentTable(game, selectedIndex));
	const upgradeLabel = $derived.by(() => {
		if (space.kind !== "property") return "N/A";
		if ((asset?.tier ?? 0) >= 4) return "Maximum tier";
		return `${upgradeCost(space.basePrice)} CR`;
	});
</script>

<Dialog {open} onOpenChange={onOpenChange}>
	<DialogContent class="property-inspector" data-testid="property-inspector" data-space={selectedIndex}>
		<DialogHeader>
			<DialogTitle>{space.name}</DialogTitle>
			<DialogDescription>
				Space {String(selectedIndex).padStart(2, "0")} · Read-only inspector · the active turn is unchanged.
			</DialogDescription>
		</DialogHeader>

		<div class="inspector-summary">
			<div><span>Owner</span><strong>{owner?.name ?? (isBuyableSpace(space) ? "Unowned" : "N/A")}</strong></div>
			<div><span>Current rent</span><strong>{currentRent === null ? "N/A" : `${currentRent} CR`}</strong></div>
			<div><span>Upgrade cost</span><strong>{upgradeLabel}</strong></div>
			<div><span>Condition</span><strong>{asset?.mortgaged ? "Mortgaged" : asset ? tierName(asset.tier) : "N/A"}</strong></div>
		</div>

		{#if isBuyableSpace(space)}
			<div class="inspector-rent">
				<h3>Full rent table</h3>
				<table>
					<thead><tr><th scope="col">Tier</th><th scope="col">Base rent</th><th scope="col">Escalated</th></tr></thead>
					<tbody>
						{#each rentRows as row (row.index)}
							<tr class:current={space.kind === "property" ? asset?.tier === ASSET_TIERS[row.index] : currentRent === row.escalatedRent}>
								<th scope="row">{space.kind === "galaxy" ? `${row.index + 1} Galaxy${row.index === 0 ? "" : "s"}` : tierName(ASSET_TIERS[row.index] ?? 0)}</th>
								<td>{row.baseRent} CR</td>
								<td>{row.escalatedRent} CR</td>
							</tr>
						{/each}
					</tbody>
				</table>
				<p>
					{space.kind === "property"
						? `Owning both properties in this group doubles rent (×${SYSTEM_BONUS_MULTIPLIER}).`
						: "Galaxy rent scales with the owner’s controlled Galaxy count."}
				</p>
				<p>Deep Space Escalation ×{escalation} at {game.round} completed rounds (starts after {RENT_ESCALATION_START_ROUND}).</p>
			</div>
		{:else}
			<div class="inspector-special">
				<h3>Space mechanic</h3>
				<p>{space.mechanic}</p>
				<p>Rent and upgrade cost are not applicable to this space.</p>
			</div>
		{/if}

		<div class="inspector-picker">
			<h3>Inspect another space</h3>
			<div class="inspector-tile-grid" aria-label="Board spaces">
				{#each BOARD as tile (tile.index)}
					<button
						type="button"
						class:selected={selectedIndex === tile.index}
						aria-pressed={selectedIndex === tile.index}
						aria-label={`Inspect ${tile.index}. ${tile.name}`}
						data-testid={`inspector-tile-${tile.index}`}
						onclick={() => onSelect(tile.index)}
					>
						<span>{String(tile.index).padStart(2, "0")}</span>{tile.shortName}
					</button>
				{/each}
			</div>
		</div>
	</DialogContent>
</Dialog>

<style>
	:global(.property-inspector) {
		width: min(calc(100vw - 32px), 680px);
		max-height: calc(100dvh - 32px);
		overflow-y: auto;
		border-color: color-mix(in oklab, var(--primary) 42%, var(--border));
		background: var(--card);
	}

	:global(.inspector-summary) {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}

	:global(.inspector-summary > div) {
		display: grid;
		gap: 4px;
		padding: 10px;
		border: 1px solid var(--border);
		border-radius: 9px;
		background: var(--background);
	}

	:global(.inspector-summary span),
	:global(.inspector-rent p),
	:global(.inspector-special p) {
		color: var(--muted-foreground);
		font-size: 11px;
	}

	:global(.inspector-summary strong) {
		font-size: 13px;
	}

	:global(.inspector-rent h3),
	:global(.inspector-special h3),
	:global(.inspector-picker h3) {
		margin: 0 0 8px;
		font-size: 13px;
	}

	:global(.inspector-rent table) {
		width: 100%;
		border-collapse: collapse;
		font-size: 12px;
	}

	:global(.inspector-rent th),
	:global(.inspector-rent td) {
		padding: 7px 9px;
		border-bottom: 1px solid var(--border);
		text-align: left;
	}

	:global(.inspector-rent tbody tr.current) {
		background: color-mix(in oklab, var(--primary) 13%, transparent);
		color: var(--primary);
	}

	:global(.inspector-rent p),
	:global(.inspector-special p) {
		margin: 10px 0 0;
		line-height: 1.5;
	}

	:global(.inspector-picker) {
		padding-top: 4px;
	}

	:global(.inspector-tile-grid) {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 6px;
		max-height: 190px;
		overflow-y: auto;
	}

	:global(.inspector-tile-grid button) {
		display: grid;
		gap: 2px;
		min-height: 44px;
		padding: 6px;
		border: 1px solid var(--border);
		border-radius: 7px;
		background: var(--background);
		color: var(--muted-foreground);
		font-size: 10px;
		text-align: left;
		cursor: pointer;
	}

	:global(.inspector-tile-grid button span) {
		color: var(--primary);
		font-weight: 800;
	}

	:global(.inspector-tile-grid button.selected) {
		border-color: var(--primary);
		color: var(--foreground);
	}

	@media (max-width: 480px) {
		:global(.inspector-tile-grid) {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
