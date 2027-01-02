<script lang="ts">
	import { gameStore } from '$lib/stores/game.svelte';
	import { Button } from '../ui/button';
	import { Badge } from '../ui/badge';
	import { FUEL_COST_CR } from '$lib/engine/game';
	import { TURN_LIMIT_ROUNDS } from '$lib/engine/modifiers';
	import { formatCR } from '$lib/format';
	import HullMark from '../board/HullMark.svelte';
	import DeckUtilities from './DeckUtilities.svelte';
	import DiceTray from './DiceTray.svelte';
	import DispatchLog from './DispatchLog.svelte';
	import FleetStandings from './FleetStandings.svelte';
	import TradeDialog from './TradeDialog.svelte';

	let { mode = 'ring' }: { mode?: 'ring' | 'stack' } = $props();

	/** M7: trade dialog visibility — the commander-row CTA is the only opener. */
	let tradeOpen = $state(false);

	const game = $derived(gameStore.game);
	const active = $derived.by(() => {
		const g = game;
		return g ? g.players[g.currentPlayerIndex] : undefined;
	});
	const busy = $derived(gameStore.busy);
	const awaitingChoice = $derived(game?.phase === 'awaitingBlackHoleChoice');
	// M3: kept Escape Thrusters cards give a free Black Hole escape option.
	const thrusters = $derived(active?.escapeThrusters ?? 0);
	const turnLimit = $derived(game?.modifiers.turnLimit ?? false);
	// M2: action dialogs own the turn while a landing/liquidation decision
	// is open — the deck CTAs stay locked until the prompt resolves.
	const dialogOpen = $derived(gameStore.pending.kind !== 'none');
	// Only flip ROLL → END TURN once the choreography has settled.
	const rolled = $derived(Boolean(game?.lastRoll) && !busy && game?.phase === 'rolling');
</script>

<section class="deck" class:deck-stack={mode === 'stack'} aria-label="Command Deck">
	<header class="deck-header">
		<span class="deck-title">COMMAND DECK</span>
		<span class="deck-round">
			ROUND {game?.round ?? 1}{turnLimit ? `/${TURN_LIMIT_ROUNDS}` : ''}
		</span>
	</header>

	{#if active}
		<div class="commander" data-active-player={active.id}>
			<HullMark hull={active.hull} livery={active.livery} size={mode === 'stack' ? 22 : 26} />
			<div class="commander-info">
				<span class="commander-name" style="--livery: {active.livery}">{active.name}</span>
				<span class="commander-credits" data-credits={active.credits}>{formatCR(active.credits)}</span>
			</div>
			{#if active.controller === 'ai'}
				<!-- M6: the commander is an AI pilot — spectator readout. -->
				<Badge class="pilot-badge" data-ai-pilot="1">AI PILOT</Badge>
			{/if}
			{#if active.inBlackHole}
				<Badge variant="destructive" class="trap-badge">
					EVENT HORIZON · TURN {Math.min(active.blackHoleTurns + 1, 3)}/3
				</Badge>
			{:else if thrusters > 0}
				<Badge class="thruster-badge" data-thrusters={thrusters}>
					ESCAPE THRUSTERS ×{thrusters}
				</Badge>
			{/if}
			{#if gameStore.canTrade}
				<!-- M7: the trade CTA rides the commander row — the action row
				     budget on phones is already saturated (QA-1 single-line rule). -->
				<Button
					class="trade-cta"
					variant="secondary"
					data-action="open-trade"
					aria-label="Open the trade dialog"
					onclick={() => {
						tradeOpen = true;
					}}
				>
					<span class="trade-icon" aria-hidden="true">
						<svg viewBox="0 0 16 16" width="14" height="14">
							<path d="M2.5 5.5 H11 M8.5 2.5 L11.5 5.5 L8.5 8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
							<path d="M13.5 10.5 H5 M7.5 7.5 L4.5 10.5 L7.5 13.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
						</svg>
					</span>
					<span class="trade-label">TRADE</span>
				</Button>
			{/if}
		</div>
	{/if}

	{#if game}
		<FleetStandings game={game} activeId={active?.id ?? -1} compact={mode === 'stack'} />
	{/if}

	<DiceTray
		roll={gameStore.diceRoll}
		tumbling={gameStore.diceTumbling}
		settled={gameStore.diceSettled}
		cubeSize={mode === 'stack' ? 36 : 52}
		stacked={mode === 'stack'}
	/>

	<div class="cta-row">
		{#if active?.controller === 'ai'}
			<!-- M6: while an AI pilot holds command the controller drives the
			     same store actions; this disabled CTA is the spectator status
			     readout (human input is store-guarded regardless). -->
			<Button class="cta cta-ai" disabled data-action="ai-turn">
				AI PILOT · DECIDING
			</Button>
		{:else if awaitingChoice}
			{#if thrusters > 0}
				<Button
					class="cta cta-thruster"
					data-action="fire-thrusters"
					disabled={busy}
					onclick={() => {
						void gameStore.useThruster();
					}}
				>
					FIRE THRUSTERS ×{thrusters}
				</Button>
			{/if}
			<Button
				class="cta cta-primary"
				disabled={busy}
				onclick={() => {
					void gameStore.payFuel();
				}}
			>
				BURN {FUEL_COST_CR} CR FUEL
			</Button>
			<Button class="cta cta-secondary" variant="secondary" disabled={busy} onclick={() => gameStore.holdOrbit()}>
				HOLD ORBIT
			</Button>
		{:else}
			{#if rolled}
				<Button class="cta cta-primary" disabled={busy} onclick={() => gameStore.endTurn()}>
					END TURN
				</Button>
			{:else}
				<Button class="cta cta-primary" disabled={busy || dialogOpen} onclick={() => void gameStore.roll()}>
					ROLL DICE
				</Button>
			{/if}
		{/if}
		<DeckUtilities />
	</div>

	<DispatchLog lines={gameStore.visibleLog} compact={mode === 'stack'} />
	<TradeDialog bind:open={tradeOpen} />
</section>

<style>
	.deck {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px;
		border-radius: 12px;
		background:
			radial-gradient(140% 100% at 50% 0%, rgba(75, 225, 255, 0.05), transparent 55%),
			var(--card);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.07),
			0 10px 30px rgba(0, 0, 0, 0.55);
		position: relative;
	}

	/* HUD corner-bracket reticles */
	.deck::before,
	.deck::after {
		content: '';
		position: absolute;
		width: 14px;
		height: 14px;
		border-color: var(--signal-ion);
		border-style: solid;
		opacity: 0.7;
		pointer-events: none;
	}

	.deck::before {
		top: -1px;
		left: -1px;
		border-width: 2px 0 0 2px;
		border-top-left-radius: 12px;
	}

	.deck::after {
		bottom: -1px;
		right: -1px;
		border-width: 0 2px 2px 0;
		border-bottom-right-radius: 12px;
	}

	.deck-header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}

	.deck-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
	}

	.deck-round {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}

	.commander {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border-radius: 8px;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
	}

	.commander-info {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.commander-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 14px;
		letter-spacing: 0.1em;
		color: var(--livery);
	}

	.commander-credits {
		font-family: var(--font-mono);
		font-size: 12px;
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.08em;
	}

	/* Classes passed to child components (Button/Badge) land on their root
	   element at runtime; :global() keeps the scoped-style analyzer happy. */
	/* M6: the AI PILOT badge is a SOLID amber pill with dark ink — the Badge
	   default variant paints a cyan fill, so the background is overridden too
	   (amber-on-cyan text would be ~1.1:1). Dark ink on amber ≈ 10.5:1. */
	:global(.pilot-badge) {
		margin-left: auto;
		letter-spacing: 0.1em;
		font-size: 9px;
		text-align: center;
		background: var(--signal-amber);
		border-color: var(--signal-amber);
		color: var(--primary-foreground);
	}

	:global(.trap-badge) {
		margin-left: auto;
		letter-spacing: 0.08em;
		font-size: 10px;
		text-align: center;
	}

	:global(.thruster-badge) {
		margin-left: auto;
		letter-spacing: 0.08em;
		font-size: 9px;
		text-align: center;
		border-color: var(--signal-mint);
		color: var(--signal-mint);
	}

	.cta-row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		align-items: stretch;
	}

	:global(.cta) {
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.14em;
		font-size: 13px;
	}

	:global(.cta-primary) {
		flex: 1 1 160px;
		min-width: 0;
		background: var(--signal-ion);
		color: var(--primary-foreground);
		box-shadow:
			0 0 14px rgba(75, 225, 255, 0.35),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}

	:global(.cta-primary:hover) {
		background: var(--primary-hover);
	}

	:global(.cta-secondary) {
		flex: 1 1 120px;
	}

	/* M6: the AI-turn spectator readout — muted chassis, no action glow. */
	:global(.cta-ai) {
		flex: 1 1 160px;
		min-width: 0;
		background: var(--surface-elevated);
		color: var(--muted-foreground);
		border-color: var(--border-strong);
		/* QA-1: keep a visible bezel — the flat disabled button lost its
		   3D edge next to sibling controls. */
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.07);
		cursor: default;
	}

	/* QA-1: Button's default disabled opacity-50 crushed the readout ink to
	   ~2.7:1 — hold it at full strength on the muted chassis instead. */
	:global(.cta-ai:disabled) {
		opacity: 1;
		color: var(--muted-foreground);
	}

	/* M7: the trade CTA — pins right on the commander row; the status badges
	   yield their auto-margin so TRADE stays the rightmost control. */
	:global(.trade-cta) {
		margin-left: auto;
		flex: 0 0 auto;
		min-height: 30px;
		padding-inline: 10px;
		gap: 6px;
		font-size: 11px;
		letter-spacing: 0.12em;
		border-color: var(--signal-mint);
		color: var(--signal-mint);
	}

	.commander:has(:global(.trade-cta)) :global(.pilot-badge),
	.commander:has(:global(.trade-cta)) :global(.thruster-badge),
	.commander:has(:global(.trade-cta)) :global(.trap-badge) {
		margin-left: 0;
	}

	:global(.cta-thruster) {
		flex: 1 1 160px;
		background: var(--signal-mint);
		color: var(--primary-foreground);
		box-shadow:
			0 0 14px rgba(79, 227, 165, 0.35),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}

	/* QA-8 (tablet): the commander-row pill is a first-class touch control on
	   tablet viewports — match the 44px minimum of the adjacent deck controls
	   (phone gets the icon-only toggle below; desktop is pointer input). */
	@media (min-width: 560px) and (max-width: 1023px) {
		:global(.trade-cta) {
			min-height: 44px;
		}
	}

	/* Phones: the five icon toggles plus the primary CTA must share one
	   action row — a wrapped row would add ~50px the fixed-height dock can't
	   spare and squeeze the dispatch log. Tighter gaps + basis keep it on
	   one line (the utility bar itself can't shrink, so the CTA basis gives). */
	@media (max-width: 559px) {
		.cta-row {
			gap: 6px;
		}

		:global(.cta-primary),
		:global(.cta-thruster),
		:global(.cta-ai) {
			flex-basis: 116px;
		}

		/* Trim the primary CTA chrome so ROLL DICE / END TURN stay legible in
		   the narrower one-line slot beside the five icon toggles. */
		:global(.cta-primary),
		:global(.cta-thruster) {
			padding-inline: 8px;
			letter-spacing: 0.08em;
		}

		/* Phones: the trade CTA drops to an icon-only 44px toggle — the
		   commander row has the spare width, the action row does not.
		   min-height matches the probe's ≥44px touch-target rule. */
		:global(.trade-cta) {
			width: 44px;
			min-height: 44px;
			padding-inline: 0;
			justify-content: center;
		}

		.trade-label {
			display: none;
		}
	}

	.deck-stack {
		gap: 3px;
		padding: 6px;
	}

	.deck-stack .commander {
		padding: 4px 8px;
	}

	/* Keep the commander block tight so the docked deck never clips the
	   dispatch log on phones (QA-1 budget). */
	.deck-stack .commander-name {
		line-height: 1.25;
	}

	.deck-stack .commander-credits {
		line-height: 1.25;
	}
</style>
