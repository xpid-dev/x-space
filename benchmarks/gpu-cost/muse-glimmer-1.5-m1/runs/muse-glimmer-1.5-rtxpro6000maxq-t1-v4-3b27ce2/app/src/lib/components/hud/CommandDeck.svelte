<script lang="ts">
	import DiceCube from "$lib/components/board/DiceCube.svelte";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card } from "$lib/components/ui/card/index.js";
	import type { GameState } from "$lib/engine/types.js";

	interface Props {
		game: GameState;
		dice: [number, number] | null;
		rolling: boolean;
		busy: boolean;
		log: string[];
		earthFlash: boolean;
		onRoll: () => void;
		onPayEscapeRoll: () => void;
		onEndTurn: () => void;
		onNewGame: () => void;
	}
	let { game, dice, rolling, busy, log, earthFlash, onRoll, onPayEscapeRoll, onEndTurn, onNewGame }: Props =
		$props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const trapped = $derived(active?.inBlackHole ?? false);
	const canPay = $derived((active?.credits ?? 0) >= 50);
	const diceTotal = $derived(dice ? dice[0] + dice[1] : null);
</script>

<Card class="command-deck">
	<header class="deck-head">
		<div>
			<p class="deck-kicker font-mono">COMMAND DECK · ROUND {game.round}</p>
			<h2 class="deck-title">
				{#if active}
					<span style="color: {active.color}">{active.name}</span> · {active.hull.toUpperCase()}
				{/if}
			</h2>
		</div>
		{#if earthFlash}
			<Badge class="earth-badge font-mono">+200 CR EARTH GRANT</Badge>
		{/if}
	</header>

	<ul class="standings">
		{#each game.players as player (player.id)}
			<li class="standing {game.currentPlayerIndex === player.id ? 'standing-active' : ''}">
				<span class="standing-dot" style="background: {player.color}"></span>
				<span class="standing-name">{player.name}</span>
				<span class="standing-pos font-mono">S{String(player.position).padStart(2, "0")}</span>
				<span class="standing-credits font-mono">{player.credits.toLocaleString()} CR</span>
				{#if player.inBlackHole}
					<Badge variant="destructive">BLACK HOLE · {player.blackHoleTurns}/3</Badge>
				{/if}
			</li>
		{/each}
	</ul>

	<div class="dice-tray">
		<DiceCube value={dice?.[0] ?? 1} {rolling} label="Die 1" />
		<DiceCube value={dice?.[1] ?? 1} {rolling} label="Die 2" />
		<span class="dice-total font-mono" aria-live="polite">
			{diceTotal === null ? "--" : `${diceTotal}`}
		</span>
	</div>
	{#if diceTotal !== null}
		<p class="dice-caption font-mono">TOTAL {diceTotal}{dice && dice[0] === dice[1] ? " · DOUBLES" : ""}</p>
	{/if}
	{#if trapped}
		<p class="trap-note font-mono">EVENT HORIZON LOCK — ROLL DOUBLES OR BURN 50 CR FUEL</p>
	{/if}

	<div class="actions">
		<Button type="button" size="lg" class="action-primary" disabled={busy} onclick={onRoll}>
			{trapped ? "ROLL TO ESCAPE" : "ROLL DICE"}
		</Button>
		{#if trapped && canPay}
			<Button type="button" size="lg" variant="secondary" class="action-secondary" disabled={busy} onclick={onPayEscapeRoll}>
				PAY 50 CR &amp; ROLL
			</Button>
		{/if}
		<Button type="button" size="lg" variant="secondary" class="action-secondary" disabled={busy} onclick={onEndTurn}>
			END TURN
		</Button>
	</div>

	<div class="deck-foot">
		<Button type="button" variant="ghost" size="sm" class="new-game-btn" disabled={busy} onclick={onNewGame}>NEW GAME</Button>
		<span class="font-mono deck-hint">HOTSEAT · {game.players.length} COMMANDERS</span>
	</div>

	<div class="dispatch">
		<p class="dispatch-title font-mono">MISSION DISPATCH</p>
		<ul>
			{#each log as entry, entryIndex (entryIndex)}
				<li>{entry}</li>
			{/each}
		</ul>
	</div>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px 12px;
		overflow: hidden;
		background: linear-gradient(165deg, #111b2f, #0a101d);
	}
	.deck-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}
	.deck-kicker {
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.deck-title {
		font-size: clamp(14px, 1.4vw + 8px, 20px);
		font-weight: 700;
		line-height: 1.2;
	}
	:global(.earth-badge) {
		background: var(--signal-mint);
		color: #03140c;
		animation: earth-float 700ms ease-out;
	}
	@keyframes earth-float {
		from {
			transform: translateY(6px);
			opacity: 0;
		}
		to {
			transform: translateY(0);
			opacity: 1;
		}
	}
	.standings {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 11px;
		padding: 2px 4px;
		border-radius: 4px;
	}
	.standing-active {
		background: rgba(75, 225, 255, 0.1);
		outline: 1px solid var(--signal-ion);
	}
	.standing-dot {
		width: 8px;
		height: 8px;
		border-radius: 999px;
		flex: none;
	}
	.standing-credits {
		font-variant-numeric: tabular-nums;
		color: var(--muted-foreground);
	}
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		padding: 6px 10px;
		background: #060a13;
		border: 1px solid var(--border);
		border-radius: 8px;
		box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.7);
	}
	.dice-total {
		font-size: 22px;
		font-weight: 700;
		color: var(--signal-ion);
		min-width: 2ch;
		text-align: center;
	}
	.dice-caption,
	.deck-hint {
		font-size: 10px;
		letter-spacing: 0.12em;
		color: var(--micro-foreground);
		text-align: center;
	}
	.trap-note {
		font-size: 10px;
		letter-spacing: 0.1em;
		color: var(--signal-crimson);
		text-align: center;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		justify-content: center;
	}
	:global(.action-primary) {
		min-height: 44px;
		min-width: 150px;
		background: var(--signal-ion);
		color: #03121a;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	:global(.action-secondary) {
		min-height: 44px;
	}
	:global(.new-game-btn) {
		min-height: 44px;
	}
	.deck-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.dispatch {
		border-top: 1px solid var(--border);
		padding-top: 5px;
		min-height: 0;
		overflow: auto;
	}
	.dispatch-title {
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		margin-bottom: 2px;
	}
	.dispatch ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.dispatch li {
		font-size: 11px;
		line-height: 1.35;
		color: var(--muted-foreground);
	}
	@media (max-width: 640px) {
		:global(.command-deck) {
			padding: 6px 8px;
			gap: 4px;
		}
		.dice-tray {
			padding: 2px 6px;
		}
		.dispatch {
			max-height: 64px;
		}
	}
</style>
