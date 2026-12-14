<script lang="ts">
	import { Satellite, Star } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { MAX_OUTPOSTS, OUTPOST_COST, PROPERTY_GROUPS, STARBASE_COST, spaceAt } from "$lib/engine/board";
	import { buildingLevel, computeRent, ownsFullPair } from "$lib/engine/economy";
	import { game } from "$lib/stores/game.svelte";
	import type { PendingAction, PropertySpace } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * On-landing Upgrade prompt: raise Outposts (up to 3) on your own planet,
	 * or the Starbase tier once the full color pair stands on 3 Outposts.
	 * The bay stays open across builds — Stand down closes it.
	 */
	let {
		open,
		pending,
	}: {
		open: boolean;
		pending: Extract<PendingAction, { kind: "upgrade" }>;
	} = $props();

	const state = $derived(game.state);
	const player = $derived(state ? state.players[state.currentPlayerIndex] : null);
	const space = $derived(spaceAt(pending.space) as PropertySpace);
	const group = $derived(PROPERTY_GROUPS[space.group]);
	const level = $derived(state ? buildingLevel(state, pending.space) : 0);
	const quote = $derived(state ? computeRent(state, pending.space) : null);
	const pair = $derived(state && player ? ownsFullPair(state, player.id, space.group) : false);
	const credits = $derived(player?.credits ?? 0);
	const canOutpost = $derived(level < MAX_OUTPOSTS && credits >= OUTPOST_COST);
	const canStarbase = $derived(level === MAX_OUTPOSTS && pair && credits >= STARBASE_COST);

	const TIERS = ["Bare rock", "1 Outpost", "2 Outposts", "3 Outposts", "Starbase"] as const;
</script>

<ActionDialog
	open={open}
	dialog="upgrade"
	title={`Upgrade Bay — ${space.name}`}
	description={`Your ${group.label} territory${quote ? ` · current rent ${quote.amount} CR per landing` : ""}.`}
>
	<div class="bay" role="group" aria-label="Rent ladder">
		<div class="bay__pair" class:bay__pair--on={pair}>
			{pair
				? `System Bonus active — ${group.label} pair owned, all rent ×2.`
				: `Own both ${group.label} planets to double rent and unlock the Starbase.`}
		</div>
		<ol class="bay__ladder">
			{#each TIERS as tier, i (tier)}
				<li
					class="bay__rung"
					class:bay__rung--current={i === level}
					class:bay__rung--locked={i === 4 && !pair}
					data-tier={i}
				>
					<span class="bay__rung-name">
						{#if i === 4}
							<Star size={11} aria-hidden="true" />
						{:else if i > 0}
							<Satellite size={11} aria-hidden="true" />
						{/if}
						{tier}
					</span>
					<span class="bay__rung-rent">
						{space.rentTiers[i]! * (pair ? 2 : 1)} CR
					</span>
					{#if i === level}
						<span class="bay__rung-flag">Current</span>
					{/if}
				</li>
			{/each}
		</ol>
	</div>

	{#snippet footer()}
		<Button variant="ghost" data-action="upgrade-done" onclick={() => game.closeUpgrade()}>
			Stand down
		</Button>
		{#if level < MAX_OUTPOSTS}
			<span class="flex flex-col items-end gap-1">
				<Button data-action="build-outpost" disabled={!canOutpost} onclick={() => game.buildOutpost()}>
					<Satellite size={14} aria-hidden="true" />
					Build Outpost — {OUTPOST_COST} CR
				</Button>
				{#if credits < OUTPOST_COST}
					<span class="text-[10.5px] font-semibold tracking-wide text-destructive" role="status">
						Need {(OUTPOST_COST - credits).toLocaleString("en-US")} more CR.
					</span>
				{/if}
			</span>
		{:else}
			<span class="flex flex-col items-end gap-1">
				<Button data-action="build-starbase" disabled={!canStarbase} onclick={() => game.buildStarbase()}>
					<Star size={14} aria-hidden="true" />
					Build Starbase — {STARBASE_COST} CR
				</Button>
				{#if !pair}
					<span class="text-[10.5px] font-semibold tracking-wide text-muted-foreground" role="status">
						Requires the full {group.label} pair.
					</span>
				{:else if credits < STARBASE_COST}
					<span class="text-[10.5px] font-semibold tracking-wide text-destructive" role="status">
						Need {(STARBASE_COST - credits).toLocaleString("en-US")} more CR.
					</span>
				{/if}
			</span>
		{/if}
	{/snippet}
</ActionDialog>

<style>
	.bay {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.bay__pair {
		padding: 8px 12px;
		border: 1px dashed oklch(0.4 0.05 262 / 0.8);
		border-radius: 10px;
		font-size: 11.5px;
		line-height: 1.45;
		color: oklch(0.7 0.03 250);
	}

	.bay__pair--on {
		border-style: solid;
		border-color: oklch(0.75 0.15 85 / 0.55);
		background: oklch(0.85 0.14 85 / 0.08);
		color: oklch(0.88 0.12 85);
		font-weight: 600;
	}

	.bay__ladder {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.bay__rung {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 10px;
		border: 1px solid oklch(0.3 0.035 262 / 0.7);
		border-radius: 9px;
		background: oklch(0.15 0.025 262 / 0.6);
		font-size: 12px;
	}

	.bay__rung--current {
		border-color: oklch(0.72 0.16 220 / 0.65);
		background: oklch(0.72 0.16 220 / 0.1);
		box-shadow: 0 0 12px -4px oklch(0.72 0.16 220 / 0.5);
	}

	.bay__rung--locked {
		opacity: 0.55;
	}

	.bay__rung-name {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-weight: 600;
		color: oklch(0.88 0.01 240);
	}

	.bay__rung-rent {
		margin-left: auto;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		color: oklch(0.85 0.14 85);
	}

	.bay__rung-flag {
		padding: 1px 6px;
		border-radius: 999px;
		background: oklch(0.72 0.16 220 / 0.2);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: oklch(0.85 0.12 220);
	}
</style>