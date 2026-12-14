<script lang="ts">
	import { game } from "$lib/stores/game.svelte";
	import { SHIP_COLORS } from "$lib/ship-colors";

	/**
	 * Hotseat turn-handoff banner (Milestone 3). Announces the incoming
	 * captain inside the topbar chrome — never overlaying tiles or buttons —
	 * whenever the active ship changes. One lifecycle animation (in → hold →
	 * out) driven by CSS; `prefers-reduced-motion` shows a static chip for the
	 * same beat, then unmounts instantly.
	 */
	const gameState = $derived(game.state);

	interface Handoff {
		id: number;
		name: string;
		color: string;
		glow: string;
	}

	let handoff = $state<Handoff | null>(null);
	let timer: ReturnType<typeof setTimeout> | null = null;

	/** Re-announce only when the active captain (or match generation) changes. */
	let announced = "";
	let generation = 0;
	let lastPhase = "";

	const LINGER_MS = 2600;

	$effect(() => {
		const current = gameState;
		if (!current) {
			handoff = null;
			announced = "";
			return;
		}
		if (current.phase === "victory" && lastPhase !== "victory") generation += 1;
		lastPhase = current.phase;

		const key = `${generation}:${current.currentPlayerIndex}:${current.turn}`;
		if (key === announced) return;
		announced = key;

		const player = current.players[current.currentPlayerIndex];
		if (!player) return;
		const ship = SHIP_COLORS[player.shipColor];
		handoff = { id: player.id, name: player.name, color: ship.css, glow: ship.glow };

		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			handoff = null;
			timer = null;
		}, LINGER_MS);
	});

	$effect(() => {
		return () => {
			if (timer) clearTimeout(timer);
		};
	});
</script>

{#if handoff}
	<div
		class="handoff"
		style="--ship: {handoff.color}; --ship-glow: {handoff.glow};"
		data-handoff={handoff.id}
		role="status"
	>
		<span class="handoff__dot" aria-hidden="true"></span>
		<span class="handoff__name">{handoff.name}</span>
		<span class="handoff__cue">to move</span>
	</div>
{/if}

<style>
	.handoff {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 3px 12px 3px 9px;
		border: 1px solid color-mix(in srgb, var(--ship) 55%, transparent);
		border-radius: 999px;
		background:
			radial-gradient(ellipse 80% 120% at 12% 50%, color-mix(in srgb, var(--ship) 16%, transparent), transparent 70%),
			oklch(0.17 0.03 262 / 0.9);
		box-shadow: 0 0 16px -6px var(--ship-glow);
		white-space: nowrap;
		opacity: 1;
	}

	.handoff__dot {
		width: 8px;
		height: 8px;
		border-radius: 999px;
		background: var(--ship);
		box-shadow: 0 0 8px var(--ship);
	}

	.handoff__name {
		font-size: 11.5px;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--ship);
	}

	.handoff__cue {
		font-size: 9px;
		font-weight: 600;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: oklch(0.66 0.03 250);
	}

	@media (prefers-reduced-motion: no-preference) {
		.handoff {
			animation: handoff-life 2.6s cubic-bezier(0.16, 1, 0.3, 1) both;
		}
	}

	@keyframes handoff-life {
		0% {
			opacity: 0;
			transform: translateY(-8px) scale(0.94);
		}
		9% {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
		86% {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
		100% {
			opacity: 0;
			transform: translateY(-5px) scale(0.97);
		}
	}
</style>