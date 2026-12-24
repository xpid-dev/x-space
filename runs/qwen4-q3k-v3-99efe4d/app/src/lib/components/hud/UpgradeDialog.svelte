<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import { nextUpgradeLevel, upgradeCost, upgradeTierCount } from "$lib/engine/economy";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Mandatory upgrade decision when a player lands on a property they own.
	 * Outposts stack up to 3; the Starbase (tier 4) requires the full colour pair
	 * (already guaranteed — the engine only offers it then). Skip is the legal
	 * alternative; Build is disabled when the player cannot afford it.
	 */
	const prompt = $derived(game.prompt?.kind === "upgrade" ? game.prompt : null);

	const info = $derived.by(() => {
		if (!prompt) return null;
		const space = getSpace(prompt.spaceIndex);
		if (space.kind !== "property") return null;
		const record = game.state?.ownership[prompt.spaceIndex];
		if (!record) return null;
		const next = nextUpgradeLevel(record.upgrades);
		return {
			name: space.name,
			current: record.upgrades,
			next,
			cost: upgradeCost(space),
		};
	});

	const credits = $derived(game.active?.credits ?? 0);
	const affordable = $derived(info !== null && credits >= info.cost);

	function outposts(n: number): string {
		return n === 1 ? "1 Outpost" : `${n} Outposts`;
	}
	const nextLabel = $derived(
		info?.next === "starbase" ? "Starbase" : outposts(upgradeTierCount(info?.next ?? 0)),
	);
	const currentLabel = $derived(
		info?.current === "starbase"
			? "a Starbase"
			: upgradeTierCount(info?.current ?? 0) === 0
				? "no upgrades"
				: outposts(upgradeTierCount(info?.current ?? 0)),
	);
	const locked = $derived(game.activeIsAi);
</script>

<ActionDialog
	open={prompt !== null}
	title={info ? `Upgrade ${info.name}` : "Upgrade property"}
	description={info
		? `You hold ${currentLabel}. Next: ${nextLabel} for ${info.cost} CR. You hold ${credits} CR.`
		: ""}
	locked={locked}
	testid="upgrade-dialog"
>
	<div class="dialog-actions">
		<Button variant="outline" onclick={() => game.skipUpgrade()} disabled={locked} data-testid="skip-upgrade">
			Skip
		</Button>
		<Button onclick={() => game.buildUpgrade()} disabled={!affordable || locked} data-testid="build-upgrade">
			Build {info?.cost ?? 0} CR
		</Button>
	</div>
</ActionDialog>