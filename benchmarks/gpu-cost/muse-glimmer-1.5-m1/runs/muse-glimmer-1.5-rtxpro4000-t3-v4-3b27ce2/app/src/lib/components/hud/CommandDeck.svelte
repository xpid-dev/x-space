<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import * as Card from "$lib/components/ui/card";
	import { BLACK_HOLE_FUEL } from "$lib/engine/game";
	import type { GameState } from "$lib/engine/types";
	import ShipToken from "../board/ShipToken.svelte";
	import Dice3D from "./Dice3D.svelte";

	interface Props {
		game: GameState;
		dice: readonly [number, number];
		rolling: boolean;
		animating: boolean;
		log: string[];
		earthPulse: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPay: () => void;
		onNewGame: () => void;
	}
	let {
		game,
		dice,
		rolling,
		animating,
		log,
		earthPulse,
		onRoll,
		onEndTurn,
		onPay,
		onNewGame,
	}: Props = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const canPay = $derived(
		!!active && active.inBlackHole && active.credits >= BLACK_HOLE_FUEL,
	);
</script>

<div class="deck">
	<Card.Root data-testid="command-deck">
	<div class="deck-head">
		<div>
			<p class="micro">COMMAND DECK</p>
			<p class="active" aria-live="polite">
				{#if active}
					<span style="color:{active.color}">{active.name}</span> TO MOVE
				{:else}—{/if}
			</p>
		</div>
		{#if earthPulse}<Badge class="grant" data-testid="earth-grant">+200 CR</Badge>{/if}
	</div>

	<ul class="standings" aria-label="Fleet standings">
		{#each game.players as player, i (player.id)}
			<li
				class="standing"
				class:active-row={i === game.currentPlayerIndex}
				data-testid="player-{player.id}"
				data-pos={player.position}
			>
				<span class="mini">
					<ShipToken hull={player.hull} color={player.color} name={player.name} active={i === game.currentPlayerIndex} />
				</span>
				<span class="callsign">{player.name}</span>
				{#if player.inBlackHole}<Badge variant="destructive">BLACK HOLE</Badge>{/if}
				<span class="credits">{player.credits.toLocaleString("en-US")} CR</span>
			</li>
		{/each}
	</ul>

	<Dice3D {dice} {rolling} />

	<div class="actions">
		<Button class="cta" size="lg" onclick={onRoll} disabled={animating} aria-label="Roll dice">
			ROLL DICE
		</Button>
		<Button variant="secondary" size="lg" onclick={onEndTurn} disabled={animating}>
			END TURN
		</Button>
	</div>
	{#if active?.inBlackHole}
		<Button
			variant="outline"
			size="lg"
			class="pay"
			onclick={onPay}
			disabled={animating || !canPay}
			data-testid="pay-fuel"
		>
			PAY {BLACK_HOLE_FUEL} CR FUEL TO ESCAPE
		</Button>
	{/if}

	<div class="log-wrap">
		<p class="micro">MISSION DISPATCH</p>
		<ul class="log" aria-live="polite">
			{#each [...log].reverse() as entry, i (i)}
				<li>{entry}</li>
			{/each}
			{#if log.length === 0}<li>All sectors nominal. Awaiting first roll.</li>{/if}
		</ul>
	</div>

	<div class="utility">
		<Button variant="outline" size="lg" class="new-game" onclick={onNewGame}>NEW GAME</Button>
	</div>
	</Card.Root>
</div>

<style>
	.deck {
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.deck > :global(div) {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		width: 100%;
		height: 100%;
		min-height: 0;
		padding: 0.7rem;
		overflow: auto;
		background: linear-gradient(180deg, rgba(17, 27, 47, 0.96), rgba(10, 16, 29, 0.96));
	}
	.micro {
		font-family: var(--font-mono);
		font-size: 0.62rem;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.deck-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.active {
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.04em;
	}
	:global(.grant) {
		border-color: transparent;
		background: var(--signal-mint);
		color: #03121a;
		font-family: var(--font-mono);
		animation: rise 700ms ease forwards;
	}
	@keyframes rise {
		from { opacity: 0; transform: translateY(8px); }
		to { opacity: 1; transform: translateY(0); }
	}
	.standings {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.2rem 0.35rem;
		border: 1px solid transparent;
		border-radius: 0.35rem;
	}
	.standing.active-row {
		border-color: var(--border-strong);
		background: var(--accent);
	}
	.mini {
		display: block;
		width: 1.6rem;
		height: 1.6rem;
		flex: none;
	}
	.callsign {
		font-size: 0.8rem;
		font-weight: 600;
	}
	.credits {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
	:global(.cta) {
		flex: 1;
		min-height: 44px;
		font-size: 1rem;
		letter-spacing: 0.06em;
	}
	.actions :global(button) {
		min-height: 44px;
	}
	:global(.pay) {
		min-height: 44px;
		width: 100%;
	}
	.log-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		min-height: 0;
	}
	.log {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		max-height: 6.5rem;
		overflow: auto;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		line-height: 1.35;
		color: var(--muted-foreground);
	}
	.utility {
		margin-top: auto;
	}
	:global(.new-game) {
		min-height: 44px;
	}
	/* The mobile 6×10 void is only ~226px wide: stack the action pair so
	 * neither button is squeezed past the deck edge. */
	@media (max-width: 480px) {
		.actions {
			flex-direction: column;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		:global(.grant) {
			animation: none;
		}
	}
</style>
