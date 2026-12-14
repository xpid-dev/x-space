<script lang="ts">
	import { game } from "$lib/stores/game.svelte";
	import type { PendingAction } from "$lib/engine/types";
	import BuyDialog from "./BuyDialog.svelte";
	import CardDialog from "./CardDialog.svelte";
	import LiquidationDialog from "./LiquidationDialog.svelte";
	import TakeoverDialog from "./TakeoverDialog.svelte";
	import UpgradeDialog from "./UpgradeDialog.svelte";
	import VictoryDialog from "./VictoryDialog.svelte";

	/**
	 * Renders whichever action dialog the engine currently demands.
	 *
	 * Two timing rules shape this host:
	 *  1. Decision dialogs wait for the ship-flight animation to settle, so
	 *     motion never fights the prompt (instant under reduced motion).
	 *  2. The last decision is *latched* — when the engine clears `pending`,
	 *     the dialog keeps its data and plays its exit animation before the
	 *     ActionDialog unmounts it.
	 */
	const pending = $derived(game.state?.pending ?? null);
	const phase = $derived(game.state?.phase ?? "roll");
	const decisionOpen = $derived(pending !== null && !game.isAnimating);

	let slot = $state<PendingAction | null>(null);
	$effect(() => {
		if (pending) slot = pending;
	});
</script>

{#if slot}
	{#if slot.kind === "buy"}
		<BuyDialog open={decisionOpen && pending?.kind === "buy"} pending={slot} />
	{:else if slot.kind === "upgrade"}
		<UpgradeDialog open={decisionOpen && pending?.kind === "upgrade"} pending={slot} />
	{:else if slot.kind === "card"}
		<CardDialog open={decisionOpen && pending?.kind === "card"} pending={slot} />
	{:else if slot.kind === "takeover"}
		<TakeoverDialog open={decisionOpen && pending?.kind === "takeover"} pending={slot} />
	{:else}
		<LiquidationDialog open={decisionOpen && pending?.kind === "liquidate"} pending={slot} />
	{/if}
{/if}

{#if phase === "victory"}
	<VictoryDialog open={!game.isAnimating} />
{/if}