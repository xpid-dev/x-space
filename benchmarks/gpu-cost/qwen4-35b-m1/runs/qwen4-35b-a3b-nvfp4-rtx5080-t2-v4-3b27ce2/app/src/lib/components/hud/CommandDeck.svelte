<script lang="ts">
	import { gameSession } from '$lib/stores/game.svelte';
	import { Button } from '$lib/components/ui/button';
	import { cn } from '$lib/utils';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	let {
		compact = false,
		reducedMotion = false,
	}: {
		/** Mobile docked variant: tighter spacing, horizontal standings. */
		compact?: boolean;
		reducedMotion?: boolean;
	} = $props();

	const game = $derived(gameSession.game);
	const active = $derived(gameSession.active);
	const busy = $derived(gameSession.busy);
	const outcome = $derived(gameSession.lastOutcome);
	const seq = $derived(gameSession.rollSeq);

	const credits = new Intl.NumberFormat('en-US');

	function fmt(value: number): string {
		return `${credits.format(value)} CR`;
	}

	const canRoll = $derived(game !== null && !busy && !gameSession.rolledThisTurn);
	const canEnd = $derived(game !== null && !busy && gameSession.rolledThisTurn);

	function onRoll(): void {
		gameSession.rollTurn();
	}

	function onEndTurn(): void {
		gameSession.endTurn();
	}
</script>

<div
	class={cn('command-deck', compact && 'command-deck--compact')}
	data-command-deck
	data-active-player={active?.id ?? ''}
>
	<!-- Active commander header -->
	<header class="deck-header">
		{#if active}
			<ShipToken ship={active.ship} color={active.color} size={26} active />
			<div class="deck-title">
				<span class="deck-callsign">{active.name}</span>
				<span class="deck-reserve font-mono">{fmt(active.credits)}</span>
			</div>
			{#if active.inBlackHole}
				<span class="lock-badge font-mono">EVENT HORIZON {String(active.blackHoleTurns)}/3</span>
			{/if}
		{/if}
	</header>

	<!-- Fleet standings strip -->
	{#if game}
		<ul class="standings" aria-label="Fleet standings">
			{#each game.players as player (player.id)}
				<li
					class="stand"
					class:stand--active={player.id === active?.id}
					style:--livery={player.color}
				>
					<ShipToken ship={player.ship} color={player.color} size={16} />
					<span class="stand-name">{player.name}</span>
					<span class="stand-credits font-mono">{fmt(player.credits)}</span>
					{#if player.inBlackHole}
						<span class="stand-lock font-mono" title="Trapped at the Black Hole">LOCK</span>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	<!-- Recessed 3D dice tray -->
	<DiceTray
		dice={outcome?.roll.dice ?? null}
		rolling={seq > 0 && !reducedMotion}
		seq={seq}
		tumbleMs={reducedMotion ? 0 : 720}
		class="deck-dice"
	/>

	<!-- Primary action CTA -->
	<div class="deck-actions">
		{#if !gameSession.rolledThisTurn}
			<Button size="lg" disabled={!canRoll} onclick={onRoll} class="cta font-mono" data-action="roll">
				ROLL DICE
			</Button>
		{:else}
			<Button size="lg" variant="secondary" disabled={!canEnd} onclick={onEndTurn} class="cta font-mono" data-action="end-turn">
				END TURN
			</Button>
		{/if}
		<Button size="sm" variant="ghost" onclick={() => gameSession.newGame()} class="utility font-mono" data-action="new-game">
			NEW GAME
		</Button>
	</div>

	<!-- Mission dispatch log -->
	<div class="dispatch" aria-label="Mission dispatch log" data-dispatch-log>
		{#each [...gameSession.log].reverse() as entry (entry.id)}
			<p class={cn('dispatch-line', `dispatch-line--${entry.tone}`)}>{entry.text}</p>
		{/each}
	</div>
</div>

<style>
	.command-deck {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px;
		border-radius: 12px;
		background:
			linear-gradient(180deg, rgb(233 238 251 / 0.04), transparent 18%),
			color-mix(in srgb, var(--card) 92%, black);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgb(233 238 251 / 0.08),
			0 12px 32px rgb(0 0 0 / 0.55);
		min-width: 0;
	}

	.deck-header {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--border);
	}

	.deck-title {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.deck-callsign {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 15px;
		letter-spacing: 0.1em;
		color: var(--signal-ion);
		line-height: 1.1;
	}

	.deck-reserve {
		font-size: 12px;
		color: var(--muted-foreground);
		letter-spacing: 0.08em;
		font-variant-numeric: tabular-nums;
	}

	.lock-badge {
		margin-left: auto;
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--signal-crimson);
		border: 1px solid color-mix(in srgb, var(--signal-crimson) 55%, transparent);
		border-radius: 4px;
		padding: 2px 6px;
		white-space: nowrap;
	}

	.standings {
		display: flex;
		flex-direction: column;
		gap: 4px;
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.stand {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 8px;
		border-radius: 6px;
		border: 1px solid transparent;
		background: color-mix(in srgb, var(--muted) 70%, transparent);
	}

	.stand--active {
		border-color: color-mix(in srgb, var(--livery) 55%, transparent);
		background: color-mix(in srgb, var(--livery) 10%, var(--muted));
	}

	.stand-name {
		font-family: var(--font-display);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.08em;
		color: var(--foreground);
	}

	.stand-credits {
		margin-left: auto;
		font-size: 11px;
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.04em;
	}

	.stand-lock {
		font-size: 8px;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--signal-crimson);
		border: 1px solid color-mix(in srgb, var(--signal-crimson) 50%, transparent);
		border-radius: 3px;
		padding: 0 3px;
	}

	.deck-dice {
		align-self: center;
	}

	.deck-actions {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	/* Sizing for child Button roots: scoped selectors can't reach them. */
	:global(.cta) {
		flex: 1;
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.14em;
		font-size: 13px;
	}

	:global(.utility) {
		min-height: 44px;
		min-width: 44px;
		font-size: 10px;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.dispatch {
		display: flex;
		flex-direction: column;
		gap: 3px;
		flex: 1 1 auto;
		min-height: 54px;
		max-height: 120px;
		overflow-y: auto;
		padding: 8px;
		border-radius: 8px;
		background: rgb(5 8 16 / 0.65);
		border: 1px solid var(--border);
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}

	.dispatch-line {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.45;
		letter-spacing: 0.02em;
		color: var(--muted-foreground);
	}

	.dispatch-line--grant {
		color: var(--signal-mint);
	}

	.dispatch-line--hazard {
		color: var(--signal-crimson);
	}

	.dispatch-line--warp {
		color: var(--signal-violet);
	}

	.command-deck--compact {
		gap: 8px;
		padding: 10px;
	}

	.command-deck--compact .standings {
		flex-direction: row;
		flex-wrap: wrap;
		gap: 4px;
	}

	.command-deck--compact .stand {
		padding: 3px 6px;
		gap: 5px;
		flex: 0 1 auto;
		min-width: 0;
	}

	.command-deck--compact .stand-name {
		font-size: 10px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}

	.command-deck--compact .stand-credits {
		font-size: 10px;
	}

	.command-deck--compact .dispatch {
		max-height: 72px;
	}

	/* Center-docked decks stretch: the log absorbs the leftover void height. */
	.command-deck:not(.command-deck--compact) .dispatch {
		max-height: none;
	}
</style>