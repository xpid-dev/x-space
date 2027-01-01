<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent } from "$lib/components/ui/card";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import Dice from "$lib/components/board/Dice.svelte";
	import type { GameState } from "$lib/engine/types";
	import type { DispatchLogEntry } from "$lib/view/dispatchLog";

	let { state, busy, rolling, log, onRoll, onEndTurn, onPayEscape, onNewGame }: {
		state: GameState;
		busy: boolean;
		rolling: boolean;
		log: DispatchLogEntry[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(state.players[state.currentPlayerIndex]);
	const trapped = $derived(active?.inBlackHole ?? false);
	const canPay = $derived(trapped && (active?.credits ?? 0) >= 50);
</script>

<Card class="w-[min(560px,100%)] max-h-full overflow-hidden border-[var(--border-strong)] bg-[linear-gradient(180deg,var(--surface-elevated),var(--card))] shadow-[inset_0_1px_0_rgba(233,238,251,0.08),0_10px_30px_rgba(0,0,0,0.65)]" aria-label="Command Deck">
	<CardContent class="flex max-h-full flex-col gap-2.5 overflow-auto p-4 max-sm:gap-2 max-sm:p-2.5">
		<header class="header" style="--livery:{active?.color ?? 'var(--signal-ion)'}">
			<p class="micro">Command Deck</p>
			<h2 class="commander">
				{active?.name ?? "—"}<span class="turn">· TURN {state.currentPlayerIndex + 1}</span>
			</h2>
			<p class="credits">{active?.credits.toLocaleString()} CR · SECTOR {String(active?.position ?? 0).padStart(2, "0")}</p>
			{#if trapped}
				<Badge variant="destructive" class="mt-1">EVENT HORIZON — {active?.blackHoleTurns ?? 0}/3 TURNS</Badge>
			{/if}
		</header>

		<ul class="standings" aria-label="Fleet standings">
			{#each state.players as player, i (player.id)}
				<li class="standing" class:active-row={i === state.currentPlayerIndex} style="--livery:{player.color}">
					<span class="dot" aria-hidden="true"></span>
					<span class="standing-name">{player.name}</span>
					<span class="standing-cr">{player.credits.toLocaleString()} CR</span>
					{#if player.inBlackHole}<Badge variant="destructive">BH</Badge>{/if}
				</li>
			{/each}
		</ul>

		<div class="dice-tray" aria-label="Dice tray">
			<Dice face={state.lastRoll?.d1 ?? 1} {rolling} label="First" />
			<Dice face={state.lastRoll?.d2 ?? 1} {rolling} label="Second" />
			{#if state.lastRoll}
				<Badge class="font-mono">TOTAL {state.lastRoll.total}</Badge>
			{/if}
		</div>

		<div class="actions">
			<Button size="lg" class="min-h-11 flex-1 basis-36 font-[family-name:var(--font-display)] font-bold tracking-widest bg-[var(--signal-ion)] text-[#03121a]" disabled={busy} onclick={onRoll} aria-label="Roll Dice">
				{trapped ? "ROLL FOR DOUBLES" : "ROLL DICE"}
			</Button>
			{#if trapped}
				<Button variant="secondary" size="lg" class="min-h-11 flex-1 basis-36 font-[family-name:var(--font-display)] font-bold tracking-widest" disabled={busy || !canPay} onclick={onPayEscape} aria-label="Pay 50 credits to escape">
					PAY ESCAPE · 50 CR
				</Button>
			{/if}
			<Button variant="outline" size="lg" class="min-h-11 flex-1 basis-36 font-[family-name:var(--font-display)] font-bold tracking-widest" disabled={busy} onclick={onEndTurn} aria-label="End Turn">END TURN</Button>
			<Button variant="ghost" size="sm" class="min-h-11" onclick={onNewGame} aria-label="New Game">NEW GAME</Button>
		</div>

		<ScrollArea class="max-h-[110px] border-t border-border pt-2 max-sm:max-h-16" aria-label="Mission dispatch log">
			<ul class="m-0 flex list-none flex-col gap-1 p-0">
				{#each log as entry (entry.id)}
					<li class="font-mono text-[0.68rem] text-muted-foreground">{entry.text}</li>
				{/each}
			</ul>
		</ScrollArea>
	</CardContent>
</Card>

<style>
	
	
	.header { border-left: 3px solid var(--livery, var(--signal-ion)); padding-left: 10px; }
	.micro { font-family: var(--font-mono); font-size: 0.62rem; letter-spacing: 0.18em; text-transform: uppercase; color: var(--micro-foreground); }
	.commander { font-family: var(--font-display); font-size: 1.25rem; font-weight: 700; letter-spacing: 0.04em; }
	.turn { font-size: 0.7rem; color: var(--muted-foreground); letter-spacing: 0.14em; }
	.credits { font-family: var(--font-mono); font-size: 0.8rem; font-variant-numeric: tabular-nums; color: var(--signal-mint); }
	
	/* Fixed 2 columns, not auto-fit: with 4 players auto-fit made four
	   ~128px cells, leaving each callsign only ~32px ("Van…"). Two
	   columns give every name + balance room at every player count. */
	.standings { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; list-style: none; margin: 0; padding: 0; }
	.standing { display: flex; align-items: center; gap: 6px; min-width: 0; padding: 5px 8px; border: 1px solid var(--border); border-radius: 6px; font-size: 0.72rem; }
	.standing.active-row { border-color: var(--livery); box-shadow: 0 0 0 1px var(--livery); }
	.dot { width: 9px; height: 9px; border-radius: 50%; background: var(--livery); flex: none; }
	.standing-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.standing-cr { margin-left: auto; font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.dice-tray { display: flex; align-items: center; gap: 14px; justify-content: center; padding: 10px; background: rgba(6, 10, 19, 0.6); border: 1px solid var(--border); border-radius: 10px; }
	
	.actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
	
	
	
	
	
	
	@media (max-width: 640px) {
		.commander { font-size: 1rem; }
		/* Centre void is only ~4 grid columns wide on the 6x10 board:
		   two 1fr standings rows clipped the credit balance. Stack them. */
		.standings { grid-template-columns: 1fr; }
		.standing { padding: 4px 6px; font-size: 0.7rem; }
		.standing-cr { flex: none; }
	}
</style>
