<script lang="ts">
	import { AlertTriangle, Building2, Castle, Home, ShieldAlert, Landmark } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import {
		mortgageValue,
		upgradeSellValue,
	} from "$lib/engine/economy";
	import type { DebtReason, Ownership } from "$lib/engine/types";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { gameStore } from "$lib/stores/game.svelte";
	import { playerColor } from "$lib/theme/colors";
	import ActionDialog from "./ActionDialog.svelte";

	interface LiquidationSnapshot {
		debtorId: number;
		amount: number;
		creditorId: number | null;
		reason: DebtReason;
	}

	const gameState = $derived(gameStore.state);
	const phase = $derived(gameState?.phase ?? "awaiting-roll");
	const activeDept = $derived(phase === "liquidation" && gameState?.debt ? gameState.debt : null);
	const open = $derived(phase === "liquidation" && activeDept !== null);

	let lastSnapshot = $state<LiquidationSnapshot>({
		debtorId: 0,
		amount: 0,
		creditorId: null,
		reason: "rent",
	});
	$effect(() => {
		if (phase === "liquidation" && gameState?.debt && gameState.players[gameState.currentPlayerIndex]) {
			lastSnapshot = {
				debtorId: gameState.players[gameState.currentPlayerIndex].id,
				amount: gameState.debt.amount,
				creditorId: gameState.debt.creditorId,
				reason: gameState.debt.reason,
			};
		}
	});

	const context = $derived<LiquidationSnapshot>(activeDept && gameState
		? {
				debtorId: gameState.players[gameState.currentPlayerIndex]?.id ?? lastSnapshot.debtorId,
				amount: activeDept.amount,
				creditorId: activeDept.creditorId,
				reason: activeDept.reason,
			}
		: lastSnapshot);
	const debtor = $derived(gameState?.players.find((player) => player.id === context.debtorId) ?? null);
	const creditor = $derived(
		context.creditorId !== null
			? (gameState?.players.find((player) => player.id === context.creditorId) ?? null)
			: null,
	);

	interface AssetRow {
		index: number;
		name: string;
		entry: Ownership;
		kind: "property" | "galaxy";
		sellValue: number;
		mortgageValue: number;
		canSell: boolean;
		canMortgage: boolean;
	}

	const assets = $derived.by((): AssetRow[] => {
		if (!gameState) return [];
		const rows: AssetRow[] = [];
		gameState.ownership.forEach((entry, index) => {
			if (!entry || entry.ownerId !== context.debtorId) return;
			const space = getSpace(index);
			if (space.kind !== "property" && space.kind !== "galaxy") return;
			rows.push({
				index,
				name: space.name,
				entry,
				kind: space.kind,
				sellValue: space.kind === "property" ? upgradeSellValue(space) : 0,
				mortgageValue: mortgageValue(space),
				canSell: space.kind === "property" && entry.level > 0 && !entry.mortgaged,
				canMortgage:
					!entry.mortgaged && (space.kind === "galaxy" || entry.level === 0),
			});
		});
		return rows;
	});

	const credits = $derived(debtor?.credits ?? 0);
	const coveragePercent = $derived(
		context.amount > 0 ? Math.min(100, Math.max(0, (credits / context.amount) * 100)) : 100,
	);
	const accent = $derived(debtor ? playerColor(debtor.id) : "#fb7185");
	const reasonLabel = $derived(context.reason === "rent" ? "Unpaid rent" : "Unpaid fee");
</script>

<ActionDialog
	{open}
	eyebrow="Debt Protocol // Liquidation"
	title="Liquidation Required"
	description={`${reasonLabel}: ${context.amount.toLocaleString("en-US")} CR owed${creditor ? ` to ${creditor.name}` : " to the bank"}. Sell upgrades or mortgage assets to cover the balance, or declare bankruptcy.`}
	{accent}
	locked={isAiTurnLocked(gameStore.state)}
	testId="liquidation-dialog"
>
	{#if debtor}
		<div class="space-y-3">
			<div class="rounded-xl border border-rose-400/25 bg-rose-950/25 p-3">
				<div class="flex items-center justify-between gap-2">
					<span class="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-rose-300/80">
						Debtor
					</span>
					<span class="text-xs font-semibold text-slate-100">{debtor.name}</span>
				</div>
				<div class="mt-2 flex items-end justify-between gap-2">
					<div>
						<p class="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-slate-400">
							Credits available
						</p>
						<p class="font-mono text-lg font-bold text-white" data-testid="liquidation-credits">
							{credits.toLocaleString("en-US")} CR
						</p>
					</div>
					<div class="text-right">
						<p class="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-slate-400">
							Amount owed
						</p>
						<p class="font-mono text-lg font-bold text-rose-200" data-testid="liquidation-debt">
							{context.amount.toLocaleString("en-US")} CR
						</p>
					</div>
				</div>
				<div class="mt-2 h-1.5 overflow-hidden rounded-full bg-black/50">
					<div
						class="h-full rounded-full bg-gradient-to-r from-rose-400 to-emerald-300 transition-[width] duration-300"
						style={`width: ${coveragePercent}%`}
					></div>
				</div>
				<p class="mt-1.5 text-xs leading-snug text-slate-400">
					{#if credits >= context.amount}
						Balance covered — settlement will complete automatically.
					{:else}
						Need {(context.amount - credits).toLocaleString("en-US")} CR more to settle.
					{/if}
				</p>
			</div>

			<div class="space-y-1.5">
				<p class="font-mono text-[0.625rem] uppercase tracking-[0.16em] text-slate-400">
					Assets · {assets.length}
				</p>
				{#if assets.length === 0}
					<div class="rounded-lg border border-dashed border-white/10 bg-black/20 px-3 py-3 text-xs text-slate-400">
						<AlertTriangle class="mr-1.5 inline size-3.5 text-amber-300" />
						No assets remain. Declare bankruptcy to transfer remaining credits and exit the sector.
					</div>
				{:else}
					<div class="asset-scroll max-h-[min(15rem,34dvh)] space-y-1.5 overflow-y-auto pr-1"
						class:is-scrollable={assets.length > 2}>
						{#each assets as asset (asset.index)}
							<div
								class="flex flex-col gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] p-2 sm:flex-row sm:items-center sm:justify-between"
								data-testid={`asset-row-${asset.index}`}
							>
								<div class="flex min-w-0 items-center gap-2">
									<span
										class="grid size-7 shrink-0 place-items-center rounded-md border border-white/10 bg-black/30 text-slate-300"
										aria-hidden="true"
									>
										{#if asset.kind === "galaxy"}
											<Landmark class="size-3.5" />
										{:else if asset.entry.level === 4}
											<Castle class="size-3.5" />
										{:else if asset.entry.level > 0}
											<Building2 class="size-3.5" />
										{:else}
											<Home class="size-3.5" />
										{/if}
									</span>
									<div class="min-w-0">
										<p class="truncate text-xs font-semibold text-slate-100 sm:text-sm">
											{asset.name}
										</p>
										<p class="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-slate-400">
											{#if asset.entry.mortgaged}
												Mortgaged
											{:else if asset.entry.level === 4}
												Starbase
											{:else if asset.entry.level > 0}
												Outpost {asset.entry.level}
											{:else if asset.kind === "galaxy"}
												Galaxy · Level 0
											{:else}
												Bare claim
											{/if}
										</p>
									</div>
								</div>
								<div class="flex shrink-0 items-center gap-1.5">
									{#if asset.canSell}
										<Button
											data-testid={`sell-upgrade-${asset.index}`}
											size="sm"
											variant="outline"
											disabled={isAiTurnLocked(gameStore.state)}
											onclick={() => gameStore.sellUpgrade(asset.index)}
											class="min-h-11 flex-1 border-white/15 bg-black/25 px-2 text-xs text-slate-100 hover:bg-white/10 sm:flex-none"
										>
											Sell {asset.entry.level === 4 ? "Starbase" : "Outpost"} +{asset.sellValue}
										</Button>
									{/if}
									{#if asset.canMortgage}
										<Button
											data-testid={`mortgage-${asset.index}`}
											size="sm"
											variant="outline"
											disabled={isAiTurnLocked(gameStore.state)}
											onclick={() => gameStore.mortgage(asset.index)}
											class="min-h-11 flex-1 border-white/15 bg-black/25 px-2 text-xs text-slate-100 hover:bg-white/10 sm:flex-none"
										>
											Mortgage +{asset.mortgageValue}
										</Button>
									{/if}
									{#if asset.entry.mortgaged}
										<Badge
											variant="outline"
											class="border-rose-400/30 bg-rose-400/10 font-mono text-[0.625rem] text-rose-200"
										>
											Mortgaged
										</Badge>
									{:else if asset.kind === "property" && asset.entry.level > 0 && !asset.canSell}
										<Badge
											variant="outline"
											class="border-white/10 font-mono text-[0.625rem] text-slate-400"
										>
											Locked
										</Badge>
									{/if}
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	{/if}

	{#snippet footer()}
		<Button
			data-testid="declare-bankruptcy"
			variant="outline"
			disabled={isAiTurnLocked(gameStore.state)}
			onclick={() => gameStore.declareBankruptcy()}
			class="min-h-12 w-full border-rose-400/45 bg-rose-500/10 text-sm font-bold text-rose-200 hover:bg-rose-500/20 hover:text-white sm:col-span-2"
		>
			<ShieldAlert class="size-4" />
			Declare Bankruptcy
		</Button>
	{/snippet}
</ActionDialog>

<style>
	.asset-scroll.is-scrollable {
		mask-image: linear-gradient(to bottom, #000 calc(100% - 1.25rem), transparent);
	}
</style>
