<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Mandatory Buy/Pass decision when a player lands on an unowned property or
	 * galaxy. The Buy action is disabled when the player cannot afford it, so a
	 * broke player can only Pass (the only legal move — see `applyRent`).
	 */
	const prompt = $derived(game.prompt?.kind === "buy" ? game.prompt : null);

	const info = $derived.by(() => {
		if (!prompt) return null;
		const space = getSpace(prompt.spaceIndex);
		if (space.kind === "property") {
			return { name: space.name, price: space.price, rent: space.rent[0] };
		}
		if (space.kind === "galaxy") {
			return { name: space.name, price: space.price, rent: space.baseRent };
		}
		return null;
	});

	const credits = $derived(game.active?.credits ?? 0);
	const affordable = $derived(info !== null && credits >= info.price);
	// Milestone 6: while an AI Pilot owns the turn its dialog is a spectator
	// view — buttons lock so a human click can't resolve the AI's decision.
	const locked = $derived(game.activeIsAi);
</script>

<ActionDialog
	open={prompt !== null}
	title={info ? `Claim ${info.name}?` : "Claim property?"}
	description={info
		? `Unclaimed. Price ${info.price} CR · base rent ${info.rent} CR. You hold ${credits} CR.`
		: ""}
	locked={locked}
	testid="buy-dialog"
>
	<div class="dialog-actions">
		<Button variant="outline" onclick={() => game.pass()} disabled={locked} data-testid="pass">Pass</Button>
		<Button onclick={() => game.buy()} disabled={!affordable || locked} data-testid="buy">
			Buy {info?.price ?? 0} CR
		</Button>
	</div>
</ActionDialog>