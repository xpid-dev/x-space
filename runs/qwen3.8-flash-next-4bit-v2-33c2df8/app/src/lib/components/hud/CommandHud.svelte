<script lang="ts">
	import { boardAt, FUEL_ESCAPE_COST } from '$lib/engine/board';
	import { currentPlayer, hasEscapeThrusters, isHeld } from '$lib/engine/game';
	import { currentRound, siegeScale } from '$lib/engine/economy';
	import { TURN_LIMIT_ROUNDS } from '$lib/engine/cards';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import SoundToggle from './SoundToggle.svelte';
	import { sfx } from '$lib/audio/sfx';
	import type { GameSession } from '$lib/stores/session.svelte';
	import type { GameState } from '$lib/engine/types';

	let { session, game }: { session: GameSession; game: GameState } = $props();

	const active = $derived(currentPlayer(game));
	const held = $derived(isHeld(game));
	const rollPhase = $derived(game.phase === 'roll');
	const log = $derived(game.log.slice(-7).reverse());
	const thrusters = $derived(held && hasEscapeThrusters(game));
	const round = $derived(game.modifiers.turnLimit ? currentRound(game) : 0);
	/** Live Sector-Siege clock — the standard-rules rent escalation, shown transparently. */
	const siege = $derived(siegeScale(game));

	const DICE_FACES = ['\u2680', '\u2681', '\u2682', '\u2683', '\u2684', '\u2685'];

	const diceText = $derived(
		game.dice
			? `${DICE_FACES[game.dice[0] - 1]} ${DICE_FACES[game.dice[1] - 1]} — rolled ${game.dice[0] + game.dice[1]}`
			: '2d6 ready',
	);

	const status = $derived.by(() => {
		if (held) {
			return hasEscapeThrusters(game)
				? `Event Horizon holds — roll doubles, burn ${FUEL_ESCAPE_COST} ₡ fuel, or spend your Thrusters card`
				: `Event Horizon holds — roll doubles, or burn ${FUEL_ESCAPE_COST} ₡ fuel`;
		}
		const m = game.lastMove;
		if (!m) return 'Roll to move';
		const last = m.path[m.path.length - 1];
		const destination = last === undefined ? null : boardAt(last);
		switch (m.kind) {
			case 'held':
				return 'Drift attempt failed — the Event Horizon still holds';
			case 'escape':
				return `Broke for open space${destination ? ` — ${destination.name}` : ''}`;
			case 'trapped':
				return 'Locked in the Event Horizon';
			default:
				return destination ? `Advanced ${m.path.length} spaces → ${destination.name}` : 'Advanced';
		}
	});
</script>

<div class="hud" data-testid="command-hud">
	<header class="hud-row top-row">
		<span class="ship-chip" style={`--ship: ${active.color}`}>
			<span class="crest" aria-hidden="true">{active.icon}</span>
			<i class="pip" style={`background: ${active.color}`}></i>
			{active.name}
		</span>
		<span class="hud-right">
			<span class="credits" data-testid="hud-credits" data-credits={active.credits}>
				{active.credits.toLocaleString('en-US')} ₡
			</span>
			<!-- Persistent Mute / Unmute toggle (docs/5-milestone-polish.md §3). -->
			<SoundToggle compact />
		</span>
	</header>

	<div class="hud-row dice-row">
		<Badge variant="outline" class="dice-badge" data-testid="dice-value">{diceText}</Badge>
		<span class="status">{status}</span>
	</div>

	<div class="hud-row action-row">
		<Button
			variant="ghost"
			size="sm"
			class="manual-btn"
			data-testid="help-open-hud"
			onclick={() => session.openHelp()}
		>
			Manual
		</Button>
		{#if rollPhase}
			{#if held}
				{#if thrusters}
					<Button
						variant="secondary"
						size="sm"
						data-testid="thrusters-escape"
						onclick={() => session.useThrusters()}
					>
						Escape Thrusters — free
					</Button>
				{/if}
				<Button
					variant="destructive"
					size="sm"
					data-testid="fuel-escape"
					onclick={() => session.payFuel()}
				>
					Burn fuel {FUEL_ESCAPE_COST} ₡
				</Button>
			{/if}
			<Button size="sm" data-testid="roll-dice" onclick={() => {
				sfx.play('dice'); // dice rattle under the (already-settled) move
				session.roll();
			}}>
				Roll Dice
			</Button>
		{:else if game.prompt === null}
			<Button variant="secondary" size="sm" data-testid="end-turn" onclick={() => session.endTurn()}>
				End Turn
			</Button>
		{:else}
			<span class="awaiting" data-testid="awaiting-hint">⚠ Awaiting your orders…</span>
		{/if}
		<span class="turn-tag" data-testid="turn-tag">
			Turn {game.turn}{#if round > 0}{" · "}Round {round}/{TURN_LIMIT_ROUNDS}{:else if siege > 1}{" · "}Siege ×{siege.toFixed(2)}{/if}
		</span>
	</div>

	<div class="hud-row log-row">
		<ScrollArea class="log-scroll">
			<ol>
				{#if log.length === 0}
					<li class="tone-info">Flight deck quiet — telemetry will stream here.</li>
				{:else}
					{#each log as entry (entry.id)}
						<li class="tone-{entry.tone}">{entry.text}</li>
					{/each}
				{/if}
			</ol>
		</ScrollArea>
	</div>
</div>

<style>
	/* The command module fills the board's central 6×6 void. */
	.hud {
		height: 100%;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		padding: clamp(0.6rem, 1.6vw, 1rem);
		border-radius: 10px;
		border: 1px solid color-mix(in oklab, var(--ring) 45%, transparent);
		background:
			linear-gradient(180deg, color-mix(in oklab, var(--primary) 5%, transparent), transparent 40%),
			#0b1120;
		box-shadow:
			inset 0 0 22px rgba(45, 212, 191, 0.05),
			0 0 30px rgba(0, 0, 0, 0.5);
	}
	.hud-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 0;
	}
	.top-row {
		justify-content: space-between;
	}
	.ship-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		font-family: var(--font-data);
		font-weight: 700;
		font-size: 0.82rem;
		letter-spacing: 0.08em;
	}
	.crest {
		color: color-mix(in oklab, var(--ship) 78%, white);
		text-shadow: 0 0 9px color-mix(in oklab, var(--ship) 60%, transparent);
	}
	.pip {
		width: 9px;
		height: 9px;
		border-radius: 9999px;
		box-shadow: 0 0 8px color-mix(in oklab, var(--ship) 80%, transparent);
	}
	.credits {
		font-family: var(--font-data);
		font-size: 0.82rem;
		font-weight: 700;
		color: var(--primary);
		text-shadow: 0 0 10px color-mix(in oklab, var(--primary) 60%, transparent);
	}
	.hud-right {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		margin-inline-start: auto;
	}
	.dice-row {
		flex-wrap: wrap;
	}
	.dice-badge {
		font-family: var(--font-data);
		letter-spacing: 0.08em;
	}
	.status {
		font-size: 0.72rem;
		color: var(--muted-foreground);
	}
	.action-row {
		flex-wrap: wrap;
		row-gap: 0.35rem;
	}
	.action-row > :global(.manual-btn) {
		margin-inline-end: auto;
		font-size: 0.68rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--muted-foreground) 80%, white);
	}
	.awaiting {
		margin-inline-start: auto;
		font-family: var(--font-data);
		font-size: 0.68rem;
		color: #fbbf24;
		letter-spacing: 0.06em;
	}
	.turn-tag {
		margin-inline-start: auto;
		font-family: var(--font-data);
		font-size: 0.68rem;
		color: var(--muted-foreground);
		white-space: nowrap;
	}
	.log-row {
		flex: 1;
		min-height: 0;
		display: block;
		border-top: 1px dashed color-mix(in oklab, var(--ring) 24%, transparent);
		padding-top: 0.45rem;
	}
	.log-row .log-scroll {
		max-height: 100%;
		max-width: 100%;
		overflow-y: auto;
	}
	.log-row :global(ol) {
		font-family: var(--font-data);
		font-size: 0.68rem;
		line-height: 1.55;
		display: flex;
		flex-direction: column;
		gap: 0.18rem;
	}
	.tone-info {
		color: color-mix(in oklab, var(--muted-foreground) 85%, white);
	}
	.tone-gain {
		color: #4ade80;
	}
	.tone-warp {
		color: #2dd4bf;
	}
	.tone-danger {
		color: #fb7185;
	}
</style>
