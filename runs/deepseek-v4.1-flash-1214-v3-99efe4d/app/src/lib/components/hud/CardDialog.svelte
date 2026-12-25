<script lang="ts">
	import { Layers, Rocket, Sparkles } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { cardFeeAmount, DECK_LABELS, getCard } from "$lib/engine/cards";
	import type { PendingCard } from "$lib/engine/types";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { gameStore } from "$lib/stores/game.svelte";
	import { cardIconComponent } from "$lib/theme/cardIcons";
	import ActionDialog from "./ActionDialog.svelte";

	const gameState = $derived(gameStore.state);
	const phase = $derived(gameState?.phase ?? "awaiting-roll");
	const pending = $derived(phase === "card-draw" ? (gameState?.pendingCard ?? null) : null);
	const open = $derived(phase === "card-draw" && pending !== null);

	let lastPending = $state<PendingCard>({
		cardId: "mining-dividend",
		playerId: 0,
		deck: "subspace-transmission",
	});
	$effect(() => {
		if (phase === "card-draw" && gameState?.pendingCard) {
			lastPending = { ...gameState.pendingCard };
		}
	});

	const active = $derived(pending ?? lastPending);
	const card = $derived(getCard(active.cardId));
	const player = $derived(
		gameState?.players.find((candidate) => candidate.id === active.playerId) ?? null,
	);
	const deckLabel = $derived(DECK_LABELS[card?.deck ?? active.deck]);
	const isAnomaly = $derived((card?.deck ?? active.deck) === "cosmic-anomaly");
	const accent = $derived(isAnomaly ? "#fb7185" : "#67e8f9");
	const Icon = $derived(card ? cardIconComponent(card.icon) : Sparkles);
	const isThruster = $derived(card?.effect.kind === "thruster");
	const ownedLevels = $derived.by(() => {
		if (!gameState || !player) return 0;
		return gameState.ownership.reduce(
			(total, entry) => (entry?.ownerId === player.id ? total + entry.level : total),
			0,
		);
	});
	const exposure = $derived(
		card && gameState && player ? cardFeeAmount(card.effect, gameState.ownership, player.id) : 0,
	);
	const heldCount = $derived(player?.heldThrusters.length ?? 0);
</script>

<ActionDialog
	{open}
	eyebrow={`${deckLabel} // Card Draw`}
	title={card?.name ?? "Unknown Transmission"}
	description={player ? `${player.name} draws from the ${deckLabel} deck.` : ""}
	{accent}
	locked={isAiTurnLocked(gameStore.state)}
	testId="card-dialog"
>
	{#if card && player}
		<div class="space-y-3" data-card-id={card.id} data-deck={card.deck}>
			<div
				class="relative overflow-hidden rounded-xl border p-3.5"
				style={`border-color: color-mix(in srgb, ${accent} 42%, transparent); background: radial-gradient(circle at 15% 0%, color-mix(in srgb, ${accent} 20%, transparent), transparent 62%), rgba(2, 6, 23, 0.62);`}
			>
				<div class="flex items-start gap-3">
					<span
						class="grid size-11 shrink-0 place-items-center rounded-xl border"
						style={`border-color: color-mix(in srgb, ${accent} 55%, transparent); background: color-mix(in srgb, ${accent} 16%, #020617); color: ${accent}; box-shadow: 0 0 22px color-mix(in srgb, ${accent} 24%, transparent);`}
						aria-hidden="true"
					>
						<Icon class="size-5" />
					</span>
					<div class="min-w-0 flex-1">
						<div class="flex flex-wrap items-center gap-1.5">
							<Badge
								variant="outline"
								class="border-white/15 bg-black/30 font-mono text-[0.56rem] uppercase tracking-[0.14em] text-slate-300"
							>
								<Layers class="size-3" />
								{deckLabel}
							</Badge>
							<span class="font-mono text-[0.58rem] uppercase tracking-[0.12em] text-slate-500">
								{isAnomaly ? "High Variance" : "Economy & Utility"}
							</span>
						</div>
						<p class="mt-1.5 text-base font-bold tracking-tight text-white sm:text-lg">
							{card.name}
						</p>
					</div>
				</div>
				<p class="mt-3 text-xs leading-relaxed text-slate-200 sm:text-sm" data-testid="card-summary">
					{card.summary}
				</p>
				<p class="mt-2 text-[0.68rem] italic leading-snug text-slate-400 sm:text-xs">
					“{card.flavor}”
				</p>
			</div>

			{#if card.effect.kind === "credit"}
				<div class="flex items-center justify-between rounded-lg border border-emerald-300/20 bg-emerald-400/[0.06] px-3 py-2 text-xs">
					<span class="text-emerald-200/80">Treasury grant</span>
					<span class="font-mono font-bold text-emerald-200">+{card.effect.amount} CR</span>
				</div>
			{:else if card.effect.kind === "fee"}
				<div class="flex items-center justify-between rounded-lg border border-rose-300/20 bg-rose-400/[0.06] px-3 py-2 text-xs">
					<span class="text-rose-200/80">Fee due</span>
					<span class="font-mono font-bold text-rose-200">-{card.effect.amount} CR</span>
				</div>
			{:else if card.effect.kind === "per-level-fee"}
				<div class="flex items-center justify-between gap-2 rounded-lg border border-amber-300/20 bg-amber-400/[0.06] px-3 py-2 text-xs">
					<span class="text-amber-200/80">
						{ownedLevels} upgrade level{ownedLevels === 1 ? "" : "s"} × {card.effect.perLevel} CR
					</span>
					<span class="font-mono font-bold text-amber-200">{exposure} CR due</span>
				</div>
			{:else if isThruster}
				<div class="rounded-lg border border-cyan-300/20 bg-cyan-400/[0.06] px-3 py-2 text-xs leading-snug text-cyan-100/85">
					Keep it out of the deck cycle as a held thruster. Spend it from the Black Hole to launch
					free — or let it auto-launch you on a third trapped attempt.
					{#if heldCount > 0}
						<span class="mt-1 block font-mono text-[0.62rem] uppercase tracking-[0.12em] text-cyan-200/80">
							Already held: {heldCount}
						</span>
					{/if}
				</div>
			{:else if card.effect.kind === "move-to"}
				<div class="flex items-center justify-between rounded-lg border border-sky-300/20 bg-sky-400/[0.06] px-3 py-2 text-xs">
					<span class="text-sky-200/80">Direct relocation</span>
					<span class="font-mono font-bold text-sky-200">Space 27 · The Moon</span>
				</div>
			{:else}
				<div class="flex items-center justify-between rounded-lg border border-rose-300/20 bg-rose-400/[0.06] px-3 py-2 text-xs">
					<span class="text-rose-200/80">Relocation</span>
					<span class="font-mono font-bold text-rose-200">Black Hole · Space 14</span>
				</div>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		{#if isThruster}
			<Button
				data-testid="card-discard"
				variant="outline"
				disabled={isAiTurnLocked(gameStore.state)}
				onclick={() => gameStore.resolveCard("discard")}
				class="min-h-12 w-full border-white/15 bg-transparent text-sm text-slate-200 hover:bg-white/10 hover:text-white"
			>
				Discard
			</Button>
			<Button
				data-testid="card-keep"
				disabled={isAiTurnLocked(gameStore.state)}
				onclick={() => gameStore.resolveCard("keep")}
				class="min-h-12 w-full bg-cyan-300 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(103,232,249,0.26)] hover:bg-cyan-200"
			>
				<Rocket class="size-4" />
				Keep Thruster
			</Button>
		{:else}
			<Button
				data-testid="card-acknowledge"
				disabled={isAiTurnLocked(gameStore.state)}
				onclick={() => gameStore.resolveCard("acknowledge")}
				class="min-h-12 w-full bg-sky-400 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.26)] hover:bg-sky-300 sm:col-span-2"
			>
				Continue
			</Button>
		{/if}
	{/snippet}
</ActionDialog>
