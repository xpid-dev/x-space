<script lang="ts">
	import { Gavel, Hand, Sparkles, Zap } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { nextAuctionMinimum } from "$lib/engine/auction";
	import { getSpace } from "$lib/engine/board";
	import type { PendingAuction } from "$lib/engine/types";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { gameStore } from "$lib/stores/game.svelte";
	import { GROUP_COLORS } from "$lib/theme/colors";
	import ActionDialog from "./ActionDialog.svelte";

	const gameState = $derived(gameStore.state);
	const phase = $derived(gameState?.phase ?? "awaiting-roll");
	const pending = $derived(phase === "auction" ? (gameState?.pendingAuction ?? null) : null);
	const open = $derived(phase === "auction" && pending !== null);
	let lastPending = $state<PendingAuction | null>(null);
	let customBid = $state(0);

	$effect(() => {
		if (phase === "auction" && gameState?.pendingAuction) {
			lastPending = { ...gameState.pendingAuction };
		}
	});

	const active = $derived(pending ?? lastPending);
	const space = $derived(active ? getSpace(active.spaceIndex) : null);
	const ownable = $derived(space && (space.kind === "property" || space.kind === "galaxy") ? space : null);
	const bidder = $derived(
		gameState?.players.find((candidate) => candidate.id === active?.currentBidderId) ?? null,
	);
	const highBidder = $derived(
		active?.highBidderId !== null && active?.highBidderId !== undefined
			? (gameState?.players.find((candidate) => candidate.id === active.highBidderId) ?? null)
			: null,
	);
	const locked = $derived(isAiTurnLocked(gameStore.state));
	const accent = $derived(
		ownable?.kind === "property"
			? GROUP_COLORS[ownable.colorGroup]
			: ownable?.kind === "galaxy"
				? "#c4b5fd"
				: "#fb923c",
	);
	const nextMinimum = $derived(
		active && ownable ? nextAuctionMinimum(active, ownable.price) : 1,
	);

	$effect(() => {
		const minimum = nextMinimum;
		const bidderId = active?.currentBidderId;
		if (bidderId !== undefined) customBid = minimum;
	});

	const canBidMinimum = $derived(
		!locked && !!bidder && nextMinimum <= bidder.credits && active !== null,
	);
	const incrementBid = $derived(
		active && ownable ? nextMinimum + active.minIncrement : nextMinimum,
	);
	const canBidIncrement = $derived(
		canBidMinimum && !!bidder && incrementBid <= bidder.credits,
	);
	const customValid = $derived(
		canBidMinimum &&
			!!bidder &&
			Number.isInteger(customBid) &&
			customBid >= nextMinimum &&
			customBid <= bidder.credits,
	);
	const shortfall = $derived(!!bidder && nextMinimum > bidder.credits);
	const title = $derived(ownable ? `Orbital Auction // ${ownable.name}` : "Orbital Auction");
	const description = $derived(
		ownable
			? `${highBidder ? `${highBidder.name} leads at ${active?.currentBid ?? 0} CR.` : "No bids yet — opening bid starts the clock."} Passed sectors go to the last bidder standing.`
			: "",
	);
</script>

<ActionDialog
	{open}
	eyebrow="Auction Channel // Open Bid"
	{title}
	{description}
	{accent}
	{locked}
	testId="auction-dialog"
>
	{#if ownable && active && bidder}
		<div
			class="space-y-3"
			data-space-index={active.spaceIndex}
			data-current-bidder={active.currentBidderId}
		>
			<div class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
				<div class="flex min-w-0 items-center gap-2">
					<span
						class="grid size-9 shrink-0 place-items-center rounded-lg border"
						style={`border-color: color-mix(in srgb, ${accent} 45%, transparent); background: color-mix(in srgb, ${accent} 14%, transparent); color: ${accent};`}
						aria-hidden="true"
					>
						<Gavel class="size-4" />
					</span>
					<div class="min-w-0">
						<p class="truncate text-sm font-bold text-white">{ownable.name}</p>
						<p class="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-slate-400">
							List {ownable.price} CR · Increment {active.minIncrement} CR
						</p>
					</div>
				</div>
				<Badge
					variant="outline"
					class="shrink-0 border-orange-300/35 bg-orange-300/10 px-2 py-1 font-mono text-xs font-bold text-orange-200"
					data-testid="auction-current-bid"
				>
					{active.currentBid > 0 ? `${active.currentBid} CR` : "No bid"}
				</Badge>
			</div>

			<div class="grid grid-cols-2 gap-2">
				<div class="rounded-lg border border-white/10 bg-black/25 px-3 py-2">
					<p class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-slate-400">
						High bidder
					</p>
					<p class="mt-0.5 truncate text-sm font-bold text-slate-100">
						{highBidder?.name ?? "Open"}
					</p>
				</div>
				<div class="rounded-lg border border-orange-300/20 bg-orange-400/[0.06] px-3 py-2">
					<p class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-orange-300/80">
						Next minimum
					</p>
					<p class="mt-0.5 font-mono text-sm font-bold text-orange-200">{nextMinimum} CR</p>
				</div>
			</div>

			<div
				class="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs"
				data-testid="auction-bidder"
			>
				<span class="truncate text-slate-400">{bidder.name} to act</span>
				<span class="shrink-0 font-mono font-bold text-slate-100">
					{bidder.credits.toLocaleString("en-US")} CR available
				</span>
			</div>

			<div class="grid grid-cols-2 gap-2">
				<Button
					data-testid="auction-bid-increment"
					variant="outline"
					disabled={!canBidIncrement || locked}
					onclick={() => gameStore.bid(incrementBid)}
					class="min-h-12 w-full border-orange-300/25 bg-orange-400/[0.06] text-xs text-orange-100 hover:bg-orange-400/15"
				>
					<Zap class="size-4" />
					Quick Bid · {incrementBid} CR
				</Button>
				<div class="flex min-w-0 items-center gap-1.5">
					<label class="sr-only" for="auction-custom-bid">Custom bid in credits</label>
					<input
						id="auction-custom-bid"
						data-testid="auction-bid-input"
						type="number"
						min={nextMinimum}
						max={bidder.credits}
						step="1"
						bind:value={customBid}
						class="min-h-12 min-w-0 flex-1 rounded-lg border border-white/15 bg-slate-900 px-2 font-mono text-xs text-slate-100 outline-none focus:border-orange-300/60"
					/>
					<Button
						data-testid="auction-bid-custom"
						disabled={!customValid || locked}
						onclick={() => gameStore.bid(customBid)}
						class="min-h-12 min-w-12 shrink-0 bg-slate-800 px-3 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
					>
						Bid
					</Button>
				</div>
			</div>

			{#if !highBidder}
				<p class="flex items-start gap-1.5 text-xs leading-snug text-slate-400">
					<Sparkles class="mt-0.5 size-3.5 shrink-0 text-orange-300" />
					You have the opening move. Bid at least {nextMinimum} CR or drop out to leave the sector
					unclaimed.
				</p>
			{:else}
				<p class="flex items-start gap-1.5 text-xs leading-snug text-slate-400">
					<Hand class="mt-0.5 size-3.5 shrink-0 text-orange-300" />
					Raise above {highBidder.name}'s {active.currentBid} CR bid, or drop out. The last bidder
					standing pays their bid.
				</p>
			{/if}
			{#if shortfall}
				<p class="text-xs text-amber-300">
					Next bid exceeds available credits — Drop Out to continue without debt.
				</p>
			{/if}
			{#if locked}
				<p class="text-xs text-slate-400">AI Pilot bidding… controls lock until this seat resolves.</p>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<Button
			data-testid="auction-drop"
			variant="outline"
			disabled={locked}
			onclick={() => gameStore.dropOut()}
			class="min-h-12 w-full border-white/15 bg-transparent text-sm text-slate-200 hover:bg-white/10 hover:text-white"
		>
			Drop Out
		</Button>
		<Button
			data-testid="auction-bid"
			disabled={!canBidMinimum || locked}
			onclick={() => gameStore.bid(nextMinimum)}
			class="min-h-12 w-full bg-orange-300 text-sm font-bold text-slate-950 hover:bg-orange-200 disabled:bg-slate-800 disabled:text-slate-400 disabled:opacity-100"
		>
			<Gavel class="size-4" />
			Bid · {nextMinimum} CR
		</Button>
	{/snippet}
</ActionDialog>
