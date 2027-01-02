<script lang="ts">
	import { getSpace } from "$lib/engine/board";
	import { takeoverOffer } from "$lib/engine/economy";
	import { aiTurnActive } from "$lib/stores/ai.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { formatCR } from "$lib/format";
	import HullMark from "../board/HullMark.svelte";
	import { Button } from "../ui/button";
	import DialogFrame from "./DialogFrame.svelte";

	const pending = $derived(gameStore.pending);
	const open = $derived(pending.kind === "takeover");
	const tile = $derived(pending.kind === "takeover" ? pending.tile : -1);

	const game = $derived(gameStore.game);
	const offer = $derived.by(() => (game && tile >= 0 ? takeoverOffer(game, tile) : null));
	const space = $derived(tile >= 0 ? getSpace(tile) : null);
	const owner = $derived.by(() => {
		if (!game || !offer) return null;
		return game.players.find((p) => p.id === offer.ownerId) ?? null;
	});
	const me = $derived.by(() => {
		if (!game) return null;
		return game.players[game.currentPlayerIndex] ?? null;
	});
	// M6: AI pilot holds command — spectator readout, controller commits.
	const aiDeciding = $derived(aiTurnActive());
</script>

<DialogFrame
	{open}
	kicker="HOSTILE TAKEOVER · PRIORITY BID"
	title={space?.name ?? "RIVAL SECTOR"}
	accent="#ff5c77"
	escapeAction={() => gameStore.declineTakeover()}
	aiDeciding={aiDeciding}
>
	<div class="takeover-body" data-dialog="takeover">
		<p class="takeover-line">
			<span class="takeover-owner-mark" aria-hidden="true">
				{#if owner}
					<HullMark hull={owner.hull} livery={owner.livery} size={22} />
				{/if}
			</span>
			<span>
				<strong class="takeover-owner-name">{owner?.name ?? "RIVAL"}</strong>
				holds {space?.name ?? "this sector"} — unmortgaged, un-upgraded.
			</span>
		</p>

		<div class="takeover-pricing">
			<span class="pricing-label">TAKEOVER COST</span>
			<span class="pricing-value">{formatCR(offer?.amount ?? 0)}</span>
			<span class="pricing-note">2× BASE PRICE · TRANSFERS TO YOU INSTANTLY</span>
		</div>

		<p class="takeover-reserve">
			YOUR RESERVE: <span class="reserve-value">{formatCR(me?.credits ?? 0)}</span>
		</p>
	</div>

	<div class="takeover-actions">
		<Button
			class="takeover-btn"
			data-action="takeover"
			onclick={() => gameStore.acceptTakeover()}
		>
			TAKE OVER — {formatCR(offer?.amount ?? 0)}
		</Button>
		<Button
			class="decline-btn"
			variant="outline"
			data-action="decline"
			onclick={() => gameStore.declineTakeover()}
		>
			DECLINE — PAY RENT
		</Button>
	</div>
</DialogFrame>

<style>
	.takeover-body {
		display: grid;
		gap: 12px;
	}

	.takeover-line {
		display: flex;
		gap: 10px;
		align-items: center;
		font-size: 12.5px;
		line-height: 1.5;
		color: var(--muted-foreground);
		margin: 0;
	}

	.takeover-owner-mark {
		display: inline-flex;
		filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.5));
	}

	.takeover-owner-name {
		color: var(--foreground);
	}

	.takeover-pricing {
		display: grid;
		gap: 2px;
		padding: 10px 12px;
		border-radius: 8px;
		background: var(--surface-elevated);
		border: 1px solid var(--border-strong);
	}

	.pricing-label {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.22em;
		color: var(--micro-foreground);
	}

	.pricing-value {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 24px;
		letter-spacing: 0.06em;
		color: #ff5c77;
		text-shadow: 0 0 16px rgba(255, 92, 119, 0.4);
	}

	.pricing-note {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.takeover-reserve {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.16em;
		color: var(--muted-foreground);
		margin: 0;
	}

	.reserve-value {
		color: var(--signal-mint);
	}

	.takeover-actions {
		display: grid;
		gap: 8px;
	}

	:global(.takeover-btn) {
		background: #ff5c77;
		color: var(--primary-foreground);
		font-size: 13px;
		box-shadow: 0 0 18px rgba(255, 92, 119, 0.35);
	}

	:global(.decline-btn) {
		color: var(--muted-foreground);
		font-size: 11px;
	}
</style>
