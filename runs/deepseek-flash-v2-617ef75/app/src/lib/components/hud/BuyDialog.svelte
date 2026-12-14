<script lang="ts">
	import { Banknote, Sparkles, Star } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { COLOR_GROUP_BY_ID, getSpace } from "$lib/engine/board";
	import type { GameState, PendingBuy } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	let {
		open,
		pending,
		game,
		onBuy,
		onPass,
	}: {
		open: boolean;
		pending: PendingBuy | null;
		game: GameState;
		onBuy: () => void;
		onPass: () => void;
	} = $props();

	const space = $derived(pending ? getSpace(pending.spaceIndex) : null);
	const property = $derived(space?.kind === "property" ? space : null);
	const galaxy = $derived(space?.kind === "galaxy" ? space : null);
	const group = $derived(property ? COLOR_GROUP_BY_ID[property.group] : null);
	const buyer = $derived(pending ? (game.players[pending.playerId] ?? null) : null);
	const canAfford = $derived(
		pending !== null && buyer !== null && buyer.credits >= pending.price,
	);
	const remaining = $derived(pending && buyer ? buyer.credits - pending.price : 0);
	const pairNames = $derived.by(() => {
		if (!group) return "";
		return group.spaceIndices.map((index) => getSpace(index).name).join(" + ");
	});
	const title = $derived(space?.name ?? "Unclaimed Sector");
	const eyebrow = $derived(property ? "UNCLAIMED TERRITORY" : "UNCLAIMED WARP GATE");
	const description = $derived.by(() => {
		if (!pending || !space || !buyer) return "";
		if (property && group) {
			return `${buyer.name}, claim ${space.name} in the ${group.name} pair for ${pending.price} CR. Own both worlds for 2× rent and Starbase access.`;
		}
		return `${buyer.name}, claim the ${space.name} Warp Gate for ${pending.price} CR. Rent scales as you control more Galaxies.`;
	});
</script>

{#snippet icon()}
	{#if space?.kind === "galaxy"}
		<Sparkles />
	{:else}
		<Banknote />
	{/if}
{/snippet}

{#snippet footer()}
	<Button
		type="button"
		class="dialog-btn dialog-btn--primary"
		data-testid="buy-button"
		disabled={!canAfford}
		onclick={onBuy}
	>
		Buy for {pending?.price ?? 0} CR
	</Button>
	<Button
		type="button"
		variant="outline"
		class="dialog-btn dialog-btn--outline"
		data-testid="pass-button"
		onclick={onPass}
	>
		Pass
	</Button>
{/snippet}

<ActionDialog
	{open}
	{eyebrow}
	{title}
	{description}
	tone={property && group ? "cyan" : "amber"}
	testId="buy-dialog"
	icon={icon}
	footer={footer}
	onOpenChange={(next) => {
		if (!next) onPass();
	}}
>
	{#if pending && space && buyer}
		<div class="sector-card" style:--sector-accent={group?.color ?? "#fbbf24"}>
			<div class="sector-head">
				{#if property && group}
					<span class="group-chip">
						<span class="group-swatch"></span>
						{group.name}
					</span>
					<span class="sector-kind">PLANET / MOON</span>
				{:else}
					<span class="group-chip group-chip--galaxy">
						<Sparkles size={11} />
						WARP GATE
					</span>
					<span class="sector-kind">GALAXY</span>
				{/if}
			</div>

			{#if property}
				<div class="stat-grid">
					<div class="stat">
						<span class="stat-label">PURCHASE PRICE</span>
						<span class="stat-value" data-testid="buy-price">{property.basePrice} CR</span>
					</div>
					<div class="stat">
						<span class="stat-label">BASE RENT</span>
						<span class="stat-value stat-value--rent" data-testid="buy-rent">
							{property.baseRent} CR
						</span>
					</div>
					<div class="stat stat--wide">
						<span class="stat-label">SYSTEM BONUS</span>
						<span class="stat-value stat-value--bonus">
							2× rent when you hold {pairNames}
						</span>
					</div>
				</div>
			{:else if galaxy}
				<div class="stat-grid">
					<div class="stat">
						<span class="stat-label">PURCHASE PRICE</span>
						<span class="stat-value" data-testid="buy-price">{galaxy.basePrice} CR</span>
					</div>
					<div class="stat">
						<span class="stat-label">FIRST GALAXY RENT</span>
						<span class="stat-value stat-value--rent">
							{galaxy.rentByGalaxyCount[0]} CR
						</span>
					</div>
					<div class="stat stat--wide">
						<span class="stat-label">GALAXY SCALING</span>
						<span class="rent-scale">
							{#each galaxy.rentByGalaxyCount as rent, index (index)}
								<span class="scale-step" class:scale-step--first={index === 0}>
									{index + 1}× <strong>{rent}</strong>
								</span>
							{/each}
						</span>
					</div>
				</div>
			{/if}
		</div>

		<div class="balance-preview" class:balance-preview--short={!canAfford}>
			<span class="balance-item">
				<span class="balance-label">YOUR CREDITS</span>
				<span class="balance-value">{buyer.credits.toLocaleString("en-US")} CR</span>
			</span>
			<span class="balance-arrow" aria-hidden="true">→</span>
			<span class="balance-item">
				<span class="balance-label">AFTER PURCHASE</span>
				<span class="balance-value" class:balance-value--safe={canAfford}>
					{canAfford ? `${remaining.toLocaleString("en-US")} CR` : "Insufficient"}
				</span>
			</span>
			{#if !canAfford}
				<span class="insufficient-note">
					<span>Short {Math.max(0, (pending?.price ?? 0) - buyer.credits)} CR</span>
					<span>Pass and try again after your next Mission Grant.</span>
				</span>
			{/if}
		</div>

		{#if property && group}
			<p class="dialog-hint">
				<Star size={12} />
				Unlocks Upgrades when you land here. Outposts 1–3 require no pair; a full pair unlocks
				the Starbase.
			</p>
		{/if}
	{/if}
</ActionDialog>

<style>
	.sector-card {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding: 0.8rem;
		border-radius: 0.85rem;
		border: 1px solid color-mix(in oklab, var(--sector-accent) 32%, rgba(148, 163, 184, 0.18));
		background:
			radial-gradient(
				circle at 100% 0%,
				color-mix(in oklab, var(--sector-accent) 16%, transparent),
				transparent 58%
			),
			rgba(5, 11, 24, 0.6);
	}

	.sector-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.group-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.38rem;
		padding: 0.24rem 0.5rem;
		border-radius: 999px;
		border: 1px solid color-mix(in oklab, var(--sector-accent) 45%, transparent);
		background: color-mix(in oklab, var(--sector-accent) 12%, transparent);
		font-family: var(--font-mono);
		font-size: 0.58rem;
		font-weight: 700;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--sector-accent) 72%, white);
	}

	.group-chip--galaxy {
		color: #fde68a;
	}

	.group-swatch {
		width: 0.42rem;
		height: 0.42rem;
		border-radius: 2px;
		transform: rotate(45deg);
		background: var(--sector-accent);
		box-shadow: 0 0 7px var(--sector-accent);
	}

	.sector-kind {
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		color: var(--muted-foreground);
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: 0.18rem;
		padding: 0.5rem 0.55rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(3, 8, 18, 0.5);
	}

	.stat--wide {
		grid-column: 1 / -1;
	}

	.stat-label {
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		color: var(--muted-foreground);
	}

	.stat-value {
		font-family: var(--font-mono);
		font-size: 0.82rem;
		font-weight: 800;
		color: var(--foreground);
	}

	.stat-value--rent {
		color: #6ee7b7;
	}

	.stat-value--bonus {
		font-family: var(--font-sans);
		font-size: 0.68rem;
		font-weight: 600;
		line-height: 1.35;
		color: #fde68a;
	}

	.rent-scale {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.scale-step {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.15rem 0.35rem;
		border-radius: 0.35rem;
		border: 1px solid rgba(251, 191, 36, 0.18);
		background: rgba(251, 191, 36, 0.06);
		font-family: var(--font-mono);
		font-size: 0.56rem;
		color: #fde68a;
	}

	.scale-step strong {
		color: #fff7d6;
	}

	.scale-step--first {
		border-color: rgba(251, 191, 36, 0.42);
	}

	.balance-preview {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 0.62rem 0.75rem;
		border-radius: 0.7rem;
		border: 1px solid rgba(52, 211, 153, 0.22);
		background: linear-gradient(120deg, rgba(52, 211, 153, 0.09), rgba(4, 10, 22, 0.55));
	}

	.balance-preview--short {
		border-color: rgba(251, 113, 133, 0.32);
		background: linear-gradient(120deg, rgba(251, 113, 133, 0.11), rgba(20, 6, 14, 0.55));
	}

	.balance-item {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.balance-label {
		font-family: var(--font-mono);
		font-size: 0.46rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.balance-value {
		font-family: var(--font-mono);
		font-size: 0.74rem;
		font-weight: 800;
		color: var(--foreground);
	}

	.balance-value--safe {
		color: #6ee7b7;
	}

	.balance-arrow {
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}

	.insufficient-note {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		width: 100%;
		font-family: var(--font-mono);
		font-size: 0.54rem;
		line-height: 1.35;
		color: #fda4af;
	}

	.dialog-hint {
		display: flex;
		align-items: flex-start;
		gap: 0.35rem;
		margin: 0;
		font-size: 0.66rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.dialog-hint :global(svg) {
		flex: none;
		margin-top: 0.1rem;
		color: #fbbf24;
	}
</style>
