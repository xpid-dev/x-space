<script lang="ts">
	import { CircleCheck, Handshake, Shield, Swords } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { COLOR_GROUP_BY_ID, getSpace } from "$lib/engine/board";
	import { rentForSpace } from "$lib/engine/economy";
	import type { GameState, PendingTakeover } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	let {
		open,
		pending,
		game,
		onBuy,
		onPass,
	}: {
		open: boolean;
		pending: PendingTakeover | null;
		game: GameState;
		onBuy: () => void;
		onPass: () => void;
	} = $props();

	const space = $derived(pending ? getSpace(pending.spaceIndex) : null);
	const property = $derived(space?.kind === "property" ? space : null);
	const group = $derived(property ? COLOR_GROUP_BY_ID[property.group] : null);
	const buyer = $derived(pending ? (game.players[pending.playerId] ?? null) : null);
	const seller = $derived(pending ? (game.players[pending.ownerId] ?? null) : null);
	const canAfford = $derived(Boolean(pending && buyer && buyer.credits >= pending.price));
	const remaining = $derived(pending && buyer ? buyer.credits - pending.price : 0);
	const rent = $derived(pending ? rentForSpace(game, pending.spaceIndex) : 0);
</script>

{#snippet icon()}
	<Swords />
{/snippet}

{#snippet footer()}
	<Button
		type="button"
		class="dialog-btn dialog-btn--primary takeover-seize"
		data-testid="takeover-buy-button"
		disabled={!canAfford}
		onclick={onBuy}
	>
		<Swords size={14} />
		Seize for {pending?.price ?? 0} CR
	</Button>
	<Button
		type="button"
		variant="outline"
		class="dialog-btn dialog-btn--outline"
		data-testid="takeover-pass-button"
		onclick={onPass}
	>
		<Handshake size={14} />
		Decline · Pay {rent} CR Rent
	</Button>
{/snippet}

<ActionDialog
	{open}
	eyebrow="HOSTILE TAKEOVER PROTOCOL"
	title={space?.name ?? "Contested Sector"}
	description={property && buyer && seller
		? `${buyer.name}, ${seller.name} holds ${property.name}. Seize the undeveloped planet for ${pending?.price ?? 0} CR (2× base price) — or decline and pay rent.`
		: ""}
	tone="rose"
	testId="takeover-dialog"
	icon={icon}
	footer={footer}
	onOpenChange={(next) => {
		if (!next) onPass();
	}}
>
	{#if pending && property && buyer && seller && group}
		<div class="takeover-card" style:--sector-accent={group.color}>
			<div class="takeover-head">
				<span class="group-chip">
					<span class="group-swatch"></span>
					{group.name}
				</span>
				<span class="takeover-owner">{seller.name}'s holdings</span>
			</div>

			<div class="takeover-duel">
				<div class="duel-side">
					<span class="duel-label">CURRENT OWNER</span>
					<div class="duel-pilot">
						<span class="duel-token" style:--pilot="${seller.colorIndex}">
							<Shield size={13} />
						</span>
						<span class="duel-name">{seller.name}</span>
					</div>
				</div>
				<span class="duel-arrow" aria-hidden="true">→</span>
				<div class="duel-side duel-side--buyer">
					<span class="duel-label">INBOUND BUYER</span>
					<div class="duel-pilot">
						<span class="duel-token duel-token--buyer">
							<Swords size={13} />
						</span>
						<span class="duel-name">{buyer.name}</span>
					</div>
				</div>
			</div>

			<div class="stat-grid">
				<div class="stat">
					<span class="stat-label">TAKEOVER PRICE · 2× BASE</span>
					<span class="stat-value stat-value--price" data-testid="takeover-price">
						{pending.price} CR
					</span>
				</div>
				<div class="stat">
					<span class="stat-label">RENT IF DECLINED</span>
					<span class="stat-value">{rent} CR</span>
				</div>
				<div class="stat stat--wide">
					<span class="stat-label">PROCEEDS TO {seller.name.toUpperCase()}</span>
					<span class="stat-value stat-value--split">
						<span>{pending.price} CR</span>
						<span class="stat-note">Ownership transfers immediately</span>
					</span>
				</div>
			</div>
		</div>

		<div class="balance-preview" class:balance-preview--short={!canAfford}>
			<span class="balance-item">
				<span class="balance-label">YOUR CREDITS</span>
				<span class="balance-value">{buyer.credits.toLocaleString("en-US")} CR</span>
			</span>
			<span class="balance-arrow" aria-hidden="true">→</span>
			<span class="balance-item">
				<span class="balance-label">AFTER SEIZURE</span>
				<span class="balance-value" class:balance-value--safe={canAfford}>
					{canAfford ? `${remaining.toLocaleString("en-US")} CR` : "Insufficient"}
				</span>
			</span>
			{#if !canAfford}
				<span class="insufficient-note">
					<CircleCheck size={11} />
					Short {Math.max(0, pending.price - buyer.credits)} CR — decline to pay the {rent} CR rent
					instead.
				</span>
			{/if}
		</div>

		<p class="dialog-hint">
			<Swords size={12} />
			Hostile Takeover only applies to an opponent's un-upgraded, unmortgaged planet. Upgraded
			planets and Galaxies use normal rent.
		</p>
	{/if}
</ActionDialog>

<style>
	.takeover-card {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding: 0.8rem;
		border-radius: 0.85rem;
		border: 1px solid color-mix(in oklab, var(--sector-accent) 34%, rgba(148, 163, 184, 0.18));
		background:
			radial-gradient(
				circle at 100% 0%,
				color-mix(in oklab, var(--sector-accent) 16%, transparent),
				transparent 58%
			),
			radial-gradient(circle at 0% 100%, rgba(251, 113, 133, 0.12), transparent 52%),
			rgba(5, 11, 24, 0.6);
	}

	.takeover-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.group-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.36rem;
		padding: 0.22rem 0.48rem;
		border-radius: 999px;
		border: 1px solid color-mix(in oklab, var(--sector-accent) 45%, transparent);
		background: color-mix(in oklab, var(--sector-accent) 12%, transparent);
		font-family: var(--font-mono);
		font-size: 0.54rem;
		font-weight: 700;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--sector-accent) 72%, white);
	}

	.group-swatch {
		width: 0.4rem;
		height: 0.4rem;
		border-radius: 2px;
		transform: rotate(45deg);
		background: var(--sector-accent);
		box-shadow: 0 0 7px var(--sector-accent);
	}

	.takeover-owner {
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: #fda4af;
	}

	.takeover-duel {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		align-items: center;
		gap: 0.5rem;
		padding: 0.55rem 0.65rem;
		border-radius: 0.7rem;
		border: 1px solid rgba(251, 113, 133, 0.2);
		background: linear-gradient(120deg, rgba(251, 113, 133, 0.08), rgba(6, 12, 25, 0.55));
	}

	.duel-side {
		display: flex;
		flex-direction: column;
		gap: 0.26rem;
		min-width: 0;
	}

	.duel-side--buyer {
		text-align: right;
		align-items: flex-end;
	}

	.duel-label {
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 700;
		letter-spacing: 0.11em;
		color: var(--muted-foreground);
	}

	.duel-pilot {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}

	.duel-side--buyer .duel-pilot {
		flex-direction: row-reverse;
	}

	.duel-token {
		display: grid;
		place-items: center;
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 999px;
		border: 1px solid rgba(148, 163, 184, 0.35);
		background: rgba(148, 163, 184, 0.12);
		color: #cbd5e1;
	}

	.duel-token--buyer {
		border-color: rgba(251, 113, 133, 0.45);
		background: rgba(251, 113, 133, 0.14);
		color: #fecdd3;
	}

	.duel-name {
		font-size: 0.76rem;
		font-weight: 700;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.duel-arrow {
		font-family: var(--font-mono);
		font-size: 0.86rem;
		color: #fda4af;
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
		font-size: 0.46rem;
		font-weight: 700;
		letter-spacing: 0.11em;
		color: var(--muted-foreground);
	}

	.stat-value {
		font-family: var(--font-mono);
		font-size: 0.78rem;
		font-weight: 800;
		color: var(--foreground);
	}

	.stat-value--price {
		color: #fda4af;
	}

	.stat-value--split {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.7rem;
	}

	.stat-note {
		font-family: var(--font-sans);
		font-size: 0.62rem;
		font-weight: 600;
		color: var(--muted-foreground);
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
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		width: 100%;
		font-family: var(--font-mono);
		font-size: 0.54rem;
		line-height: 1.35;
		color: #fda4af;
	}

	.insufficient-note :global(svg) {
		flex: none;
	}

	.dialog-hint {
		display: flex;
		align-items: flex-start;
		gap: 0.35rem;
		margin: 0;
		font-size: 0.64rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.dialog-hint :global(svg) {
		flex: none;
		margin-top: 0.1rem;
		color: #fb7185;
	}

	:global(.takeover-seize) {
		background: linear-gradient(110deg, #fda4af, #fb7185 55%, #f43f5e);
		color: #2a0410;
	}

	@media (max-width: 420px) {
		.takeover-duel {
			grid-template-columns: minmax(0, 1fr);
		}
		.duel-arrow {
			display: none;
		}
		.duel-side--buyer {
			text-align: left;
			align-items: flex-start;
		}
		.duel-side--buyer .duel-pilot {
			flex-direction: row;
		}
	}
</style>
