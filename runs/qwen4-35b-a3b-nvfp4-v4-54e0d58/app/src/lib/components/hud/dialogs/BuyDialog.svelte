<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { spaceAt } from "$lib/engine/game";
	import { aiTurn } from "$lib/stores/ai.svelte";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	interface BuyPayload {
		readonly name: string;
		readonly price: number;
		readonly isGalaxy: boolean;
		readonly credits: number;
	}

	let shown = $state<BuyPayload | null>(null);

	// Snapshot the prompt when it opens and keep it through the exit transition
	// so the panel never blanks mid-animation (decision clears on resolve).
	$effect.pre(() => {
		const d = game.prompt;
		if (d?.kind !== "buy" || !game.state) return;
		const space = spaceAt(d.spaceIndex);
		// A buy decision only ever exists on property/galaxy spaces — narrow for TS.
		if (space.kind !== "property" && space.kind !== "galaxy") return;
		shown = {
			name: space.name,
			price: space.price,
			isGalaxy: space.kind === "galaxy",
			credits: game.active?.credits ?? 0,
		};
	});

	const open = $derived(game.prompt?.kind === "buy");
	const affordable = $derived(shown !== null && shown.credits >= shown.price);
	// While an AI seat holds the turn the dialog is a spectator view: its
	// buttons and Esc/outside dismissal would execute the action FOR the AI.
	const locked = $derived(aiTurn.acting);
</script>

{#if shown}
	<ActionDialog
		open={open}
		title={shown.isGalaxy ? "Unclaimed Warp Gate" : "Unclaimed Planet"}
		description={shown.isGalaxy
			? `${shown.name} opens as a warp-gate estate — its rent climbs with every galaxy you hold.`
			: `${shown.name} is up for grabs. Claim it before a rival does.`}
		dismissible={!locked}
		onDismiss={() => game.pass()}
	>
		<div class="dialog-body">
			<div class="dialog-facts">
				<div class="dialog-fact">
					<span class="dialog-fact-label">Price</span>
					<span class="dialog-fact-value">{shown.price} cr</span>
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
					onclick={() => game.buy()}
				>
					{affordable ? `Buy · ${shown.price} cr` : "Can't afford"}
				</Button>
				<Button class="dialog-btn dialog-btn--grow" variant="outline" disabled={locked} onclick={() => game.pass()}>
					Pass
				</Button>
			</div>
			<p class="dialog-hint">
				<span class="hint-fine">Esc or click outside passes — the world goes to auction</span>
				<span class="hint-coarse">Tap Pass to send it to the Orbital Auction</span>
			</p>
		</div>
	</ActionDialog>
{/if}
