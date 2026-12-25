<script lang="ts">
	import { ArrowLeftRight, Handshake, Send } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import { getCard } from "$lib/engine/cards";
	import { emptyTradeOffer, tradeOfferError, type TradeError } from "$lib/engine/trade";
	import type { TradeOffer } from "$lib/engine/types";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { gameStore } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	let { open = $bindable(false) }: { open?: boolean } = $props();

	const gameState = $derived(gameStore.state);
	const proposer = $derived(
		gameState ? gameState.players[gameState.currentPlayerIndex] : null,
	);
	const recipients = $derived.by(() => {
		if (!gameState || !proposer) return [];
		return gameState.players.filter(
			(player) => player.id !== proposer.id && player.active && !player.bankrupt,
		);
	});
	const locked = $derived(isAiTurnLocked(gameStore.state));

	let recipientId = $state(-1);
	let creditsGive = $state(0);
	let creditsTake = $state(0);
	let giveSpaces = $state<number[]>([]);
	let takeSpaces = $state<number[]>([]);
	let giveThrusters = $state<string[]>([]);
	let takeThrusters = $state<string[]>([]);
	let lastRecipient = -1;

	$effect(() => {
		if (!open) return;
		if (!recipients.some((player) => player.id === recipientId)) {
			recipientId = recipients[0]?.id ?? -1;
		}
	});

	$effect(() => {
		if (recipientId === lastRecipient) return;
		lastRecipient = recipientId;
		takeSpaces = [];
		takeThrusters = [];
		creditsTake = 0;
	});

	const recipient = $derived(
		gameState?.players.find((player) => player.id === recipientId) ?? null,
	);
	const nonNegative = (value: number) =>
		Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
	const offer = $derived<TradeOffer>({
		creditsFromProposer: nonNegative(creditsGive),
		creditsFromRecipient: nonNegative(creditsTake),
		spacesFromProposer: [...giveSpaces],
		spacesFromRecipient: [...takeSpaces],
		thrusterIdsFromProposer: [...giveThrusters],
		thrusterIdsFromRecipient: [...takeThrusters],
	});
	const error = $derived(
		gameState && proposer && recipient
			? tradeOfferError(gameState, proposer.id, recipient.id, offer)
			: "invalid-player",
	);
	const canSend = $derived(!locked && !!recipient && error === null);

	interface AssetRow {
		index: number;
		name: string;
		kindLabel: string;
		tradable: boolean;
	}

	function ownedAssets(playerId: number | undefined): AssetRow[] {
		if (!gameState || playerId === undefined) return [];
		const rows: AssetRow[] = [];
		gameState.ownership.forEach((entry, index) => {
			if (entry?.ownerId !== playerId) return;
			const space = getSpace(index);
			if (space.kind !== "property" && space.kind !== "galaxy") return;
			const tradable = entry.level === 0;
			rows.push({
				index,
				name: space.name,
				kindLabel: tradable
					? space.kind === "galaxy"
						? "Galaxy"
						: "Planet"
					: "Upgraded — cannot trade",
				tradable,
			});
		});
		return rows;
	}

	const giveAssets = $derived(ownedAssets(proposer?.id));
	const takeAssets = $derived(ownedAssets(recipient?.id));
	const heldOf = (playerId: number | undefined) =>
		playerId === undefined ? [] : (gameState?.players.find((p) => p.id === playerId)?.heldThrusters ?? []);
	const giveHeld = $derived(heldOf(proposer?.id));
	const takeHeld = $derived(heldOf(recipient?.id));

	function errorCopy(code: TradeError | "invalid-player" | null): string {
		switch (code) {
			case null:
				return "";
			case "empty-offer":
				return "Add credits or at least one asset to the offer.";
			case "insufficient-credits":
				return "A credit side exceeds that commander's available balance.";
			case "negative-amount":
				return "Credits must be non-negative whole numbers.";
			case "upgraded-space":
				return "Upgraded planets cannot be traded directly.";
			case "invalid-bankrupt":
				return "Both commanders must be active and solvent.";
			default:
				return "That offer is not valid.";
		}
	}

	function resetForm(): void {
		recipientId = recipients[0]?.id ?? -1;
		creditsGive = 0;
		creditsTake = 0;
		giveSpaces = [];
		takeSpaces = [];
		giveThrusters = [];
		takeThrusters = [];
		lastRecipient = recipientId;
	}

	function close(): void {
		open = false;
		resetForm();
	}

	function send(): void {
		if (!canSend || !recipient) return;
		gameStore.proposeTrade(recipient.id, offer);
		close();
	}
</script>

<ActionDialog
	{open}
	eyebrow="Diplomacy Channel // Trade Offer"
	title={recipient ? `Offer Trade to ${recipient.name}` : "Direct Asset Trade"}
	description="Exchange credits, bare Planets/Galaxies, and Escape Thrusters. Upgraded planets stay locked to their owner."
	accent="#22d3ee"
	{locked}
	testId="trade-dialog"
>
	{#if proposer && gameState}
		<div class="space-y-3">
			<label class="block">
				<span class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-slate-400">
					Recipient commander
				</span>
				<select
					data-testid="trade-recipient"
					bind:value={recipientId}
					class="mt-1 min-h-12 w-full rounded-lg border border-white/15 bg-slate-900 px-3 text-sm text-slate-100 outline-none focus:border-cyan-300/60"
				>
					{#each recipients as candidate (candidate.id)}
						<option value={candidate.id}>
							{candidate.name}{candidate.controller === "ai" ? " · AI Pilot" : ""}
						</option>
					{/each}
				</select>
			</label>

			<div class="grid gap-2 sm:grid-cols-2">
				<div class="space-y-2 rounded-xl border border-rose-300/20 bg-rose-400/[0.05] p-3">
					<p class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-rose-200/80">
						{proposer.name} gives
					</p>
					<label class="block">
						<span class="text-[0.68rem] text-slate-400">Credits (max {proposer.credits})</span>
						<input
							data-testid="trade-credits-give"
							type="number"
							min="0"
							max={proposer.credits}
							step="1"
							bind:value={creditsGive}
							class="mt-1 min-h-12 w-full rounded-lg border border-white/15 bg-slate-900 px-3 font-mono text-sm text-slate-100 outline-none focus:border-rose-300/60"
						/>
					</label>
					<div class="max-h-36 space-y-1 overflow-y-auto" data-testid="trade-give-assets">
						{#each giveAssets as asset (asset.index)}
							<label
								class="offer-row min-h-11"
								class:is-locked={!asset.tradable}
							>
								<input
									type="checkbox"
									value={asset.index}
									bind:group={giveSpaces}
									disabled={!asset.tradable || locked}
									data-testid={`trade-give-space-${asset.index}`}
									class="size-4 accent-rose-300"
								/>
								<span class="min-w-0 flex-1 truncate">{asset.name}</span>
								<span class="offer-kind">{asset.kindLabel}</span>
							</label>
						{/each}
						{#if giveAssets.length === 0}
							<p class="text-[0.68rem] text-slate-500">No owned planets or galaxies.</p>
						{/if}
					</div>
					{#if giveHeld.length > 0}
						<div class="space-y-1">
							{#each giveHeld as id (id)}
								<label class="offer-row min-h-11">
									<input
										type="checkbox"
										value={id}
										bind:group={giveThrusters}
										disabled={locked}
										data-testid={`trade-give-thruster-${id}`}
										class="size-4 accent-rose-300"
									/>
									<span class="min-w-0 flex-1 truncate">{getCard(id)?.name ?? "Escape Thruster"}</span>
									<span class="offer-kind">Thruster</span>
								</label>
							{/each}
						</div>
					{/if}
				</div>

				<div class="space-y-2 rounded-xl border border-cyan-300/20 bg-cyan-400/[0.05] p-3">
					<p class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-cyan-200/80">
						{recipient?.name ?? "Recipient"} gives
					</p>
					<label class="block">
						<span class="text-[0.68rem] text-slate-400">
							Credits (max {recipient?.credits ?? 0})
						</span>
						<input
							data-testid="trade-credits-take"
							type="number"
							min="0"
							max={recipient?.credits ?? 0}
							step="1"
							bind:value={creditsTake}
							class="mt-1 min-h-12 w-full rounded-lg border border-white/15 bg-slate-900 px-3 font-mono text-sm text-slate-100 outline-none focus:border-cyan-300/60"
						/>
					</label>
					<div class="max-h-36 space-y-1 overflow-y-auto" data-testid="trade-take-assets">
						{#each takeAssets as asset (asset.index)}
							<label class="offer-row min-h-11" class:is-locked={!asset.tradable}>
								<input
									type="checkbox"
									value={asset.index}
									bind:group={takeSpaces}
									disabled={!asset.tradable || locked}
									data-testid={`trade-take-space-${asset.index}`}
									class="size-4 accent-cyan-300"
								/>
								<span class="min-w-0 flex-1 truncate">{asset.name}</span>
								<span class="offer-kind">{asset.kindLabel}</span>
							</label>
						{/each}
						{#if takeAssets.length === 0}
							<p class="text-[0.68rem] text-slate-500">No owned planets or galaxies.</p>
						{/if}
					</div>
					{#if takeHeld.length > 0}
						<div class="space-y-1">
							{#each takeHeld as id (id)}
								<label class="offer-row min-h-11">
									<input
										type="checkbox"
										value={id}
										bind:group={takeThrusters}
										disabled={locked}
										data-testid={`trade-take-thruster-${id}`}
										class="size-4 accent-cyan-300"
									/>
									<span class="min-w-0 flex-1 truncate">{getCard(id)?.name ?? "Escape Thruster"}</span>
									<span class="offer-kind">Thruster</span>
								</label>
							{/each}
						</div>
					{/if}
				</div>
			</div>

			<p class="flex items-start gap-1.5 text-xs leading-snug text-slate-400">
				<ArrowLeftRight class="mt-0.5 size-3.5 shrink-0 text-cyan-300" />
				Human recipients review the offer before accepting. AI Pilots evaluate value deterministically
				from credits, pair synergy, Galaxies, and Escape Thrusters.
			</p>
			{#if error && error !== "empty-offer"}
				<p class="text-xs text-amber-300" data-testid="trade-error">{errorCopy(error)}</p>
			{:else if error === "empty-offer"}
				<p class="text-xs text-slate-500">Select assets or enter credits to begin.</p>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<Button
			data-testid="trade-cancel"
			variant="outline"
			disabled={locked}
			onclick={close}
			class="min-h-12 w-full border-white/15 bg-transparent text-sm text-slate-200 hover:bg-white/10 hover:text-white"
		>
			Cancel
		</Button>
		<Button
			data-testid="trade-send"
			disabled={!canSend || locked}
			onclick={send}
			class="min-h-12 w-full bg-cyan-300 text-sm font-bold text-slate-950 hover:bg-cyan-200 disabled:bg-slate-800 disabled:text-slate-400 disabled:opacity-100"
		>
			{#if locked}
				<Handshake class="size-4" />
				Locked
			{:else}
				<Send class="size-4" />
				Send Offer
			{/if}
		</Button>
	{/snippet}
</ActionDialog>

<style>
	.offer-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.25rem 0.4rem;
		border-radius: 0.5rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(2, 6, 23, 0.4);
		font-size: 0.72rem;
		color: rgb(226 232 240);
		cursor: pointer;
	}

	.offer-row.is-locked {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.offer-kind {
		flex: 0 0 auto;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.52rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: rgb(148 163 184);
	}
</style>
