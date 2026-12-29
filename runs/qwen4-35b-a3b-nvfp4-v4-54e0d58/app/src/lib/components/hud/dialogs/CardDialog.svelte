<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { CARD_ICONS, DECK_LABELS, describeEffect } from "$lib/card-copy";
	import { CARDS } from "$lib/engine/cards";
	import { game } from "$lib/stores/game.svelte";
	import { type CardReveal } from "$lib/stores/card-flow";
	import ActionDialog from "./ActionDialog.svelte";

	let shown = $state<CardReveal | null>(null);

	// Snapshot the reveal when it opens and keep it through the exit transition
	// so the panel never blanks mid-animation (cardReveal clears on dismiss).
	$effect.pre(() => {
		const reveal = game.cardReveal;
		if (!reveal) return;
		shown = reveal;
	});

	const open = $derived(game.cardReveal !== null);
	const def = $derived(shown ? CARDS[shown.cardId] : undefined);
	const Icon = $derived(def ? CARD_ICONS[def.icon] : undefined);
</script>

{#if shown && def}
	<ActionDialog
		open={open}
		testId="card-dialog"
		panelClass={`dialog-panel--card dialog-panel--${shown.deck}`}
		title={DECK_LABELS[shown.deck]}
		description="Drawn card — the effect is already applied to the board."
		dismissible
		onDismiss={() => game.dismissCard()}
	>
		<div class="card-reveal">
			<span class="card-reveal-deck" data-deck={shown.deck}>
				{shown.deck === "anomaly" ? "Hazard Card" : "Fleet Order"}
			</span>
			<div class="card-reveal-medallion" data-deck={shown.deck}>
				{#if Icon}
					<Icon size="30px" aria-hidden="true" />
				{/if}
			</div>
			<h3 class="card-reveal-name">{def.name}</h3>
			<p class="card-reveal-flavor">{def.flavor}</p>
			<p class="card-reveal-effect" data-testid="card-effect-summary">
				{describeEffect(def.effect)}
			</p>
			<div class="dialog-actions">
				<Button class="dialog-btn" size="lg" onclick={() => game.dismissCard()}>Continue</Button>
			</div>
			<p class="dialog-hint">
				<span class="hint-fine">Esc or click outside to continue</span>
				<span class="hint-coarse">Tap Continue to resume the turn</span>
			</p>
		</div>
	</ActionDialog>
{/if}
