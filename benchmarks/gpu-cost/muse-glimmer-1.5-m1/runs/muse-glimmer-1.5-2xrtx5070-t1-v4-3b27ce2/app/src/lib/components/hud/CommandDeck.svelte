<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import type { GameState } from "$lib/engine/types";
	import DiceCube from "./DiceCube.svelte";
	import ShipToken from "../board/ShipToken.svelte";

	let {
		game,
		animating = false,
		rolling = false,
		reducedMotion = false,
		log = [],
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		animating?: boolean;
		rolling?: boolean;
		reducedMotion?: boolean;
		log?: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const canPay = $derived(
		!!active?.inBlackHole && !game.rolledThisTurn && !animating && active.credits >= 50,
	);
	const total = $derived(
		game.lastRoll ? game.lastRoll[0] + game.lastRoll[1] : null,
	);
</script>

<Card class="deck">
	<header class="deck-head">
		<div>
			<div class="micro">Command Deck</div>
			<div class="active-name">
				{#if active}
					{active.name} <span class="dim">· {active.hull}</span>
				{/if}
			</div>
		</div>
		<Badge variant="secondary" class="mono">TURN {game.turnCount + 1}</Badge>
	</header>

	<ul class="standings" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<li class:active={player.id === game.currentPlayerIndex}>
				<span class="mini-token">
					<ShipToken
						hull={player.hull}
						livery={player.livery}
						active={player.id === game.currentPlayerIndex}
						trapped={player.inBlackHole}
						playerIndex={player.id}
						position={player.position}
					/>
				</span>
				<span class="stand-name">{player.name}</span>
				<span class="mono stand-pos">SEC {String(player.position).padStart(2, "0")}</span>
				{#if player.inBlackHole}
					<Badge variant="destructive">BLACK HOLE</Badge>
				{/if}
				<span class="mono stand-cr">{player.credits.toLocaleString()} CR</span>
			</li>
		{/each}
	</ul>

	<div class="tray" aria-label="Dice tray">
		<DiceCube value={game.lastRoll?.[0] ?? 1} {rolling} {reducedMotion} />
		<DiceCube value={game.lastRoll?.[1] ?? 1} {rolling} {reducedMotion} />
		{#if total !== null}
			<span class="mono total">TOTAL {total}</span>
		{/if}
	</div>

	<div class="actions">
		{#if canPay}
			<Button class="cta h-11 min-h-11 text-base" onclick={onPayEscape}>
				PAY 50 CR ESCAPE
			</Button>
		{/if}
		<Button
			class="cta h-11 min-h-11 text-base"
			disabled={animating || game.rolledThisTurn}
			onclick={onRoll}
		>
			ROLL DICE
		</Button>
		<Button
			variant="secondary"
			class="h-11 min-h-11"
			disabled={animating || !game.rolledThisTurn}
			onclick={onEndTurn}
		>
			END TURN
		</Button>
	</div>

	{#if game.lastMove}
		<p class="dispatch mono">
			{game.lastMove.dice[0]} + {game.lastMove.dice[1]} → SECTOR {String(game.players[game.currentPlayerIndex]?.position ?? 0).padStart(2, "0")}
			{#if game.lastMove.warpedFrom !== null} · WARPED FROM {game.lastMove.warpedFrom}{/if}
			{#if game.lastMove.earthBonus} · +200 CR{/if}
			{#if game.lastMove.trapped} · EVENT HORIZON LOCK{/if}
			{#if game.lastMove.escaped} · ESCAPED{/if}
		</p>
	{/if}

	<div class="log" aria-label="Mission dispatch log">
		{#each log.slice(-4) as entry, i (i)}
			<p class="mono">{entry}</p>
		{/each}
	</div>

	<div class="utility">
		<Button variant="ghost" class="h-11 min-h-11" onclick={onNewGame}>NEW GAME</Button>
	</div>
</Card>

<style>
	:global(.deck) {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: min(30rem, 100%);
		max-height: 100%;
		overflow-y: auto;
		padding: 0.75rem;
		background: rgba(10, 16, 29, 0.92);
	}
	.deck-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.micro {
		font-family: var(--font-mono);
		font-size: 0.65rem;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
		text-transform: uppercase;
	}
	.active-name {
		font-size: 1.15rem;
		font-weight: 700;
	}
	.dim {
		color: var(--muted-foreground);
		font-size: 0.85rem;
	}
	.mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	.standings {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.standings li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.2rem 0.4rem;
		border: 1px solid transparent;
		border-radius: 0.375rem;
		font-size: 0.85rem;
	}
	.standings li.active {
		border-color: var(--border-strong);
		background: var(--surface-elevated);
	}
	.mini-token {
		display: block;
		width: 24px;
		height: 24px;
		flex-shrink: 0;
	}
	.stand-name {
		font-weight: 600;
	}
	.stand-pos {
		color: var(--muted-foreground);
		font-size: 0.75rem;
	}
	.stand-cr {
		margin-left: auto;
		font-weight: 700;
		color: var(--signal-mint);
	}
	.tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 0.6rem;
		border: 1px solid var(--border);
		border-radius: 0.5rem;
		background: #060a13;
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7);
	}
	.total {
		font-weight: 700;
		color: var(--signal-amber);
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	:global(.cta) {
		background: var(--signal-ion);
		color: #03121a;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.06em;
	}
	.dispatch {
		font-size: 0.75rem;
		color: var(--signal-amber);
		margin: 0;
	}
	.log {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		font-size: 0.7rem;
		color: var(--muted-foreground);
	}
	.log p {
		margin: 0;
	}
	.utility {
		display: flex;
		justify-content: flex-end;
	}
</style>
