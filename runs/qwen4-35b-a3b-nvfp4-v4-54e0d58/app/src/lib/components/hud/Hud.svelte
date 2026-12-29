<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent } from "$lib/components/ui/card";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { sound } from "$lib/audio/sound.svelte";
	import {
		ArrowLeftRight,
		Bot,
		CircleQuestionMark,
		Dices,
		Gauge,
		Rocket,
		RotateCcw,
		Sparkles,
		Volume2,
		VolumeX,
	} from "@lucide/svelte";
	import { TURN_LIMIT_ROUNDS } from "$lib/engine/game";
	import { rentPressure } from "$lib/engine/escalation";
	import { aiTurn } from "$lib/stores/ai.svelte";
	import { graphics } from "$lib/stores/graphics.svelte";
	import { game } from "$lib/stores/game.svelte";
	import { trade } from "$lib/stores/trade.svelte";
	import { cn } from "$lib/utils";
	import TurnHandoff from "./TurnHandoff.svelte";

	/** 3×3 pip-grid cell indices per face value (M1 dice contract). */
	const PIPS: Record<number, readonly number[]> = {
		1: [5],
		2: [1, 9],
		3: [1, 5, 9],
		4: [1, 3, 7, 9],
		5: [1, 3, 5, 7, 9],
		6: [1, 3, 4, 6, 7, 9],
	};

	const active = $derived(game.active);
	const dice = $derived(game.state?.dice ?? null);
	const total = $derived(dice ? dice[0] + dice[1] : null);
	const trapped = $derived(active?.inBlackHole === true);
	const turnLimit = $derived(game.state?.modifiers.turnLimit === true);
	const pressure = $derived(game.state ? rentPressure(game.state.round) : 1);
	/** An AI seat holds the turn (or an auction cursor sits on one): human controls lock. */
	const aiActing = $derived(aiTurn.acting);
	/** The Orbital Auction cursor seat (M7): the feed line names the right pilot. */
	const auction = $derived(game.auction);
	const auctionBidder = $derived(
		auction && game.state
			? (game.state.players.find((p) => p.id === auction.order[auction.cursor]) ?? null)
			: null,
	);
	const actingLabel = $derived(
		auctionBidder?.controller === "ai"
			? `${auctionBidder.name} (AI Pilot) is bidding…`
			: `${active ? `${active.name} (AI Pilot)` : "AI Pilot"} is plotting…`,
	);
	/** The speed toggle only earns its place when the match actually flies AI. */
	const hasAiSeat = $derived(game.state?.players.some((p) => p.controller === "ai") ?? false);
	// Newest first: the freshest event stays visible without scroll bookkeeping.
	const logLines = $derived([...game.log].reverse());
</script>

<Card class="hud-card" data-testid="hud">
	<TurnHandoff />
	<CardContent class="hud-content">
		<header class="hud-turn">
			<span class="hud-turn-label"
				>Turn {String((game.state?.turnCount ?? 0) + 1).padStart(2, "0")}</span
			>
			{#if turnLimit}
				<span class="hud-round" data-testid="hud-round"
					>Round {game.state?.round ?? 1}/{TURN_LIMIT_ROUNDS}</span
				>
			{/if}
			{#if pressure > 1}
				<span
					class="hud-pressure tabular-nums"
					data-testid="hud-pressure"
					title={`Deep Orbit Pressure: all rents ×${String(pressure)} — late-round escalation forces stalemates to resolve`}
					>Pressure ×{pressure}</span
				>
			{/if}
			{#if active}
				<span class="hud-pilot">
					<span
						class="hud-pilot-dot"
						style="--ship: var(--ship-{active.colorIndex + 1})"
						aria-hidden="true"></span>
					<span class="hud-pilot-name">{active.name}</span>
				</span>
				<span class="hud-credits tabular-nums">{active.credits.toLocaleString("en-US")} cr</span>
			{/if}
			<Button
				variant="ghost"
				size="icon"
				class="hud-mute"
				aria-pressed={sound.muted}
				aria-label="Toggle sound effects"
				data-testid="mute-toggle"
				onclick={() => sound.toggleMuted()}
			>
				{#if sound.muted}
					<VolumeX aria-hidden="true" />
				{:else}
					<Volume2 aria-hidden="true" />
				{/if}
			</Button>
			<Button
				variant="ghost"
				size="icon"
				class="hud-graphics"
				aria-pressed={graphics.enhanced}
				aria-label={graphics.toggleable
					? graphics.enhanced
						? "Switch to Classic HUD"
						: "Switch to Enhanced Visuals"
					: "Enhanced visuals unavailable while reduced motion is preferred"}
				title={graphics.toggleable
					? graphics.enhanced
						? "Enhanced Visuals on — click for Classic HUD"
						: "Classic HUD on — click for Enhanced Visuals"
					: "Your system prefers reduced motion, so Enhanced Visuals stay off"}
				disabled={!graphics.toggleable}
				data-testid="graphics-toggle"
				onclick={() => graphics.toggle()}
			>
				<Sparkles aria-hidden="true" />
			</Button>
			{#if hasAiSeat}
				<Button
					variant="ghost"
					size="icon"
					class="hud-ai-speed"
					aria-pressed={aiTurn.speed === "fast"}
					aria-label={
						aiTurn.speed === "fast"
							? "AI speed: Fast — click for Normal"
							: "AI speed: Normal — click for Fast"
					}
					title={
						aiTurn.speed === "fast"
							? "AI Pilots move fast — click for readable Normal pacing"
							: "AI Pilots move at readable Normal pacing — click for Fast"
					}
					data-testid="ai-speed-toggle"
					onclick={() => aiTurn.toggleSpeed()}
				>
					<Gauge aria-hidden="true" />
				</Button>
			{/if}
		</header>

		<div
			class="hud-dice"
			aria-label={dice
				? `Dice: ${dice[0]} and ${dice[1]}, total ${total}`
				: "Dice: not rolled yet"}
		>
			{#if dice}
				{#each [0, 1] as i (i)}
					<span class="die" aria-hidden="true">
						{#each Array.from({ length: 9 }, (_, cell) => cell + 1) as cell (cell)}
							<i class:die-pip={PIPS[dice[i]]?.includes(cell) ?? false}></i>
						{/each}
					</span>
				{/each}
				<span class="hud-dice-total tabular-nums">{total}</span>
			{:else}
				<span class="die die--idle" aria-hidden="true"><Dices class="die-idle-icon" size="60%" /></span>
				<span class="hud-dice-total hud-dice-total--idle">—</span>
			{/if}
		</div>

		{#if aiActing}
			<p class="hud-feed-line hud-feed-line--ai" data-testid="ai-acting">
				<Bot class="hud-ai-icon" aria-hidden="true" />
				<span>{actingLabel}</span>
				<span class="hud-ai-pulse" aria-hidden="true"></span>
			</p>
		{:else if trapped}
			<p class="hud-feed-line hud-feed-line--warn">
				<Badge variant="destructive" class="hud-badge">Event Horizon</Badge>
				<span>
					Roll doubles, pay fuel{game.hasThrusters ? " or burn Escape Thrusters" : ""} — auto-release
					in {game.turnsToRelease}.
				</span>
			</p>
		{:else if game.hasThrusters}
			<p class="hud-feed-line hud-feed-line--hint" data-testid="hud-thrusters">
				<Rocket class="hud-thruster-icon" aria-hidden="true" />
				Escape Thrusters held — Black Hole escape is free.
			</p>
		{/if}

		<!-- Persistent, scrollable activity log (newest first). -->
		<ScrollArea class="hud-log" aria-label="Turn activity log" data-testid="hud-log">
			<div class="hud-log-list" aria-live="polite">
				{#if logLines.length === 0}
					<p class="hud-log-empty">{active ? `${active.name}, roll to move.` : "Roll to move."}</p>
				{/if}
				{#each logLines as entry (entry.id)}
					<p class="hud-log-line" data-tone={entry.tone}>{entry.text}</p>
				{/each}
			</div>
		</ScrollArea>

		<div class="hud-actions">
			{#if game.canRoll && !aiActing}
				<Button class="hud-btn" size="lg" onclick={() => game.roll()}>Roll Dice</Button>
			{/if}
			{#if trade.canPropose}
				<Button
					class="hud-btn hud-btn--trade"
					variant="outline"
					size="lg"
					data-testid="trade-button"
					onclick={() => trade.openProposal()}
				>
					<ArrowLeftRight aria-hidden="true" /> Trade
				</Button>
			{/if}
			{#if trapped && !aiActing && !game.pendingDebt && !game.gameOver}
				<Button class="hud-btn hud-btn--fuel" variant="outline" size="lg" onclick={() => game.payFuel()}>
					Pay Fuel · 100 cr
				</Button>
				{#if game.hasThrusters}
					<Button
						class="hud-btn hud-btn--fuel hud-btn--thrusters"
						variant="outline"
						size="lg"
						data-testid="use-thrusters"
						onclick={() => game.useThrusters()}
					>
						<Rocket aria-hidden="true" /> Use Thrusters · free
					</Button>
				{/if}
			{/if}
			{#if game.canEndTurn && !aiActing}
				<Button class="hud-btn" size="lg" onclick={() => game.endTurn()}>End Turn</Button>
			{/if}
		</div>

		<footer class="hud-footer">
			<Button
				variant="ghost"
				size="sm"
				class={cn("hud-newmatch", "text-muted-foreground")}
				onclick={() => game.quitToSetup()}
			>
				<RotateCcw aria-hidden="true" /> New Match
			</Button>
			<Button
				variant="ghost"
				size="sm"
				class={cn("hud-newmatch", "hud-help", "text-muted-foreground")}
				data-testid="hud-help"
				onclick={() => game.openHelp()}
			>
				<CircleQuestionMark aria-hidden="true" /> Help
			</Button>
		</footer>
	</CardContent>
</Card>
