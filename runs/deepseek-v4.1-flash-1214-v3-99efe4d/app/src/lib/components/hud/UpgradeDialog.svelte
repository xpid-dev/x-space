<script lang="ts">
	import { Building2, Castle, Check } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import {
		ownsPair,
		propertyRent,
		STARBASE_LEVEL,
		upgradeBlockReason,
		upgradeCost,
	} from "$lib/engine/economy";
	import { rentEscalationMultiplier } from "$lib/engine/escalation";
	import type { PendingPrompt, UpgradeLevel } from "$lib/engine/types";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { gameStore } from "$lib/stores/game.svelte";
	import { GROUP_COLORS } from "$lib/theme/colors";
	import ActionDialog from "./ActionDialog.svelte";

	const gameState = $derived(gameStore.state);
	const phase = $derived(gameState?.phase ?? "awaiting-roll");
	const prompt = $derived(phase === "upgrade-decision" ? (gameState?.pendingPrompt ?? null) : null);
	const open = $derived(phase === "upgrade-decision" && prompt !== null);

	let lastPrompt = $state<PendingPrompt>({ spaceIndex: 1, playerId: 0 });
	$effect(() => {
		if (phase === "upgrade-decision" && gameState?.pendingPrompt) {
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
	const accent = $derived(property ? GROUP_COLORS[property.colorGroup] : "#38bdf8");
	const hasPair = $derived(
		gameState && property ? ownsPair(gameState, activePrompt.playerId, property.colorGroup) : false,
	);
	const level = $derived<UpgradeLevel>(entry?.level ?? 0);
	const nextLevel = $derived<UpgradeLevel>(
		Math.min(STARBASE_LEVEL, level + 1) as UpgradeLevel,
	);
	const cost = $derived(property ? upgradeCost(property) : 0);
	const blockReason = $derived(
		gameState && property
			? upgradeBlockReason(gameState, activePrompt.spaceIndex, activePrompt.playerId)
			: null,
	);
	const canBuild = $derived(
		!!gameState && gameState.phase === "upgrade-decision" && blockReason === null,
	);
	const atMax = $derived(level >= STARBASE_LEVEL);
	const surge = $derived(gameState ? rentEscalationMultiplier(gameState.round) : 1);
	const currentRent = $derived(property ? propertyRent(property, level, hasPair) * surge : 0);
	const nextRent = $derived(property ? propertyRent(property, nextLevel, hasPair) * surge : 0);
	const nextTierLabel = $derived(nextLevel === STARBASE_LEVEL ? "Starbase" : `Outpost ${nextLevel}`);
	const title = $derived(property ? `${property.name} // Upgrade Bay` : "Upgrade Bay");
	const locked = $derived(isAiTurnLocked(gameStore.state));
	const description = $derived(
		property
			? `Reinforce your claim on ${property.name}. Each build permanently raises the rent rivals pay on landing.`
			: "Improve an owned planet.",
	);

	const NODES = [1, 2, 3, 4] as const;
	function tierName(tier: number): string {
		return tier === STARBASE_LEVEL ? "Starbase" : `Outpost ${tier}`;
	}
</script>

<ActionDialog
	{open}
	eyebrow="Orbital Works // On-Landing Upgrade"
	{title}
	{description}
	{accent}
	{locked}
	testId="upgrade-dialog"
>
	{#if property && player && entry}
		<div class="space-y-3">
			<div class="flex items-center justify-between gap-2">
				<div class="flex items-center gap-1.5" data-testid="upgrade-track">
					{#each NODES as tier (tier)}
						<span
							class="grid size-8 place-items-center rounded-lg border transition-colors"
							class:is-built={level >= tier}
							class:is-next={nextLevel === tier && canBuild}
							class:is-locked={tier === STARBASE_LEVEL && !hasPair && level < STARBASE_LEVEL}
							style:--tier-accent={accent}
							data-tier={tier}
							data-built={level >= tier ? "true" : "false"}
							title={tierName(tier)}
						>
							{#if tier === STARBASE_LEVEL}
								<Castle class="size-4" />
							{:else}
								<Building2 class="size-4" />
							{/if}
						</span>
					{/each}
				</div>
				<Badge
					variant="outline"
					class="border-white/15 bg-black/30 font-mono text-xs font-bold text-slate-200"
				>
					{level === STARBASE_LEVEL ? "Starbase" : level === 0 ? "Bare Claim" : `Outpost ${level}`}
				</Badge>
			</div>

			<div class="grid grid-cols-2 gap-2">
				<div class="rounded-lg border border-white/10 bg-black/25 px-3 py-2">
					<p class="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-slate-400">
						Rent now
					</p>
					<p class="mt-0.5 font-mono text-sm font-bold text-slate-100">{currentRent} CR</p>
				</div>
				<div class="rounded-lg border border-sky-300/20 bg-sky-400/[0.06] px-3 py-2">
					<p class="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-sky-300/80">
						{atMax ? "Fully upgraded" : `After ${nextTierLabel}`}
					</p>
					<p class="mt-0.5 font-mono text-sm font-bold text-sky-100">
						{atMax ? `${currentRent} CR` : `${nextRent} CR`}
					</p>
				</div>
			</div>

			<div class="flex flex-col gap-1 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-2">
				<span class="text-slate-400">
					{hasPair ? "System Bonus active — 2× rent" : "Pair not complete — base rent only"}{surge >
					1
						? ` · Market Surge ×${surge}`
						: ""}
				</span>
				<span class="whitespace-nowrap font-mono font-bold text-slate-100">
					{cost} CR · {player.credits.toLocaleString("en-US")} → {(player.credits - cost).toLocaleString("en-US")}
				</span>
			</div>

			{#if blockReason === "pair-required"}
				<p class="text-xs leading-snug text-amber-300">
					Starbase locked: claim both worlds in this color pair to unlock tier 4.
				</p>
			{:else if blockReason === "insufficient-credits" || blockReason === "insufficient-owner-credits"}
				<p class="text-xs leading-snug text-amber-300">
					Insufficient credits for the next build — finish this landing to continue.
				</p>
			{:else if blockReason === "max-level"}
				<p class="text-xs leading-snug text-amber-300">
					Starbase complete — this planet is fully upgraded.
				</p>
			{:else if blockReason === "mortgaged"}
				<p class="text-xs leading-snug text-amber-300">
					This property is mortgaged — it cannot be upgraded.
				</p>
			{:else if !canBuild}
				<p class="text-xs leading-snug text-amber-300">
					This landing cannot be upgraded any further.
				</p>
			{:else}
				<p class="flex items-start gap-1.5 text-xs leading-snug text-slate-400">
					<Check class="mt-0.5 size-3 shrink-0 text-emerald-300" />
					{nextLevel === STARBASE_LEVEL
						? "Starbase unlocks at tier 4 with your complete color pair."
						: "Outposts can be built on any owned planet; tier 4 needs the full pair."}
				</p>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<Button
			data-testid="upgrade-done"
			variant="outline"
			disabled={locked}
			onclick={() => gameStore.upgrade(false)}
			class="min-h-12 w-full border-white/15 bg-transparent text-sm text-slate-200 hover:bg-white/10 hover:text-white"
		>
			Done
		</Button>
		<Button
			data-testid="upgrade-build"
			disabled={!canBuild || locked}
			onclick={() => gameStore.upgrade(true)}
			class="min-h-12 w-full bg-sky-400 text-sm font-bold text-slate-950 hover:bg-sky-300 disabled:bg-slate-800 disabled:text-slate-400 disabled:opacity-100"
		>
			<Building2 class="size-4" />
			{atMax ? "Starbase Complete" : `Build ${nextTierLabel} · ${cost} CR`}
		</Button>
	{/snippet}
</ActionDialog>

<style>
	[data-tier] {
		border-color: rgba(148, 163, 184, 0.18);
		background: rgba(2, 6, 23, 0.5);
		color: rgb(71 85 105);
	}

	[data-tier].is-built {
		border-color: color-mix(in srgb, var(--tier-accent) 65%, transparent);
		background: color-mix(in srgb, var(--tier-accent) 18%, rgba(2, 6, 23, 0.6));
		color: color-mix(in srgb, var(--tier-accent) 82%, white 18%);
		box-shadow: 0 0 14px color-mix(in srgb, var(--tier-accent) 22%, transparent);
	}

	[data-tier].is-next {
		border-color: rgba(125, 211, 252, 0.75);
		box-shadow: 0 0 0 1px rgba(125, 211, 252, 0.35);
	}

	[data-tier].is-locked {
		border-style: dashed;
		opacity: 0.55;
	}
</style>
