<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Hostile Takeover (Fast-Pace Modifier): landing on an opponent's
	 * un-upgraded, unmortgaged planet offers a buyout at 2× its price. The
	 * offer is evaluated before rent — accepting skips rent entirely, declining
	 * falls through to the normal rent/debt path.
	 */
	const prompt = $derived(game.prompt?.kind === "takeover" ? game.prompt : null);

	const info = $derived.by(() => {
		if (!prompt) return null;
		const space = getSpace(prompt.spaceIndex);
		if (space.kind !== "property") return null;
		return { name: space.name, price: space.price };
	});
	const ownerName = $derived(game.state?.players[prompt?.ownerId ?? 0]?.name ?? "the rival");
	const credits = $derived(game.active?.credits ?? 0);
	const locked = $derived(game.activeIsAi);
</script>

<ActionDialog
	open={prompt !== null}
	title={info ? `Seize ${info.name}?` : "Hostile takeover"}
	description={
		info
			? `${ownerName} holds ${info.name} undefended. Buyout: ${prompt?.price ?? 0} CR (2× price). You hold ${credits} CR — rent is waived if you take it.`
			: ""
	}
	locked={locked}
	testid="takeover-dialog"
>
	<div class="dialog-actions">
		<Button variant="outline" onclick={() => game.declineTakeover()} disabled={locked} data-testid="takeover-decline">
			Let it go
		</Button>
		<Button onclick={() => game.acceptTakeover()} disabled={locked} data-testid="takeover-accept">
			Buy {prompt?.price ?? 0} CR
		</Button>
	</div>
</ActionDialog>