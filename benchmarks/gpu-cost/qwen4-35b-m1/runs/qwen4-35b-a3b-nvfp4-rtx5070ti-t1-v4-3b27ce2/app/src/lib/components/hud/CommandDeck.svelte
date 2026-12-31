<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { gameUi } from '$lib/stores/game.svelte';
	import DispatchLog from './DispatchLog.svelte';
	import DiceTray from './DiceTray.svelte';

	const active = $derived(gameUi.activePlayer);
	const game = $derived(gameUi.game);

	const statusLine = $derived.by(() => {
		if (!game || !active) return 'STANDBY';
		switch (game.phase) {
			case 'awaiting-roll':
				return `AWAITING ROLL — ${active.callsign}`;
			case 'trapped-roll':
				return 'EVENT HORIZON — ROLL DOUBLES OR BURN 50 CR FUEL';
			case 'awaiting-end':
				return 'SECTOR RESOLVED — END TURN TO PASS COMMAND';
			case 'setup':
				return 'STANDBY';
		}
	});

	const roundLabel = $derived(String(game?.round ?? 1).padStart(2, '0'));
</script>

<Card
	class="deck flight-deck-panel hud-corners w-full max-w-[560px] max-h-full overflow-hidden bg-card/95"
	data-testid="command-deck"
>
	<CardContent class="flex h-full min-h-0 flex-col gap-2 p-2 sm:gap-3 sm:p-3">
		<header class="flex items-center justify-between gap-2">
			<span class="micro-label" data-testid="deck-title">COMMAND DECK</span>
			<span class="micro-label">ROUND <span class="text-[var(--signal-ion)]">{roundLabel}</span></span>
		</header>

		{#if active}
			<div
				class="commander flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1.5"
				data-testid="active-commander"
			>
				<ShipToken hull={active.hull} color={active.livery} class="size-7 shrink-0 sm:size-8" />
				<div class="min-w-0 flex-1">
					<div
						class="truncate font-display text-sm font-semibold tracking-wide"
						style="color: {active.livery}"
						data-testid="active-callsign"
					>
						{active.callsign}
					</div>
					<div class="micro-label" data-testid="deck-status">{statusLine}</div>
				</div>
				<div class="text-right">
					<div
						class="font-mono text-sm font-bold text-[var(--signal-mint)]"
						data-testid="credits-{active.id}"
					>
						{active.credits.toLocaleString('en-US')} CR
					</div>
					<div class="micro-label">
						SEC {String(active.position).padStart(2, '0')}
					</div>
				</div>
			</div>
		{/if}

		<ul class="standings" data-testid="standings" aria-label="Fleet standings">
			{#each game?.players ?? [] as player (player.id)}
				{@const isActive = player.id === active?.id}
				<li
					class="standing {isActive ? 'standing-active' : ''}"
					data-testid="standing-{player.id}"
				>
					<ShipToken hull={player.hull} color={player.livery} class="size-4 shrink-0 sm:size-5" />
					<span class="standing-name">{player.callsign}</span>
					{#if player.inBlackHole}
						<Badge
							variant="destructive"
							data-testid="bh-badge-{player.id}"
							class="px-1 py-0 text-[8px]"
						>
							BH {player.blackHoleTurns}/3
						</Badge>
					{/if}
					<span class="standing-sec">SEC {String(player.position).padStart(2, '0')}</span>
					<span class="standing-credits">{player.credits.toLocaleString('en-US')} CR</span>
				</li>
			{/each}
		</ul>

		<DiceTray dice={gameUi.dice} />

		<div class="flex flex-col gap-1.5">
			{#if gameUi.canRoll && game?.phase === 'trapped-roll'}
				<Button
					data-testid="roll-dice"
					class="h-11 w-full font-display text-sm font-bold tracking-[0.12em]"
					onclick={() => void gameUi.roll()}
					disabled={gameUi.busy}
				>
					ROLL DICE
				</Button>
				<Button
					variant="outline"
					data-testid="pay-fuel"
					class="h-11 w-full border-[var(--signal-amber)] text-[var(--signal-amber)] hover:bg-[var(--signal-amber)]/10 hover:text-[var(--signal-amber)]"
					onclick={gameUi.burnFuel}
					disabled={gameUi.busy}
				>
					BURN 50 CR THRUSTER FUEL
				</Button>
			{:else if gameUi.canRoll}
				<Button
					data-testid="roll-dice"
					class="h-11 w-full font-display text-sm font-bold tracking-[0.12em]"
					onclick={() => void gameUi.roll()}
					disabled={gameUi.busy}
				>
					ROLL DICE
				</Button>
			{:else if gameUi.canEnd}
				<Button
					data-testid="end-turn"
					class="h-11 w-full font-display text-sm font-bold tracking-[0.12em]"
					onclick={gameUi.endTurnAction}
				>
					END TURN
				</Button>
			{:else}
				<Button class="h-11 w-full" data-testid="deck-busy" disabled>
					{gameUi.busy ? 'IN FLIGHT…' : 'STANDBY'}
				</Button>
			{/if}
		</div>

		<DispatchLog entries={gameUi.log} />

		<footer class="flex justify-center">
			<Button
				variant="ghost"
				data-testid="new-game"
				class="h-11 text-[var(--micro-foreground)]"
				onclick={gameUi.backToSetup}
			>
				NEW GAME
			</Button>
		</footer>
	</CardContent>
</Card>

<style>
	.standings {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 6px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: rgba(6, 10, 19, 0.5);
		padding: 3px 6px;
		min-width: 0;
	}
	.standing-active {
		border-color: var(--signal-ion);
		box-shadow: 0 0 8px rgba(75, 225, 255, 0.25);
	}
	.standing-name {
		font-family: var(--font-display);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.06em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		flex: 1 1 auto;
		min-width: 0;
	}
	.standing-sec,
	.standing-credits {
		font-family: var(--font-mono);
		font-size: 9px;
		font-variant-numeric: tabular-nums;
		color: var(--muted-foreground);
		white-space: nowrap;
	}
	.standing-credits {
		color: var(--signal-mint);
		font-weight: 700;
	}
</style>