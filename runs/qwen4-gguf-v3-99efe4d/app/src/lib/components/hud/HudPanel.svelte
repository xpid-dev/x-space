<script lang="ts">
	import {
		ArrowLeftRight,
		BookOpen,
		Bot,
		Dice5,
		Fuel,
		Gauge,
		Orbit,
		Satellite,
		Sparkles,
		Volume2,
		VolumeX,
	} from "@lucide/svelte";
	import { BOARD } from "$lib/engine/board";
	import { BLACK_HOLE_FUEL_COST, BLACK_HOLE_MAX_TURNS } from "$lib/engine/game";
	import { muteStore } from "$lib/audio/mute.svelte";
	import { playSfx } from "$lib/audio/sfx";
	import { aiController } from "$lib/stores/ai-controller.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { graphicsStore } from "$lib/stores/graphics.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { shipColor, shipIcon } from "$lib/components/board/visuals";
	import ActivityLog from "./ActivityLog.svelte";
	import Die from "./Die.svelte";

	let { variant = "center" }: { variant?: "center" | "dock" } = $props();

	const game = $derived(gameStore.game);
	const active = $derived(game ? game.players[game.currentPlayerIndex] : null);
	const dice = $derived(game?.dice ?? null);
	const trapped = $derived(active?.inBlackHole === true);
	const phase = $derived(gameStore.phase);
	const hasDebt = $derived(gameStore.liquidation !== null);
	const hasWinner = $derived(gameStore.winner !== null);
	const thrustersHeld = $derived(gameStore.thrustersHeld);
	// M5 graphics toggle: the EFFECTIVE mode (reduced motion forces classic
	// inside the store, whatever the retained preference says).
	const enhanced = $derived(graphicsStore.mode === "enhanced");
	// M6: the AI turn controller owns the clock while an AI Pilot flies — the
	// human controls lock (disabled + inert dialogs) so clicks can never
	// corrupt the active turn. UI-layer guard: store actions stay unguarded
	// because the controller dispatches through those same public methods.
	const aiActive = $derived(aiController.aiActive);
	const gameHasAi = $derived(game !== null && game.players.some((p) => p.controller === "ai"));
	const aiSpeed = $derived(aiController.speed);
	// Fuel is payable any time while trapped — except while a dialog owns the turn.
	const fuelVisible = $derived(trapped && !hasDebt && !hasWinner && phase !== "resolving");
	// M7: trading affordances. The composer opens for the active human pilot;
	// the inbox banner surfaces a pending offer awaiting a human recipient.
	const auctionOpen = $derived(gameStore.auction !== null);
	const canTrade = $derived(
		game !== null &&
			active?.controller === "human" &&
			!hasWinner &&
			!auctionOpen &&
			!hasDebt &&
			!aiActive,
	);
	const tradeInbox = $derived.by(() => {
		const offer = gameStore.pendingTrade;
		if (offer === null || game === null) return false;
		const recipient = game.players.find((p) => p.id === offer.toId);
		return recipient !== undefined && recipient.controller === "human" && !recipient.isEliminated;
	});

	function formatCredits(value: number): string {
		return `${value.toLocaleString("en-US")}₡`;
	}

	/** Mute toggle (M4): persisted independently of the match save. */
	function toggleMute(): void {
		muteStore.toggle();
		// Confirm unmute with an audible tick — muting stays silent by design.
		if (!muteStore.muted) playSfx("click");
	}

	/**
	 * Graphics toggle (M5): view-only — never touches the match state. Under
	 * reduced motion the button is disabled and annotated instead of silently
	 * snapping back, so it never reads as broken.
	 */
	function toggleGraphics(): void {
		graphicsStore.toggle();
		playSfx("click");
	}

	/**
	 * AI Speed toggle (M6): persisted in its own localStorage key — never
	 * touches the match envelope. Flipping mid-turn re-arms the controller's
	 * in-flight beat at the new spacing.
	 */
	function toggleAiSpeed(): void {
		aiController.setSpeed(aiSpeed === "normal" ? "fast" : "normal");
		playSfx("click");
	}

	// Dice pop when the value settles (view-layer flourish; instant when the
	// user prefers reduced motion).
	let diceEl = $state<HTMLDivElement | null>(null);
	let lastDiceKey = "";
	$effect(() => {
		const key = dice ? dice.join("-") : "";
		if (key === lastDiceKey) return;
		lastDiceKey = key;
		const node = diceEl;
		if (!node || !key) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		node.animate(
			[
				{ transform: "scale(0.72) rotate(-7deg)", opacity: 0.4 },
				{ transform: "scale(1.1) rotate(3deg)", offset: 0.6 },
				{ transform: "scale(1) rotate(0deg)", opacity: 1 },
			],
			{ duration: 260, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
		);
	});
</script>

<div class="hud hud--{variant}" data-testid="hud" data-ai-active={aiActive}>
	<header class="hud-header">
		<span class="hud-title">
			<Satellite class="hud-title-icon" aria-hidden="true" />
			<span class="hud-title-text">Mission Control</span>
		</span>
		{#if game}
			<span class="hud-turn" data-testid="hud-turn">Turn {game.turnCount + 1}</span>
		{/if}
		{#if gameHasAi}
			<button
				type="button"
				class="hud-ai-speed"
				onclick={toggleAiSpeed}
				aria-label={`AI turn speed: ${aiSpeed} — switch to ${aiSpeed === "normal" ? "Fast" : "Normal"}`}
				title={`AI turn speed: ${aiSpeed === "normal" ? "Normal (readable)" : "Fast (snappy)"}`}
				data-testid="ai-speed-toggle"
				data-speed={aiSpeed}
			>
				<Gauge class="size-4" aria-hidden="true" />
			</button>
		{/if}
		<button
			type="button"
			class="hud-graphics"
			onclick={toggleGraphics}
			disabled={graphicsStore.reducedMotion}
			aria-pressed={enhanced}
			aria-label={enhanced
				? "Graphics: Enhanced Visuals on — switch to Classic HUD"
				: "Graphics: Classic HUD — switch to Enhanced Visuals"}
			title={graphicsStore.reducedMotion
				? "Reduced motion is on — Enhanced Visuals disabled"
				: undefined}
			data-testid="graphics-toggle"
			data-mode={graphicsStore.mode}
			data-reduced-motion={graphicsStore.reducedMotion}
		>
			{#if enhanced}
				<Sparkles class="size-4" aria-hidden="true" />
			{:else}
				<Orbit class="size-4" aria-hidden="true" />
			{/if}
		</button>
		<button
			type="button"
			class="hud-mute"
			onclick={toggleMute}
			aria-pressed={muteStore.muted}
			aria-label={muteStore.muted ? "Unmute sound effects" : "Mute sound effects"}
			data-testid="mute-toggle"
		>
			{#if muteStore.muted}
				<VolumeX class="size-4" aria-hidden="true" />
			{:else}
				<Volume2 class="size-4" aria-hidden="true" />
			{/if}
		</button>
		{#if canTrade || tradeInbox}
			<button
				type="button"
				class="hud-trade"
				onclick={tradeInbox ? gameStore.openTradeReview : gameStore.openTradeCompose}
				aria-label={tradeInbox ? "Review incoming trade offer" : "Propose a trade"}
				title={tradeInbox ? "Review incoming trade offer" : "Propose a trade"}
				data-testid="trade-button"
				data-inbox={tradeInbox}
			>
				<ArrowLeftRight class="size-4" aria-hidden="true" />
				{#if tradeInbox}
					<span class="hud-trade-badge" data-testid="trade-inbox-badge" aria-hidden="true"></span>
				{/if}
			</button>
		{/if}
		<button
			type="button"
			class="hud-help"
			onclick={gameStore.openHelp}
			aria-label="Open help"
			data-testid="hud-help-button"
		>
			<BookOpen class="size-4" aria-hidden="true" />
		</button>
	</header>

	{#if game && active}
		<ul class="hud-players" role="list">
			{#each game.players as player (player.id)}
				{@const HudShip = shipIcon(player.icon)}
				<li
					class="hud-player"
					class:hud-player--active={player.id === active.id}
					class:hud-player--out={player.isEliminated}
					data-testid={`hud-player-${player.id}`}
					data-active={player.id === active.id}
					data-eliminated={player.isEliminated}
					style="--ship: {shipColor(player.color, player.id)}"
				>
					<HudShip class="hud-ship" aria-hidden="true" />
					<span class="hud-name">{player.name}</span>
					{#if player.controller === "ai" && !player.isEliminated}
						<Badge variant="secondary" class="hud-ai-tag" data-testid={`hud-ai-${player.id}`}>
							<Bot class="hud-ai-tag-icon" aria-hidden="true" />
							AI
						</Badge>
					{/if}
					{#if player.heldCards.length > 0 && !player.isEliminated}
						<Badge variant="secondary" class="hud-thrusters" data-testid={`hud-thrusters-${player.id}`}>
							Thrusters ×{player.heldCards.length}
						</Badge>
					{/if}
					{#if player.inBlackHole && !player.isEliminated}
						<Badge variant="destructive" class="hud-trapped" data-testid={`hud-trapped-${player.id}`}>
							Trapped {player.blackHoleTurns}/{BLACK_HOLE_MAX_TURNS}
						</Badge>
					{/if}
					{#if player.isEliminated}
						<Badge variant="secondary" class="hud-out" data-testid={`hud-out-${player.id}`}>
							Out
						</Badge>
					{:else}
						<span class="hud-credits" data-testid={`hud-credits-${player.id}`}>
							{formatCredits(player.credits)}
						</span>
						<span class="hud-pos">{BOARD[player.position].name}</span>
					{/if}
				</li>
			{/each}
		</ul>

		<div class="hud-controls">
			<div class="hud-dice" bind:this={diceEl} data-testid="dice">
				<Die value={dice ? dice[0] : null} />
				<Die value={dice ? dice[1] : null} />
			</div>

			{#if phase === "awaitingRoll" && !hasWinner}
				<Button
					size="lg"
					class="hud-action"
					onclick={gameStore.roll}
					disabled={aiActive}
					data-testid="roll-button"
				>
					<Dice5 class="size-5" aria-hidden="true" />
					Roll Dice
				</Button>
			{:else if phase === "awaitingEndTurn" && !hasWinner}
				<Button
					size="lg"
					class="hud-action"
					onclick={gameStore.finishTurn}
					disabled={aiActive}
					data-testid="end-turn-button"
				>
					End Turn
				</Button>
			{/if}

			{#if fuelVisible}
				<Button
					size="lg"
					variant="outline"
					class="hud-action hud-action--fuel"
					onclick={gameStore.payFuel}
					disabled={aiActive}
					data-testid="pay-fuel-button"
				>
					<Fuel class="size-5" aria-hidden="true" />
					{thrustersHeld ? "Burn Thrusters — Free" : `Pay ${BLACK_HOLE_FUEL_COST}₡ Fuel`}
				</Button>
				<p class="hud-hint" data-testid="hud-hint">
					{thrustersHeld
						? "Burn your Escape Thrusters card, roll doubles, or pay fuel."
						: "Roll doubles to escape, or burn fuel to break free."}
				</p>
			{/if}
		</div>

		{#if aiActive && active}
			<p class="hud-hint hud-hint--ai" data-testid="ai-piloting-hint">
				<Bot class="hud-hint-icon" aria-hidden="true" />
				AI Pilot {active.name} is flying — controls locked ({aiSpeed === "normal" ? "Normal" : "Fast"} pace).
			</p>
		{/if}

		<p class="hud-message" role="status" data-testid="hud-message">
			{gameStore.message}
		</p>

		<ActivityLog class={variant === "center" ? "activity-log--center" : "activity-log--dock"} />
	{/if}
</div>