<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import type { DiceRoll, GameState } from "$lib/engine/types";
	import DiceCube from "./DiceCube.svelte";

	let {
		game,
		displayDice,
		tumbling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		displayDice: DiceRoll;
		tumbling: boolean;
		animating: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const canRoll = $derived(game.phase === "awaiting-roll" && !animating);
	const canEnd = $derived(game.phase === "awaiting-end" && !animating);
	const canPay = $derived(Boolean(active?.inBlackHole) && game.phase === "awaiting-roll" && !animating);
</script>

<Card class="command-deck" data-testid="command-deck">
	<CardHeader class="command-deck__header">
		<CardTitle class="command-deck__title">COMMAND DECK</CardTitle>
		{#if active}
			<Badge variant="secondary" class="font-mono" style="color: {active.color}">
				{active.name} · SECTOR {String(active.position).padStart(2, "0")}
			</Badge>
		{/if}
	</CardHeader>
	<CardContent class="command-deck__body">
		<ul class="fleet-standings">
			{#each game.players as player (player.id)}
				<li
					class="standing {player.id === active?.id ? 'standing--active' : ''}"
					style="--livery: {player.color}"
				>
					<span class="standing__name">{player.name}</span>
					<span class="standing__credits">{player.credits.toLocaleString()} CR</span>
					{#if player.inBlackHole}
						<Badge variant="destructive" class="standing__badge">BLACK HOLE</Badge>
					{/if}
				</li>
			{/each}
		</ul>

		<div class="dice-tray" data-testid="dice-tray">
			<DiceCube value={displayDice.d1} {tumbling} testId="dice-1" />
			<DiceCube value={displayDice.d2} {tumbling} testId="dice-2" />
			<span class="dice-total" data-testid="dice-total">
				{game.lastRoll ? game.lastRoll.d1 + game.lastRoll.d2 : "—"}
			</span>
		</div>

		<div class="command-actions">
			<Button
				data-testid="roll-dice"
				class="command-action"
				disabled={!canRoll}
				onclick={onRoll}
			>
				ROLL DICE
			</Button>
			<Button data-testid="end-turn" class="command-action" variant="outline" disabled={!canEnd} onclick={onEndTurn}>
				END TURN
			</Button>
		</div>
		{#if canPay}
			<Button data-testid="pay-escape" class="command-action" variant="secondary" onclick={onPayEscape}>
				PAY 50 CR — ESCAPE
			</Button>
		{/if}
		<Button data-testid="new-game" class="command-action command-action--ghost" variant="ghost" onclick={onNewGame}>
			NEW GAME
		</Button>

		<div class="dispatch-log" data-testid="dispatch-log">
			<p class="dispatch-log__heading">DISPATCH</p>
			{#if log.length === 0}
				<p class="dispatch-log__empty">Awaiting first roll…</p>
			{:else}
				{#each log as entry, i (i)}
					<p>{entry}</p>
				{/each}
			{/if}
		</div>
	</CardContent>
</Card>
