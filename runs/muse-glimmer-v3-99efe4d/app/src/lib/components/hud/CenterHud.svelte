<script lang="ts">
	import ShipIcon from "$lib/components/board/ShipIcon.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { FUEL_ESCAPE_COST } from "$lib/engine/types";
	import type { GameState, Player, RollResult } from "$lib/engine/types";
	import { cn } from "$lib/utils";
	import { ArrowLeftRight, CircleHelp, Dices, Fuel, Orbit, Rocket, SkipForward, Volume2, VolumeX } from "@lucide/svelte";
	import { aiProfileById } from "$lib/engine/setup";
	import type { AiSpeed } from "$lib/view/aiSpeed";
	import type { GraphicsMode } from "$lib/view/graphics";
	import AiSpeedToggle from "./AiSpeedToggle.svelte";
	import GraphicsToggle from "./GraphicsToggle.svelte";

	interface Props {
		state: GameState;
		lastResult: RollResult | null;
		log: string[];
		busy: boolean;
		/** True while an action dialog (buy/upgrade/liquidation) is unresolved. */
		blocked?: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		/** Help opened from the HUD keeps the active turn untouched. */
		onHelp?: () => void;
		/** Persistent sound preference, owned by the page. */
		muted?: boolean;
		onToggleMute?: () => void;
		/** Effective graphics mode + changer, owned by the page. */
		graphicsMode?: GraphicsMode;
		onGraphicsMode?: (mode: GraphicsMode) => void;
		graphicsDisabled?: boolean;
		/** AI Speed preference + changer, owned by the page. */
		aiSpeed?: AiSpeed;
		onAiSpeed?: (speed: AiSpeed) => void;
		/** True while the active seat is an AI Pilot driving the turn. */
		aiTurn?: boolean;
		/** Open the Trade dialog (human active seat only). */
		onTrade?: () => void;
	}

	let {
		state,
		lastResult,
		log,
		busy,
		blocked = false,
		onRoll,
		onEndTurn,
		onPayFuel,
		onHelp,
		muted = false,
		onToggleMute,
		graphicsMode = "classic",
		onGraphicsMode,
		graphicsDisabled = false,
		aiSpeed = "normal",
		onAiSpeed,
		aiTurn = false,
		onTrade,
	}: Props = $props();
	const controlsDisabled = $derived(busy || blocked || aiTurn);

	const active: Player | undefined = $derived(state.players[state.currentPlayerIndex]);
	const canPayFuel = $derived(
		!!active?.inBlackHole && active.credits >= FUEL_ESCAPE_COST,
	);

	function dieFace(value: number): string {
		const dots: Record<number, string> = {
			1: "●",
			2: "● ●",
			3: "● ● ●",
			4: "● ● ● ●",
			5: "● ● ● ● ●",
			6: "● ● ● ● ● ●",
		};
		return dots[value] ?? "";
	}
</script>

<Card class="flex h-full min-h-0 flex-col gap-0 border-primary/25 bg-card/95 p-3 backdrop-blur sm:p-4">
	<CardHeader class="shrink-0 px-0 pt-0 pb-2">
		<div class="flex items-center justify-between gap-2">
			<CardTitle class="flex items-center gap-2 text-sm tracking-widest uppercase sm:text-base">
				<Orbit class="h-4 w-4 text-primary" />
				Mission Control
			</CardTitle>
			<div class="flex shrink-0 items-center gap-1.5">
				{#if active}
					<Badge style="background-color: {active.color}; color: #000;" variant="default">
						{active.name}
				</Badge>
				{/if}
				{#if onToggleMute}
					<Button
						variant="ghost"
						size="icon"
						class="h-11 w-11 shrink-0"
						aria-label={muted ? "Unmute sound" : "Mute sound"}
						aria-pressed={muted}
						onclick={onToggleMute}
					>
						{#if muted}<VolumeX class="h-5 w-5" />{:else}<Volume2 class="h-5 w-5" />{/if}
					</Button>
				{/if}
			</div>
		</div>
	</CardHeader>

	<CardContent class="flex min-h-0 flex-1 flex-col gap-3 px-0 pb-0">
		{#if onGraphicsMode}
			<GraphicsToggle mode={graphicsMode} onModeChange={onGraphicsMode} disabled={graphicsDisabled} />
		{/if}
		{#if onAiSpeed}
			<AiSpeedToggle speed={aiSpeed} onSpeedChange={onAiSpeed} disabled={graphicsDisabled} />
		{/if}
		{#if active}
			<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
				<span class="text-muted-foreground">Active ship</span>
				<span class="flex items-center gap-1 font-bold" style="color: {active.color}"><ShipIcon icon={active.icon} />{active.name}</span>
				<span class="font-mono font-bold">¢{active.credits}</span>
				{#if active.controller === "ai"}<Badge variant="secondary">🤖 AI Pilot · {aiProfileById(active.aiProfile).label}</Badge>{/if}
				{#if aiTurn}<span class="text-xs text-muted-foreground" aria-live="polite">AI Pilot is playing…</span>{/if}
				<span class="text-muted-foreground">Round {state.round}</span>
				{#each active.heldCards as held (held)}
					<Badge variant="secondary" title={held}>🃏 {held === "escape-thrusters" ? "Escape Thrusters" : held}</Badge>
				{/each}
				<span class="text-muted-foreground">Space {active.position}</span>
				{#if active.inBlackHole}
					<Badge variant="destructive">Black Hole · turn {active.blackHoleTurns + 1}</Badge>
				{/if}
			</div>
		{/if}

		<div class="flex flex-wrap items-center gap-3">
			<div class="flex items-center gap-2" aria-live="polite" aria-label={state.dice ? `Dice: ${state.dice[0]} and ${state.dice[1]}` : "Dice not rolled"}>
				{#if state.dice}
					{#each state.dice as die, dieIndex (dieIndex)}
						<span class="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background px-1 text-center text-[11px] font-bold sm:h-11 sm:w-11">
							{dieFace(die)}
						</span>
					{/each}
					<span class="font-mono text-lg font-bold">={state.dice[0] + state.dice[1]}</span>
				{:else}
					<span class="flex h-10 w-10 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground">
						<Dices class="h-5 w-5" />
					</span>
					<span class="text-sm text-muted-foreground">Awaiting roll</span>
				{/if}
			</div>
		</div>

		{#if lastResult}
			<p class="text-xs leading-snug text-muted-foreground" aria-live="polite">
				{#if lastResult.escaped && lastResult.autoPaid}
					Fuel auto-paid ¢{FUEL_ESCAPE_COST} — free from the Black Hole.
				{:else if lastResult.escaped}
					Doubles! Escaped the Black Hole.
				{:else if lastResult.trapped}
					Trapped in the Black Hole. Roll doubles or pay ¢{FUEL_ESCAPE_COST} fuel.
				{:else if lastResult.warpedTo !== undefined}
					Warped {lastResult.warpedFrom} → {lastResult.warpedTo}{lastResult.earthPayout > 0 ? ` · +¢${lastResult.earthPayout}` : ""}.
				{:else if lastResult.earthPayout > 0}
					Mission Grant +¢{lastResult.earthPayout}!
				{:else}
					Landed on space {lastResult.finalPosition}.
				{/if}
			</p>
		{/if}

		<div class="flex flex-wrap gap-2">
			{#if onTrade && active?.controller === "human" && !active.bankrupt}
				<Button class="min-h-11 flex-1 sm:flex-none" variant="outline" onclick={onTrade} disabled={controlsDisabled} data-testid="trade-button">
					<ArrowLeftRight class="h-4 w-4" /> Trade
				</Button>
			{/if}
			<Button class="min-h-11 flex-1 sm:flex-none" onclick={onRoll} disabled={controlsDisabled}>
				<Rocket class="h-4 w-4" /> Roll Dice
			</Button>
			<Button class="min-h-11 flex-1 sm:flex-none" variant="secondary" onclick={onEndTurn} disabled={controlsDisabled}>
				<SkipForward class="h-4 w-4" /> End Turn
			</Button>
			{#if canPayFuel}
				<Button class="min-h-11 flex-1 sm:flex-none" variant="outline" onclick={onPayFuel} disabled={controlsDisabled}>
					<Fuel class="h-4 w-4" /> Pay ¢{FUEL_ESCAPE_COST} Fuel
				</Button>
			{/if}
			{#if onHelp}
				<Button class="min-h-11 flex-1 sm:flex-none" variant="ghost" onclick={onHelp}>
					<CircleHelp class="h-4 w-4" /> Help
				</Button>
			{/if}
		</div>

		<div class="flex flex-wrap gap-1.5" aria-label="All players">
			{#each state.players as player (player.id)}
				<Badge
					variant={player.id === state.currentPlayerIndex ? "default" : "secondary"}
					class={cn("font-mono", player.id === state.currentPlayerIndex && "ring-2 ring-white/40")}
					style={player.id === state.currentPlayerIndex ? `background-color: ${player.color}; color: #000;` : ""}
				>
					<span class="flex items-center gap-1"><ShipIcon icon={player.icon} />{player.name} · ¢{player.credits} · #{player.position}</span>
				</Badge>
			{/each}
		</div>

		<ScrollArea class="min-h-0 flex-1">
			<div class="flex flex-col gap-1 pr-2" aria-label="Mission log">
				{#each log as entry, i (i)}
					<p class="text-xs leading-relaxed text-muted-foreground">{entry}</p>
				{/each}
				{#if log.length === 0}
					<p class="text-xs text-muted-foreground">Roll the dice to begin your voyage.</p>
				{/if}
			</div>
		</ScrollArea>
	</CardContent>
</Card>
