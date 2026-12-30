<script lang="ts">
	/**
	 * Center Command Deck — shadcn instrument panel (active commander, fleet standings,
	 * recessed 3D dice tray, Ion Cyan CTA, dispatch log) in the board's reserved center
	 * void; container queries keep it legible from a 234px phone void to a desktop star-chart.
	 */
	import { FUEL_COST } from '$lib/engine/types';
	import { ESCAPE_THRUSTERS_ID } from '$lib/engine/cards';
	import { game } from '$lib/stores/game.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import Dice3D from '$lib/components/board/Dice3D.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DispatchLog from '$lib/components/hud/DispatchLog.svelte';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import MuteToggle from '$lib/components/hud/MuteToggle.svelte';
	import AiSpeedToggle from '$lib/components/hud/AiSpeedToggle.svelte';
	import { cn } from '$lib/utils';

	function formatCredits(value: number): string {
		return value.toLocaleString('en-US');
	}

	function sectorLabel(position: number): string {
		return `S${String(position).padStart(2, '0')}`;
	}

	const active = $derived.by(() => {
		const state = game.state;
		if (!state) {
			return null;
		}
		return state.players[state.currentPlayerIndex] ?? null;
	});

	const players = $derived(game.state?.players ?? []);

	/** M6: true while an AI Pilot holds the bridge — human input is locked. */
	const aiActive = $derived(game.ai.aiActive);
	const activeIsAi = $derived.by(() => {
		const state = game.state;
		if (!state) {
			return false;
		}
		return game.aiSeatConfigs[state.currentPlayerIndex]?.controller === 'ai';
	});

	const statusLine = $derived.by(() => {
		const state = game.state;
		if (!state || !active) {
			return '';
		}
		if (state.winnerId !== null) {
			const winner = state.players[state.winnerId];
			return `Mission complete — ${winner?.name ?? 'the surviving commander'} controls the sector net.`;
		}
		if (aiActive) {
			return `AI PILOT ${active.name} — autonomous command in progress. Bridge controls are locked.`;
		}
		if (active.inBlackHole) {
			return `Event Horizon lock — roll doubles or burn ${FUEL_COST} CR thruster fuel.`;
		}
		if (state.phase === 'decision') {
			return 'Decision required — issue your command on the dialog.';
		}
		if (state.phase === 'awaiting-end') {
			return `${active.name} — systems nominal. End turn when clear.`;
		}
		return `${active.name}, the bridge is yours — roll when clear.`;
	});

	const thrustersHeld = $derived(
		active !== null && active.hand.includes(ESCAPE_THRUSTERS_ID),
	);

	/** M7: trade composer available — human bridge, before rolling, nothing pending. */
	const canTrade = $derived.by(() => {
		const state = game.state;
		return (
			state !== null &&
			state.winnerId === null &&
			state.phase === 'awaiting-roll' &&
			state.trade === null &&
			game.choreo.settled &&
			!aiActive &&
			!activeIsAi &&
			!game.m7.tradeComposerOpen
		);
	});

	const ctaLabel = $derived.by(() => {
		const state = game.state;
		if (!state) {
			return 'ROLL DICE';
		}
		if (state.winnerId !== null) {
			return game.victoryAcked ? 'VIEW DEBRIEF' : 'MISSION COMPLETE';
		}
		if (aiActive) {
			return 'AI PILOT IN COMMAND';
		}
		if (state.phase === 'decision') {
			return 'DECISION REQUIRED';
		}
		return state.phase === 'awaiting-roll' ? 'ROLL DICE' : 'END TURN';
	});

	const ctaEnabled = $derived.by(() => {
		const state = game.state;
		if (!state || !active || !game.choreo.settled || aiActive) {
			return false;
		}
		if (state.winnerId !== null) {
			return game.victoryAcked;
		}
		return state.phase !== 'decision';
	});

	function onPrimaryAction(): void {
		const state = game.state;
		if (!state) {
			return;
		}
		if (state.winnerId !== null) {
			if (game.victoryAcked) {
				game.reopenVictory();
			}
			return;
		}
		if (state.phase === 'awaiting-roll') {
			game.roll();
		} else if (state.phase === 'awaiting-end') {
			game.endTurn();
		}
	}
</script>

<Card
	class="flex max-h-full w-full max-w-[680px] flex-col gap-[clamp(6px,1.6cqw,12px)] overflow-hidden border-border-strong bg-[radial-gradient(120%_80%_at_50%_0%,rgba(75,225,255,0.05),transparent_55%),linear-gradient(180deg,var(--surface-elevated),var(--card)_70%)] p-[clamp(10px,2.4cqw,20px)] shadow-[inset_0_1px_0_rgba(233,238,251,0.09),0_14px_34px_rgba(0,0,0,0.6)]"
	data-testid="command-deck"
>
	<header class="deck-head">
		<span class="deck-title">COMMAND DECK</span>
		<span class="deck-head-right">
			{#if game.state}
				<span class="round font-mono" data-testid="deck-round">ROUND {String(game.state.round).padStart(2, '0')}</span>
			{/if}
			<AiSpeedToggle />
			<MuteToggle />
			<GraphicsToggle />
		</span>
	</header>

	{#if active}
		<div class="commander" style:--livery={active.livery}>
			<span class="commander-hull"><ShipToken hull={active.hull} livery={active.livery} class="glow" /></span>
			<div class="commander-id">
				<span class="commander-name" data-testid="active-commander">{active.name}</span>
				<span class="commander-cr font-mono" data-testid="active-credits">
					{formatCredits(active.credits)} CR
				</span>
			</div>
			{#if active.inBlackHole}
				<Badge variant="destructive" class="ml-auto flex-none tracking-[0.1em] motion-safe:animate-pulse"
					>EVENT HORIZON</Badge
				>
			{:else if activeIsAi}
				<Badge
					variant="secondary"
					class="ml-auto flex-none tracking-[0.1em] border-[color:color-mix(in_srgb,var(--signal-ion)_55%,var(--border))] text-[color:var(--signal-ion)]"
					data-testid="ai-pilot-badge">AI PILOT</Badge
				>
			{:else if thrustersHeld}
				<Badge
					variant="secondary"
					class="ml-auto flex-none tracking-[0.1em] border-[color:color-mix(in_srgb,var(--signal-mint)_55%,var(--border))] text-[color:var(--signal-mint)]"
					data-testid="hand-thrusters"
					>ESCAPE THRUSTERS</Badge
				>
			{/if}
		</div>

		<ul
			class="fleet"
			aria-label="Fleet standings"
			style:grid-template-columns={`repeat(${players.length}, minmax(0, 1fr))`}
		>
			{#each players as player (player.id)}
				<li
					class={cn(
						'chip',
						player.id === active.id && !player.bankrupt && 'chip-active',
						player.inBlackHole && 'chip-trapped',
						player.bankrupt && 'chip-bankrupt',
					)}
					style:--livery={player.livery}
					data-testid={`fleet-chip-${player.id}`}
					data-bankrupt={player.bankrupt ? 'true' : undefined}
					data-controller={game.aiSeatConfigs[player.id]?.controller ?? 'human'}
				>
					<span class="chip-hull"><ShipToken hull={player.hull} livery={player.livery} /></span>
					<span class="chip-read font-mono">
						<span class="chip-name">{player.name}</span>
						<span class="chip-cr">{player.bankrupt ? "OUT" : `${formatCredits(player.credits)} CR`}</span>
						<span class="chip-pos">{sectorLabel(player.position)}</span>
					</span>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="dice-row">
		<Dice3D
			value1={game.choreo.dice1}
			value2={game.choreo.dice2}
			rolling={game.choreo.diceRolling}
			tumbleMs={game.choreo.diceTumbleMs}
			size={46}
		/>
		<div
			class={cn(
				'total',
				game.choreo.rollVisible && 'total-live',
				!game.choreo.rollVisible && !game.choreo.diceRolling && 'total-idle',
			)}
			data-testid="dice-total"
		>
			<!-- QA-6: an armed "STANDBY" readout replaces the blank/dim 0 before the
			     first roll — the idle dice read as intentional, not a render bug. -->
			<span class="total-num font-mono">{game.choreo.rollVisible || game.choreo.diceRolling ? game.choreo.rollTotal : '–'}</span>
			<span class="total-label">{game.choreo.rollVisible || game.choreo.diceRolling ? 'TOTAL' : 'STANDBY'}</span>
		</div>
	</div>

	<p class={cn('status', active?.inBlackHole && 'status-alert')} data-testid="deck-status">
		{statusLine}
	</p>

	<Button
		class="min-h-12 w-full font-display font-bold tracking-[0.16em] text-[clamp(13px,2.6cqw,17px)] shadow-[0_0_10px_rgba(75,225,255,0.28)]"
		data-testid="cta"
		disabled={!ctaEnabled}
		onclick={onPrimaryAction}
	>
		{ctaLabel}
	</Button>

	<DispatchLog />

	<footer class="deck-foot">
		<Button
			variant="outline"
			size="sm"
			class="min-h-11 border-border-strong px-4 tracking-[0.14em] text-[color:var(--foreground)] hover:bg-accent hover:text-foreground"
			data-testid="trade-button"
			disabled={!canTrade}
			onclick={() => game.m7.openTradeComposer()}
		>
			TRADE
		</Button>
		<Button
			variant="outline"
			size="sm"
			class="min-h-11 border-border-strong px-4 tracking-[0.14em] text-[color:var(--foreground)] hover:bg-accent hover:text-foreground"
			data-testid="help-button"
			onclick={() => game.toggleHelp()}
		>
			FLIGHT MANUAL
		</Button>
		<Button
			variant="outline"
			size="sm"
			class="min-h-11 border-border-strong px-4 tracking-[0.14em] text-[color:var(--foreground)] hover:bg-accent hover:text-foreground"
			data-testid="new-game"
			onclick={() => game.newGame()}
		>
			NEW GAME
		</Button>
	</footer>
</Card>

<style>
	@import './command-deck.css';

	/* The footer buttons are child-component roots; parent scope can't reach
	   them, and Biome rejects :global in plain .css files — so this one rule
	   stays inline. Everything else lives in command-deck.css. */
	/* Wrapping footer buttons share the row evenly on wide decks; on the phone void
	   (M7 added a third button — TRADE) they fall back to content-width rows and
	   wrap instead of clipping their labels. */
	.deck-foot :global(button) {
		flex: 1 1 auto;
		min-width: max-content;
	}
</style>