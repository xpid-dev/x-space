<script lang="ts">
	import {
		Activity,
		ArrowRight,
		CircleDot,
		CircleQuestionMark,
		Dices,
		Fuel,
		Rocket,
		TrendingUp,
	} from "@lucide/svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Button } from "$lib/components/ui/button";
	import {
		Card,
		CardContent,
		CardFooter,
		CardHeader,
		CardTitle,
	} from "$lib/components/ui/card";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { BLACK_HOLE_FUEL_COST, getSpace } from "$lib/engine/board";
	import { hasEscapeThrusters } from "$lib/engine/cards";
	import {
		RELAY_ESCALATION_INTERVAL_ROUNDS,
		RELAY_ESCALATION_STEP,
		rentEscalationMultiplier,
	} from "$lib/engine/economy";
	import { TURN_LIMIT_ROUNDS } from "$lib/engine/game";
	import type { GameModifiers, GameState } from "$lib/engine/types";
	import type { EventTone, LogEntry } from "$lib/stores/gameStore.svelte";
	import DiceDie from "./DiceDie.svelte";

	let {
		game,
		entries,
		headline,
		headlineTone,
		onRoll,
		onEndTurn,
		onPayFuel,
		onUseThruster,
		onOpenHelp,
	}: {
		game: GameState;
		entries: readonly LogEntry[];
		headline: string;
		headlineTone: EventTone;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onUseThruster: () => void;
		onOpenHelp: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex] ?? game.players[0]);
	const total = $derived(game.lastRoll ? game.lastRoll[0] + game.lastRoll[1] : null);
	const activeSpace = $derived(active ? getSpace(active.position) : null);
	const busy = $derived(
		game.pending !== null || game.pendingCard !== null || game.winnerId !== null,
	);
	const canPayFuel = $derived(
		active !== undefined &&
			active.inBlackHole &&
			active.credits >= BLACK_HOLE_FUEL_COST &&
			game.turnPhase === "roll" &&
			!busy,
	);
	const canUseThruster = $derived(
		active !== undefined &&
			active.inBlackHole &&
			hasEscapeThrusters(active) &&
			game.turnPhase === "roll" &&
			!busy,
	);
	const escalation = $derived(rentEscalationMultiplier(game.round));
	const roundLabel = $derived(
		`ROUND ${String(game.round).padStart(2, "0")}${game.modifiers.turnLimit ? ` / ${TURN_LIMIT_ROUNDS}` : ""}`,
	);

	const modifierKeys: readonly (keyof GameModifiers)[] = [
		"quickStart",
		"turnLimit",
		"hostileTakeover",
	];

	function assetCount(playerId: number): number {
		return game.holdings.filter((holding) => holding.ownerId === playerId).length;
	}
</script>

{#if active}
	<Card class="hud-card">
		<CardHeader class="hud-header flex flex-row items-center justify-between space-y-0 gap-2 p-0">
			<div class="hud-active">
				<span class="hud-eyebrow">
					ACTIVE PILOT · {roundLabel}
				</span>
				<div class="active-row">
					<span class="hud-avatar">
						<ShipToken
							playerId={active.id}
							colorIndex={active.colorIndex}
							shipIcon={active.shipIcon}
						/>
					</span>
					<div class="active-text">
						<CardTitle class="hud-name" data-testid="active-player">{active.name}</CardTitle>
						<p class="hud-location">
							<span class="location-dot"></span>
							{activeSpace?.name ?? "Earth"}
							{#if assetCount(active.id) > 0}
								<span class="location-assets">
									· {assetCount(active.id)} ASSET{assetCount(active.id) === 1 ? "" : "S"}
								</span>
							{/if}
						</p>
					</div>
				</div>
			</div>
			<div class="hud-head-right">
				<Button
					type="button"
					variant="outline"
					size="sm"
					class="hud-help-btn"
					data-testid="open-help-hud"
					onclick={onOpenHelp}
				>
					<CircleQuestionMark size={12} />
					HELP
				</Button>
				<div class="hud-credits">
					<span class="credits-label">CREDITS</span>
					<span class="credits-value" data-testid={`credits-p${active.id}`}>
						{active.credits.toLocaleString("en-US")}
					</span>
					<span class="credits-unit">CR</span>
				</div>
			</div>
		</CardHeader>

		<CardContent class="hud-content p-0">
			<div class="modifier-strip" data-testid="active-modifiers">
				<span
					class="escalation-chip"
					class:escalation-chip--hot={escalation > 1}
					data-testid="escalation-chip"
					title={`Relay Escalation: all rent ×${escalation} in round ${game.round}. Rent gains +${RELAY_ESCALATION_STEP}× every ${RELAY_ESCALATION_INTERVAL_ROUNDS} rounds.`}
				>
					<TrendingUp size={10} />
					RENT ×{escalation}
				</span>
				{#each modifierKeys as key (key)}
					{#if game.modifiers[key]}
						<span class="modifier-chip">
							{key === "quickStart"
								? "QUICK START"
								: key === "turnLimit"
									? `TURN LIMIT ${TURN_LIMIT_ROUNDS}`
									: "HOSTILE TAKEOVER"}
						</span>
					{/if}
				{/each}
			</div>
			<div class="dice-bay">
				{#key game.lastMove?.serial ?? -1}
					<div class="dice-pair" aria-label="Current dice roll">
						<DiceDie value={game.lastRoll?.[0] ?? null} testId="die-1" />
						<DiceDie value={game.lastRoll?.[1] ?? null} testId="die-2" />
					</div>
				{/key}
				<div class="event-readout" data-testid="event-banner" data-tone={headlineTone}>
					<div class="event-top">
						<span class="hud-eyebrow">
							{total !== null ? "LAUNCH VECTOR" : "NAVIGATION READY"}
						</span>
						<span class="dice-total" data-testid="dice-total">{total ?? "—"}</span>
					</div>
					<p class="headline" data-testid="headline">{headline}</p>
				</div>
			</div>

			<div
				class="roster"
				class:roster--three={game.players.length === 3}
				aria-label="Pilot roster"
			>
				{#each game.players as player, index (player.id)}
					<div
						class="roster-card"
						class:roster-card--active={index === game.currentPlayerIndex && !player.bankrupt}
						class:roster-card--out={player.bankrupt}
						data-testid={`player-card-p${index}`}
					>
						<span class="roster-token">
							<ShipToken
								playerId={index}
								colorIndex={player.colorIndex}
								shipIcon={player.shipIcon}
							/>
						</span>
						<div class="roster-text">
							<span class="roster-name">{player.name}</span>
							<span class="roster-loc">
								{player.bankrupt ? "Retired from relay" : getSpace(player.position).name}
								{#if !player.bankrupt && assetCount(index) > 0}
									· {assetCount(index)} ASSET{assetCount(index) === 1 ? "" : "S"}
								{/if}
							</span>
						</div>
						<div class="roster-stats">
							<span class="roster-credits" data-testid={`roster-credits-p${index}`}>
								{player.credits.toLocaleString("en-US")}
							</span>
							{#if player.bankrupt}
								<span class="roster-out" data-testid={`bankrupt-p${index}`}>OUT</span>
							{:else if player.inBlackHole}
								<span class="roster-trap" data-testid={`trapped-p${index}`}>TRAPPED</span>
							{/if}
						</div>
					</div>
				{/each}
			</div>

			<div class="log-panel">
				<div class="log-heading">
					<Activity size={11} />
					MISSION LOG
				</div>
				<ScrollArea class="log-scroll">
					<ul class="log-list" data-testid="mission-log">
						{#each entries as entry (entry.id)}
							<li class="log-entry" data-tone={entry.tone}>{entry.text}</li>
						{/each}
					</ul>
				</ScrollArea>
			</div>
		</CardContent>

		<CardFooter class="hud-footer flex-col items-stretch space-y-0 gap-2 p-0">
			{#if active.inBlackHole}
				<div class="trap-alert" data-testid="trap-alert">
					<span class="trap-copy">
						<CircleDot size={13} />
						Event Horizon lock · {active.blackHoleTurns}/3 failed turns
					</span>
					<div class="trap-actions">
						{#if active.keptCards.length > 0}
							<Button
								type="button"
								variant="outline"
								size="sm"
								class="use-thruster"
								data-testid="use-thruster-button"
								disabled={!canUseThruster}
								onclick={onUseThruster}
							>
								<Rocket size={13} />
								Use Thruster
							</Button>
						{/if}
						<Button
							type="button"
							variant="destructive"
							size="sm"
							class="pay-fuel"
							data-testid="pay-fuel-button"
							disabled={!canPayFuel}
							onclick={onPayFuel}
						>
							<Fuel size={13} />
							Pay {BLACK_HOLE_FUEL_COST} CR Fuel
						</Button>
					</div>
				</div>
			{/if}

			<div class="actions">
				<Button
					type="button"
					size="lg"
					class="action-btn roll-btn"
					data-testid="roll-button"
					disabled={game.turnPhase !== "roll" || busy}
					onclick={onRoll}
				>
					<Dices size={17} />
					Roll Dice
				</Button>
				<Button
					type="button"
					size="lg"
					variant={game.turnPhase === "end" && !busy ? "default" : "outline"}
					class={`action-btn end-btn ${game.turnPhase === "end" && !busy ? "end-btn--ready" : ""}`}
					data-testid="end-turn-button"
					disabled={game.turnPhase !== "end" || busy}
					onclick={onEndTurn}
				>
					End Turn
					<ArrowRight size={16} />
				</Button>
			</div>
		</CardFooter>
	</Card>
{/if}

<style>
	:global(.hud-card) {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		min-height: 0;
		gap: 0;
		overflow: hidden;
		border-radius: clamp(10px, 1.6cqw, 16px);
		border-color: rgba(94, 234, 212, 0.22);
		background:
			linear-gradient(165deg, rgba(20, 33, 60, 0.95), rgba(7, 12, 26, 0.97) 64%),
			radial-gradient(circle at 82% 0%, rgba(34, 211, 238, 0.14), transparent 55%);
		box-shadow:
			0 22px 60px -24px rgba(0, 0, 0, 0.9),
			0 0 0 1px rgba(255, 255, 255, 0.03),
			inset 0 1px 0 rgba(255, 255, 255, 0.08);
		backdrop-filter: blur(12px);
		animation: fade-in-soft 360ms ease both;
	}

	:global(.hud-header) {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: clamp(0.65rem, 1.5cqw, 1rem) clamp(0.75rem, 1.8cqw, 1.25rem)
			clamp(0.45rem, 1cqw, 0.65rem);
		border-bottom: 1px solid rgba(148, 163, 184, 0.12);
	}

	.hud-active {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		min-width: 0;
	}

	.hud-eyebrow {
		font-family: var(--font-mono);
		font-size: clamp(0.5rem, 1.02cqw, 0.62rem);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--primary);
		white-space: nowrap;
	}

	.active-row {
		display: flex;
		align-items: center;
		gap: clamp(0.4rem, 1cqw, 0.6rem);
		min-width: 0;
	}

	.hud-avatar {
		display: block;
		flex: none;
		width: clamp(1.65rem, 3.4cqw, 2.25rem);
		height: clamp(1.65rem, 3.4cqw, 2.25rem);
		font-size: clamp(0.62rem, 1.2cqw, 0.8rem);
	}

	.active-text {
		min-width: 0;
	}

	:global(.hud-name) {
		font-size: clamp(0.95rem, 2cqw, 1.25rem);
		font-weight: 800;
		letter-spacing: -0.025em;
		line-height: 1.1;
	}

	.hud-location {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		margin: 0.1rem 0 0;
		font-family: var(--font-mono);
		font-size: clamp(0.52rem, 1.05cqw, 0.64rem);
		color: var(--muted-foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.location-dot {
		flex: none;
		width: 0.32rem;
		height: 0.32rem;
		border-radius: 999px;
		background: var(--primary);
		box-shadow: 0 0 6px var(--primary);
	}

	.location-assets {
		color: color-mix(in oklab, var(--primary) 55%, var(--muted-foreground));
		font-size: 0.92em;
	}

	.hud-head-right {
		display: flex;
		align-items: center;
		gap: clamp(0.35rem, 0.8cqw, 0.55rem);
		flex: none;
	}

	:global(.hud-help-btn) {
		height: 1.7rem;
		padding-inline: 0.42rem;
		gap: 0.25rem;
		border-color: rgba(148, 163, 184, 0.24);
		background: rgba(8, 15, 30, 0.6);
		font-family: var(--font-mono);
		font-size: clamp(0.42rem, 0.78cqw, 0.5rem);
		font-weight: 800;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
	}

	:global(.hud-help-btn):hover {
		border-color: rgba(34, 211, 238, 0.5);
		background: rgba(34, 211, 238, 0.12);
		color: var(--foreground);
	}

	.hud-credits {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1;
		flex: none;
	}

	.modifier-strip {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}

	.escalation-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.22rem;
		padding: 0.14rem 0.38rem;
		border-radius: 0.3rem;
		border: 1px solid rgba(148, 163, 184, 0.24);
		background: rgba(8, 15, 30, 0.58);
		font-family: var(--font-mono);
		font-size: clamp(0.4rem, 0.76cqw, 0.48rem);
		font-weight: 800;
		letter-spacing: 0.09em;
		color: var(--muted-foreground);
		white-space: nowrap;
	}

	.escalation-chip--hot {
		border-color: rgba(251, 146, 60, 0.48);
		background: rgba(251, 146, 60, 0.11);
		color: #fdba74;
		box-shadow: 0 0 12px -5px rgba(251, 146, 60, 0.8);
	}

	.modifier-chip {
		display: inline-flex;
		align-items: center;
		padding: 0.14rem 0.38rem;
		border-radius: 0.3rem;
		border: 1px solid rgba(251, 191, 36, 0.32);
		background: rgba(251, 191, 36, 0.08);
		font-family: var(--font-mono);
		font-size: clamp(0.4rem, 0.76cqw, 0.48rem);
		font-weight: 800;
		letter-spacing: 0.09em;
		color: #fde68a;
	}

	.credits-label {
		font-family: var(--font-mono);
		font-size: clamp(0.46rem, 0.9cqw, 0.56rem);
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
	}

	.credits-value {
		margin-top: 0.16rem;
		font-family: var(--font-mono);
		font-size: clamp(1.15rem, 2.5cqw, 1.6rem);
		font-weight: 800;
		letter-spacing: -0.04em;
		color: #6ee7b7;
		text-shadow: 0 0 18px rgba(52, 211, 153, 0.35);
	}

	.credits-unit {
		font-family: var(--font-mono);
		font-size: clamp(0.46rem, 0.9cqw, 0.56rem);
		font-weight: 700;
		letter-spacing: 0.12em;
		color: color-mix(in oklab, #6ee7b7 70%, var(--muted-foreground));
		margin-top: 0.12rem;
	}

	:global(.hud-content) {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		gap: clamp(0.4rem, 1.05cqw, 0.65rem);
		padding: clamp(0.5rem, 1.3cqw, 0.85rem) clamp(0.75rem, 1.8cqw, 1.25rem);
	}

	.dice-bay {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: clamp(0.55rem, 1.4cqw, 0.9rem);
		padding: clamp(0.45rem, 1.1cqw, 0.7rem) clamp(0.55rem, 1.3cqw, 0.85rem);
		border-radius: 0.7rem;
		border: 1px solid rgba(148, 163, 184, 0.14);
		background:
			radial-gradient(circle at 15% 50%, rgba(34, 211, 238, 0.09), transparent 55%),
			rgba(4, 9, 20, 0.55);
	}

	.dice-pair {
		display: flex;
		gap: clamp(0.3rem, 0.8cqw, 0.5rem);
	}

	.event-readout {
		display: flex;
		flex-direction: column;
		gap: 0.16rem;
		min-width: 0;
	}

	.event-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.dice-total {
		font-family: var(--font-mono);
		font-size: clamp(0.66rem, 1.35cqw, 0.82rem);
		font-weight: 800;
		color: var(--foreground);
		opacity: 0.8;
	}

	.headline {
		margin: 0;
		font-size: clamp(0.7rem, 1.45cqw, 0.88rem);
		font-weight: 700;
		line-height: 1.28;
		color: color-mix(in oklab, var(--foreground) 88%, var(--muted-foreground));
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		min-height: 2.56em;
	}

	.event-readout[data-tone="danger"] .headline {
		color: #fda4af;
	}
	.event-readout[data-tone="warp"] .headline {
		color: #d8b4fe;
	}
	.event-readout[data-tone="grant"] .headline {
		color: #6ee7b7;
	}
	.event-readout[data-tone="success"] .headline {
		color: #86efac;
	}

	.event-readout[data-tone="rent"] .headline {
		color: #fde68a;
	}

	.event-readout[data-tone="purchase"] .headline {
		color: #67e8f9;
	}

	.roster {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: clamp(0.3rem, 0.85cqw, 0.5rem);
	}

	.roster--three {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}

	.roster-card {
		display: flex;
		align-items: center;
		gap: clamp(0.32rem, 0.75cqw, 0.48rem);
		min-width: 0;
		padding: clamp(0.3rem, 0.75cqw, 0.45rem) clamp(0.38rem, 0.9cqw, 0.55rem);
		border-radius: 0.58rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(7, 13, 27, 0.5);
		transition:
			border-color 180ms ease,
			background 180ms ease;
	}

	.roster-card--active {
		border-color: color-mix(in oklab, var(--primary) 48%, transparent);
		background: linear-gradient(140deg, rgba(34, 211, 238, 0.12), rgba(8, 16, 34, 0.65));
		box-shadow: inset 0 0 16px rgba(34, 211, 238, 0.08);
	}

	.roster-card--out {
		border-color: rgba(251, 113, 133, 0.16);
		background: rgba(20, 7, 14, 0.42);
		opacity: 0.66;
	}

	.roster-card--out .roster-credits {
		color: #fda4af;
	}

	.roster-card--out .roster-token {
		filter: grayscale(0.7);
	}

	.roster-token {
		display: block;
		flex: none;
		width: clamp(1.25rem, 2.7cqw, 1.65rem);
		height: clamp(1.25rem, 2.7cqw, 1.65rem);
		font-size: clamp(0.5rem, 1cqw, 0.65rem);
	}

	.roster-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
		line-height: 1.2;
	}

	.roster-name {
		font-size: clamp(0.62rem, 1.25cqw, 0.76rem);
		font-weight: 700;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.roster-loc {
		font-family: var(--font-mono);
		font-size: clamp(0.46rem, 0.86cqw, 0.55rem);
		color: var(--muted-foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.roster-stats {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.12rem;
		flex: none;
	}

	.roster-credits {
		font-family: var(--font-mono);
		font-size: clamp(0.56rem, 1.12cqw, 0.68rem);
		font-weight: 800;
		color: color-mix(in oklab, #6ee7b7 82%, var(--foreground));
	}

	.roster-trap {
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		padding: 0.08rem 0.24rem;
		border-radius: 0.25rem;
		background: rgba(251, 113, 133, 0.18);
		border: 1px solid rgba(251, 113, 133, 0.4);
		color: #fda4af;
	}

	.roster-out {
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		padding: 0.08rem 0.24rem;
		border-radius: 0.25rem;
		background: rgba(251, 113, 133, 0.12);
		border: 1px solid rgba(251, 113, 133, 0.32);
		color: #fda4af;
	}

	.log-panel {
		display: flex;
		flex: 1;
		min-height: 2.6rem;
		flex-direction: column;
		overflow: hidden;
		border-radius: 0.62rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(4, 8, 18, 0.5);
	}

	.log-heading {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.28rem 0.5rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.1);
		font-family: var(--font-mono);
		font-size: clamp(0.44rem, 0.86cqw, 0.54rem);
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
	}

	:global(.log-scroll) {
		flex: 1;
		min-height: 0;
		height: 100%;
	}

	.log-list {
		display: flex;
		flex-direction: column;
		gap: 0.22rem;
		margin: 0;
		padding: 0.35rem 0.5rem 0.45rem;
		list-style: none;
	}

	.log-entry {
		font-size: clamp(0.55rem, 1.08cqw, 0.66rem);
		line-height: 1.38;
		color: color-mix(in oklab, var(--foreground) 72%, var(--muted-foreground));
		padding-left: 0.45rem;
		border-left: 1.5px solid rgba(148, 163, 184, 0.22);
	}

	.log-entry:first-child {
		color: var(--foreground);
	}

	.log-entry[data-tone="warp"] {
		border-left-color: #c084fc;
	}
	.log-entry[data-tone="danger"] {
		border-left-color: #fb7185;
	}
	.log-entry[data-tone="grant"],
	.log-entry[data-tone="success"] {
		border-left-color: #34d399;
	}
	.log-entry[data-tone="rent"] {
		border-left-color: #fbbf24;
	}
	.log-entry[data-tone="purchase"] {
		border-left-color: #22d3ee;
	}

	:global(.hud-footer) {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: clamp(0.35rem, 0.9cqw, 0.55rem);
		padding: clamp(0.45rem, 1cqw, 0.65rem) clamp(0.75rem, 1.8cqw, 1.25rem)
			clamp(0.65rem, 1.4cqw, 0.95rem);
		border-top: 1px solid rgba(148, 163, 184, 0.12);
	}

	.trap-alert {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.3rem 0.4rem 0.3rem 0.55rem;
		border-radius: 0.55rem;
		border: 1px solid rgba(251, 113, 133, 0.35);
		background: linear-gradient(120deg, rgba(251, 113, 133, 0.14), rgba(30, 8, 20, 0.55));
	}

	.trap-copy {
		display: flex;
		align-items: center;
		gap: 0.32rem;
		font-family: var(--font-mono);
		font-size: clamp(0.46rem, 0.86cqw, 0.55rem);
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: #fda4af;
		line-height: 1.25;
	}

	.trap-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.3rem;
		flex: none;
	}

	:global(.pay-fuel) {
		flex: none;
		height: 1.75rem;
		padding-inline: 0.6rem;
		font-size: 0.64rem;
		font-weight: 800;
		letter-spacing: 0.02em;
	}

	:global(.use-thruster) {
		flex: none;
		height: 1.75rem;
		padding-inline: 0.55rem;
		border-color: rgba(45, 212, 191, 0.42);
		background: rgba(45, 212, 191, 0.1);
		font-size: 0.62rem;
		font-weight: 800;
		color: #99f6e4;
	}

	:global(.use-thruster):hover:not(:disabled) {
		background: rgba(45, 212, 191, 0.18);
		color: #ccfbf1;
	}

	.actions {
		display: flex;
		gap: clamp(0.35rem, 0.85cqw, 0.5rem);
	}

	:global(.action-btn) {
		flex: 1;
		height: clamp(2.1rem, 4.1cqw, 2.55rem);
		border-radius: 0.68rem;
		font-size: clamp(0.72rem, 1.35cqw, 0.84rem);
		font-weight: 800;
		letter-spacing: 0.01em;
	}

	:global(.roll-btn) {
		background: linear-gradient(110deg, oklch(0.83 0.14 195), oklch(0.72 0.17 255));
		color: #04131f;
		box-shadow:
			0 8px 22px -12px rgba(34, 211, 238, 0.8),
			inset 0 1px 0 rgba(255, 255, 255, 0.45);
	}

	:global(.roll-btn):hover:not(:disabled) {
		background: linear-gradient(110deg, oklch(0.87 0.14 195), oklch(0.76 0.17 255));
	}

	:global(.end-btn--ready) {
		box-shadow: 0 8px 22px -12px rgba(34, 211, 238, 0.55);
	}
</style>
