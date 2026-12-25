<script lang="ts">
	import { HandCoins, ShieldAlert, Sparkles } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import { rentForSpace } from "$lib/engine/economy";
	import { HOSTILE_TAKEOVER_MULTIPLIER } from "$lib/engine/modifiers";
	import type { PendingPrompt } from "$lib/engine/types";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { gameStore } from "$lib/stores/game.svelte";
	import { GROUP_COLORS } from "$lib/theme/colors";
	import ActionDialog from "./ActionDialog.svelte";

	const gameState = $derived(gameStore.state);
	const phase = $derived(gameState?.phase ?? "awaiting-roll");
	const prompt = $derived(
		phase === "takeover-decision" ? (gameState?.pendingPrompt ?? null) : null,
	);
	const open = $derived(phase === "takeover-decision" && prompt !== null);

	let lastPrompt = $state<PendingPrompt>({ spaceIndex: 1, playerId: 0 });
	$effect(() => {
		if (phase === "takeover-decision" && gameState?.pendingPrompt) {
			lastPrompt = { ...gameState.pendingPrompt };
		}
	});

	const activePrompt = $derived(prompt ?? lastPrompt);
	const space = $derived(getSpace(activePrompt.spaceIndex));
	const property = $derived(space.kind === "property" ? space : null);
	const entry = $derived(gameState?.ownership[activePrompt.spaceIndex] ?? null);
	const player = $derived(
		gameState?.players.find((candidate) => candidate.id === activePrompt.playerId) ?? null,
	);
	const owner = $derived(
		gameState?.players.find((candidate) => candidate.id === entry?.ownerId) ?? null,
	);
	const accent = $derived(property ? GROUP_COLORS[property.colorGroup] : "#fbbf24");
	const price = $derived(property ? property.price * HOSTILE_TAKEOVER_MULTIPLIER : 0);
	const rentIfDeclined = $derived(gameState ? rentForSpace(gameState, activePrompt.spaceIndex) : 0);
	const canAfford = $derived(player ? player.credits >= price : false);
</script>

<ActionDialog
	{open}
	eyebrow="Hostile Takeover // Pre-Rent Offer"
	title={property ? `Seize ${property.name}` : "Hostile Takeover"}
	description={owner && property
		? `${owner.name} holds ${property.name} un-upgraded. Buy the title at ${HOSTILE_TAKEOVER_MULTIPLIER}× base price before rent is charged.`
		: ""}
	{accent}
	locked={isAiTurnLocked(gameStore.state)}
	testId="takeover-dialog"
>
	{#if property && player && entry && owner}
		<div class="space-y-3" data-space-index={activePrompt.spaceIndex}>
			<div class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
				<div class="flex min-w-0 items-center gap-2">
					<span
						class="grid size-9 shrink-0 place-items-center rounded-lg border"
						style={`border-color: color-mix(in srgb, ${accent} 45%, transparent); background: color-mix(in srgb, ${accent} 14%, transparent); color: ${accent};`}
						aria-hidden="true"
					>
						<Sparkles class="size-4" />
					</span>
					<div class="min-w-0">
						<p class="truncate text-sm font-bold text-white">{property.name}</p>
						<p class="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-slate-400">
							{property.colorGroup.replace("-", " ")} · {owner.name}
						</p>
					</div>
				</div>
				<Badge
					variant="outline"
					class="shrink-0 border-amber-300/35 bg-amber-300/10 px-2 py-1 font-mono text-xs font-bold text-amber-200"
				>
					{price} CR
				</Badge>
			</div>

			<div class="grid grid-cols-2 gap-2">
				<div class="rounded-lg border border-white/10 bg-black/25 px-3 py-2">
					<p class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-slate-400">
						Base price
					</p>
					<p class="mt-0.5 font-mono text-sm font-bold text-slate-100">{property.price} CR</p>
				</div>
				<div class="rounded-lg border border-amber-300/20 bg-amber-400/[0.06] px-3 py-2">
					<p class="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-amber-300/80">
						Rent if declined
					</p>
					<p class="mt-0.5 font-mono text-sm font-bold text-amber-200">{rentIfDeclined} CR</p>
				</div>
			</div>

			<div class="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs">
				<span class="text-slate-400">Treasury after seizure</span>
				<span class="font-mono font-bold text-slate-100">
					{player.credits.toLocaleString("en-US")} →
					{(player.credits - price).toLocaleString("en-US")} CR
				</span>
			</div>
			<p class="flex items-start gap-1.5 text-xs leading-snug text-slate-400">
				<ShieldAlert class="mt-0.5 size-3.5 shrink-0 text-amber-300" />
				Seizing transfers the title immediately and waives rent this turn. Declining keeps the
				title with {owner.name} and charges normal rent.
			</p>
			{#if !canAfford}
				<p class="text-xs text-amber-300">Insufficient credits — decline to pay normal rent.</p>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<Button
			data-testid="takeover-decline"
			variant="outline"
			disabled={isAiTurnLocked(gameStore.state)}
			onclick={() => gameStore.resolveTakeover(false)}
			class="min-h-12 w-full border-white/15 bg-transparent text-sm text-slate-200 hover:bg-white/10 hover:text-white"
		>
			Decline · Pay Rent
		</Button>
		<Button
			data-testid="takeover-accept"
			disabled={!canAfford || isAiTurnLocked(gameStore.state)}
			onclick={() => gameStore.resolveTakeover(true)}
			class="min-h-12 w-full bg-amber-300 text-sm font-bold text-slate-950 hover:bg-amber-200 disabled:bg-slate-800 disabled:text-slate-400 disabled:opacity-100"
		>
			<HandCoins class="size-4" />
			Seize · {price} CR
		</Button>
	{/snippet}
</ActionDialog>
