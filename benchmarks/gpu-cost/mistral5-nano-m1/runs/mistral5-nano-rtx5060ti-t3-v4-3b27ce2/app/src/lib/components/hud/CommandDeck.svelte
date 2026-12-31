<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { game } from '$lib/stores/game.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	function sectorLabel(position: number): string {
		return String(position).padStart(2, '0');
	}
</script>

<div class="command-deck-shell">
	<Card class="command-deck" data-testid="command-deck">
		<header class="deck-header">
			<div>
				<span class="eyebrow">ORBITAL COMMAND / HOTSEAT</span>
				<h2>{game.currentPlayer.callsign}</h2>
			</div>
			<Badge variant="outline" class="turn-badge">
				SECTOR {sectorLabel(game.displayPositions[game.currentPlayer.id] ?? game.currentPlayer.position)}
			</Badge>
		</header>

		<div class="active-readout">
			<span class="status-dot"></span>
			<span>{game.trapped ? 'EVENT HORIZON LOCK' : 'COMMAND LINK ACTIVE'}</span>
			<strong>{game.currentPlayer.credits.toLocaleString('en-US')} CR</strong>
		</div>

		<div class="fleet-strip" aria-label="Fleet standings">
			{#each game.game.players as player (player.id)}
				<div class="fleet-chip" class:active={player.id === game.currentPlayer.id}>
					<ShipToken
						player={player}
						position={game.displayPositions[player.id] ?? player.position}
						active={player.id === game.currentPlayer.id}
						trapped={player.blackHole.status === 'trapped'}
						testId={`fleet-ship-${player.id}`}
						compact
					/>
					<div class="fleet-chip-copy">
						<span>{player.callsign}</span>
						<strong>{player.credits.toLocaleString('en-US')} CR</strong>
					</div>
					{#if player.blackHole.status === 'trapped'}
						<Badge variant="destructive" class="horizon-badge">LOCK</Badge>
					{/if}
				</div>
			{/each}
		</div>

		<div class="deck-main">
			<DiceTray
				dice={game.dice}
				tumbling={game.motion?.phase === 'dice'}
				settled={game.motion?.phase === 'settle' || (!game.busy && game.move !== null)}
			/>
			<div class="action-stack">
				{#if game.busy}
					<Button disabled class="h-11 min-w-11 w-full" data-testid="turn-action">
						IN FLIGHT…
					</Button>
				{:else if game.game.phase === 'awaiting-end-turn'}
					<Button onclick={() => game.endTurn()} class="h-11 min-w-11 w-full" data-testid="turn-action">
						END TURN
					</Button>
				{:else if game.trapped}
					<Button onclick={() => void game.roll()} class="h-11 min-w-11 w-full" data-testid="turn-action">
						ROLL DOUBLES
					</Button>
					<Button
						variant="outline"
						onclick={() => game.payFuel()}
						disabled={game.currentPlayer.credits < 50}
						class="h-11 min-w-11 w-full"
						data-testid="fuel-action"
					>
						BURN FUEL · 50 CR
					</Button>
				{:else}
					<Button onclick={() => void game.roll()} class="h-11 min-w-11 w-full" data-testid="turn-action">
						ROLL DICE
					</Button>
				{/if}
				<span class="action-hint">
					{game.game.phase === 'awaiting-end-turn'
						? 'Resolve landing, then hand off command.'
						: game.trapped
							? 'Doubles escape · fuel stays at Sector 14.'
							: '2d6 · clockwise orbital transfer.'}
				</span>
			</div>
		</div>

		<section class="dispatch" aria-label="Mission dispatch log">
			<div class="dispatch-title"><span>MISSION DISPATCH</span><span>LIVE</span></div>
			<ol aria-live="polite">
				{#each game.log as entry, index (index)}
					<li>{entry}</li>
				{/each}
			</ol>
		</section>
	</Card>
</div>

<style>
	.command-deck-shell {
		height: 100%;
		min-height: 0;
	}

	.command-deck-shell :global(.command-deck) {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		padding: 14px;
		overflow: hidden;
		background:
			linear-gradient(135deg, rgb(75 225 255 / 4%), transparent 35%),
			var(--card);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px rgb(233 238 251 / 8%), 0 12px 35px rgb(0 0 0 / 45%);
	}

	.deck-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}

	.eyebrow {
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.14em;
	}

	.deck-header h2 {
		margin: 3px 0 0;
		font-size: 20px;
		letter-spacing: 0.04em;
	}

	.command-deck-shell :global(.turn-badge) {
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 8px;
		white-space: nowrap;
	}

	.active-readout {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 10px 0;
		padding: 7px 8px;
		color: var(--muted-foreground);
		background: var(--muted);
		border-left: 2px solid var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.06em;
	}

	.active-readout strong {
		margin-left: auto;
		color: var(--signal-mint);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.status-dot {
		width: 6px;
		height: 6px;
		background: var(--signal-ion);
		box-shadow: 0 0 7px var(--signal-ion);
	}

	.fleet-strip {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 5px;
	}

	.fleet-chip {
		display: flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
		padding: 4px 5px;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
	}

	.fleet-chip.active {
		border-color: var(--signal-ion);
	}

	.fleet-chip-copy {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.fleet-chip-copy span {
		overflow: hidden;
		font-size: 9px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.fleet-chip-copy strong {
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 9px;
		font-variant-numeric: tabular-nums;
	}

	.command-deck-shell :global(.horizon-badge) {
		padding: 1px 3px;
		font-size: 7px;
	}

	.deck-main {
		display: grid;
		grid-template-columns: minmax(150px, 0.9fr) minmax(140px, 1.1fr);
		gap: 10px;
		margin-top: 12px;
	}

	.action-stack {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 7px;
	}

	.action-hint {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		line-height: 1.35;
		text-align: center;
	}

	.dispatch {
		min-height: 0;
		margin-top: 12px;
		padding-top: 8px;
		border-top: 1px solid var(--border);
	}

	.dispatch-title {
		display: flex;
		justify-content: space-between;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.12em;
	}

	.dispatch-title span:last-child {
		color: var(--signal-mint);
	}

	.dispatch ol {
		display: flex;
		flex-direction: column;
		gap: 3px;
		max-height: 74px;
		margin: 6px 0 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
	}

	.dispatch li {
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		line-height: 1.3;
	}

	.dispatch li:first-child {
		color: var(--foreground);
	}

	@media (max-width: 700px) {
		.command-deck-shell :global(.command-deck) {
			height: auto;
			padding: 10px;
			overflow: visible;
		}

		.deck-header h2 {
			font-size: 17px;
		}

		.active-readout {
			margin: 7px 0;
		}

		.fleet-strip {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.deck-main {
			grid-template-columns: minmax(130px, 0.9fr) minmax(130px, 1.1fr);
			gap: 7px;
			margin-top: 8px;
		}

		.command-deck-shell :global(.dice-tray) {
			min-width: 0;
			padding: 6px;
			gap: 6px;
		}

		.command-deck-shell :global(.die-cube) {
			width: 36px;
			height: 36px;
		}

		.command-deck-shell :global(.die-face) {
			font-size: 16px;
		}

		.command-deck-shell :global(.face-1) { transform: translateZ(18px); }
		.command-deck-shell :global(.face-2) { transform: rotateY(90deg) translateZ(18px); }
		.command-deck-shell :global(.face-3) { transform: rotateY(180deg) translateZ(18px); }
		.command-deck-shell :global(.face-4) { transform: rotateY(-90deg) translateZ(18px); }
		.command-deck-shell :global(.face-5) { transform: rotateX(90deg) translateZ(18px); }
		.command-deck-shell :global(.face-6) { transform: rotateX(-90deg) translateZ(18px); }

		.dispatch ol {
			max-height: 64px;
		}

		.eyebrow,
		.command-deck-shell :global(.turn-badge) {
			font-size: 11px;
		}

		.active-readout {
			font-size: 11px;
		}

		.active-readout strong {
			font-size: 14px;
		}

		.fleet-chip-copy span,
		.fleet-chip-copy strong {
			font-size: 11px;
		}

		.command-deck-shell :global(.horizon-badge) {
			font-size: 10px;
		}

		.action-hint,
		.dispatch-title,
		.dispatch li {
			font-size: 11px;
		}
	}
</style>
