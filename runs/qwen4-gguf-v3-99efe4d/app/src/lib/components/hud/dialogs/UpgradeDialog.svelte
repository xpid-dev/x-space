<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { outpostCost, starbaseCost } from "$lib/engine/economy";
	import { aiController } from "$lib/stores/ai-controller.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import { GROUP_LABELS } from "$lib/components/board/visuals";
	import ActionDialog from "./ActionDialog.svelte";
	import type { LandingDecision } from "$lib/engine/economy";
	import type { PropertySpace } from "$lib/engine/types";

	type UpgradeDecision = Extract<LandingDecision, { kind: "upgrade" }>;

	const decision = $derived(gameStore.upgradeDecision);
	const game = $derived(gameStore.game);
	const credits = $derived(game?.players[game.currentPlayerIndex]?.credits ?? 0);

	// Lags one step behind `decision` so the panel keeps its content during exit.
	let shown = $state<UpgradeDecision | null>(null);
	$effect(() => {
		if (decision !== null) shown = decision;
	});

	const space = $derived(shown ? BOARD[shown.index] : null);
	const property = $derived(space?.kind === "property" ? (space as PropertySpace) : null);
	const canBuildOutpost = $derived(
		shown !== null && shown.level < 3 && credits >= outpostCost(shown.index),
	);
	const canBuildStarbase = $derived(
		shown !== null && shown.canStarbase && credits >= starbaseCost(shown.index),
	);
	// M6: an AI Pilot owns the turn — the dialog is visible but inert.
	const locked = $derived(aiController.aiActive);
</script>

<ActionDialog
	open={decision !== null}
	dismissible={!locked}
	ondismiss={gameStore.declineUpgrade}
	testId="upgrade-dialog"
	kicker={property ? `Owned · ${GROUP_LABELS[property.colorGroup]}` : "Owned"}
	title={space?.name ?? ""}
	description={
		shown?.level === 3
			? "Three Outposts stand ready. Raise the Starbase — the crown of this orbit."
			: shown !== null
				? `Outposts ${shown.level}/3 — each one raises the rent paid by rivals who land here.`
				: ""
	}
>
	{#if shown && property}
		<div class="sm-price-row">
			{#if shown.level < 3}
				<span class="sm-price" data-testid="upgrade-outpost-cost">
					Outpost · {outpostCost(shown.index)}₡
				</span>
			{/if}
			{#if shown.canStarbase}
				<span class="sm-price sm-price--star" data-testid="upgrade-starbase-cost">
					Starbase · {starbaseCost(shown.index)}₡
				</span>
			{/if}
		</div>
		<p class="sm-hint">YOUR BALANCE {credits.toLocaleString("en-US")}₡</p>
	{/if}

	{#snippet footer()}
		{#if shown && shown.level < 3}
			<Button
				class="sm-action"
				disabled={!canBuildOutpost || locked}
				onclick={() => gameStore.build("outpost")}
				data-testid="build-outpost-button"
			>
				Build Outpost · {outpostCost(shown.index)}₡
			</Button>
		{/if}
		{#if shown?.canStarbase}
			<Button
				class="sm-action sm-action--star"
				disabled={!canBuildStarbase || locked}
				onclick={() => gameStore.build("starbase")}
				data-testid="build-starbase-button"
			>
				Build Starbase · {shown ? starbaseCost(shown.index) : 0}₡
			</Button>
		{/if}
		<Button variant="ghost" class="sm-action" onclick={gameStore.declineUpgrade} disabled={locked} data-testid="skip-upgrade-button">
			Skip
		</Button>
	{/snippet}
</ActionDialog>