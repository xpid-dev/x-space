<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import DiceCube from "./DiceCube.svelte";

	const active = $derived(gameStore.activePlayer);
	const trapped = $derived(active?.inBlackHole ?? false);
</script>

<Card data-testid="command-deck" class="command-deck flex min-h-0 flex-1 flex-col gap-2 p-3">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div>
			<div class="micro-label">Command Deck · Round {gameStore.state?.round ?? 1}</div>
			<div class="text-base font-bold uppercase tracking-wide" style="color: {active?.livery ?? 'inherit'}">
				{active ? `${active.name} — Sector ${String(active.position).padStart(2, "0")}` : "No commander"}
			</div>
		</div>
		{#if trapped}
			<Badge variant="destructive">EVENT HORIZON</Badge>
		{/if}
	</div>

	<div class="flex flex-wrap gap-1.5" aria-label="Fleet standings">
		{#each gameStore.state?.players ?? [] as player (player.id)}
			<span class="standing {player.id === gameStore.state?.currentPlayerIndex ? 'standing-active' : ''}">
				<span class="standing-icon"><ShipToken {player} withTestId={false} /></span>
				<span>{player.name}</span>
				<span class="mono">{player.credits.toLocaleString("en-US")} CR</span>
				{#if player.inBlackHole}<Badge variant="destructive" class="px-1 py-0 text-[9px]">TRAPPED</Badge>{/if}
			</span>
		{/each}
	</div>

	<div class="dice-tray" aria-label="Dice tray">
		<DiceCube value={gameStore.diceDisplay?.[0] ?? 1} tumbling={gameStore.diceTumbling} />
		<DiceCube value={gameStore.diceDisplay?.[1] ?? 1} tumbling={gameStore.diceTumbling} />
		{#if gameStore.diceDisplay}
			<span class="mono dice-total" data-testid="dice-total">{gameStore.diceDisplay[0] + gameStore.diceDisplay[1]}</span>
		{/if}
	</div>

	<div class="flex flex-wrap gap-2">
		<Button data-testid="roll-dice" disabled={gameStore.animating} onclick={() => gameStore.roll()} class="min-h-11 flex-1 text-base">
			{trapped ? "ROLL TO ESCAPE" : "ROLL DICE"}
		</Button>
		{#if trapped}
			<Button data-testid="pay-escape" variant="secondary" disabled={gameStore.animating || (active?.credits ?? 0) < 50} onclick={() => gameStore.payEscape()} class="min-h-11">
				PAY 50 CR
			</Button>
		{/if}
		<Button data-testid="end-turn" variant="outline" disabled={gameStore.animating} onclick={() => gameStore.endTurn()} class="min-h-11">
			END TURN
		</Button>
		<Button data-testid="new-game" variant="outline" onclick={() => gameStore.newGame()} class="min-h-11">
			NEW GAME
		</Button>
	</div>

	<div class="ring-guide" aria-label="Ring guide">
		<span><strong>00 EARTH</strong> +200 CR</span>
		<span><strong>07 ↔ 21</strong> WORMHOLES</span>
		<span><strong>14</strong> BLACK HOLE</span>
		<span>LAND ON 14: DOUBLES OR 50 CR TO ESCAPE</span>
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="log" role="log" tabindex="0" aria-label="Mission dispatch log" data-testid="dispatch-log">
		{#each gameStore.log as entry, i (i)}
			<p>{entry}</p>
		{/each}
	</div>
</Card>

<style>
	.micro-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--micro-foreground);
	}
	.standing {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 3px 7px;
		border: 1px solid var(--border);
		border-radius: 6px;
		font-size: 11px;
		background: var(--muted);
	}
	.standing-icon {
		display: inline-flex;
		width: 20px;
		height: 20px;
	}
	.standing-active {
		border-color: var(--signal-ion);
		box-shadow: 0 0 0 1px var(--signal-ion);
	}
	.mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 10px;
		background: #05080f;
		border: 1px solid var(--border);
		border-radius: 10px;
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7);
	}
	.dice-total {
		font-size: 22px;
		font-weight: 700;
		color: var(--signal-amber);
	}
	.ring-guide {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		padding: 6px 2px;
		border-top: 1px solid var(--border);
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.08em;
		color: var(--micro-foreground);
	}
	.ring-guide strong {
		color: var(--signal-ion);
	}
	.log {
		flex: 1;
		min-height: 44px;
		max-height: 120px;
		overflow-y: auto;
		border-top: 1px solid var(--border);
		padding-top: 6px;
		font-family: var(--font-mono);
		font-size: 11px;
		line-height: 1.5;
		color: var(--muted-foreground);
	}
	.log p {
		margin: 0;
	}
	@media (max-width: 520px) {
		.log {
			max-height: 64px;
		}
		.standing {
			font-size: 10px;
		}
	}
</style>
