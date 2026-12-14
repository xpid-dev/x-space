<script lang="ts">
	import { ArrowRight, Coins, Layers, RotateCw, Sparkles } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { getCard } from "$lib/engine/cards";
	import type { CardDraw, GameState } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";
	import CardGlyph from "./CardGlyph.svelte";

	let {
		open,
		card,
		game,
		onDismiss,
	}: {
		open: boolean;
		card: CardDraw | null;
		game: GameState;
		onDismiss: () => void;
	} = $props();

	const definition = $derived(card ? getCard(card.cardId) : null);
	const deckLabel = $derived(
		card?.deck === "cosmic-anomaly" ? "COSMIC ANOMALY" : "SUBSPACE TRANSMISSION",
	);
	const tone = $derived(definition?.tone ?? "cyan");
	const drawer = $derived(card ? (game.players[card.playerId] ?? null) : null);
	const deltaText = $derived.by(() => {
		if (!card) return "0 CR";
		if (card.creditsDelta === 0) return "0 CR";
		return `${card.creditsDelta > 0 ? "+" : "−"}${Math.abs(card.creditsDelta).toLocaleString("en-US")} CR`;
	});
	const remainingLabel = $derived.by(() => {
		if (!card) return "";
		return `${card.deckRemaining} card${card.deckRemaining === 1 ? "" : "s"} left in draw pile`;
	});
</script>

{#snippet icon()}
	{#if definition}
		<CardGlyph icon={definition.icon} size={20} />
	{/if}
{/snippet}

{#snippet footer()}
	<Button
		type="button"
		class="dialog-btn dialog-btn--primary card-continue"
		data-testid="card-continue-button"
		onclick={onDismiss}
	>
		{#if card?.kept}
			Stow in Cargo
		{:else}
			Continue
		{/if}
		<ArrowRight size={15} />
	</Button>
{/snippet}

<ActionDialog
	{open}
	eyebrow={`${deckLabel} · ${remainingLabel}`}
	title={definition?.title ?? "Transmission"}
	description={definition?.text ?? ""}
	{tone}
	testId="card-dialog"
	icon={icon}
	footer={footer}
	onOpenChange={(next) => {
		if (!next) onDismiss();
	}}
>
	{#if card && definition && drawer}
		<div class="card-reveal" data-kept={card.kept ? "true" : "false"}>
			<span class="card-reveal__scan" aria-hidden="true"></span>
			<div class="card-reveal__top">
				<span class="deck-chip">
					{#if card.deck === "cosmic-anomaly"}
						<Sparkles size={11} />
					{:else}
						<Layers size={11} />
					{/if}
					{deckLabel}
				</span>
				<div class="card-flags">
					{#if card.kept}
						<span class="flag flag--kept">KEPT IN CARGO</span>
					{/if}
					{#if card.reshuffled}
						<span class="flag flag--reshuffle">
							<RotateCw size={10} />
							RESHUFFLED
						</span>
					{/if}
				</div>
			</div>

			<div class="card-reveal__body">
				<span class="card-sigil" aria-hidden="true">
					<CardGlyph icon={definition.icon} size={34} />
				</span>
				<div class="card-copy">
					<span class="card-issuer">{drawer.name} · CARD {String(card.serial).padStart(2, "0")}</span>
					<strong class="card-title" data-testid="card-title">{definition.title}</strong>
					<p class="card-flavor">“{definition.flavor}”</p>
				</div>
			</div>

			<div class="outcome-panel" data-testid="card-outcome">
				<div class="outcome-head">
					<span class="outcome-label">
						<Coins size={12} />
						EFFECT APPLIED
					</span>
					<span
						class="outcome-delta"
						class:outcome-delta--gain={card.creditsDelta > 0}
						class:outcome-delta--loss={card.creditsDelta < 0}
						data-testid="card-delta"
					>
						{deltaText}
					</span>
				</div>
				<p class="outcome-text">{card.outcome}</p>
			</div>

			<div class="card-meta">
				<span>{remainingLabel}</span>
				<span class="meta-dot">·</span>
				<span>DISCARD {game.decks[card.deck].discard.length}</span>
			</div>
		</div>
	{/if}
</ActionDialog>

<style>
	.card-reveal {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		overflow: hidden;
		padding: 0.85rem;
		border-radius: 0.9rem;
		border: 1px solid color-mix(in oklab, var(--dialog-accent) 36%, rgba(148, 163, 184, 0.18));
		background:
			radial-gradient(
				circle at 88% 0%,
				color-mix(in oklab, var(--dialog-accent) 20%, transparent),
				transparent 56%
			),
			radial-gradient(
				circle at 8% 100%,
				color-mix(in oklab, var(--dialog-accent) 12%, transparent),
				transparent 52%
			),
			linear-gradient(155deg, rgba(14, 25, 48, 0.88), rgba(4, 9, 20, 0.88));
	}

	.card-reveal__scan {
		position: absolute;
		inset: 0;
		pointer-events: none;
		opacity: 0.28;
		background: repeating-linear-gradient(
			0deg,
			color-mix(in oklab, var(--dialog-accent) 10%, transparent) 0 1px,
			transparent 1px 4px
		);
		mask-image: linear-gradient(180deg, black, transparent 78%);
	}

	.card-reveal__top {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.deck-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.32rem;
		padding: 0.22rem 0.46rem;
		border-radius: 999px;
		border: 1px solid color-mix(in oklab, var(--dialog-accent) 45%, transparent);
		background: color-mix(in oklab, var(--dialog-accent) 12%, transparent);
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: color-mix(in oklab, var(--dialog-accent) 78%, white);
	}

	.card-flags {
		display: flex;
		gap: 0.3rem;
		flex-wrap: wrap;
	}

	.flag {
		display: inline-flex;
		align-items: center;
		gap: 0.22rem;
		padding: 0.18rem 0.4rem;
		border-radius: 0.35rem;
		font-family: var(--font-mono);
		font-size: 0.46rem;
		font-weight: 800;
		letter-spacing: 0.1em;
		border: 1px solid rgba(148, 163, 184, 0.24);
		color: var(--muted-foreground);
	}

	.flag--kept {
		border-color: rgba(45, 212, 191, 0.5);
		background: rgba(45, 212, 191, 0.12);
		color: #99f6e4;
	}

	.flag--reshuffle {
		border-color: rgba(192, 132, 252, 0.45);
		background: rgba(192, 132, 252, 0.1);
		color: #e9d5ff;
	}

	.card-reveal__body {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.8rem;
	}

	.card-sigil {
		display: grid;
		place-items: center;
		flex: none;
		width: 3.45rem;
		height: 3.45rem;
		border-radius: 1rem;
		border: 1px solid color-mix(in oklab, var(--dialog-accent) 48%, white);
		background:
			radial-gradient(
				circle at 34% 26%,
				color-mix(in oklab, var(--dialog-accent) 42%, white),
				transparent 52%
			),
			color-mix(in oklab, var(--dialog-accent) 20%, rgba(5, 11, 24, 0.9));
		color: color-mix(in oklab, var(--dialog-accent) 72%, white);
		box-shadow:
			0 0 24px -6px color-mix(in oklab, var(--dialog-accent) 70%, transparent),
			inset 0 1px 0 rgba(255, 255, 255, 0.16);
		animation: card-sigil-pop 360ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes card-sigil-pop {
		from {
			opacity: 0;
			transform: scale(0.82) rotate(-6deg);
		}
		to {
			opacity: 1;
			transform: scale(1) rotate(0);
		}
	}

	.card-copy {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
	}

	.card-issuer {
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.card-title {
		font-size: clamp(1rem, 2.2vw, 1.22rem);
		font-weight: 800;
		letter-spacing: -0.02em;
		line-height: 1.1;
		color: var(--foreground);
	}

	.card-flavor {
		margin: 0.1rem 0 0;
		font-size: 0.64rem;
		font-style: italic;
		line-height: 1.4;
		color: color-mix(in oklab, var(--muted-foreground) 88%, var(--foreground));
	}

	.outcome-panel {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.62rem 0.7rem;
		border-radius: 0.7rem;
		border: 1px solid rgba(148, 163, 184, 0.16);
		background: rgba(3, 8, 18, 0.58);
	}

	.outcome-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.outcome-label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.outcome-delta {
		font-family: var(--font-mono);
		font-size: 0.82rem;
		font-weight: 800;
		color: var(--foreground);
	}

	.outcome-delta--gain {
		color: #6ee7b7;
		text-shadow: 0 0 14px rgba(52, 211, 153, 0.4);
	}

	.outcome-delta--loss {
		color: #fda4af;
		text-shadow: 0 0 14px rgba(251, 113, 133, 0.35);
	}

	.outcome-text {
		margin: 0;
		font-size: 0.72rem;
		font-weight: 600;
		line-height: 1.5;
		color: color-mix(in oklab, var(--foreground) 88%, var(--muted-foreground));
	}

	.card-meta {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}

	.meta-dot {
		opacity: 0.6;
	}

	:global(.card-continue) {
		min-width: 9.5rem;
	}
</style>
