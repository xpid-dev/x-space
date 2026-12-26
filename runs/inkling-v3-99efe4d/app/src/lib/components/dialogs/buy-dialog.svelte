<script lang="ts">
	import { Rocket, Sparkles } from "@lucide/svelte";
	import ActionDialogShell from "./action-dialog-shell.svelte";
	import { buyPrice } from "$lib/engine/economy";
	import type { BuyableSpace } from "$lib/engine/types";

	let {
		open = false,
		onOpenChange,
		space,
		credits,
		onBuy,
		onPass,
	}: {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		space: BuyableSpace;
		credits: number;
		onBuy: () => void;
		onPass: () => void;
	} = $props();

	const price = $derived(buyPrice(space));
	const affordable = $derived(credits >= price);
	const isGalaxy = $derived(space.type === "galaxy");
</script>

<ActionDialogShell
	{open}
	{onOpenChange}
	title={isGalaxy ? `Claim Galaxy · ${space.name}` : `Buy · ${space.name}`}
	description={isGalaxy
		? "Galaxies score rent for every galaxy the owner holds — the richer the portfolio, the higher the payout."
		: "Own this space to earn rent whenever a rival lands on it. Full color pairs double the payout."}
	testid="buy-dialog"
>
	<div class="dialog-stat-row">
		<span class="dialog-stat-label">Purchase price</span>
		<strong>{price} CR</strong>
	</div>
	<div class="dialog-stat-row">
		<span class="dialog-stat-label">Your credits</span>
		<strong>{credits} CR</strong>
	</div>
	<div class="dialog-buttons">
		<button class="dialog-btn dialog-btn-ghost" data-testid="buy-pass-button" onclick={onPass}>Pass</button>
		<button
			class="dialog-btn dialog-btn-primary"
			data-testid="buy-confirm-button"
			disabled={!affordable}
			onclick={onBuy}
		>
			{#if isGalaxy}
				<Sparkles size={15} strokeWidth={2.4} aria-hidden="true" />
			{:else}
				<Rocket size={15} strokeWidth={2.4} aria-hidden="true" />
			{/if}
			<span>Buy · {price} CR</span>
		</button>
	</div>
</ActionDialogShell>
