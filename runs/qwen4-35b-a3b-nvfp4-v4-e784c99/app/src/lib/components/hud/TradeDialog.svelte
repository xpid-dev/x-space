<script lang="ts">
	/**
	 * M7 Direct Asset Trading dialog (docs/8-milestone-trading-auctions.md
	 * §2): compose a proposal (credits / un-upgraded sectors / Escape
	 * Thrusters) during turn management, then either watch the AI Pilot's
	 * deterministic verdict or hand the proposal to a human recipient for
	 * an explicit Accept / Decline. Everything routes through the market
	 * store — the engine stays the single source of truth for valuation.
	 */
	import { getSpace } from "$lib/engine/board";
	import { gameStore } from "$lib/stores/game.svelte";
	import type { TradeSide } from "$lib/engine/types";
	import { Button } from "../ui/button";
	import HullMark from "../board/HullMark.svelte";
	import DialogFrame from "./DialogFrame.svelte";
	import TradeSidePicker from "./TradeSidePicker.svelte";

	let { open = $bindable(false) }: { open?: boolean } = $props();

	const game = $derived(gameStore.game);
	const active = $derived.by(() => {
		const g = game;
		return g ? g.players[g.currentPlayerIndex] : undefined;
	});
	const pending = $derived(gameStore.pendingTrade);
	const verdict = $derived(gameStore.tradeVerdict);
	const reviewing = $derived(pending !== null && verdict === null);

	/** Other solvent seats — the proposal counterparty candidates. */
	const counterparts = $derived.by(() => {
		const g = game;
		if (!g || !active) return [];
		return g.players.filter((p) => !p.bankrupt && p.id !== active.id);
	});

	/** The chosen counterparty: the user's override when still legal,
	 *  otherwise the first solvent seat (no $effect sync malpractice). */
	let toIdOverride = $state<number | null>(null);
	const toId = $derived.by(() => {
		const first = counterparts[0]?.id ?? null;
		return toIdOverride !== null && counterparts.some((p) => p.id === toIdOverride)
			? toIdOverride
			: first;
	});
	let give = $state({ credits: 0, tiles: [] as number[], thrusters: 0 });
	let receive = $state({ credits: 0, tiles: [] as number[], thrusters: 0 });
	let errorCode = $state<string | null>(null);
	/** Defers every dismissal through DialogFrame's exit beat. */
	let closing = $state(false);

	const recipient = $derived.by(() => {
		const g = game;
		return g && toId !== null ? g.players.find((p) => p.id === toId) : undefined;
	});

	const EMPTY_MESSAGES: Readonly<Record<string, string>> = {
		selfTrade: "You cannot trade with yourself.",
		offererNotActive: "Only the active commander can propose trades.",
		seatBankrupt: "That seat is out of the match.",
		creditsExceedBalance: "Offered credits exceed that seat's balance.",
		thrustersExceedHoldings: "Offered thrusters exceed that seat's holdings.",
		tileUnowned: "That sector is unclaimed.",
		tileNotTradable: "Upgraded or mortgaged sectors cannot change hands.",
		duplicateTile: "Each sector can be offered only once.",
		phaseBlocked: "Trades open only during turn management.",
		seatLocked: "An AI pilot holds command.",
		pendingExists: "A proposal is already awaiting review.",
		emptyOffer: "Nothing to trade yet — offer something on both sides.",
		invalid: "That proposal does not parse.",
	};

	function resetDraft(): void {
		give = { credits: 0, tiles: [], thrusters: 0 };
		receive = { credits: 0, tiles: [], thrusters: 0 };
		errorCode = null;
		toIdOverride = null;
	}

	function close(): void {
		if (pending !== null) gameStore.cancelPendingTrade();
		gameStore.clearTradeVerdict();
		resetDraft();
		open = false;
		closing = false;
	}

	function propose(): void {
		if (recipient === undefined) return;
		const error = gameStore.proposeTrade(
			recipient.id,
			toSide(give),
			toSide(receive),
		);
		errorCode = error;
		if (error === null) resetDraft();
	}

	function toSide(draft: { credits: number; tiles: number[]; thrusters: number }): TradeSide {
		return { credits: draft.credits, tiles: [...draft.tiles], thrusters: draft.thrusters };
	}

	/** QA-11: empty sides get explicit copy — a bare em-dash reads as a
	 *  rendering glitch; each side names its own dispatch state. */
	function describeSide(side: TradeSide, emptyCopy: string): string {
		const parts: string[] = [];
		if (side.credits > 0) parts.push(`${side.credits} CR`);
		for (const tile of side.tiles) parts.push(getSpace(tile).name);
		if (side.thrusters > 0) parts.push(`Escape Thrusters ×${side.thrusters}`);
		return parts.length > 0 ? parts.join(" · ") : emptyCopy;
	}

	const proposer = $derived.by(() => {
		const g = game;
		return pending && g ? g.players.find((p) => p.id === pending.fromId) : undefined;
	});
	const reviewer = $derived.by(() => {
		const g = game;
		return pending && g ? g.players.find((p) => p.id === pending.toId) : undefined;
	});
</script>

{#snippet tradeActions()}
	{#if verdict !== null}
		<div class="dialog-actions">
			<Button class="dialog-primary" data-action="trade-close" onclick={() => (closing = true)}>
				CLOSE
			</Button>
		</div>
	{:else if reviewing && pending !== null && proposer !== undefined && reviewer !== undefined}
		<div class="dialog-actions">
			<Button
				class="dialog-accept"
				data-action="accept-trade"
				onclick={() => gameStore.acceptPendingTrade()}
			>
				ACCEPT
			</Button>
			<Button
				class="dialog-decline"
				variant="secondary"
				data-action="decline-trade"
				onclick={() => gameStore.declinePendingTrade()}
			>
				DECLINE
			</Button>
			<Button
				class="dialog-withdraw"
				variant="secondary"
				data-action="withdraw-trade"
				aria-label="Withdraw the proposal (the proposer's action)"
				onclick={() => (closing = true)}
			>
				WITHDRAW
			</Button>
		</div>
	{:else}
		<div class="dialog-actions">
			<Button
				class="dialog-primary"
				data-action="propose-trade"
				disabled={recipient === undefined}
				onclick={propose}
			>
				PROPOSE
			</Button>
			<Button
				class="dialog-secondary"
				variant="secondary"
				data-action="trade-close"
				onclick={() => (closing = true)}
			>
				CLOSE
			</Button>
		</div>
	{/if}
{/snippet}

{#if open && game !== null && active !== undefined}
	<DialogFrame
		{open}
		kicker={reviewing ? "INCOMING TRADE PROPOSAL" : "DIRECT ASSET TRADING"}
		title={reviewing && reviewer !== undefined ? `REVIEW · ${reviewer.name.toUpperCase()}` : "TRADE OFFER"}
		accent="var(--signal-mint)"
		escapeAction={close}
		footer={tradeActions}
		autoCloseWhen={closing}
		autoCloseCommit={close}
	>
		{#if verdict !== null}
			<p class="trade-note" data-trade-verdict={verdict} role="status">
				{#if verdict === "accepted"}
					Trade confirmed — the AI Pilot accepted the proposal and ownership
					transferred atomically.
				{:else}
					The AI Pilot declined — the proposal was logged and nothing changed
					hands. Pilots never initiate trades, but they answer fairly.
				{/if}
			</p>
		{:else if reviewing && pending !== null && proposer !== undefined && reviewer !== undefined}
			<!-- QA-11: one perspective — the viewer IS the reviewing seat (YOU),
			     the counterparty keeps its third-person name. -->
			<p class="trade-note" data-dialog="trade-review">
				<strong style="--livery: {proposer.livery}">{proposer.name}</strong>
				proposes to
				<strong style="--livery: {reviewer.livery}">you</strong>
				— review the terms, then accept or decline. Declining is free and never
				penalized.
			</p>
			<dl class="stat-grid" aria-label="Proposal terms">
				<div class="stat">
					<dt>YOU RECEIVE</dt>
					<dd data-review-receive>{describeSide(pending.give, "NOTHING OFFERED")}</dd>
				</div>
				<div class="stat">
					<dt>YOU HAND OVER</dt>
					<dd data-review-give>{describeSide(pending.receive, "NOTHING TO HAND OVER")}</dd>
				</div>
			</dl>
		{:else}
			<p class="trade-note" data-dialog="trade">
				Trade credits, un-upgraded sectors, and kept Escape Thrusters with another
				solvent commander during turn management. AI Pilots answer proposals
				deterministically; human pilots review before anything moves.
			</p>

			<div class="counter-row" role="group" aria-label="Counterparty">
				<span class="trade-label">COUNTERPARTY</span>
				<div class="counter-chips">
					{#each counterparts as seat (seat.id)}
						<Button
							class="counter"
							variant="secondary"
							aria-pressed={toId === seat.id}
							data-trade-counterparty={seat.id}
							onclick={() => {
								toIdOverride = seat.id;
								errorCode = null;
							}}
						>
							<HullMark hull={seat.hull} livery={seat.livery} size={16} />
							{seat.name}
							{#if seat.controller === "ai"}
								<span class="counter-ai">AI</span>
							{/if}
						</Button>
					{/each}
				</div>
			</div>

			{#if recipient !== undefined}
				<TradeSidePicker title="YOU OFFER" {game} player={active} bind:side={give} />
				<TradeSidePicker title="YOU RECEIVE" {game} player={recipient} bind:side={receive} />
			{/if}

			{#if errorCode !== null}
				<p class="trade-error" data-trade-error={errorCode} role="alert">
					{EMPTY_MESSAGES[errorCode] ?? "That proposal does not parse."}
				</p>
			{/if}
		{/if}
	</DialogFrame>
{/if}

<style>
	.trade-note {
		margin: 0;
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 1.5;
		letter-spacing: 0.03em;
		color: var(--muted-foreground);
	}

	.trade-label {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.counter-row {
		display: grid;
		gap: 5px;
	}

	.counter-chips {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}

	:global(.counter) {
		flex: 0 1 auto;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 10px;
		letter-spacing: 0.08em;
		min-height: 44px;
	}

	:global(.counter[aria-pressed="true"]) {
		border-color: var(--signal-mint);
		color: var(--signal-mint);
		background: var(--surface-elevated);
	}

	.counter-ai {
		font-size: 8px;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--signal-amber);
		border: 1px solid var(--signal-amber);
		border-radius: 4px;
		padding: 1px 3px;
	}

	.trade-error {
		margin: 0;
		padding: 7px 9px;
		border-radius: 8px;
		border: 1px solid var(--destructive, #ff6b6b);
		background: var(--muted);
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.04em;
		color: var(--destructive-foreground, #ffb3b3);
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 6px;
		margin: 0;
	}

	.stat {
		display: grid;
		gap: 2px;
		padding: 7px 9px;
		border-radius: 8px;
		background: var(--muted);
		border: 1px solid var(--border);
	}

	.stat dt {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.stat dd {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 700;
		color: var(--signal-mint);
		line-height: 1.4;
	}

	.dialog-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	:global(.dialog-primary) {
		flex: 1 1 160px;
		background: var(--signal-mint);
		color: var(--primary-foreground);
		box-shadow:
			0 0 14px rgba(79, 227, 165, 0.3),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}

	:global(.dialog-accept) {
		flex: 1 1 140px;
		background: var(--signal-mint);
		color: var(--primary-foreground);
		box-shadow:
			0 0 14px rgba(79, 227, 165, 0.3),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}

	:global(.dialog-decline) {
		flex: 1 1 120px;
		color: var(--muted-foreground);
	}

	:global(.dialog-withdraw) {
		flex: 1 1 120px;
		color: var(--micro-foreground);
	}

	:global(.dialog-secondary) {
		flex: 0 0 auto;
		color: var(--muted-foreground);
	}
</style>
