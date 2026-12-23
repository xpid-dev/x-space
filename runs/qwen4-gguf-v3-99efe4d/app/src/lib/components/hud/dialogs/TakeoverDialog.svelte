<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { aiController } from "$lib/stores/ai-controller.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import { GROUP_LABELS } from "$lib/components/board/visuals";
	import ActionDialog from "./ActionDialog.svelte";
	import type { LandingDecision } from "$lib/engine/economy";
	import type { PropertySpace } from "$lib/engine/types";

	type TakeoverDecision = Extract<LandingDecision, { kind: "takeover" }>;

	const decision = $derived(gameStore.takeoverDecision);
	const game = $derived(gameStore.game);
	const credits = $derived(game?.players[game.currentPlayerIndex]?.credits ?? 0);
	const affordable = $derived(decision !== null && credits >= decision.price);
	// M6: an AI Pilot owns the turn — the dialog is visible but inert.
	const locked = $derived(aiController.aiActive);

	// Lags one step behind `decision` so the panel keeps its content during exit.
	let shown = $state<TakeoverDecision | null>(null);
	$effect(() => {
		if (decision !== null) shown = decision;
	});

	const space = $derived(shown ? BOARD[shown.index] : null);
	const property = $derived(space?.kind === "property" ? (space as PropertySpace) : null);
	const ownerName = $derived.by(() => {
		const current = shown;
		return current
			? (game?.players.find((p) => p.id === current.owner)?.name ?? "a rival")
			: "";
	});
</script>

<ActionDialog
	open={decision !== null}
	dismissible={!locked}
	ondismiss={gameStore.declineTakeover}
	testId="takeover-dialog"
	kicker={property ? `Hostile Takeover · ${GROUP_LABELS[property.colorGroup]}` : "Hostile Takeover"}
	title={space?.name ?? ""}
	description={`${ownerName} holds an un-upgraded ${space?.name ?? "planet"}. Seize it from them at 2× the base price — or pay the rent instead.`}
>
	{#if shown}
		<div class="sm-price-row">
			<span class="sm-price" data-testid="takeover-price">{shown.price}₡</span>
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
			onclick={gameStore.acceptTakeover}
			data-testid="takeover-button"
		>
			Seize{shown ? ` · ${shown.price}₡` : ""}
		</Button>
		<Button variant="outline" class="sm-action" onclick={gameStore.declineTakeover} disabled={locked} data-testid="takeover-rent-button">
			Pay rent instead
		</Button>
	{/snippet}
</ActionDialog>