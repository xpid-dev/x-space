<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { aiController } from "$lib/stores/ai-controller.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import { GROUP_LABELS } from "$lib/components/board/visuals";
	import ActionDialog from "./ActionDialog.svelte";
	import { GALAXY_RENT, type LandingDecision } from "$lib/engine/economy";
	import type { PropertySpace } from "$lib/engine/types";

	type BuyDecision = Extract<LandingDecision, { kind: "buy" }>;

	const decision = $derived(gameStore.buyDecision);
	const game = $derived(gameStore.game);
	const credits = $derived(game?.players[game.currentPlayerIndex]?.credits ?? 0);
	const affordable = $derived(decision !== null && credits >= decision.price);
	// M6: an AI Pilot owns the turn — the dialog is visible but inert.
	const locked = $derived(aiController.aiActive);

	// Lags one step behind `decision` so the panel keeps its content while the
	// exit animation plays (the store clears the decision the moment it resolves).
	let shown = $state<BuyDecision | null>(null);
	$effect(() => {
		if (decision !== null) shown = decision;
	});

	const space = $derived(shown ? BOARD[shown.index] : null);
	const property = $derived(space?.kind === "property" ? (space as PropertySpace) : null);
</script>

<ActionDialog
	open={decision !== null}
	dismissible={!locked}
	ondismiss={gameStore.pass}
	testId="buy-dialog"
	kicker={property ? `Unclaimed · ${GROUP_LABELS[property.colorGroup]}` : "Unclaimed · Warp Gate"}
	title={space?.name ?? ""}
	description={
		property
			? `Base rent ${property.rentTiers[0]}₡ — doubled when one pilot holds both ${GROUP_LABELS[property.colorGroup]} properties.`
			: `Rent scales with the galaxies its owner controls: ${GALAXY_RENT.join("₡ / ")}₡.`
	}
>
	{#if shown}
		<div class="sm-price-row">
			<span class="sm-price" data-testid="buy-price">{shown.price}₡</span>
			<span class="sm-price-note">
				{#if affordable}
					YOUR BALANCE {credits.toLocaleString("en-US")}₡
				{:else}
					INSUFFICIENT CREDITS — {credits.toLocaleString("en-US")}₡
				{/if}
			</span>
		</div>
	{/if}

	{#snippet footer()}
		<Button
			class="sm-action"
			disabled={!affordable || locked}
			onclick={gameStore.buy}
			data-testid="buy-button"
		>
			Buy{shown ? ` · ${shown.price}₡` : ""}
		</Button>
		<Button variant="outline" class="sm-action" onclick={gameStore.pass} disabled={locked} data-testid="pass-button">
			Pass
		</Button>
	{/snippet}
</ActionDialog>