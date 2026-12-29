<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import {
		canBuildOutpost,
		canBuildStarbase,
		computeRent,
		OUTPOST_COST,
		STARBASE_COST,
	} from "$lib/engine/economy";
	import { spaceAt } from "$lib/engine/game";
	import type { GameState, Ownership } from "$lib/engine/types";
	import { aiTurn } from "$lib/stores/ai.svelte";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	interface UpgradePayload {
		readonly name: string;
		readonly outposts: number;
		readonly starbase: boolean;
		readonly credits: number;
		readonly canOutpost: boolean;
		readonly canStarbase: boolean;
		readonly rentNow: number;
		readonly rentOutpost: number | null;
		readonly rentStarbase: number | null;
	}

	let shown = $state<UpgradePayload | null>(null);

	/** Rent on a hypothetical build state — engine math, never re-derived in the UI. */
	function rentAfter(state: GameState, spaceIndex: number, patch: Partial<Ownership>): number {
		const own = state.ownership[spaceIndex];
		if (!own) return 0;
		const next: GameState = {
			...state,
			ownership: { ...state.ownership, [spaceIndex]: { ...own, ...patch } },
		};
		return computeRent(next, spaceIndex);
	}

	// Snapshot on open; the prompt stays open across builds, so the effect also
	// re-runs whenever ownership or credits change underneath it.
	$effect.pre(() => {
		const d = game.prompt;
		if (d?.kind !== "upgrade" || !game.state) return;
		const idx = d.spaceIndex;
		const own = game.state.ownership[idx];
		if (!own) return;
		const canOutpost = canBuildOutpost(game.state, idx);
		const canStarbase = canBuildStarbase(game.state, idx);
		shown = {
			name: spaceAt(idx).name,
			outposts: own.outposts,
			starbase: own.starbase,
			credits: game.active?.credits ?? 0,
			canOutpost,
			canStarbase,
			rentNow: computeRent(game.state, idx),
			rentOutpost: canOutpost
				? rentAfter(game.state, idx, { outposts: (own.outposts + 1) as Ownership["outposts"] })
				: null,
			rentStarbase: canStarbase ? rentAfter(game.state, idx, { starbase: true }) : null,
		};
	});

	const open = $derived(game.prompt?.kind === "upgrade");
	// Spectator-locked while an AI seat holds the turn (see BuyDialog).
	const locked = $derived(aiTurn.acting);
</script>

{#if shown}
	<ActionDialog
		open={open}
		title={`${shown.name} — Upgrade`}
		description="Raise structures on your world. Outposts need no color pair; the Starbase unlocks with the full pair."
		dismissible={!locked}
		onDismiss={() => game.skipUpgrade()}
	>
		<div class="dialog-body">
			<div class="dialog-facts">
				<div class="dialog-fact">
					<span class="dialog-fact-label">Structures</span>
					<span class="dialog-fact-value">
						{shown.starbase
							? "Starbase"
							: shown.outposts === 0
								? "None yet"
								: `${String(shown.outposts)} outpost${shown.outposts > 1 ? "s" : ""}`}
					</span>
				</div>
				<div class="dialog-fact">
					<span class="dialog-fact-label">Current rent</span>
					<span class="dialog-fact-value">{shown.rentNow} cr</span>
				</div>
				<div class="dialog-fact">
					<span class="dialog-fact-label">Your credits</span>
					<span class="dialog-fact-value">{shown.credits} cr</span>
				</div>
			</div>
			<div class="dialog-actions">
				{#if shown.canOutpost}
					<Button
						class="dialog-btn"
						disabled={locked || shown.credits < OUTPOST_COST}
						onclick={() => game.build("outpost")}
					>
						Build Outpost · {OUTPOST_COST} cr
						{#if shown.rentOutpost !== null}→ rent {shown.rentOutpost} cr{/if}
					</Button>
				{/if}
				{#if shown.canStarbase}
					<Button
						class="dialog-btn"
						disabled={locked || shown.credits < STARBASE_COST}
						onclick={() => game.build("starbase")}
					>
						Build Starbase · {STARBASE_COST} cr
						{#if shown.rentStarbase !== null}→ rent {shown.rentStarbase} cr{/if}
					</Button>
				{/if}
				<Button class="dialog-btn" variant="outline" disabled={locked} onclick={() => game.skipUpgrade()}>
					Done
				</Button>
			</div>
			<p class="dialog-hint">
				<span class="hint-fine">Esc to skip — building is optional</span>
				<span class="hint-coarse">Tap Done when you're finished</span>
			</p>
		</div>
	</ActionDialog>
{/if}
