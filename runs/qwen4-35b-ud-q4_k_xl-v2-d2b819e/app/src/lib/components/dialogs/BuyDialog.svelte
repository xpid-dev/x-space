<script lang="ts">
	import { Flag, SkipForward } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { GALAXY_RENT_BY_COUNT, PROPERTY_GROUPS, spaceAt } from "$lib/engine/board";
	import { game } from "$lib/stores/game.svelte";
	import type { PendingAction } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Buy/Pass prompt for unowned territory. Forced dialog — the only way out
	 * is a decision. Enter/exit motion lives in ActionDialog.
	 */
	let {
		open,
		pending,
	}: {
		open: boolean;
		pending: Extract<PendingAction, { kind: "buy" }>;
	} = $props();

	const state = $derived(game.state);
	const player = $derived(state ? state.players[state.currentPlayerIndex] : null);
	const space = $derived(spaceAt(pending.space));
	const isGalaxy = $derived(space.kind === "galaxy");
	const group = $derived(space.kind === "property" ? PROPERTY_GROUPS[space.group] : null);
	const affordable = $derived((player?.credits ?? 0) >= pending.price);
	const shortfall = $derived(Math.max(0, pending.price - (player?.credits ?? 0)));
</script>

<ActionDialog
	open={open}
	dialog="buy"
	title={isGalaxy ? `${space.name} Warp Gate is unclaimed` : `${space.name} is unclaimed`}
	description={isGalaxy
		? "Claim the Warp Gate — its toll scales with every Galaxy you control."
		: `Claim ${space.name} and collect rent from every rival who dares land here.`}
>
	<div class="ticket" role="group" aria-label="Purchase terms">
		<div class="ticket__row">
			<span class="ticket__label">Price</span>
			<span class="ticket__value ticket__value--price">{pending.price} CR</span>
		</div>
		{#if isGalaxy}
			<div class="ticket__row">
				<span class="ticket__label">Toll ladder</span>
				<span class="ticket__value ticket__value--mono">
					{GALAXY_RENT_BY_COUNT.slice(1).join(" / ")} CR
				</span>
			</div>
			<p class="ticket__note">
				1 Gate = 25 CR · 2 = 50 · 3 = 100 · 4 = 200, collected on every landing.
			</p>
		{:else if group}
			<div class="ticket__row">
				<span class="ticket__label">Territory</span>
				<span class="ticket__value ticket__value--group">
					<span class="ticket__chip" style:background={group.color} aria-hidden="true"></span>
					{group.label}
				</span>
			</div>
			<div class="ticket__row">
				<span class="ticket__label">Base rent</span>
				<span class="ticket__value ticket__value--mono">
					{space.kind === "property" ? space.rentTiers[0] : 0} CR
				</span>
			</div>
			<p class="ticket__note">
				System Bonus: own both {group.label} planets to double rent and unlock the
				Starbase.
			</p>
		{/if}
		<div class="ticket__row ticket__row--credits">
			<span class="ticket__label">Your credits</span>
			<span class="ticket__value ticket__value--mono" data-dialog-credits>
				{player?.credits.toLocaleString("en-US") ?? "—"} CR
			</span>
		</div>
	</div>

	{#snippet footer()}
		<Button variant="ghost" data-action="pass" onclick={() => game.buy("pass")}>
			<SkipForward size={14} aria-hidden="true" />
			Pass
		</Button>
		<span class="flex flex-col items-end gap-1">
			<Button data-action="buy" disabled={!affordable} onclick={() => game.buy("buy")}>
				<Flag size={14} aria-hidden="true" />
				Claim — {pending.price} CR
			</Button>
			{#if !affordable}
				<span class="text-[10.5px] font-semibold tracking-wide text-destructive" role="status">
					Short by {shortfall.toLocaleString("en-US")} CR — pass to hold funds.
				</span>
			{/if}
		</span>
	{/snippet}
</ActionDialog>

<style>
	.ticket {
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: 12px 14px;
		border: 1px solid oklch(0.32 0.04 262 / 0.8);
		border-radius: 12px;
		background: oklch(0.14 0.025 262 / 0.7);
	}

	.ticket__row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}

	.ticket__label {
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: oklch(0.66 0.03 250);
	}

	.ticket__value {
		font-size: 13px;
		font-weight: 700;
		color: oklch(0.93 0.01 240);
	}

	.ticket__value--price {
		font-family: var(--font-mono);
		font-size: 16px;
		color: oklch(0.85 0.14 85);
	}

	.ticket__value--mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	.ticket__value--group {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.ticket__chip {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		box-shadow: 0 0 6px -1px currentColor;
	}

	.ticket__row--credits {
		padding-top: 7px;
		border-top: 1px dashed oklch(0.36 0.04 262 / 0.7);
	}

	.ticket__note {
		font-size: 11px;
		line-height: 1.45;
		color: oklch(0.62 0.03 250);
	}
</style>