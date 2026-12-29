<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Swords } from "@lucide/svelte";
	import { spaceAt } from "$lib/engine/game";
	import { aiTurn } from "$lib/stores/ai.svelte";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	interface TakeoverPayload {
		readonly spaceName: string;
		readonly ownerName: string;
		readonly price: number;
		readonly credits: number;
	}

	let shown = $state<TakeoverPayload | null>(null);

	// Snapshot the offer when it opens; keep it through the exit transition so
	// the panel never blanks mid-animation (decision clears on resolve).
	$effect.pre(() => {
		const d = game.prompt;
		if (d?.kind !== "takeover" || !game.state) return;
		const owner = game.state.players.find((p) => p.id === d.ownerId);
		shown = {
			spaceName: spaceAt(d.spaceIndex).name,
			ownerName: owner?.name ?? "A rival",
			price: d.price,
			credits: game.active?.credits ?? 0,
		};
	});

	const open = $derived(game.prompt?.kind === "takeover");
	const affordable = $derived(shown !== null && shown.credits >= shown.price);
	// Spectator-locked while an AI seat holds the turn (see BuyDialog).
	const locked = $derived(aiTurn.acting);
</script>

{#if shown}
	<ActionDialog
		open={open}
		title="Hostile Takeover"
		description={`${shown.ownerName} holds ${shown.spaceName} undefended. Seize it for 2× base price — or pass and pay rent.`}
		dismissible={!locked}
		onDismiss={() => game.passTakeover()}
	>
		<div class="dialog-body">
			<div class="dialog-facts">
				<div class="dialog-fact">
					<span class="dialog-fact-label">Seize cost · 2× base</span>
					<span class="dialog-fact-value">{shown.price} cr</span>
				</div>
				<div class="dialog-fact">
					<span class="dialog-fact-label">Owner</span>
					<span class="dialog-fact-value">{shown.ownerName}</span>
				</div>
				<div class="dialog-fact">
					<span class="dialog-fact-label">Your credits</span>
					<span class="dialog-fact-value">{shown.credits} cr</span>
				</div>
			</div>
			<div class="dialog-actions-row">
				<Button
					class="dialog-btn dialog-btn--grow"
					disabled={locked || !affordable}
					onclick={() => game.acceptTakeover()}
				>
					<Swords aria-hidden="true" />
					{affordable ? `Seize · ${shown.price} cr` : "Can't afford"}
				</Button>
				<Button
					class="dialog-btn dialog-btn--grow"
					variant="outline"
					disabled={locked}
					onclick={() => game.passTakeover()}
				>
					Pay Rent
				</Button>
			</div>
			<p class="dialog-hint">
				<span class="hint-fine">Passing charges the rent you deferred</span>
				<span class="hint-coarse">Pay Rent keeps the planet with its owner</span>
			</p>
		</div>
	</ActionDialog>
{/if}
