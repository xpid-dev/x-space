<script lang="ts">
	import { Button } from "$lib/components/ui/button/index.js";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card/index.js";
	import type { GameState } from "$lib/engine/types.js";
	import DiceTray from "../board/DiceTray.svelte";

	let {
		state,
		diceFaces,
		rolling,
		animating,
		log,
		onRoll,
		hasRolled = false,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		state: GameState;
		diceFaces: readonly [number, number];
		rolling: boolean;
		hasRolled?: boolean;
		animating: boolean;
		log: readonly string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(state.players[state.currentPlayerIndex]);
</script>

<Card class="command-deck" data-testid="command-deck">
	<CardHeader class="deck-header">
		<CardTitle>COMMAND DECK</CardTitle>
		{#if active}
			<p class="active-line">
				<span class="livery-dot" style:background={active.livery} aria-hidden="true"></span>
				{active.name} · {active.hull}
				<span class="credits" data-testid="active-credits">{active.credits.toLocaleString("en-US")} CR</span>
			</p>
		{/if}
	</CardHeader>
	<CardContent class="deck-body">
		<ul class="standings" aria-label="Fleet standings">
			{#each state.players as player (player.id)}
				<li class:active={player.id === active?.id} style:--livery={player.livery}>
					<span class="swatch" aria-hidden="true"></span>
					<span class="callsign">{player.name}</span>
					<span class="pos">S{String(player.position).padStart(2, "0")}</span>
					{#if player.inBlackHole}<span class="bh-badge">BLACK HOLE</span>{/if}
					<span class="cr">{player.credits.toLocaleString("en-US")} CR</span>
				</li>
			{/each}
		</ul>

		<DiceTray faces={diceFaces} {rolling} showTotal={hasRolled} />

		<div class="actions">
			<Button data-testid="roll-button" onclick={onRoll} disabled={animating} class="cta">
				ROLL DICE
			</Button>
			<Button data-testid="end-turn-button" variant="secondary" onclick={onEndTurn} disabled={animating} class="cta">
				END TURN
			</Button>
		</div>
		{#if active?.inBlackHole && !animating}
			<Button data-testid="pay-escape-button" variant="outline" onclick={onPayEscape} class="pay-escape">
				PAY 50 CR ESCAPE THRUSTER
			</Button>
			<p class="hint">Roll doubles to escape free — or burn 50 CR and roll next.</p>
		{/if}
		<Button variant="outline" onclick={onNewGame} class="new-game">NEW GAME</Button>

		<div class="log-wrap">
			<p class="log-title">MISSION DISPATCH</p>
			<ul class="log" data-testid="dispatch-log" aria-live="polite">
				{#each log as entry, entryIndex (entryIndex)}
					<li>{entry}</li>
				{/each}
			</ul>
		</div>
	</CardContent>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		min-height: 0;
		height: 100%;
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
	}
	:global(.deck-header) {
		padding: 0.6rem 0.9rem 0.4rem;
	}
	:global(.command-deck .card-title) {
		font-family: var(--font-display);
		font-size: 0.8rem;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
	}
	.active-line {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.05em;
	}
	.livery-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		box-shadow: 0 0 8px currentColor;
	}
	.credits {
		margin-left: auto;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		color: var(--signal-mint);
	}
	:global(.deck-body) {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 0.4rem 0.9rem 0.8rem;
		min-height: 0;
		overflow-y: auto;
	}
	.standings {
		display: flex;
		flex-direction: column;
		gap: 2px;
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.standings li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 3px 6px;
		font-family: var(--font-mono);
		font-size: 0.72rem;
		border-left: 3px solid var(--livery, var(--border));
	}
	.standings li.active {
		background: rgb(75 225 255 / 0.08);
	}
	.swatch {
		width: 8px;
		height: 8px;
		background: var(--livery);
	}
	.callsign {
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.pos {
		color: var(--muted-foreground);
	}
	.cr {
		margin-left: auto;
		font-variant-numeric: tabular-nums;
	}
	.bh-badge {
		color: var(--signal-crimson);
		font-weight: 700;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
	:global(.cta) {
		flex: 1;
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.12em;
	}
	:global(.pay-escape) {
		min-height: 44px;
		font-weight: 700;
		letter-spacing: 0.08em;
		border-color: var(--signal-amber);
		color: var(--signal-amber);
	}
	.hint {
		margin: -0.3rem 0 0;
		font-size: 0.72rem;
		color: var(--muted-foreground);
	}
	:global(.new-game) {
		align-self: flex-start;
		min-height: 44px;
	}
	.log-wrap {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		min-height: 3.5rem;
	}
	.log-title {
		font-family: var(--font-mono);
		font-size: 0.62rem;
		letter-spacing: 0.2em;
		color: var(--micro-foreground);
		margin-bottom: 0.25rem;
	}
	.log {
		list-style: none;
		margin: 0;
		padding: 0;
		font-size: 0.72rem;
		color: var(--muted-foreground);
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
	}
	/* Portrait: the deck follows the board in document flow, so it takes
	   its natural height and the page scrolls. Keep the header/standings
	   tight so the NEW GAME button lands inside the first viewport. */
	@media (max-aspect-ratio: 1/1) {
		:global(.command-deck) {
			height: auto;
		}
		:global(.deck-header) {
			padding: 0.4rem 0.6rem 0.3rem;
		}
		.active-line {
			font-size: 0.8rem;
			line-height: 1.3;
		}
		:global(.deck-body) {
			gap: 0.45rem;
			padding: 0.3rem 0.6rem 0.5rem;
			overflow: visible;
		}
		.standings li {
			padding: 2px 6px;
			font-size: 0.68rem;
		}
		.log-wrap {
			flex: 0 0 auto;
		}
		.log {
			flex: 0 0 auto;
			max-height: 9rem;
		}
	}
	.log li {
		padding: 1px 0;
		border-bottom: 1px dashed var(--border);
	}
</style>
