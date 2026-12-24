<script lang="ts">
	import { SvelteSet } from "svelte/reactivity";
	import { Button } from "$lib/components/ui/button";
	import { Handshake } from "@lucide/svelte";
	import { getSpace } from "$lib/engine/board";
	import { game } from "$lib/stores/game.svelte";
	import { proposeTrade, resolveTrade, tradeForm, withdrawTradeOffer } from "$lib/stores/negotiation.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Direct Asset Trading (Milestone 7) — two modes sharing one dialog:
	 *
	 *  1. **Compose** (`tradeForm.open`): the active pilot offers credits,
	 *     bare Planets/Galaxies, and Escape Thrusters to any solvent rival.
	 *     Upgraded worlds are blocked (Outposts/Starbases cannot transfer).
	 *  2. **Review** (a `pendingTrade` is parked): the recipient sees the full
	 *     offer and Accepts/Declines; AI recipients are a spectator view while
	 *     the controller evaluates. The proposer may Withdraw at any time.
	 *
	 * The proposal only reaches the engine GameState when *sent* — that is what
	 * makes a mid-trade reload resumable (the form itself is view-local).
	 */
	const pending = $derived(game.state?.pendingTrade ?? null);
	const composing = $derived(tradeForm.open && game.canTrade);
	const reviewing = $derived(pending !== null && !composing);
	const open = $derived(composing || reviewing);

	const proposer = $derived(game.active);
	const proposerId = $derived(proposer?.id ?? -1);

	/** Everyone except the proposer — the offer may target any solvent rival. */
	const rivals = $derived(
		(game.state?.players ?? []).filter((p) => p.id !== proposerId && !p.bankrupt),
	);

	// ----- Compose form state (view-local strings; parsed on send) -----
	let recipientId = $state<number | null>(null);
	let creditsAInput = $state("0");
	let creditsBInput = $state("0");
	let thrustersInput = $state("0");
	let offeredWorlds = $state<SvelteSet<number>>(new SvelteSet());
	let requestedWorlds = $state<SvelteSet<number>>(new SvelteSet());
	let error = $state<string | null>(null);

	function resetForm(): void {
		recipientId = null;
		creditsAInput = "0";
		creditsBInput = "0";
		thrustersInput = "0";
		offeredWorlds = new SvelteSet();
		requestedWorlds = new SvelteSet();
		error = null;
	}

	function openForm(): void {
		resetForm();
		tradeForm.open = true;
	}

	function parseAmount(raw: string): number {
		const parsed = Number.parseInt(raw, 10);
		return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
	}

	/** Tradable (bare, unmortgaged) worlds of one pilot, with block notes. */
	function worldsOf(playerId: number): { index: number; name: string; price: number; tradable: boolean }[] {
		const out: { index: number; name: string; price: number; tradable: boolean }[] = [];
		for (const [key, record] of Object.entries(game.state?.ownership ?? {})) {
			if (record.ownerId !== playerId) continue;
			const space = getSpace(Number(key));
			if (space.kind !== "property" && space.kind !== "galaxy") continue;
			out.push({
				index: Number(key),
				name: space.name,
				price: space.price,
				tradable: record.upgrades === 0 && !record.mortgaged,
			});
		}
		return out.sort((a, b) => a.index - b.index);
	}

	const yourWorlds = $derived(worldsOf(proposerId));
	const theirWorlds = $derived(worldsOf(recipientId ?? -1));
	const recipient = $derived(
		recipientId !== null ? (game.state?.players[recipientId] ?? null) : null,
	);

	const creditsA = $derived(parseAmount(creditsAInput));
	const creditsB = $derived(parseAmount(creditsBInput));
	const thrusters = $derived(parseAmount(thrustersInput));
	const maxThrusters = $derived(proposer?.keptCards.length ?? 0);

	const offerIsEmpty = $derived(
		creditsA === 0 && creditsB === 0 && offeredWorlds.size === 0 && requestedWorlds.size === 0 && thrusters === 0,
	);
	const canSend = $derived(recipientId !== null && !offerIsEmpty);

	function toggle(set: SvelteSet<number>, index: number): SvelteSet<number> {
		const next = new SvelteSet(set);
		if (next.has(index)) next.delete(index);
		else next.add(index);
		return next;
	}

	function send(): void {
		if (recipientId === null) return;
		const reason = proposeTrade(game, {
			proposerId: proposerId,
			recipientId,
			creditsA: Math.min(creditsA, proposer?.credits ?? 0),
			creditsB: Math.min(creditsB, recipient?.credits ?? 0),
			spacesA: [...offeredWorlds],
			spacesB: [...requestedWorlds],
			thrusters: thrusters,
		});
		if (reason !== null) {
			error = reason;
			return;
		}
		tradeForm.open = false; // review mode takes over with the parked offer
	}

	// ----- Review mode helpers -----
	const reviewRecipient = $derived(
		pending !== null ? (game.state?.players[pending.recipientId] ?? null) : null,
	);
	const reviewRecipientIsAi = $derived(
		reviewRecipient !== null && game.controllerOf(reviewRecipient.id) === "ai",
	);
	const canWithdraw = $derived(pending !== null && pending.proposerId === proposerId);

	function worldNames(indices: readonly number[]): string {
		return indices
			.map((index) => getSpace(index).name)
			.join(", ");
	}
</script>

<ActionDialog
	open={open}
	title={composing ? "Trade Offer" : "Review Trade Offer"}
	description={composing
		? "Offer credits, bare Planets & Galaxies, or Escape Thrusters. Upgraded worlds cannot transfer."
		: pending !== null
			? `${game.state?.players[pending.proposerId]?.name ?? "A pilot"} proposes a swap.`
			: ""}
	locked={reviewing && reviewRecipientIsAi}
	lockedNote="AI Pilot is evaluating the offer…"
	testid="trade-dialog"
>
	{#if composing}
		<div class="trade-section-label">Trade with</div>
		<div class="trade-recipients" data-testid="trade-recipients">
			{#each rivals as rival (rival.id)}
				<button
					type="button"
					class="trade-recipient"
					class:trade-recipient--selected={recipientId === rival.id}
					onclick={() => {
						recipientId = rival.id;
						error = null;
					}}
					data-testid={`trade-recipient-${rival.id}`}
				>
					{rival.name}
					{#if game.controllerOf(rival.id) === "ai"}
						<span class="trade-recipient-credits">AI</span>
					{/if}
					<span class="trade-recipient-credits">{rival.credits} CR</span>
				</button>
			{/each}
		</div>

		<div class="trade-rows">
			<div class="trade-section-label">You offer</div>
			<div class="trade-row">
				<span class="trade-row-label">Credits</span>
				<input
					type="number"
					min="0"
					max={proposer?.credits ?? 0}
					disabled={(proposer?.credits ?? 0) === 0}
					bind:value={creditsAInput}
					aria-label="Credits you offer"
					data-testid="trade-credits-a"
				/>
			</div>
			<div class="trade-worlds">
				{#each yourWorlds as world (world.index)}
					{#if world.tradable}
						<label class="trade-world" class:trade-world--selected={offeredWorlds.has(world.index)}>
							<input
								type="checkbox"
								checked={offeredWorlds.has(world.index)}
								onchange={() => {
									offeredWorlds = toggle(offeredWorlds, world.index);
								}}
								data-testid={`trade-offer-${world.index}`}
							/>
							{world.name}
							<span class="trade-world-price">{world.price} CR</span>
						</label>
					{/if}
				{/each}
				{#if yourWorlds.length === 0}
					<span class="trade-empty">No worlds to offer yet.</span>
				{/if}
			</div>
			<div class="trade-row">
				<span class="trade-row-label">Escape Thrusters ({maxThrusters} in hand)</span>
				<input
					type="number"
					min="0"
					max={maxThrusters}
					disabled={maxThrusters === 0}
					bind:value={thrustersInput}
					aria-label="Escape Thrusters you offer"
					data-testid="trade-thrusters"
				/>
			</div>

			<div class="trade-section-label">You request{recipient !== null ? ` from ${recipient.name}` : ""}</div>
			<div class="trade-row">
				<span class="trade-row-label">Credits</span>
				<input
					type="number"
					min="0"
					max={recipient?.credits ?? 0}
					disabled={(recipient?.credits ?? 0) === 0}
					bind:value={creditsBInput}
					aria-label="Credits you request"
					data-testid="trade-credits-b"
				/>
			</div>
			<div class="trade-worlds">
				{#each theirWorlds as world (world.index)}
					<label
						class="trade-world"
						class:trade-world--selected={requestedWorlds.has(world.index)}
						class:trade-world--blocked={!world.tradable}
						title={world.tradable ? "" : "Upgraded or mortgaged — cannot transfer"}
					>
						<input
							type="checkbox"
							disabled={!world.tradable}
							checked={requestedWorlds.has(world.index)}
							onchange={() => {
								requestedWorlds = toggle(requestedWorlds, world.index);
							}}
							data-testid={`trade-request-${world.index}`}
						/>
						{world.name}
						<span class="trade-world-price">{world.price} CR</span>
					</label>
				{/each}
				{#if recipientId === null}
					<span class="trade-empty">Choose a rival to see their worlds.</span>
				{:else if theirWorlds.length === 0}
					<span class="trade-empty">They hold no tradable worlds.</span>
				{/if}
			</div>
		</div>

		{#if error !== null}
			<p class="trade-error" role="alert" data-testid="trade-error">{error}</p>
		{/if}

		<div class="dialog-actions">
			<Button
				variant="outline"
				onclick={() => {
					tradeForm.open = false;
					resetForm();
				}}
				data-testid="trade-cancel"
			>
				Cancel
			</Button>
			<Button disabled={!canSend} onclick={() => send()} data-testid="trade-send">
				<Handshake class="btn-icon" aria-hidden="true" /> Send Offer
			</Button>
		</div>
	{:else if pending !== null}
		<div class="trade-summary" data-testid="trade-summary">
			<div class="trade-summary-line">
				<span class="trade-summary-key">{game.state?.players[pending.proposerId]?.name} offers</span>
				<span>
					{pending.creditsA > 0 ? `${pending.creditsA} CR` : "—"}
					{pending.spacesA.length > 0 ? ` + ${worldNames(pending.spacesA)}` : ""}
					{pending.thrusters > 0 ? ` + ${pending.thrusters} thruster${pending.thrusters === 1 ? "" : "s"}` : ""}
				</span>
			</div>
			<div class="trade-summary-line">
				<span class="trade-summary-key">{game.state?.players[pending.recipientId]?.name} offers</span>
				<span>
					{pending.creditsB > 0 ? `${pending.creditsB} CR` : "—"}
					{pending.spacesB.length > 0 ? ` + ${worldNames(pending.spacesB)}` : ""}
				</span>
			</div>
		</div>

		{#if !reviewRecipientIsAi}
			<p class="trade-review-note">
				{reviewRecipient?.name ?? "The rival"} decides — hand over the controls, or
				{game.state?.players[pending.proposerId]?.name ?? "the proposer"} may withdraw.
			</p>
		{/if}

		<div class="dialog-actions">
			{#if canWithdraw}
				<Button variant="outline" onclick={() => withdrawTradeOffer(game)} data-testid="trade-withdraw">
					Withdraw
				</Button>
			{/if}
			{#if !reviewRecipientIsAi}
				<Button
					variant="outline"
					onclick={() => resolveTrade(game, false)}
					data-testid="trade-decline"
				>
					Decline
				</Button>
				<Button onclick={() => resolveTrade(game, true)} data-testid="trade-accept">
					Accept
				</Button>
			{/if}
		</div>
	{/if}
</ActionDialog>