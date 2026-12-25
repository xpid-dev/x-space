<script lang="ts">
	import { Crown, Medal, RotateCcw, Rocket, Trophy } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { netWorth } from "$lib/engine/modifiers";
	import { gameStore } from "$lib/stores/game.svelte";
	import { playerColorOf } from "$lib/theme/colors";
	import ActionDialog from "./ActionDialog.svelte";

	const state = $derived(gameStore.state);
	const phase = $derived(state?.phase ?? "awaiting-roll");
	const open = $derived(phase === "game-over" && state?.winnerId != null);

	const winner = $derived(gameStore.winner);
	const accent = $derived(winner ? playerColorOf(winner, winner.id) : "#fde047");
	const isTurnLimit = $derived(state?.victoryReason === "turn-limit");
	const standings = $derived.by(() => {
		if (!state) return [];
		return [...state.players].sort((a, b) => {
			const aWinner = a.id === state.winnerId ? 1 : 0;
			const bWinner = b.id === state.winnerId ? 1 : 0;
			if (aWinner !== bWinner) return bWinner - aWinner;
			const aActive = a.active ? 1 : 0;
			const bActive = b.active ? 1 : 0;
			if (aActive !== bActive) return bActive - aActive;
			if (isTurnLimit) return netWorth(state, b.id) - netWorth(state, a.id);
			return b.credits - a.credits;
		});
	});
	const playerCount = $derived(state?.players.length ?? 2);
	const title = $derived(winner ? `${winner.name} Wins` : "Victory");
	const description = $derived(
		winner
			? isTurnLimit
				? "Turn limit reached. The commander with the highest net worth claims the ring."
				: "Last commander standing. The 28-sector ring is yours — every rival has been eliminated."
			: "Mission complete.",
	);

	function rematch(): void {
		gameStore.rematch();
	}
</script>

<ActionDialog
	{open}
	eyebrow="Mission Complete // Victory"
	{title}
	{description}
	{accent}
	testId="victory-modal"
>
	{#if winner}
		<div class="space-y-3">
			<div
				class="relative overflow-hidden rounded-xl border p-4 text-center"
				style={`border-color: color-mix(in srgb, ${accent} 45%, transparent); background: radial-gradient(circle at 50% 0%, color-mix(in srgb, ${accent} 24%, transparent), transparent 70%), rgba(2, 6, 23, 0.6);`}
			>
				<div
					class="mx-auto grid size-14 place-items-center rounded-full border-2"
					style={`border-color: ${accent}; background: color-mix(in srgb, ${accent} 18%, #020617); color: ${accent}; box-shadow: 0 0 34px color-mix(in srgb, ${accent} 40%, transparent);`}
					aria-hidden="true"
				>
					<Trophy class="size-7" />
				</div>
				<p
					class="mt-3 font-mono text-[0.56rem] uppercase tracking-[0.22em]"
					style={`color: color-mix(in srgb, ${accent} 78%, white 10%);`}
				>
					Sector Champion
				</p>
				<p class="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
					{winner.name}
				</p>
				<Badge
					variant="outline"
					class="mt-2 border-white/15 bg-black/30 font-mono text-xs font-bold text-slate-100"
				>
					{isTurnLimit && state
						? `${netWorth(state, winner.id).toLocaleString("en-US")} CR net worth`
						: `${winner.credits.toLocaleString("en-US")} CR`} · {playerCount} Commanders
				</Badge>
			</div>

			<div class="space-y-1.5">
				<p class="font-mono text-[0.52rem] uppercase tracking-[0.18em] text-slate-500">
					Final Standings
				</p>
				{#each standings as standing, rank (standing.id)}
					<div
						class="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2"
						data-testid={`standing-${standing.id}`}
					>
						<div class="flex min-w-0 items-center gap-2">
							<span
								class="grid size-6 shrink-0 place-items-center rounded-md border border-white/10 bg-black/30 font-mono text-[0.62rem] font-bold text-slate-300"
							>
								{#if rank === 0}
									<Crown class="size-3.5 text-amber-300" />
								{:else if rank === 1}
									<Medal class="size-3.5 text-slate-300" />
								{:else}
									{rank + 1}
								{/if}
							</span>
							<span class="truncate text-xs font-semibold text-slate-100 sm:text-sm">
								{standing.name}
							</span>
							<span
								class="size-2 shrink-0 rounded-full"
								style={`background: ${playerColorOf(standing, standing.id)};`}
								aria-hidden="true"
							></span>
						</div>
						<div class="flex shrink-0 items-center gap-2">
							<span class="font-mono text-[0.64rem] text-slate-300 sm:text-xs">
								{isTurnLimit && state
									? `${netWorth(state, standing.id).toLocaleString("en-US")} NW`
									: `${standing.credits.toLocaleString("en-US")} CR`}
							</span>
							<Badge
								variant="outline"
								class="font-mono text-[0.52rem] uppercase tracking-wider {standing.id === winner.id
									? 'border-amber-300/40 bg-amber-300/10 text-amber-200'
									: standing.active
										? 'border-white/10 text-slate-300'
										: 'border-rose-400/30 bg-rose-400/10 text-rose-200'}"
							>
								{standing.id === winner.id
									? "Victorious"
									: standing.bankrupt
										? "Eliminated"
										: "Active"}
							</Badge>
						</div>
					</div>
				{/each}
			</div>
		</div>
	{/if}

	{#snippet footer()}
		<Button
			data-testid="victory-new-game"
			variant="outline"
			onclick={() => gameStore.newGame()}
			class="min-h-12 w-full border-white/15 bg-transparent text-sm text-slate-200 hover:bg-white/10 hover:text-white"
		>
			<RotateCcw class="size-4" />
			New Mission
		</Button>
		<Button
			data-testid="victory-rematch"
			onclick={rematch}
			class="min-h-12 w-full bg-sky-400 text-sm font-bold text-slate-950 hover:bg-sky-300"
		>
			<Rocket class="size-4" />
			Rematch
		</Button>
	{/snippet}
</ActionDialog>
