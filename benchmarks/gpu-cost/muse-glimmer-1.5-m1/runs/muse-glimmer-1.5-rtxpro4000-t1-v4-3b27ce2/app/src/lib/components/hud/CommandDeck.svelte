<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import type { GameState } from '$lib/engine/types';
	import CubeDie from './CubeDie.svelte';

	let {
		state,
		dice,
		tumbling,
		busy,
		log,
		onRoll,
		onPayFuelRoll,
		onEndTurn,
		onNewGame,
	}: {
		state: GameState;
		dice: [number, number] | null;
		tumbling: boolean;
		busy: boolean;
		log: string[];
		onRoll: () => void;
		onPayFuelRoll: () => void;
		onEndTurn: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(state.players[state.currentPlayerIndex]);
</script>

<Card class="deck" aria-label="Command Deck">
	<header class="deck-head">
		<div>
			<p class="micro">COMMAND DECK · TURN {state.turnCount + 1}</p>
			<h2 class="commander">
				{#if active}<span class="swatch" style="background: {active.color}"></span>{active.name}{/if}
			</h2>
			{#if active}
				<p class="sub">
					{active.hull.toUpperCase()} HULL · SECTOR {String(active.position).padStart(2, '0')}
					{#if active.inBlackHole}· EVENT HORIZON LOCK{/if}
				</p>
			{/if}
		</div>
		{#if active}
			<p class="credits">{active.credits.toLocaleString()} <span>CR</span></p>
		{/if}
	</header>

	<ul class="standings">
		{#each state.players as p (p.id)}
			<li class="standing" class:active-row={p.id === active?.id}>
				<span class="swatch" style="background: {p.color}"></span>
				<span class="standing-name">{p.name}</span>
				<span class="standing-pos">S{String(p.position).padStart(2, '0')}</span>
				{#if p.inBlackHole}<Badge variant="destructive">BLACK HOLE</Badge>{/if}
				<span class="standing-credits">{p.credits.toLocaleString()} CR</span>
			</li>
		{/each}
	</ul>

	<div class="tray" aria-label="Dice tray">
		{#if dice}
			<CubeDie value={dice[0]} {tumbling} />
			<CubeDie value={dice[1]} {tumbling} accent="var(--signal-amber)" />
			<span class="total" aria-live="polite">{tumbling ? '···' : `TOTAL ${dice[0] + dice[1]}`}</span>
		{:else}
			<p class="tray-idle">AWAITING ROLL</p>
		{/if}
	</div>

	<div class="actions">
		{#if active?.inBlackHole}
			<Button size="lg" class="cta" disabled={busy} onclick={onRoll}>
				ROLL FOR DOUBLES
			</Button>
			<Button size="lg" variant="outline" disabled={busy || active.credits < 50} onclick={onPayFuelRoll}>
				PAY 50 CR FUEL &amp; ROLL
			</Button>
		{:else}
			<Button size="lg" class="cta" disabled={busy} onclick={onRoll}>ROLL DICE</Button>
		{/if}
		<Button size="lg" variant="secondary" disabled={busy} onclick={onEndTurn}>END TURN</Button>
		<Button size="lg" variant="outline" disabled={busy} onclick={onNewGame}>NEW GAME</Button>
	</div>

	<div class="log-wrap">
		<p class="micro">MISSION DISPATCH</p>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<ul class="log" aria-live="polite" tabindex={0} aria-label="Mission dispatch log">
			{#each log as entry (entry)}
				<li>{entry}</li>
			{/each}
		</ul>
	</div>
</Card>

<style>
	:global(.deck) { display: flex; flex-direction: column; gap: 0.6rem; overflow: auto; padding: 0.9rem 1rem; min-height: 0; }
	.deck-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
	.micro { font-family: var(--font-mono); font-size: 0.62rem; letter-spacing: 0.14em; color: var(--micro-foreground); }
	.commander { font-family: var(--font-display); font-size: 1.35rem; font-weight: 700; display: flex; align-items: center; gap: 0.5rem; }
	.sub { font-family: var(--font-mono); font-size: 0.68rem; letter-spacing: 0.08em; color: var(--muted-foreground); }
	.credits { font-family: var(--font-mono); font-size: 1.3rem; font-variant-numeric: tabular-nums; }
	.credits span { font-size: 0.7rem; color: var(--signal-mint); }
	.swatch { width: 0.8rem; height: 0.8rem; border-radius: 2px; flex: none; box-shadow: 0 0 8px currentColor; }
	.standings { display: grid; gap: 0.3rem; }
	.standing { display: flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.5rem; border: 1px solid var(--border); border-radius: 0.4rem; font-family: var(--font-mono); font-size: 0.72rem; }
	.standing.active-row { border-color: var(--signal-ion); background: rgba(75, 225, 255, 0.06); }
	.standing-name { flex: 1; }
	.standing-credits { color: var(--signal-mint); font-variant-numeric: tabular-nums; }
	.tray { display: flex; align-items: center; gap: 1rem; min-height: 3.4rem; padding: 0.5rem; border: 1px dashed var(--border-strong); border-radius: 0.5rem; background: rgba(0, 0, 0, 0.35); }
	.tray-idle, .total { font-family: var(--font-mono); letter-spacing: 0.12em; font-size: 0.8rem; color: var(--muted-foreground); }
	.total { color: var(--foreground); font-size: 1rem; }
	.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
	:global(.cta) { background: var(--signal-ion); color: #03121a; font-family: var(--font-display); letter-spacing: 0.06em; min-height: 44px; }
	.log-wrap { min-height: 0; }
	.log { display: grid; gap: 0.25rem; max-height: 9rem; overflow: auto; font-family: var(--font-mono); font-size: 0.68rem; color: var(--muted-foreground); }
	@media (max-width: 767px) {
		:global(.deck) { padding: 0.7rem; gap: 0.5rem; }
		.commander { font-size: 1.1rem; }
		.actions :global(button) { flex: 1 1 44%; min-height: 44px; }
	}
</style>
