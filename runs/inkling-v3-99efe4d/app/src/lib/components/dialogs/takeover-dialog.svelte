<script lang="ts">
	import { Link2, ArrowLeftRight } from "@lucide/svelte";
	import ActionDialogShell from "./action-dialog-shell.svelte";
	import { TAKEOVER_MULTIPLIER } from "$lib/engine/economy";
	import type { PropertySpace } from "$lib/engine/types";

	let {
		open = false,
		onOpenChange,
		space,
		ownerName,
		price,
		credits,
		onTakeover,
		onPass,
	}: {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		space: PropertySpace;
		ownerName: string;
		price: number;
		credits: number;
		onTakeover: () => void;
		onPass: () => void;
	} = $props();

	const affordable = $derived(credits >= price);
</script>

<ActionDialogShell
	{open}
	{onOpenChange}
	title="Hostile Takeover"
	description="The Hostile Takeover modifier is active — {ownerName}'s un-upgraded planet can be seized."
	testid="takeover-dialog"
>
	<div class="dialog-stat-row">
		<span class="dialog-stat-label">Takeover target</span>
		<strong>{space.name}</strong>
	</div>
	<div class="dialog-stat-row">
		<span class="dialog-stat-label">Price ({TAKEOVER_MULTIPLIER}× base value)</span>
		<strong data-testid="takeover-price">{price} CR</strong>
	</div>
	<div class="dialog-stat-row">
		<span class="dialog-stat-label">Your credits</span>
		<strong>{credits} CR</strong>
	</div>
	<p class="dialog-empty-note">
		<Link2 size={12} strokeWidth={2.4} aria-hidden="true" />
		Only un-upgraded properties can be seized — no outposts, no starbases.
	</p>
	<div class="dialog-buttons">
		<button class="dialog-btn dialog-btn-ghost" data-testid="takeover-pass-button" onclick={onPass}>
			<span>Pass — pay rent</span>
		</button>
		<button
			class="dialog-btn dialog-btn-primary"
			data-testid="takeover-confirm-button"
			disabled={!affordable}
			onclick={onTakeover}
		>
			<ArrowLeftRight size={15} strokeWidth={2.4} aria-hidden="true" />
			<span>Take over · {price} CR</span>
		</button>
	</div>
</ActionDialogShell>
