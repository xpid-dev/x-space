<script lang="ts">
	import type { GameState } from '$lib/engine/types';
	import { currentRound } from '$lib/engine/economy';
	import { TURN_LIMIT_ROUNDS } from '$lib/engine/cards';

	let { game }: { game: GameState } = $props();

	type Handoff = {
		key: string;
		name: string;
		color: string;
		icon: string;
		turn: number;
		round: number | null;
	};

	let toast = $state<Handoff | null>(null);

	/**
	 * Hotseat handoff beacon: whenever the ACTIVE pilot changes, a quiet
	 * notice slides up naming the pilot at the controls (with the round
	 * counter when Turn Limit is on). It never gates the roll — it fades on
	 * its own — and a fresh board mount stays silent because the HUD already
	 * names the active pilot.
	 */
	let lastKey: string | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		const g = game;
		const active = g.players[g.currentPlayerIndex];
		const key = `${g.turn}:${g.currentPlayerIndex}`;
		if (!active || key === lastKey) return;
		const first = lastKey === null;
		lastKey = key;
		if (first) return;
		toast = {
			key,
			name: active.name,
			color: active.color,
			icon: active.icon,
			turn: g.turn,
			round: g.modifiers.turnLimit ? currentRound(g) : null,
		};
		clearTimeout(timer);
		timer = setTimeout(() => (toast = null), 2400);
	});

	$effect(() => () => clearTimeout(timer));
</script>

<div class="handoff-anchor" role="status" aria-live="polite">
	{#key toast?.key}
		{#if toast}
			<div class="handoff" data-testid="handoff-toast" style={`--ship: ${toast.color}`}>
				<span class="glyph" aria-hidden="true">{toast.icon}</span>
				<span class="text">{toast.name} takes the controls</span>
				<span class="tag">
					Turn {toast.turn}{#if toast.round !== null} · Round {toast.round}/{TURN_LIMIT_ROUNDS}{/if}
				</span>
			</div>
		{/if}
	{/key}
</div>

<style>
	/* Anchored to the viewport centre-bottom so it reads on both the board
	   layout (desktop) and the stacked layout (tablet) without colliding
	   with the board ring or the command module. */
	.handoff-anchor {
		position: fixed;
		inset-inline: 0;
		bottom: 0.85rem;
		display: flex;
		justify-content: center;
		pointer-events: none;
		z-index: 70;
	}
	.handoff {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		max-width: min(92vw, 40rem);
		padding: 0.4rem 0.9rem;
		border-radius: 9999px;
		border: 1px solid color-mix(in oklab, var(--ship) 45%, transparent);
		background: color-mix(in oklab, #0b1120 88%, transparent);
		box-shadow:
			0 4px 24px rgba(0, 0, 0, 0.55),
			0 0 18px color-mix(in oklab, var(--ship) 22%, transparent);
		font-family: var(--font-data);
		font-size: 0.72rem;
		letter-spacing: 0.06em;
		color: color-mix(in oklab, white 88%, var(--ship));
		animation: handoff-in 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}
	.glyph {
		color: var(--ship);
		text-shadow: 0 0 9px color-mix(in oklab, var(--ship) 75%, transparent);
	}
	.text {
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.14em;
	}
	.tag {
		color: var(--muted-foreground);
		white-space: nowrap;
	}
	@keyframes handoff-in {
		from {
			opacity: 0;
			translate: 0 10px;
		}
		to {
			opacity: 1;
			translate: 0 0;
		}
	}
</style>
