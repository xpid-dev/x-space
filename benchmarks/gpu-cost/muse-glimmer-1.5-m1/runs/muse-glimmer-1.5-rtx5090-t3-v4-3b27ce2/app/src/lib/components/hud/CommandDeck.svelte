<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { gameStore } from '$lib/stores/game.svelte';
	import Dice from './Dice.svelte';

	const game = $derived(gameStore.game);
	const current = $derived(game?.players[game.currentPlayerIndex]);
</script>

<Card class="command-deck" aria-label="Command Deck">
	<CardHeader class="command-deck__header">
		<CardTitle class="command-deck__title">COMMAND DECK</CardTitle>
		{#if current}
			<p class="command-deck__active">
				<span class="swatch" style="background: {current.color}"></span>
				{current.name} — {current.credits.toLocaleString()} CR
				{#if current.inBlackHole}<Badge variant="destructive">BLACK HOLE</Badge>{/if}
			</p>
		{/if}
	</CardHeader>
	<CardContent class="command-deck__body">
		<div class="standings">
			{#if game}
				{#each game.players as player (player.id)}
					<span class="standing {player.id === game.currentPlayerIndex ? 'standing--active' : ''}">
						<span class="swatch" style="background: {player.color}"></span>
						{player.name} · {player.credits.toLocaleString()} CR
						{#if player.inBlackHole}· TRAPPED{/if}
					</span>
				{/each}
			{/if}
		</div>
		<Dice faces={gameStore.diceFaces} rolling={gameStore.diceRolling} total={gameStore.lastResult?.total ?? null} />
		{#if gameStore.earthFlyby}
			<p class="flyby" aria-live="polite">+200 CR</p>
		{/if}
		<div class="actions">
			<Button type="button" class="action-primary" disabled={gameStore.busy} onclick={() => gameStore.roll()}>Roll Dice</Button>
			{#if current?.inBlackHole}
				<Button type="button" variant="secondary" class="action-primary" disabled={gameStore.busy} onclick={() => gameStore.payEscape()}>Pay 50 CR Escape</Button>
			{/if}
			<Button type="button" variant="outline" class="action-primary" disabled={gameStore.busy} onclick={() => gameStore.endTurn()}>End Turn</Button>
			<Button type="button" variant="ghost" class="action-primary" onclick={() => gameStore.backToSetup()}>New Game</Button>
		</div>
		<div class="log" aria-label="Mission dispatch log">
			<p class="log-title">DISPATCH LOG</p>
			{#each gameStore.log as entry, logIndex (logIndex)}
				<p class="log-entry">{entry}</p>
			{/each}
		</div>
	</CardContent>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		min-height: 0;
		height: 100%;
		background: rgb(10 16 29 / 0.96);
	}
	:global(.command-deck__header) {
		padding: 0.45rem 0.75rem 0.25rem;
	}
	:global(.command-deck__title) {
		font-family: var(--font-display);
		font-size: clamp(0.65rem, 1.5vw, 0.85rem);
		letter-spacing: 0.18em;
		color: var(--signal-ion);
	}
	.command-deck__active {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-family: var(--font-mono);
		font-size: clamp(0.65rem, 1.5vw, 0.8rem);
		font-variant-numeric: tabular-nums;
	}
	:global(.command-deck__body) {
		display: flex;
		flex-direction: column;
		justify-content: space-evenly;
		gap: 0.45rem;
		min-height: 0;
		flex: 1;
		padding: 0.25rem 0.75rem 0.6rem;
	}
	.standings {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.6rem;
		font-family: var(--font-mono);
		font-size: clamp(0.55rem, 1.3vw, 0.7rem);
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.standing--active {
		color: var(--foreground);
		font-weight: 700;
	}
	.swatch {
		display: inline-block;
		width: 0.6rem;
		height: 0.6rem;
		border-radius: 50%;
		margin-right: 0.25rem;
		vertical-align: -1px;
	}
	.flyby {
		margin: 0;
		text-align: center;
		font-family: var(--font-mono);
		font-weight: 700;
		color: var(--signal-mint);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	:global(.action-primary) {
		min-height: 44px;
		min-width: 44px;
	}
	.log {
		min-height: 0;
		max-height: 30%;
		overflow-y: auto;
		border-top: 1px solid var(--border);
		padding-top: 0.35rem;
	}
	.log-title {
		font-family: var(--font-mono);
		font-size: 0.6rem;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.log-entry {
		margin: 0.15rem 0;
		font-size: clamp(0.6rem, 1.4vw, 0.75rem);
		line-height: 1.3;
		color: var(--muted-foreground);
	}
</style>
