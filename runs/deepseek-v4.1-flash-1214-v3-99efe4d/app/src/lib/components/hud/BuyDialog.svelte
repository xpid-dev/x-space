<script lang="ts">
	import { BadgeCheck, Orbit, Sparkles } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import { isOwnableSpace, ownedGalaxiesCount, propertyRent } from "$lib/engine/economy";
	import { rentEscalationMultiplier } from "$lib/engine/escalation";
	import type { PendingPrompt } from "$lib/engine/types";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { gameStore } from "$lib/stores/game.svelte";
	import { GROUP_COLORS } from "$lib/theme/colors";
	import ActionDialog from "./ActionDialog.svelte";

	const GALAXY_ACCENT = "#c4b5fd";

	const gameState = $derived(gameStore.state);
	const phase = $derived(gameState?.phase ?? "awaiting-roll");
	const prompt = $derived(phase === "buy-decision" ? (gameState?.pendingPrompt ?? null) : null);
	const open = $derived(phase === "buy-decision" && prompt !== null);

	let lastPrompt = $state<PendingPrompt>({ spaceIndex: 1, playerId: 0 });
	$effect(() => {
		if (phase === "buy-decision" && gameState?.pendingPrompt) {
			lastPrompt = { ...gameState.pendingPrompt };
		}
	});

	const activePrompt = $derived(prompt ?? lastPrompt);
	const space = $derived(getSpace(activePrompt.spaceIndex));
	const ownable = $derived(isOwnableSpace(space) ? space : null);
	const player = $derived(gameState?.players.find((candidate) => candidate.id === activePrompt.playerId) ?? null);
	const accent = $derived.by(() => {
		if (!ownable) return "#38bdf8";
		return ownable.kind === "property" ? GROUP_COLORS[ownable.colorGroup] : GALAXY_ACCENT;
	});
	const surge = $derived(gameState ? rentEscalationMultiplier(gameState.round) : 1);
	const canAfford = $derived(ownable && player ? player.credits >= ownable.price : false);
	const title = $derived(ownable ? `Claim ${ownable.name}` : "Claim Sector");
	const locked = $derived(isAiTurnLocked(gameStore.state));
	const description = $derived(
		ownable && ownable.kind === "property"
			? `Unclaimed ${ownable.colorGroup.replace("-", " ")} world. Add it to your portfolio — rent is automatic whenever a rival lands here.`
			: "Unclaimed warp gate. Galaxies scale rent across your entire galactic holdings.",
	);

	const nextLevel = $derived.by(() => {
		if (!ownable || ownable.kind !== "property") return null;
		return {
			base: propertyRent(ownable, 0, false),
			pair: propertyRent(ownable, 0, true),
		};
	});
	const galaxyScale = $derived.by(() => {
		if (!ownable || ownable.kind !== "galaxy") return null;
		return {
			steps: ownable.rentByGalaxyCount.map((rent) => `${rent * surge}`).join(" → "),
			owned: gameState && player ? ownedGalaxiesCount(gameState, player.id) : 0,
		};
	});
</script>

<ActionDialog
	{open}
	eyebrow="Sector Claim // Unclaimed Territory"
	{title}
	{description}
	{accent}
	{locked}
	testId="buy-dialog"
>
	{#if ownable && player}
		<div class="space-y-2.5">
			<div class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
				<div class="flex min-w-0 items-center gap-2">
					<span
						class="grid size-9 shrink-0 place-items-center rounded-lg border"
						style={`border-color: color-mix(in srgb, ${accent} 45%, transparent); background: color-mix(in srgb, ${accent} 14%, transparent); color: ${accent};`}
						aria-hidden="true"
					>
						{#if ownable.kind === "property"}
							<Sparkles class="size-4" />
						{:else}
							<Orbit class="size-4" />
						{/if}
					</span>
					<div class="min-w-0">
						<p class="truncate text-sm font-bold text-white">{ownable.name}</p>
						<p class="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-slate-400">
							{ownable.kind === "property" ? "Planet / Moon" : "Galaxy / Warp Gate"}
						</p>
					</div>
				</div>
				<Badge
					variant="outline"
					class="shrink-0 border-white/15 bg-black/30 px-2 py-1 font-mono text-xs font-bold text-slate-100"
					data-testid="buy-price"
				>
					{ownable.price} CR
				</Badge>
			</div>

			{#if nextLevel}
				<div class="grid grid-cols-2 gap-2">
					<div class="rounded-lg border border-white/10 bg-black/25 px-3 py-2">
						<p class="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-slate-400">
							Base rent{surge > 1 ? ` ×${surge}` : ""}
						</p>
						<p class="mt-0.5 font-mono text-sm font-bold text-slate-100">
							{nextLevel.base * surge} CR
						</p>
					</div>
					<div class="rounded-lg border border-amber-300/20 bg-amber-400/[0.06] px-3 py-2">
						<p class="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-amber-300/80">
							With System Bonus
						</p>
						<p class="mt-0.5 font-mono text-sm font-bold text-amber-200">
							{nextLevel.pair * surge} CR
						</p>
					</div>
				</div>
				<p class="text-xs leading-snug text-slate-400">
					Own both worlds in this color pair to double the active rent tier and unlock Starbase
					construction.
				</p>
			{:else if galaxyScale}
				<div class="rounded-lg border border-violet-300/20 bg-violet-400/[0.06] px-3 py-2">
					<p class="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-violet-300/80">
						Galaxy rent scaling
					</p>
					<p class="mt-0.5 font-mono text-xs font-bold text-violet-100 sm:text-sm">
						{galaxyScale.steps} CR
					</p>
					<p class="mt-1 text-xs leading-snug text-slate-400">
						You currently control {galaxyScale.owned} {galaxyScale.owned === 1 ? "Galaxy" : "Galaxies"}.{surge > 1
							? ` Market Surge ×${surge} already included.`
							: ""}
					</p>
				</div>
			{/if}

			<div class="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs">
				<span class="text-slate-400">Treasury after purchase</span>
				<span class="font-mono font-bold text-slate-100">
					{player.credits.toLocaleString("en-US")} →
					{(player.credits - ownable.price).toLocaleString("en-US")} CR
				</span>
			</div>
			{#if !canAfford}
				<p class="text-xs text-amber-300">
					Insufficient credits — passing sends this sector to an Orbital Auction.
				</p>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<Button
			data-testid="buy-pass"
			variant="outline"
			disabled={locked}
			onclick={() => gameStore.buy(false)}
			class="min-h-12 w-full border-white/15 bg-transparent text-sm text-slate-200 hover:bg-white/10 hover:text-white"
		>
			Pass → Auction
		</Button>
		<Button
			data-testid="buy-buy"
			disabled={!canAfford || locked}
			onclick={() => gameStore.buy(true)}
			class="min-h-12 w-full bg-sky-400 text-sm font-bold text-slate-950 hover:bg-sky-300 disabled:bg-slate-800 disabled:text-slate-400 disabled:opacity-100"
		>
			<BadgeCheck class="size-4" />
			Buy · {ownable?.price ?? 0} CR
		</Button>
	{/snippet}
</ActionDialog>
