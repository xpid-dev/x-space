<script lang="ts">
	import {
		Bot,
		CircleQuestionMark,
		Dices,
		Flag,
		Flame,
		Fuel,
		Gauge,
		Handshake,
		LogOut,
		Sparkles,
		Volume2,
		VolumeX,
		Zap,
	} from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent } from "$lib/components/ui/card";
	import { shipIconFor } from "$lib/components/board/palette";
	import { pressureMultiplier } from "$lib/engine/economy";
	import { FUEL_COST } from "$lib/engine/types";
	import { ai } from "$lib/stores/ai.svelte";
	import { game } from "$lib/stores/game.svelte";
	import { graphics } from "$lib/stores/graphics.svelte";
	import { tradeForm } from "$lib/stores/negotiation.svelte";
	import ActivityLog from "./ActivityLog.svelte";
	import Die from "./Die.svelte";

	let { onHelp }: { onHelp: () => void } = $props();

	const match = $derived(game.state);
	const active = $derived(game.active);
	const dice = $derived(match?.dice ?? null);
	const ShipIcon = $derived(active ? shipIconFor(active.ship.icon) : null);
	const thrusters = $derived(active?.keptCards.length ?? 0);
	const pressure = $derived(match ? pressureMultiplier(match.round) : 1);
	const pressureActive = $derived(pressure > 1);
	const MuteIcon = $derived(game.muted ? VolumeX : Volume2);
	// Graphics toggle copy names the action and the current mode; under reduced
	// motion the mode is locked to Classic and the control explains why.
	const graphicsLabel = $derived(
		graphics.reducedMotion
			? "Graphics locked to Classic HUD — reduced motion is on"
			: graphics.effective === "enhanced"
				? "Graphics: Enhanced Visuals on — switch to Classic HUD"
				: "Graphics: Classic HUD — switch to Enhanced Visuals",
	);
	// Milestone 6: the AI speed toggle names the action and the current pace;
	// under reduced motion AI stepping is instant, so the control explains why.
	const activeIsAi = $derived(game.activeIsAi);
	const aiSpeedLabel = $derived(
		graphics.reducedMotion
			? "AI speed locked to instant stepping — reduced motion is on"
			: ai.speed === "fast"
				? "AI speed: Fast — switch to Normal"
				: "AI speed: Normal — switch to Fast",
	);

	let diceEl = $state<HTMLDivElement | null>(null);
	let seenNonce = -1;

	// Dice pop on every roll (Web Animations; skipped under reduced motion).
	$effect(() => {
		const nonce = game.lastMove?.nonce ?? 0;
		if (dice === null || nonce === seenNonce) return;
		seenNonce = nonce;
		if (!diceEl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		diceEl.animate(
			[
				{ transform: "scale(0.7) rotate(-8deg)" },
				{ transform: "scale(1.1) rotate(4deg)", offset: 0.6 },
				{ transform: "scale(1) rotate(0deg)" },
			],
			{ duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
		);
	});
</script>

<Card class="hud-card">
	<CardContent class="hud-body">
		<div class="hud-top">
			{#if active && ShipIcon}
				<span class="hud-player" style="--ship: {active.ship.color}">
					<ShipIcon class="hud-player-icon" aria-hidden="true" />
					<span class="hud-player-name">{active.name}</span>
					{#if activeIsAi}
						<span class="hud-ai-badge" data-testid="ai-indicator">
							<Bot class="hud-ai-badge-icon" aria-hidden="true" />AI
						</span>
					{/if}
					<span class="hud-credits">{active.credits} CR</span>
				</span>
			{/if}
			{#if active?.inBlackHole}
				<Badge variant="destructive" class="hud-trap">
					Event Horizon · turn {active.blackHoleTurns}/3
				</Badge>
			{/if}
			{#if thrusters > 0}
				<Badge class="hud-thrusters" data-testid="thrusters">
					<Zap class="hud-thrusters-icon" aria-hidden="true" />×{thrusters}
				</Badge>
			{/if}
			<span class="hud-round" data-testid="round">Round {match?.round ?? 1}</span>
			{#if pressureActive}
				<Badge variant="destructive" class="hud-pressure" data-testid="pressure">
					<Flame class="hud-pressure-icon" aria-hidden="true" />Sector ×{pressure.toFixed(2)}
				</Badge>
			{/if}
			<div class="hud-top-buttons">
				{#if game.hasAi}
					<Button
						variant="ghost"
						size="icon"
						class="hud-ai-speed h-11 w-11"
						onclick={() => ai.toggleSpeed()}
						disabled={graphics.reducedMotion}
						aria-pressed={ai.speed === "fast"}
						aria-label={aiSpeedLabel}
						title={aiSpeedLabel}
						data-testid="ai-speed"
					>
						<Gauge aria-hidden="true" />
					</Button>
				{/if}
				<Button
					variant="ghost"
					size="icon"
					class="hud-graphics h-11 w-11"
					onclick={() => graphics.toggle()}
					disabled={graphics.reducedMotion}
					aria-pressed={graphics.effective === "enhanced"}
					aria-label={graphicsLabel}
					title={graphicsLabel}
					data-testid="graphics-toggle"
				>
					<Sparkles aria-hidden="true" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					class="hud-mute h-11 w-11"
					onclick={() => game.toggleMuted()}
					aria-label={game.muted ? "Unmute sound effects" : "Mute sound effects"}
					data-testid="mute"
				>
					<MuteIcon aria-hidden="true" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					class="hud-quit h-11 w-11"
					onclick={() => onHelp()}
					aria-label="Help — how to play"
					data-testid="help"
				>
					<CircleQuestionMark aria-hidden="true" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					class="hud-quit h-11 w-11"
					onclick={() => game.quit()}
					aria-label="New game — back to setup"
					data-testid="quit"
				>
					<LogOut aria-hidden="true" />
				</Button>
			</div>
		</div>

		<div class="hud-dice" bind:this={diceEl}>
			<Die face={dice?.[0] ?? null} />
			<Die face={dice?.[1] ?? null} />
			<span class="hud-sum" class:hud-sum--empty={dice === null} data-testid="dice-sum">
				{dice === null ? "—" : dice[0] + dice[1]}
			</span>
		</div>

		<ActivityLog />

		<div class="hud-actions">
			{#if game.canTrade && !activeIsAi}
				<Button
					variant="outline"
					size="lg"
					class="hud-btn hud-btn--trade"
					onclick={() => {
						tradeForm.open = true;
					}}
					data-testid="trade"
				>
					<Handshake class="btn-icon" aria-hidden="true" /> Trade
				</Button>
			{/if}
			{#if game.canRoll}
				<Button
					size="lg"
					class="hud-btn hud-btn--roll"
					onclick={() => game.roll()}
					disabled={activeIsAi}
					data-testid="roll"
				>
					<Dices class="btn-icon" aria-hidden="true" /> Roll Dice
				</Button>
				{#if game.canFuel}
					<Button
						variant="outline"
						size="lg"
						class="hud-btn hud-btn--fuel"
						onclick={() => game.burnFuel()}
						disabled={activeIsAi}
						data-testid="fuel"
					>
						<Fuel class="btn-icon" aria-hidden="true" /> Pay Fuel {FUEL_COST} CR
					</Button>
				{/if}
			{:else if game.canEnd}
				<Button
					variant="secondary"
					size="lg"
					class="hud-btn hud-btn--end"
					onclick={() => game.advance()}
					disabled={activeIsAi}
					data-testid="end-turn"
				>
					<Flag class="btn-icon" aria-hidden="true" /> End Turn
				</Button>
			{/if}
		</div>
	</CardContent>
</Card>