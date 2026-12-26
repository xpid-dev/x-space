<script lang="ts">
	import { Sparkles } from "@lucide/svelte";
	import ActionDialogShell from "./action-dialog-shell.svelte";
	import { getCardIcon } from "$lib/components/player-meta";
	import type { LastCard } from "$lib/engine/types";

	let {
		open = false,
		onOpenChange,
		card,
		onContinue,
	}: {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		card: LastCard | null;
		onContinue: () => void;
	} = $props();

	const def = $derived(card?.card ?? null);
	const Icon = $derived(def ? getCardIcon(def.icon) : Sparkles);
	const isAnomaly = $derived(def?.deck === "anomaly");
	const chipLabel = $derived(isAnomaly ? "Cosmic Anomaly" : "Subspace Transmission");
</script>

{#if def}
	<ActionDialogShell
		{open}
		{onOpenChange}
		title={chipLabel}
		description={def.name}
		testid="card-dialog"
	>
		<div class="card-dialog" data-deck={def.deck}>
			<div class="card-icon-disc" aria-hidden="true">
				<Icon size={34} strokeWidth={2} />
			</div>
			<p class="card-effect-summary" data-testid="card-summary">{def.summary}</p>
			<p class="card-flavor">{def.description}</p>
			<div class="dialog-buttons">
				<button class="dialog-btn dialog-btn-primary" data-testid="card-continue-button" onclick={onContinue}>
					<span>Continue</span>
				</button>
			</div>
		</div>
	</ActionDialogShell>
{/if}
