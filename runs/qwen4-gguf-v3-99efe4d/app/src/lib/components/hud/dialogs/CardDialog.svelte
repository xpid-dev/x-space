<script lang="ts">
	import { cardById, DECK_LABELS } from "$lib/engine/cards";
	import { aiController } from "$lib/stores/ai-controller.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import ActionDialog from "./ActionDialog.svelte";
	import { cardIcon } from "./cardIcons";
	import type { CardDef, DrawnCard } from "$lib/engine/types";

	const drawn = $derived(gameStore.pendingCard);

	// Lags one step behind `drawn` so the panel keeps its content while the
	// exit animation plays (the store clears the card the moment it is dismissed).
	let shown = $state<DrawnCard | null>(null);
	$effect(() => {
		if (drawn !== null) shown = drawn;
	});

	const shownCard = $derived(shown ? cardById(shown.cardId) : null);
	const shownIcon = $derived(shownCard ? cardIcon(shownCard.icon) : null);
	const keepable = $derived(shownCard?.effect.kind === "gainKeepable");
	const danger = $derived(
		shownCard?.effect.kind === "moveTo" && shownCard.effect.trap === true,
	);
	// M6: an AI Pilot owns the turn — the draw is presented but inert.
	const locked = $derived(aiController.aiActive);

	/** Human-readable effect line for the draw dialog (matches the log copy). */
	function effectCopy(card: CardDef): string {
		const effect = card.effect;
		switch (effect.kind) {
			case "credits":
				return effect.amount >= 0 ? `Collect ${effect.amount}₡.` : `Pay ${-effect.amount}₡.`;
			case "payPerUpgrade":
				return `Pay ${effect.amount}₡ for every Outpost you operate.`;
			case "moveTo":
				return effect.trap
					? "The Event Horizon seizes your ship."
					: "Your ship jumps across the ring.";
			case "gainKeepable":
				return "A keepable card joins your hand.";
		}
	}
</script>

<ActionDialog
	open={drawn !== null}
	dismissible={!locked}
	ondismiss={gameStore.dismissCard}
	testId="card-dialog"
	kicker={shown ? DECK_LABELS[shown.deck] : ""}
	title={shownCard?.title ?? ""}
	description={shownCard?.summary ?? ""}
	tone={danger ? "danger" : "default"}
>
	{#if shownCard && shownIcon}
		{@const CardGlyph = shownIcon}
		<div class="sm-card-body">
			<span class="sm-card-icon" aria-hidden="true">
				<CardGlyph class="sm-card-glyph" stroke-width={1.6} />
			</span>
			<p class="sm-card-effect">
				{effectCopy(shownCard)}
				{#if keepable}
					<span class="sm-card-keep" data-testid="card-keepable">
						KEPT — burn it to escape the Black Hole.
					</span>
				{/if}
			</p>
		</div>
	{/if}

	{#snippet footer()}
		<Button class="sm-action" onclick={gameStore.dismissCard} disabled={locked} data-testid="card-continue-button">
			Continue
		</Button>
	{/snippet}
</ActionDialog>