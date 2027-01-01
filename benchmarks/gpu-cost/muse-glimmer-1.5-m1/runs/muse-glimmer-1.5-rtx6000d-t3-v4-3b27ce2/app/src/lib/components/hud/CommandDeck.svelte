<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import * as Card from "$lib/components/ui/card";
	import type { GameState } from "$lib/engine/types";
	import DiceTray from "./DiceTray.svelte";

	let {
		game,
		displayDice,
		tumbling,
		animating,
		log,
		onRoll,
		onEndTurn,
		onPay,
		onNewGame,
	}: {
		game: GameState;
		displayDice: readonly [number, number] | null;
		tumbling: boolean;
		animating: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPay: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex] as (typeof game.players)[number]);
</script>

<Card.Root class="command-deck h-full min-h-0 flex flex-col overflow-hidden">
	<Card.Header class="py-2 px-3 shrink-0">
		<Card.Title class="text-sm tracking-widest uppercase">Command Deck</Card.Title>
		<Card.Description class="font-mono text-xs tabular-nums">
			<span style="color: {active.color}">{active.name}</span>
			· {active.credits.toLocaleString()} CR · Sector {String(active.position).padStart(2, "0")}{active.inBlackHole ? " · EVENT HORIZON" : ""}
		</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-2 min-h-0 flex-1 px-3 pb-3 overflow-y-auto">
		<div class="standings" aria-label="Fleet standings">
			{#each game.players as player (player.id)}
				<div class="standing" class:active={player.id === active.id} style="--livery: {player.color}">
					<span class="hull-dot" aria-hidden="true"></span>
					<span class="standing-name">{player.name}</span>
					<span class="standing-cr">{player.credits.toLocaleString()} CR</span>
					{#if player.inBlackHole}<span class="trap-badge">TRAPPED</span>{/if}
				</div>
			{/each}
		</div>
		<DiceTray dice={displayDice} {tumbling} />
		<div class="actions">
			<Button class="action-btn" disabled={animating || game.rolledThisTurn} onclick={onRoll} data-testid="roll-dice">
				{active.inBlackHole ? "ROLL FOR ESCAPE" : "ROLL DICE"}
			</Button>
			<Button variant="outline" class="action-btn" disabled={animating} onclick={onEndTurn} data-testid="end-turn">END TURN</Button>
		</div>
		{#if active.inBlackHole && active.credits >= 50 && !game.rolledThisTurn}
			<Button variant="secondary" class="action-btn" disabled={animating} onclick={onPay} data-testid="pay-escape">PAY 50 CR THRUSTER FUEL</Button>
		{/if}
		<div class="log" aria-label="Mission dispatch log">
			<div class="log-title">MISSION DISPATCH</div>
			{#each log as entry, i (i)}
				<p>{entry}</p>
			{/each}
			{#if log.length === 0}<p class="text-muted-foreground">Awaiting orders, Commander.</p>{/if}
		</div>
		<Button variant="outline" class="self-end text-xs min-h-11" onclick={onNewGame}>New Game</Button>
	</Card.Content>
</Card.Root>

<style>
	:global(.command-deck) { border-radius: 10px; background: linear-gradient(180deg, var(--card), #070c16); }
	.standings { display: flex; flex-wrap: wrap; gap: 4px; }
	.standing {
		display: flex; align-items: center; gap: 5px; padding: 3px 7px; border: 1px solid var(--border);
		border-radius: 999px; font-family: var(--font-mono); font-size: 10px; color: var(--muted-foreground);
	}
	.standing.active { border-color: var(--livery); color: var(--foreground); box-shadow: 0 0 8px color-mix(in srgb, var(--livery) 45%, transparent); }
	.hull-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--livery); flex: none; }
	.trap-badge { color: var(--signal-crimson); font-weight: 700; }
	.actions { display: flex; gap: 8px; }
	:global(.action-btn) { flex: 1; min-height: 44px; font-family: var(--font-display); letter-spacing: .06em; }
	.log { flex: 1; min-height: 44px; border-top: 1px solid var(--border); padding-top: 6px; font-family: var(--font-mono); font-size: 11px; line-height: 1.5; }
	.log p { margin: 0; }
	.log-title { color: var(--micro-foreground); font-size: 9px; letter-spacing: .14em; margin-bottom: 2px; }
	@media (max-width: 640px) {
		.standing { padding: 4px 6px; font-size: 9px; }
	}
</style>
