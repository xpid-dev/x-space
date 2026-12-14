<script lang="ts">
	import { ShieldAlert, Swords } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { PROPERTY_GROUPS, spaceAt } from "$lib/engine/board";
	import { game } from "$lib/stores/game.svelte";
	import type { PendingAction } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Hostile Takeover prompt (Fast-Pace modifier). Landing on a rival's
	 * unbuilt, unmortgaged planet offers a 2× list buyout — credits flow to
	 * the owner — or decline and pay the rent toll instead. Forced dialog,
	 * same motion language as every other decision.
	 */
	let {
		open,
		pending,
	}: {
		open: boolean;
		pending: Extract<PendingAction, { kind: "takeover" }>;
	} = $props();

	const state = $derived(game.state);
	const player = $derived(state ? state.players[state.currentPlayerIndex] : null);
	const space = $derived(spaceAt(pending.space));
	const group = $derived(space.kind === "property" ? PROPERTY_GROUPS[space.group] : null);
	const ownerId = $derived(state?.ownership.owner[pending.space] ?? null);
	const owner = $derived(ownerId !== null ? state?.players[ownerId] : null);
	const affordable = $derived((player?.credits ?? 0) >= pending.price);
	const shortfall = $derived(Math.max(0, pending.price - (player?.credits ?? 0)));
	const rent = $derived(space.kind === "property" ? space.rentTiers[0] : 0);
</script>

<ActionDialog
	open={open}
	dialog="takeover"
	tone="danger"
	title="Hostile Takeover"
	description="{space.name} flies the colors of ${owner?.name ?? 'a rival'} — unbuilt and undefended."
>
	<div class="ticket" role="group" aria-label="Takeover terms">
		<div class="ticket__row">
			<span class="ticket__label">Target</span>
			<span class="ticket__value ticket__value--group">
				{#if group}
					<span class="ticket__chip" style:background={group.color} aria-hidden="true"></span>
				{/if}
				{space.name}
			</span>
		</div>
		<div class="ticket__row">
			<span class="ticket__label">Seize price</span>
			<span class="ticket__value ticket__value--price" data-dialog-price>
				{pending.price} CR
				<span class="ticket__multi">2× list</span>
			</span>
		</div>
		<div class="ticket__row">
			<span class="ticket__label">If you decline</span>
			<span class="ticket__value ticket__value--mono">Pay {rent} CR rent toll</span>
		</div>
		<p class="ticket__note">
			Seizing pays {owner?.name ?? 'the rival'} directly and flips ownership — the planet
			arrives bare, with no Outposts. Your credits:
			<span class="ticket__credits" data-dialog-credits>
				{player?.credits.toLocaleString("en-US") ?? "—"} CR
			</span>.
		</p>
	</div>

	{#snippet footer()}
		<Button variant="ghost" data-action="decline-takeover" onclick={() => game.resolveTakeover("decline")}>
			<ShieldAlert size={14} aria-hidden="true" />
			Decline &amp; pay rent
		</Button>
		<span class="flex flex-col items-end gap-1">
			<Button variant="destructive" data-action="seize-takeover" disabled={!affordable} onclick={() => game.resolveTakeover("seize")}>
				<Swords size={14} aria-hidden="true" />
				Seize — {pending.price} CR
			</Button>
			{#if !affordable}
				<span class="text-[10.5px] font-semibold tracking-wide text-destructive" role="status">
					Short by {shortfall.toLocaleString("en-US")} CR — decline to pay the toll.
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
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
		font-family: var(--font-mono);
		font-size: 16px;
		color: oklch(0.72 0.2 25);
	}

	.ticket__multi {
		font-family: var(--font-sans, inherit);
		font-size: 9.5px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: oklch(0.66 0.03 250);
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

	.ticket__note {
		font-size: 11px;
		line-height: 1.45;
		color: oklch(0.62 0.03 250);
	}

	.ticket__credits {
		font-family: var(--font-mono);
		font-weight: 700;
		color: oklch(0.88 0.06 145);
	}
</style>