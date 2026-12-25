<script lang="ts">
	import { ArrowLeftRight, Bot, ChevronRight, Dices, Fuel, Rocket } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import {
		Card,
		CardContent,
		CardDescription,
		CardFooter,
		CardHeader,
		CardTitle,
	} from "$lib/components/ui/card";
	import { activeActorId } from "$lib/engine/actor";
	import { getCard } from "$lib/engine/cards";
	import { BLACK_HOLE_FUEL_COST, getSpaceName } from "$lib/engine/game";
	import { TURN_LIMIT_ROUNDS } from "$lib/engine/modifiers";
	import { AI_PROFILE_LABELS, DEFAULT_AI_PROFILE } from "$lib/engine/setup";
	import type { GamePhase } from "$lib/engine/types";
	import { aiTurn } from "$lib/stores/aiTurn.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { playerColorOf } from "$lib/theme/colors";
	import ActionLog from "./ActivityLog.svelte";
	import AiSpeedToggle from "./AiSpeedToggle.svelte";
	import DiceDisplay from "./DiceDisplay.svelte";
	import HudRoster from "./HudRoster.svelte";
	import TradeDialog from "./TradeDialog.svelte";

	const gameState = $derived(gameStore.state);
	const activeId = $derived(gameState ? activeActorId(gameState) : 0);
	const player = $derived(gameState?.players[activeId] ?? null);
	const phase = $derived<GamePhase>(gameState?.phase ?? "awaiting-roll");
	let tradeOpen = $state(false);
	const displayDice = $derived(
		phase === "black-hole-choice"
			? (gameState?.pendingRoll ?? null)
			: (gameState?.lastRoll ?? null),
	);
	const canPayFuel = $derived((player?.credits ?? 0) >= BLACK_HOLE_FUEL_COST);
	const winner = $derived(gameStore.winner);
	const heldThrusters = $derived(player?.heldThrusters?.length ?? 0);
	const canTrade = $derived.by(() => {
		if (!gameState || !player || player.controller !== "human") return false;
		if (phase !== "awaiting-roll" && phase !== "awaiting-end-turn") return false;
		return gameState.players.some(
			(candidate) => candidate.id !== player.id && candidate.active && !candidate.bankrupt,
		);
	});
	const locked = $derived(player?.controller === "ai" && phase !== "game-over");
	const profileLabel = $derived(
		player?.controller === "ai"
			? AI_PROFILE_LABELS[player.aiProfile ?? DEFAULT_AI_PROFILE]
			: null,
	);
	const activeModifierLabels = $derived.by(() => {
		if (!gameState) return [];
		const labels: string[] = [];
		if (gameState.modifiers.quickStart) labels.push("Quick Start");
		if (gameState.modifiers.turnLimit) labels.push(`Turn Limit ${TURN_LIMIT_ROUNDS}`);
		if (gameState.modifiers.hostileTakeover) labels.push("Hostile Takeover");
		return labels;
	});

	const phaseLabel = $derived.by(() => {
		switch (phase) {
			case "awaiting-roll":
				return "Launch Window";
			case "black-hole-choice":
				return "Event Horizon";
			case "card-draw":
				return "Card Signal";
			case "takeover-decision":
				return "Hostile Takeover";
			case "auction":
				return "Orbital Auction";
			case "trade-review":
				return "Trade Review";
			case "buy-decision":
				return "Claim Sector";
			case "upgrade-decision":
				return "Upgrade Bay";
			case "liquidation":
				return "Debt Protocol";
			case "game-over":
				return "Mission Complete";
			default:
				return "Turn Complete";
		}
	});

	const diceLabel = $derived.by(() => {
		if (!displayDice) return "Dice // Standby";
		const total = displayDice[0] + displayDice[1];
		const prefix = phase === "black-hole-choice" ? "Pending" : "Roll";
		return `${prefix} // ${displayDice[0]} + ${displayDice[1]} = ${total}`;
	});

	const statusText = $derived.by(() => {
		if (!gameState || !player) return "";
		const move = gameState.lastMove;
		if (phase === "buy-decision") {
			const prompt = gameState.pendingPrompt;
			const space = prompt ? getSpaceName(prompt.spaceIndex) : "Sector";
			return `Unclaimed ${space} — decide whether to buy before ending the turn.`;
		}
		if (phase === "upgrade-decision") {
			const prompt = gameState.pendingPrompt;
			const space = prompt ? getSpaceName(prompt.spaceIndex) : "Sector";
			return `Owned ${space} — build an Outpost or Starbase, then finish the turn.`;
		}
		if (phase === "liquidation") {
			return `Debt of ${(gameState.debt?.amount ?? 0).toLocaleString("en-US")} CR outstanding — liquidate assets or declare bankruptcy.`;
		}
		if (phase === "auction" && gameState.pendingAuction) {
			const space = getSpaceName(gameState.pendingAuction.spaceIndex);
			const bid =
				gameState.pendingAuction.currentBid > 0
					? `${gameState.pendingAuction.currentBid} CR`
					: "no bids";
			return `Orbital Auction for ${space} — ${player.name} to bid or drop (${bid}).`;
		}
		if (phase === "trade-review" && gameState.pendingTrade) {
			const proposer = gameState.players.find(
				(candidate) => candidate.id === gameState.pendingTrade?.proposerId,
			);
			return `Trade offer from ${proposer?.name ?? "Commander"} — review and respond.`;
		}
		if (phase === "game-over") {
			return winner ? `Victory — ${winner.name} stands alone.` : "Mission complete.";
		}
		if (phase === "card-draw") {
			const lastCard = gameState.lastCard;
			if (lastCard !== null) {
				return `Card drawn: ${getCard(lastCard.cardId)?.name ?? "Card"} — resolve it to continue.`;
			}
			return "Card drawn — resolve it to continue.";
		}
		if (phase === "takeover-decision") {
			const space = gameState.pendingPrompt
				? getSpaceName(gameState.pendingPrompt.spaceIndex)
				: "planet";
			return `Hostile Takeover available on ${space} — seize it before rent.`;
		}
		if (phase === "black-hole-choice") {
			return "Event Horizon lock — burn fuel to launch or stay trapped.";
		}
		if (phase === "awaiting-roll") {
			return player.inBlackHole
				? "Roll doubles to break the tractor beam."
				: "Awaiting launch clearance. Roll 2d6.";
		}
		if (move?.trappedByBlackHole) return "Tractor beam engaged — ship trapped.";
		if (move?.warp) return `Wormhole transit complete — arrived at ${getSpaceName(move.to)}.`;
		if (move?.escapedBlackHole) return "Escape burn successful. Thrusters nominal.";
		if (move?.earthGrants) return "Earth Mission Grant secured (+200 CR).";
		if (player.inBlackHole) return "Holding pattern inside the Event Horizon.";
		return "Thrusters nominal. End turn when ready.";
	});
</script>

{#if gameState && player}
	<Card
		class="hud-card w-full max-w-xl border-white/10 bg-slate-950/85 text-slate-100 shadow-2xl backdrop-blur-md sm:max-w-2xl"
		data-testid="hud"
		data-phase={phase}
		data-active-player={activeId}
		data-active-controller={player.controller}
		data-ai-profile={player.aiProfile ?? ""}
		data-ai-busy={aiTurn.busy ? "true" : "false"}
	>
		<CardHeader class="space-y-2 p-3 pb-2 sm:p-4 sm:pb-2">
			<div class="flex items-start justify-between gap-2">
				<div class="min-w-0">
					<div class="flex items-center gap-1.5">
						<span class="hud-dot" style:--player-color={playerColorOf(player, player.id)}></span>
						<div class="flex flex-wrap items-center gap-1.5">
							<p
								class="font-mono text-[0.56rem] uppercase tracking-[0.2em] text-sky-300/80 sm:text-[0.62rem]"
							>
								Mission Control // {phaseLabel}
							</p>
							{#if profileLabel}
								<Badge
									variant="outline"
									class="gap-1 border-violet-300/35 bg-violet-400/10 px-1.5 py-0 font-mono text-[0.5rem] uppercase tracking-[0.1em] text-violet-200 sm:text-[0.56rem]"
									data-testid="ai-pilot-badge"
									data-ai-profile={player.aiProfile}
								>
									<Bot class="size-3" aria-hidden="true" />
									AI Pilot · {profileLabel}
								</Badge>
							{/if}
						</div>
					</div>
					<CardTitle
						class="mt-1 truncate text-lg font-bold tracking-tight text-white sm:text-2xl"
					>
						{player.name}
					</CardTitle>
					<CardDescription class="truncate text-[0.66rem] text-slate-400 sm:text-xs">
						{player.inBlackHole ? "Event Horizon" : getSpaceName(player.position)} · Sector {player.position}
					</CardDescription>
				</div>
				<div class="flex shrink-0 flex-col items-end gap-1">
					<Badge
						variant="outline"
						class="border-sky-400/35 bg-sky-400/10 px-2 py-0.5 font-mono text-[0.62rem] font-bold text-sky-200 sm:text-xs"
					>
						{player.credits.toLocaleString("en-US")} CR
					</Badge>
					<span
						class="font-mono text-[0.52rem] uppercase tracking-[0.16em] text-slate-400 sm:text-[0.58rem]"
					>
						Round {gameState.round}{gameState.modifiers.turnLimit ? ` / ${TURN_LIMIT_ROUNDS}` : ""} · {gameState
							.players.length} Crew
					</span>
				</div>
			</div>

			<HudRoster players={gameState.players} activeId={activeId} />
		</CardHeader>

		<CardContent class="space-y-2.5 p-3 pt-0 sm:space-y-3 sm:p-4 sm:pt-0">
			<div
				class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/25 px-2.5 py-2 sm:px-3"
			>
				<div class="min-w-0 flex-1">
					<p
						class="font-mono text-[0.52rem] uppercase tracking-[0.16em] text-slate-400 sm:text-[0.58rem]"
					>
						{diceLabel}
					</p>
					<p
						class="mt-0.5 text-[0.7rem] leading-snug text-slate-200 sm:text-sm"
						data-testid="hud-status"
					>
						{statusText}
					</p>
				</div>
				<DiceDisplay dice={displayDice} />
			</div>

			{#if phase === "black-hole-choice" && gameState.pendingRoll}
				<div
					class="rounded-xl border border-rose-400/35 bg-rose-950/35 p-2.5"
					data-testid="black-hole-choice"
				>
					<p class="text-[0.68rem] leading-snug text-rose-100/90 sm:text-xs">
						Event Horizon lock: rolled
						<strong class="font-mono text-rose-200">
							{gameState.pendingRoll[0]} + {gameState.pendingRoll[1]}
						</strong>. Burn fuel to launch or stay trapped?
					</p>
					<div
						class="mt-2 grid gap-2"
						style:grid-template-columns={heldThrusters > 0
							? "repeat(3, minmax(0, 1fr))"
							: "repeat(2, minmax(0, 1fr))"}
					>
						<Button
							data-testid="pay-fuel-button"
							disabled={locked}
							onclick={() => gameStore.resolveChoice("pay")}
							class="min-h-12 w-full bg-rose-400 px-1.5 text-[0.64rem] text-slate-950 hover:bg-rose-300 sm:px-2 sm:text-sm"
						>
							<Fuel class="size-4" />
							Pay {BLACK_HOLE_FUEL_COST} CR
						</Button>
						{#if heldThrusters > 0}
							<Button
								data-testid="use-thruster-button"
								disabled={locked}
								onclick={() => gameStore.resolveChoice("thruster")}
								class="min-h-12 w-full bg-cyan-300 px-1.5 text-[0.64rem] text-slate-950 hover:bg-cyan-200 sm:px-2 sm:text-sm"
							>
								<Rocket class="size-4" />
								Thruster ({heldThrusters})
							</Button>
						{/if}
						<Button
							data-testid="stay-button"
							variant="outline"
							disabled={locked}
							onclick={() => gameStore.resolveChoice("stay")}
							class="min-h-12 w-full border-white/15 px-1.5 text-[0.64rem] sm:px-2 sm:text-sm"
						>
							Stay
						</Button>
					</div>
					{#if heldThrusters > 0}
						<p class="mt-1.5 text-[0.62rem] leading-snug text-cyan-200">
							Escape Thruster ready — launch free without fuel.
						</p>
					{/if}
					{#if !canPayFuel}
						<p class="mt-1.5 text-[0.62rem] leading-snug text-amber-300">
							Insufficient fuel — paying the {BLACK_HOLE_FUEL_COST} CR fee triggers Liquidation.
						</p>
					{/if}
				</div>
			{/if}

			<div class="grid grid-cols-2 gap-2">
				<Button
					data-testid="roll-button"
					disabled={phase !== "awaiting-roll" || locked}
					onclick={() => gameStore.roll()}
					class="min-h-12 w-full bg-sky-400 px-2.5 text-[0.72rem] font-bold text-slate-950 shadow-[0_0_22px_rgba(56,189,248,0.28)] hover:bg-sky-300 sm:text-sm"
				>
					<Dices class="size-4" />
					Roll Dice
				</Button>
				<Button
					data-testid="end-turn-button"
					variant="secondary"
					disabled={phase !== "awaiting-end-turn" || locked}
					onclick={() => gameStore.endTurn()}
					class="min-h-12 w-full px-2.5 text-[0.72rem] font-semibold sm:text-sm"
				>
					End Turn
					<ChevronRight class="size-4" />
				</Button>
			</div>

			{#if canTrade}
				<Button
					data-testid="trade-button"
					variant="outline"
					onclick={() => (tradeOpen = true)}
					class="min-h-11 w-full border-cyan-300/25 bg-cyan-400/[0.06] px-2.5 text-[0.68rem] font-semibold text-cyan-100 hover:bg-cyan-400/15 hover:text-white sm:min-h-12 sm:text-sm"
				>
					<ArrowLeftRight class="size-4" />
					Trade Offer
				</Button>
			{/if}
			<ActionLog entries={gameStore.log} />
		</CardContent>

		<CardFooter class="flex w-full items-center justify-between gap-2 p-3 pt-0 sm:p-4 sm:pt-0">
			<p
				class="min-w-0 flex-1 text-balance font-mono text-[0.56rem] uppercase tracking-[0.16em] text-slate-400 sm:text-[0.62rem]"
			>
				{activeModifierLabels.length > 0
					? activeModifierLabels.join(" · ")
					: "28 sectors · Earth +200 CR · Pair bonus 2× rent"}
			</p>
			<AiSpeedToggle />
		</CardFooter>
	</Card>
	<TradeDialog bind:open={tradeOpen} />
{/if}

<style>
	.hud-dot {
		width: 0.45rem;
		height: 0.45rem;
		flex: 0 0 auto;
		border-radius: 999px;
		background: var(--player-color);
		box-shadow: 0 0 8px var(--player-color);
	}
</style>
