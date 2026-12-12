<script lang="ts">
	import {
		ArrowRight,
		CircleAlert,
		Coins,
		Dices,
		Fuel,
		RotateCcw,
		Settings2,
		ShieldCheck,
		Volume2,
		VolumeX
	} from '@lucide/svelte';
	import ShipGlyph from '$lib/components/board/ShipGlyph.svelte';
	import { PLAYER_HEX } from '$lib/components/board/theme';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { BLACK_HOLE_MAX_TURNS, getSpace } from '$lib/engine/board';
	import { ESCAPE_THRUSTERS_ID } from '$lib/engine/cards';
	import { countOwnedProperties, getRentSurgeLabel } from '$lib/engine/economy';
	import {
		getActivePlayer,
		TURN_LIMIT_ROUNDS,
		type NewGameOptions,
		type PlayerCount
	} from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';
	import CardDialog from './CardDialog.svelte';
	import DiceDisplay from './DiceDisplay.svelte';
	import HostileTakeoverDialog from './HostileTakeoverDialog.svelte';
	import LiquidationDialog from './LiquidationDialog.svelte';
	import PurchaseDialog from './PurchaseDialog.svelte';
	import SetupDialog from './SetupDialog.svelte';
	import UpgradeDialog from './UpgradeDialog.svelte';
	import VictoryDialog from './VictoryDialog.svelte';

	let {
		state: gameState,
		playerCount,
		muted,
		motionActive = false,
		onToggleMute,
		onRoll,
		onEndTurn,
		onPayFuel,
		onUseThrusters,
		onNewGame,
		onStartGame,
		onBuy,
		onPassPurchase,
		onBuyTakeover,
		onDeclineTakeover,
		onDismissCard,
		onBuildUpgrade,
		onFinishUpgrade,
		onSellUpgrade,
		onMortgage,
		onDeclareBankruptcy
	}: {
		state: GameState;
		playerCount: PlayerCount;
		muted: boolean;
		motionActive?: boolean;
		onToggleMute: () => void;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onUseThrusters: () => void;
		onNewGame: (count: PlayerCount) => void;
		onStartGame: (count: PlayerCount, options: NewGameOptions) => void;
		onBuy: () => void;
		onPassPurchase: () => void;
		onBuyTakeover: () => void;
		onDeclineTakeover: () => void;
		onDismissCard: () => void;
		onBuildUpgrade: () => void;
		onFinishUpgrade: () => void;
		onSellUpgrade: (spaceIndex: number) => void;
		onMortgage: (spaceIndex: number) => void;
		onDeclareBankruptcy: () => void;
	} = $props();

	const PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4];

	let setupOpen = $state(false);
	let activePlayer = $derived(getActivePlayer(gameState));
	let activeSpace = $derived(getSpace(activePlayer.position));
	let latestLog = $derived(gameState.log[gameState.log.length - 1]?.message ?? 'Mission Control is quiet.');
	let recentLog = $derived([...gameState.log].reverse());
	let diceTotal = $derived(gameState.lastRoll ? gameState.lastRoll[0] + gameState.lastRoll[1] : null);
	let cardOpen = $derived(Boolean(gameState.activeCardDraw));
	let canRoll = $derived(
		gameState.phase === 'awaiting-roll' && gameState.status === 'playing' && !cardOpen
	);
	let canEndTurn = $derived(
		gameState.phase === 'awaiting-end' && gameState.status === 'playing' && !cardOpen
	);
	let isTrapped = $derived(activePlayer.inBlackHole);
	let hasThrusters = $derived(activePlayer.heldCards.includes(ESCAPE_THRUSTERS_ID));
	let inLiquidation = $derived(gameState.phase === 'awaiting-liquidation' && Boolean(gameState.pendingDebt));
	// Let the ship finish its tile-by-tile approach before a prompt covers the board.
	let dialogsReady = $derived(!motionActive);
	let holdings = $derived(countOwnedProperties(gameState, activePlayer.id));
	let hasModifiers = $derived(
		gameState.modifiers.quickStart || gameState.modifiers.turnLimit || gameState.modifiers.hostileTakeover
	);
	let surgeLabel = $derived(getRentSurgeLabel(gameState.round));
	let roundLabel = $derived(
		gameState.modifiers.turnLimit
			? `Round ${gameState.round}/${TURN_LIMIT_ROUNDS} · Turn ${gameState.turn}`
			: `Round ${gameState.round} · Turn ${gameState.turn}`
	);
	let phaseCopy = $derived.by(() => {
		if (gameState.status === 'finished') return 'Mission complete.';
		if (gameState.activeCardDraw) return 'Transmission resolved. Review the card to continue.';
		if (gameState.phase === 'awaiting-purchase') return 'Unclaimed sector on approach. Claim or pass.';
		if (gameState.phase === 'awaiting-takeover') {
			return 'Rival planet in range. Seize it or pay rent.';
		}
		if (gameState.phase === 'awaiting-upgrade') return 'Sector secured. Build upgrades or continue.';
		if (gameState.phase === 'awaiting-liquidation') {
			return `Debt of ${gameState.pendingDebt?.amount ?? 0} CR. Liquidate assets or declare bankruptcy.`;
		}
		if (isTrapped) {
			return canRoll
				? 'Roll doubles to break free, or burn fuel to escape.'
				: 'Event Horizon locked. Pay fuel to leave, then end the turn.';
		}
		return canRoll
			? 'Awaiting launch command. Roll 2d6 to advance.'
			: 'Movement resolved. Hand the console to the next pilot.';
	});

	function startGame(count: PlayerCount, options: NewGameOptions): void {
		onStartGame(count, options);
		setupOpen = false;
	}
</script>

<Card class="hud-card" data-testid="hud">
	<CardHeader class="hud-header">
		<div class="header-row">
			<div>
				<CardTitle class="hud-title">Mission Control</CardTitle>
				<p class="hud-subtitle">Orbital circuit · 28 sectors · {playerCount} pilots</p>
				{#if hasModifiers}
					<div class="modifier-chips" data-testid="active-modifiers">
						{#if gameState.modifiers.quickStart}
							<Badge variant="outline" class="modifier-chip">Quick Start</Badge>
						{/if}
						{#if gameState.modifiers.turnLimit}
							<Badge variant="outline" class="modifier-chip">20-Round Limit</Badge>
						{/if}
						{#if gameState.modifiers.hostileTakeover}
							<Badge variant="outline" class="modifier-chip">Hostile Takeover</Badge>
						{/if}
					</div>
				{/if}
			</div>
			<div class="header-tools">
				{#if surgeLabel}
					<Badge
						variant="outline"
						class="surge-badge"
						data-testid="rent-surge"
						title="All rents double every 10 rounds after round 10."
					>
						Market Surge {surgeLabel}
					</Badge>
				{/if}
				<Badge variant="outline" class="round-badge" data-testid="turn-counter">
					{roundLabel}
				</Badge>
				<Button
					variant="ghost"
					size="icon"
					class="mute-button"
					onclick={onToggleMute}
					aria-pressed={muted}
					aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
					title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
					data-testid="mute-toggle"
				>
					{#if muted}
						<VolumeX size={15} strokeWidth={2} aria-hidden="true" />
					{:else}
						<Volume2 size={15} strokeWidth={2} aria-hidden="true" />
					{/if}
				</Button>
			</div>
		</div>
	</CardHeader>

	<CardContent class="hud-body">
		<div class="active-panel" style:--ship={PLAYER_HEX[activePlayer.color]}>
			<div class="ship-marker" aria-hidden="true">
				<ShipGlyph icon={activePlayer.icon} size={18} strokeWidth={2} />
			</div>
			<div class="active-copy">
				<div class="active-label">
					<span>Active pilot</span>
					<Badge variant="outline" class="pilot-badge">P{activePlayer.id + 1}</Badge>
				</div>
				<h2
					class="active-name"
					data-testid="active-player"
					data-player-id={activePlayer.id}
					data-position={activePlayer.position}
					data-credits={activePlayer.credits}
					data-trapped={isTrapped ? 'true' : 'false'}
				>
					{activePlayer.name}
				</h2>
				<p class="active-meta">
					<span data-testid="active-location">{activeSpace.name}</span>
					<span class="meta-separator">/</span>
					<span class="credit-readout" data-testid="active-credits">
						<Coins size={12} strokeWidth={2} aria-hidden="true" />
						{activePlayer.credits} CR
					</span>
					<span class="meta-separator">/</span>
					<span class="holdings-readout" data-testid="active-holdings">
						{holdings} {holdings === 1 ? 'sector' : 'sectors'}
					</span>
				</p>
			</div>
		</div>

		<div class="readout">
			<div class="roll-block">
				<DiceDisplay roll={gameState.lastRoll} />
				<div class="roll-copy">
					<span class="readout-label">Dice</span>
					<span class="roll-total" data-testid="dice-total">{diceTotal ?? '—'}</span>
				</div>
			</div>
			<div class="log-block">
				<span class="readout-label">Flight recorder</span>
				<p class="latest-log" data-testid="latest-log">{latestLog}</p>
			</div>
		</div>

		<div
			class={['status-line', { 'status-alert': isTrapped || inLiquidation }]}
			data-testid="black-hole-status"
			data-trapped={isTrapped ? 'true' : 'false'}
			data-liquidation={inLiquidation ? 'true' : undefined}
			aria-live="polite"
		>
			{#if isTrapped}
				<CircleAlert size={14} strokeWidth={2} aria-hidden="true" />
				<span>
					Event Horizon · {activePlayer.blackHoleTurns}/{BLACK_HOLE_MAX_TURNS} failed escape attempts
				</span>
			{:else if inLiquidation}
				<CircleAlert size={14} strokeWidth={2} aria-hidden="true" />
				<span>
					Liquidation · {gameState.pendingDebt?.amount ?? 0} CR owed to
					{gameState.pendingDebt?.creditorId === null
						? 'Mission Control'
						: (gameState.players.find((p) => p.id === gameState.pendingDebt?.creditorId)?.name ??
							'Mission Control')}
				</span>
			{:else}
				<span class="status-dot" aria-hidden="true"></span>
				<span>{phaseCopy}</span>
			{/if}
		</div>

		{#if isTrapped}
			<div class="hazard-actions">
				{#if hasThrusters}
					<Button
						variant="outline"
						class="thrusters-button"
						onclick={onUseThrusters}
						disabled={gameState.status !== 'playing'}
						data-testid="use-thrusters-button"
					>
						<ShieldCheck size={15} strokeWidth={2} aria-hidden="true" />
						Use Escape Thrusters
					</Button>
				{/if}
				<Button
					variant="outline"
					class="fuel-button"
					onclick={onPayFuel}
					disabled={gameState.status !== 'playing'}
					data-testid="pay-fuel-button"
				>
					<Fuel size={16} strokeWidth={2} aria-hidden="true" />
					Pay 50 CR fuel
				</Button>
			</div>
		{/if}

		<div class="action-row">
			<Button
				size="lg"
				class="action-button"
				onclick={onRoll}
				disabled={!canRoll}
				data-testid="roll-button"
			>
				<Dices size={18} strokeWidth={2} aria-hidden="true" />
				Roll Dice
			</Button>
			<Button
				variant="secondary"
				size="lg"
				class="action-button"
				onclick={onEndTurn}
				disabled={!canEndTurn}
				data-testid="end-turn-button"
			>
				End Turn
				<ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
			</Button>
		</div>

		<div class="flight-log">
			<div class="flight-log-head">
				<span>Flight log</span>
				<span class="flight-log-count">{gameState.log.length} {gameState.log.length === 1 ? 'entry' : 'entries'}</span>
			</div>
			<ScrollArea class="flight-log-scroll">
				<ol class="log-list">
					{#each recentLog as entry (entry.id)}
						<li
							class={['log-entry', { 'log-entry-current': entry.turn === gameState.turn }]}
							data-kind={entry.kind}
						>
							<span class="log-turn">T{entry.turn}</span>
							<span class="log-message">{entry.message}</span>
						</li>
					{/each}
				</ol>
			</ScrollArea>
		</div>

		<div class="crew-roster" aria-label="Fleet roster">
			{#each gameState.players as player (player.id)}
				<div
					class={['crew', { 'crew-active': player.id === activePlayer.id }]}
					style:--ship={PLAYER_HEX[player.color]}
					data-testid={`roster-p${player.id}`}
				>
					<span class="crew-dot" aria-hidden="true"></span>
					<span class="crew-name">{player.name}</span>
					<span class="crew-credits">{player.credits} CR</span>
				</div>
			{/each}
		</div>
	</CardContent>

	<CardFooter class="hud-footer">
		<span class="new-game-label">
			<RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
			New game
		</span>
		<Button
			size="sm"
			variant="outline"
			class="setup-button"
			onclick={() => (setupOpen = true)}
			data-testid="setup-button"
		>
			<Settings2 size={13} strokeWidth={2} aria-hidden="true" />
			Setup
		</Button>
		<div class="player-counts" role="group" aria-label="Restart with player count">
			{#each PLAYER_COUNTS as count (count)}
				<Button
					size="sm"
					variant={playerCount === count ? 'secondary' : 'ghost'}
					class="count-button"
					aria-pressed={playerCount === count}
					onclick={() => onNewGame(count)}
					data-testid={`new-game-${count}`}
				>
					{count}P
				</Button>
			{/each}
		</div>
	</CardFooter>
</Card>

{#if dialogsReady}
	{#if gameState.activeCardDraw}
		<CardDialog state={gameState} onDismiss={onDismissCard} />
	{:else}
		{#if gameState.phase === 'awaiting-purchase'}
			<PurchaseDialog state={gameState} onBuy={onBuy} onPass={onPassPurchase} />
		{/if}

		{#if gameState.phase === 'awaiting-takeover'}
			<HostileTakeoverDialog state={gameState} onBuy={onBuyTakeover} onDecline={onDeclineTakeover} />
		{/if}

		{#if gameState.phase === 'awaiting-upgrade'}
			<UpgradeDialog state={gameState} onBuild={onBuildUpgrade} onFinish={onFinishUpgrade} />
		{/if}

		{#if inLiquidation}
			<LiquidationDialog
				state={gameState}
				onSellUpgrade={onSellUpgrade}
				onMortgage={onMortgage}
				onBankruptcy={onDeclareBankruptcy}
			/>
		{/if}
	{/if}
{/if}

{#if gameState.status === 'finished'}
	<VictoryDialog state={gameState} onNewGame={onNewGame} />
{/if}

{#if setupOpen}
	<SetupDialog
		{playerCount}
		onStart={startGame}
		onClose={() => (setupOpen = false)}
	/>
{/if}

<style>
	:global(.hud-card) {
		container: hud / inline-size;
		display: flex;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		flex-direction: column;
		overflow: hidden;
		border-color: rgb(148 163 184 / 0.2);
		background:
			linear-gradient(155deg, rgb(17 28 52 / 0.96), rgb(7 12 26 / 0.98) 68%),
			var(--card);
		box-shadow:
			0 24px 55px -28px rgb(0 0 0 / 0.95),
			inset 0 1px 0 rgb(255 255 255 / 0.055);
	}

	:global(.hud-header) {
		gap: 0;
		padding: clamp(0.55rem, 1vw, 1rem) clamp(0.65rem, 1.2vw, 1.2rem) 0;
	}

	.header-row {
		display: flex;
		min-width: 0;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
	}

	:global(.hud-title) {
		font-size: clamp(1rem, 1.75vw, 1.55rem);
		font-weight: 700;
		letter-spacing: -0.025em;
	}

	.hud-subtitle {
		margin-top: 0.2rem;
		color: var(--muted-foreground);
		font-size: clamp(0.58rem, 0.75vw, 0.75rem);
		letter-spacing: 0.015em;
	}

	.header-tools {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.4rem;
	}

	:global(.surge-badge) {
		flex: none;
		border-color: rgb(192 132 252 / 0.38);
		background: rgb(59 7 100 / 0.3);
		color: #e9d5ff;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.44rem, 0.56vw, 0.58rem);
		font-weight: 600;
		letter-spacing: 0.03em;
		white-space: nowrap;
	}

	:global(.mute-button) {
		width: 1.7rem;
		height: 1.7rem;
		border: 1px solid rgb(148 163 184 / 0.2);
		border-radius: 0.45rem;
		color: #7dd3fc;
	}

	:global(.mute-button[aria-pressed='true']) {
		border-color: rgb(248 113 113 / 0.35);
		background: rgb(127 29 29 / 0.2);
		color: #fca5a5;
	}

	:global(.round-badge) {
		flex: none;
		border-color: rgb(56 189 248 / 0.25);
		background: rgb(8 47 73 / 0.45);
		color: #bae6fd;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.48rem, 0.62vw, 0.65rem);
		font-weight: 500;
		letter-spacing: 0.045em;
		white-space: nowrap;
	}

	.modifier-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem;
		margin-top: 0.28rem;
	}

	:global(.modifier-chip) {
		border-color: rgb(168 85 247 / 0.3);
		background: rgb(59 7 100 / 0.3);
		color: #e9d5ff;
		font-size: clamp(0.4rem, 0.5vw, 0.5rem);
		font-weight: 600;
		letter-spacing: 0.03em;
		text-transform: uppercase;
	}

	:global(.hud-body) {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		gap: clamp(0.4rem, 0.85vw, 0.8rem);
		overflow: hidden;
		padding: clamp(0.55rem, 1vw, 1rem) clamp(0.65rem, 1.2vw, 1.2rem);
	}

	.active-panel {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: clamp(0.55rem, 1vw, 0.9rem);
		padding: clamp(0.5rem, 0.9vw, 0.8rem);
		border: 1px solid color-mix(in srgb, var(--ship) 38%, var(--border));
		border-radius: 0.85rem;
		background:
			linear-gradient(110deg, color-mix(in srgb, var(--ship) 14%, transparent), transparent 62%),
			rgb(9 17 34 / 0.72);
	}

	.ship-marker {
		display: grid;
		width: clamp(2rem, 4vw, 3.3rem);
		aspect-ratio: 1;
		flex: none;
		place-items: center;
		border: 1px solid color-mix(in srgb, var(--ship) 62%, #0f172a);
		border-radius: 999px;
		background: radial-gradient(circle, color-mix(in srgb, var(--ship) 35%, #0f172a), #070d1b 70%);
		box-shadow: 0 3px 12px rgb(0 0 0 / 0.45);
	}

	.ship-marker :global(svg) {
		color: color-mix(in srgb, var(--ship) 80%, #ffffff);
		filter: drop-shadow(0 1px 3px rgb(0 0 0 / 0.75));
	}

	.active-copy {
		min-width: 0;
	}

	.active-label {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		color: var(--muted-foreground);
		font-size: clamp(0.48rem, 0.62vw, 0.62rem);
		font-weight: 700;
		letter-spacing: 0.09em;
		text-transform: uppercase;
	}

	:global(.pilot-badge) {
		padding: 0 0.3rem;
		border-color: color-mix(in srgb, var(--ship) 42%, transparent);
		color: color-mix(in srgb, var(--ship) 76%, #ffffff);
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.44rem, 0.56vw, 0.58rem);
		line-height: 1.15;
	}

	.active-name {
		margin-top: 0.05rem;
		overflow: hidden;
		color: #f8fafc;
		font-size: clamp(1.25rem, 2.4vw, 2.15rem);
		font-weight: 750;
		line-height: 1;
		letter-spacing: -0.035em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.active-meta {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 0.4rem;
		margin-top: 0.25rem;
		color: #cbd5e1;
		font-size: clamp(0.56rem, 0.72vw, 0.73rem);
	}

	.meta-separator {
		color: rgb(148 163 184 / 0.45);
	}

	.credit-readout {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		color: #fde68a;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.holdings-readout {
		color: #64748b;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.92em;
		white-space: nowrap;
	}

	.readout {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: clamp(0.55rem, 1vw, 0.9rem);
		align-items: stretch;
	}

	.roll-block {
		display: flex;
		align-items: center;
		gap: clamp(0.5rem, 0.8vw, 0.75rem);
	}

	.roll-copy,
	.log-block {
		display: flex;
		min-width: 0;
		flex-direction: column;
		gap: 0.12rem;
	}

	.readout-label {
		color: var(--muted-foreground);
		font-size: clamp(0.42rem, 0.53vw, 0.55rem);
		font-weight: 700;
		letter-spacing: 0.09em;
		text-transform: uppercase;
	}

	.roll-total {
		color: #f8fafc;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(1rem, 1.75vw, 1.5rem);
		font-weight: 700;
		line-height: 1;
	}

	.log-block {
		justify-content: center;
		padding-left: clamp(0.55rem, 1vw, 0.9rem);
		border-left: 1px solid rgb(148 163 184 / 0.14);
	}

	.latest-log {
		display: -webkit-box;
		overflow: hidden;
		color: #cbd5e1;
		font-size: clamp(0.55rem, 0.7vw, 0.72rem);
		line-height: 1.28;
		-webkit-box-orient: vertical;
		line-clamp: 2;
		-webkit-line-clamp: 2;
	}

	.status-line {
		display: flex;
		min-height: 1.4rem;
		align-items: center;
		gap: 0.4rem;
		color: #94a3b8;
		font-size: clamp(0.52rem, 0.66vw, 0.68rem);
		line-height: 1.25;
	}

	.status-alert {
		color: #fdba74;
	}

	.status-dot {
		width: 0.38rem;
		aspect-ratio: 1;
		flex: none;
		border-radius: 999px;
		background: #34d399;
		box-shadow: 0 0 0 3px rgb(52 211 153 / 0.12);
	}

	.hazard-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.hazard-actions :global(button) {
		flex: 1 1 8rem;
	}

	:global(.fuel-button) {
		border-color: rgb(251 146 60 / 0.45);
		color: #fdba74;
	}

	:global(.fuel-button:hover) {
		background: rgb(154 52 18 / 0.22);
		color: #ffedd5;
	}

	:global(.thrusters-button) {
		border-color: rgb(74 222 128 / 0.4);
		color: #86efac;
	}

	:global(.thrusters-button:hover) {
		background: rgb(20 83 45 / 0.22);
		color: #dcfce7;
	}

	.action-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: clamp(0.4rem, 0.75vw, 0.65rem);
	}

	:global(.action-button) {
		height: clamp(2.1rem, 3vw, 2.65rem);
		font-size: clamp(0.66rem, 0.82vw, 0.85rem);
		font-weight: 650;
	}

	.flight-log {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		gap: 0.25rem;
		padding-top: 0.15rem;
	}

	.flight-log-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		color: var(--muted-foreground);
		font-size: clamp(0.42rem, 0.53vw, 0.55rem);
		font-weight: 700;
		letter-spacing: 0.09em;
		text-transform: uppercase;
	}

	.flight-log-count {
		color: #475569;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-weight: 500;
		letter-spacing: 0.02em;
		text-transform: none;
	}

	:global(.flight-log-scroll) {
		min-height: 0;
		flex: 1;
		padding-right: 0.35rem;
		mask-image: linear-gradient(to bottom, transparent, #000 8%, #000 92%, transparent);
	}

	.log-list {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding-bottom: 0.25rem;
	}

	.log-entry {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.45rem;
		color: #64748b;
		font-size: clamp(0.52rem, 0.66vw, 0.67rem);
		line-height: 1.3;
	}

	.log-entry-current {
		color: #cbd5e1;
	}

	.log-turn {
		color: #475569;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.9em;
		white-space: nowrap;
	}

	.log-message {
		min-width: 0;
	}

	.log-entry[data-kind='rent'] .log-message,
	.log-entry[data-kind='purchase'] .log-message,
	.log-entry[data-kind='mortgage'] .log-message {
		color: #fde68a;
	}

	.log-entry[data-kind='upgrade'] .log-message {
		color: #86efac;
	}

	.log-entry[data-kind='bankruptcy'] .log-message,
	.log-entry[data-kind='victory'] .log-message {
		color: #fca5a5;
	}

	.log-entry[data-kind='warp'] .log-message,
	.log-entry[data-kind='black-hole'] .log-message,
	.log-entry[data-kind='card'] .log-message {
		color: #c4b5fd;
	}

	.log-entry[data-kind='takeover'] .log-message {
		color: #fdba74;
	}

	.crew-roster {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: clamp(0.25rem, 0.45vw, 0.4rem);
		margin-top: auto;
	}

	.crew {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 0.38rem;
		padding: 0.32rem 0.45rem;
		border: 1px solid rgb(148 163 184 / 0.12);
		border-radius: 0.45rem;
		background: rgb(15 23 42 / 0.42);
		color: #94a3b8;
		font-size: clamp(0.5rem, 0.62vw, 0.64rem);
	}

	.crew-active {
		border-color: color-mix(in srgb, var(--ship) 40%, transparent);
		background: color-mix(in srgb, var(--ship) 8%, rgb(15 23 42 / 0.55));
		color: #f1f5f9;
	}

	.crew-dot {
		width: 0.42rem;
		aspect-ratio: 1;
		flex: none;
		border-radius: 999px;
		background: var(--ship);
	}

	.crew-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.crew-credits {
		margin-left: auto;
		color: #cbd5e1;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.9em;
		white-space: nowrap;
	}

	:global(.hud-footer) {
		flex-wrap: nowrap;
		align-items: center;
		gap: 0.35rem;
		padding: 0 clamp(0.65rem, 1.2vw, 1.2rem) clamp(0.55rem, 0.9vw, 0.8rem);
		border-top: 1px solid rgb(148 163 184 / 0.1);
	}

	.new-game-label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: #64748b;
		font-size: clamp(0.48rem, 0.6vw, 0.6rem);
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.player-counts {
		display: flex;
		gap: 0.12rem;
		margin-left: auto;
	}

	:global(.setup-button) {
		height: 1.55rem;
		gap: 0.25rem;
		padding: 0 0.45rem;
		border-color: rgb(56 189 248 / 0.24);
		color: #7dd3fc;
		font-size: clamp(0.48rem, 0.6vw, 0.62rem);
		font-weight: 600;
	}

	:global(.setup-button:hover) {
		background: rgb(8 47 73 / 0.35);
		color: #bae6fd;
	}

	:global(.count-button) {
		height: 1.55rem;
		padding: 0 0.42rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.48rem, 0.6vw, 0.62rem);
	}

	@container hud (max-width: 460px) {
		.hud-subtitle,
		.log-block,
		.crew-roster {
			display: none;
		}

		.readout {
			grid-template-columns: minmax(0, 1fr);
		}

		.latest-log {
			line-clamp: 1;
			-webkit-line-clamp: 1;
		}

		:global(.hud-body) {
			gap: 0.35rem;
			padding: 0.45rem 0.55rem;
		}

		.active-panel {
			gap: 0.45rem;
			padding: 0.4rem 0.5rem;
		}

		.ship-marker {
			width: 1.8rem;
		}

		.active-name {
			font-size: clamp(1rem, 5.5cqw, 1.45rem);
		}

		.status-line {
			font-size: 0.48rem;
		}

		:global(.action-button) {
			height: 1.85rem;
			padding-right: 0.5rem;
			padding-left: 0.5rem;
			font-size: 0.6rem;
		}

		:global(.hud-footer) {
			padding: 0 0.55rem 0.4rem;
		}
	}

	@container hud (max-width: 360px) {
		:global(.hud-title) {
			font-size: 0.9rem;
		}

		.header-tools {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.4rem;
	}

	:global(.surge-badge) {
		flex: none;
		border-color: rgb(192 132 252 / 0.38);
		background: rgb(59 7 100 / 0.3);
		color: #e9d5ff;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.44rem, 0.56vw, 0.58rem);
		font-weight: 600;
		letter-spacing: 0.03em;
		white-space: nowrap;
	}

	:global(.mute-button) {
		width: 1.7rem;
		height: 1.7rem;
		border: 1px solid rgb(148 163 184 / 0.2);
		border-radius: 0.45rem;
		color: #7dd3fc;
	}

	:global(.mute-button[aria-pressed='true']) {
		border-color: rgb(248 113 113 / 0.35);
		background: rgb(127 29 29 / 0.2);
		color: #fca5a5;
	}

	:global(.round-badge) {
			font-size: 0.43rem;
		}

		.active-meta {
			font-size: 0.48rem;
		}

		.status-line {
			display: none;
		}

		:global(.die) {
			width: 1.25rem;
		}

		.new-game-label {
			display: none;
		}

		:global(.hud-footer) {
			justify-content: flex-end;
		}
	}
</style>
