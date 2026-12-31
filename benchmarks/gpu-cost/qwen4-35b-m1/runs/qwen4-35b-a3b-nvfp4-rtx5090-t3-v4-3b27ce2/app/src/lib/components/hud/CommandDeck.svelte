<script lang="ts">
	import { FUEL_COST } from '$lib/engine/game';
	import { callsign, game, liveryFor, pad2 } from '$lib/stores/game.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	const active = $derived(game.activePlayer);
	const phase = $derived(game.game?.phase ?? 'await-roll');
	const trapped = $derived(active?.inBlackHole === true);
	const busy = $derived(game.busy);

	const toneClass: Record<string, string> = {
		ion: 'text-[color:var(--signal-ion)]',
		mint: 'text-[color:var(--signal-mint)]',
		amber: 'text-[color:var(--signal-amber)]',
		crimson: 'text-[color:var(--signal-crimson)]',
		violet: 'text-[color:var(--signal-violet)]'
	};

	const recentLog = $derived([...game.log].reverse().slice(0, 24));
</script>

<Card class="deck-card pointer-events-auto flex max-h-full w-full max-w-[560px] flex-col gap-2.5 overflow-y-auto p-3">
	<!-- Command header -->
	<div class="flex items-center justify-between gap-2">
		<span class="micro-label">COMMAND DECK</span>
		<span class="mono micro">TURN {pad2(game.game?.turn ?? 1)}</span>
	</div>

	{#if active}
		<!-- Active commander + fleet standings -->
		<div class="standings" role="list" aria-label="Fleet standings">
			{#each game.game?.players ?? [] as player (player.id)}
				<div
					class="standing"
					class:active-player={player.id === active.id}
					role="listitem"
					data-player-stand={player.id}
					data-credits={player.credits}
				>
					<span class="hull">
						<ShipToken hull={player.hull} color={liveryFor(player.hull)} size={22} />
					</span>
					<span class="callsign">{callsign(player)}</span>
					{#if player.inBlackHole}
						<span class="badge trap">EVENT HORIZON</span>
					{/if}
					<span class="credits mono">{player.credits.toLocaleString('en-US')} CR</span>
				</div>
			{/each}
		</div>
	{/if}

	<DiceTray dice={game.dice} />

	<!-- Primary action -->
	<div class="actions">
		{#if phase === 'await-roll'}
			<Button
				class="h-11 w-full text-sm font-semibold tracking-[0.14em]"
				onclick={() => game.roll()}
				disabled={busy}
				data-testid="roll-dice"
			>
				{trapped ? 'ROLL DOUBLES TO ESCAPE' : 'ROLL DICE'}
			</Button>
			{#if trapped}
				<Button
					variant="outline"
					class="h-11 w-full border-[color:var(--signal-amber)] text-[color:var(--signal-amber)] hover:bg-[color:var(--signal-amber)]/10 hover:text-[color:var(--signal-amber)]"
					onclick={() => game.burnFuel()}
					disabled={busy}
					data-testid="burn-fuel"
				>
					BURN {FUEL_COST} CR THRUSTER FUEL
				</Button>
			{/if}
		{:else}
			<Button
				class="h-11 w-full text-sm font-semibold tracking-[0.14em]"
				onclick={() => game.endTurnAction()}
				disabled={busy}
				data-testid="end-turn"
			>
				END TURN
			</Button>
		{/if}
	</div>

	<!-- Mission dispatch log -->
	<div class="log" aria-label="Mission dispatch log">
		{#each recentLog as line (line.id)}
			<p class="log-line {toneClass[line.tone] ?? ''}">{line.text}</p>
		{/each}
	</div>

	<div class="utility">
		<Button
			variant="outline"
			class="h-11 px-4 border-[color:var(--border-strong)] text-[color:var(--muted-foreground)] hover:text-foreground"
			onclick={() => game.newGame()}
		>
			NEW MISSION
		</Button>
	</div>
</Card>

<style>
	.deck-card {
		border-color: var(--border-strong);
		background:
			linear-gradient(180deg, rgba(75, 225, 255, 0.04), transparent 26%),
			var(--card);
		box-shadow:
			0 18px 50px rgba(0, 0, 0, 0.65),
			inset 0 1px 0 rgba(233, 238, 251, 0.09);
	}

	.micro-label {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.22em;
		color: var(--foreground);
	}

	.mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	.micro {
		font-size: 10px;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.standings {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.standing {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 8px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--muted);
		min-height: 34px;
	}

	.standing.active-player {
		border-color: color-mix(in srgb, var(--signal-ion) 55%, var(--border));
		background: color-mix(in srgb, var(--signal-ion) 8%, var(--muted));
		box-shadow: inset 0 0 12px rgba(75, 225, 255, 0.08);
	}

	.hull {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		flex: 0 0 auto;
	}

	.callsign {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 12px;
		letter-spacing: 0.08em;
	}

	.badge.trap {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--signal-crimson);
		border: 1px solid color-mix(in srgb, var(--signal-crimson) 55%, transparent);
		border-radius: 4px;
		padding: 1px 5px;
		animation: trap-blink 1.6s ease-in-out infinite;
	}

	@keyframes trap-blink {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.55;
		}
	}

	.credits {
		margin-left: auto;
		font-size: 12px;
		color: var(--signal-mint);
	}

	.actions {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.log {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-height: 44px;
		max-height: 84px;
		overflow-y: auto;
		padding: 6px 8px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: rgba(6, 10, 19, 0.7);
	}

	.log-line {
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.45;
		letter-spacing: 0.04em;
		color: var(--muted-foreground);
	}

	.utility {
		display: flex;
		justify-content: flex-end;
	}

	@media (prefers-reduced-motion: reduce) {
		.badge.trap {
			animation: none;
		}
	}
</style>