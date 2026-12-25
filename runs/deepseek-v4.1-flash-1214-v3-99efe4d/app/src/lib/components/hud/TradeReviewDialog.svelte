<script lang="ts">
	import { ArrowLeftRight, Check, X } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import type { PendingTrade } from "$lib/engine/types";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { gameStore } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	const gameState = $derived(gameStore.state);
	const phase = $derived(gameState?.phase ?? "awaiting-roll");
	const pending = $derived(phase === "trade-review" ? (gameState?.pendingTrade ?? null) : null);
	const open = $derived(phase === "trade-review" && pending !== null);
	let lastPending = $state<PendingTrade | null>(null);
	$effect(() => {
		if (phase === "trade-review" && gameState?.pendingTrade) {
			lastPending = { ...gameState.pendingTrade };
		}
	});

	const active = $derived(pending ?? lastPending);
	const proposer = $derived(
		gameState?.players.find((candidate) => candidate.id === active?.proposerId) ?? null,
	);
	const recipient = $derived(
		gameState?.players.find((candidate) => candidate.id === active?.recipientId) ?? null,
	);
	const locked = $derived(isAiTurnLocked(gameStore.state));

	function spaceNames(indexes: readonly number[]): string[] {
		return indexes.map((index) => getSpace(index).name);
	}
</script>

<ActionDialog
	{open}
	eyebrow="Diplomacy Channel // Trade Review"
	title={proposer ? `${proposer.name} proposes a trade` : "Trade Offer"}
	description={recipient && proposer
		? `${recipient.name}, review the exchange below. Accepted trades settle atomically.`
		: ""}
	accent="#22d3ee"
	{locked}
	testId="trade-review-dialog"
>
	{#if active && proposer && recipient}
		<div class="space-y-3" data-proposer={active.proposerId} data-recipient={active.recipientId}>
			<div class="grid gap-2 sm:grid-cols-2">
				<div class="rounded-xl border border-rose-300/20 bg-rose-400/[0.05] p-3">
					<p class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-rose-200/80">
						{proposer.name} gives
					</p>
					<div class="mt-2 space-y-1 text-xs text-slate-200" data-testid="trade-review-give">
						{#if active.offer.creditsFromProposer > 0}
							<p>{active.offer.creditsFromProposer} CR</p>
						{/if}
						{#each spaceNames(active.offer.spacesFromProposer) as name (name)}
							<p>{name}</p>
						{/each}
						{#each active.offer.thrusterIdsFromProposer as id (id)}
							<p>Escape Thruster</p>
						{/each}
						{#if active.offer.creditsFromProposer === 0 && active.offer.spacesFromProposer.length === 0 && active.offer.thrusterIdsFromProposer.length === 0}
							<p class="text-slate-500">Nothing</p>
						{/if}
					</div>
				</div>
				<div class="rounded-xl border border-cyan-300/20 bg-cyan-400/[0.05] p-3">
					<p class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-cyan-200/80">
						{recipient.name} gives
					</p>
					<div class="mt-2 space-y-1 text-xs text-slate-200" data-testid="trade-review-take">
						{#if active.offer.creditsFromRecipient > 0}
							<p>{active.offer.creditsFromRecipient} CR</p>
						{/if}
						{#each spaceNames(active.offer.spacesFromRecipient) as name (name)}
							<p>{name}</p>
						{/each}
						{#each active.offer.thrusterIdsFromRecipient as id (id)}
							<p>Escape Thruster</p>
						{/each}
						{#if active.offer.creditsFromRecipient === 0 && active.offer.spacesFromRecipient.length === 0 && active.offer.thrusterIdsFromRecipient.length === 0}
							<p class="text-slate-500">Nothing</p>
						{/if}
					</div>
				</div>
			</div>
			<div class="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs">
				<span class="text-slate-400">Your treasury after settlement</span>
				<Badge
					variant="outline"
					class="border-white/15 bg-black/30 font-mono text-[0.68rem] text-slate-100"
				>
					{(
						recipient.credits -
						active.offer.creditsFromRecipient +
						active.offer.creditsFromProposer
					).toLocaleString("en-US")} CR
				</Badge>
			</div>
			<p class="flex items-start gap-1.5 text-xs leading-snug text-slate-400">
				<ArrowLeftRight class="mt-0.5 size-3.5 shrink-0 text-cyan-300" />
				Only bare (level 0) Planets and Galaxies transfer. Upgraded holdings stay with their owner.
				{locked ? "AI Pilot is evaluating this offer deterministically." : ""}
			</p>
		</div>
	{/if}

	{#snippet footer()}
		<Button
			data-testid="trade-decline"
			variant="outline"
			disabled={locked}
			onclick={() => gameStore.respondTrade(false)}
			class="min-h-12 w-full border-white/15 bg-transparent text-sm text-slate-200 hover:bg-white/10 hover:text-white"
		>
			<X class="size-4" />
			Decline
		</Button>
		<Button
			data-testid="trade-accept"
			disabled={locked}
			onclick={() => gameStore.respondTrade(true)}
			class="min-h-12 w-full bg-cyan-300 text-sm font-bold text-slate-950 hover:bg-cyan-200 disabled:bg-slate-800 disabled:text-slate-400 disabled:opacity-100"
		>
			<Check class="size-4" />
			Accept Trade
		</Button>
	{/snippet}
</ActionDialog>
