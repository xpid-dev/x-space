<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { ANOMALY_ACCENT, cardIconFor, TRANSMISSION_ACCENT } from "$lib/components/board/palette";
	import { CARDS } from "$lib/engine/cards";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * The card reveal. The store draws at prompt time (deck piles settle the
	 * moment the dialog opens — the dialog *is* the reveal), and Continue runs
	 * the effect through the engine, after which landing prompts re-derive.
	 * Same presence-layer enter/exit motion language as Buy/Pass.
	 */
	const prompt = $derived(game.prompt?.kind === "card" ? game.prompt : null);
	const def = $derived(prompt ? CARDS[prompt.cardId] : null);
	const deckLabel = $derived(prompt?.deck === "anomaly" ? "Cosmic Anomaly" : "Subspace Transmission");
	const accent = $derived(prompt?.deck === "anomaly" ? ANOMALY_ACCENT : TRANSMISSION_ACCENT);
	const Icon = $derived(prompt ? cardIconFor(prompt.cardId) : null);
	const locked = $derived(game.activeIsAi);
</script>

<ActionDialog
	open={prompt !== null && def !== null}
	title={def?.title ?? "Card draw"}
	description=""
	locked={locked}
	testid="card-dialog"
>
	<div class="card-face" style:--accent={accent}>
		<span class="card-deck-kicker">{deckLabel}</span>
		{#if Icon}
			<div class="card-icon-wrap">
				<Icon class="card-icon" aria-hidden="true" />
			</div>
		{/if}
		<p class="card-text">{def?.text ?? ""}</p>
	</div>
	<div class="dialog-actions">
		<Button onclick={() => game.continueCard()} disabled={locked} data-testid="card-continue">
			Continue
		</Button>
	</div>
</ActionDialog>