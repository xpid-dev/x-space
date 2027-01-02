<script lang="ts">
	import { prefersReducedMotion } from "$lib/motion/capabilities";
	import { gameStore } from "$lib/stores/game.svelte";
	import HullMark from "../board/HullMark.svelte";

	/**
	 * M3 hotseat handoff cue (docs/4-milestone-twists.md §4): non-intrusive
	 * banner — pointer-events pass through to the board, auto-dismisses
	 * after the hold beat, and collapses to an instant swap under
	 * prefers-reduced-motion.
	 */
	const IN_MS = 320;
	const HOLD_MS = 1500;
	const OUT_MS = 260;

	const game = $derived(gameStore.game);
	const player = $derived.by(() => {
		const c = gameStore.handoff;
		if (!c || !game) return null;
		return game.players.find((p) => p.id === c.playerId) ?? null;
	});

	let visible = $state(false);
	let phase = $state<"in" | "hold" | "out">("in");
	let lastSeq = -1;

	$effect(() => {
		const current = gameStore.handoff;
		if (!current || current.seq === lastSeq) return;
		lastSeq = current.seq;
		visible = true;

		const timers: ReturnType<typeof setTimeout>[] = [];
		const clear = () => {
			for (const t of timers) clearTimeout(t);
		};

		if (prefersReducedMotion()) {
			phase = "hold";
			timers.push(setTimeout(() => gameStore.dismissHandoff(), HOLD_MS));
		} else {
			phase = "in";
			timers.push(
				setTimeout(() => {
					phase = "hold";
				}, IN_MS),
			);
			timers.push(
				setTimeout(() => {
					phase = "out";
				}, IN_MS + HOLD_MS),
			);
			timers.push(
				setTimeout(() => {
					gameStore.dismissHandoff();
				}, IN_MS + HOLD_MS + OUT_MS),
			);
		}
		return clear;
	});
</script>

{#if visible && player}
	<div
		class="handoff"
		class:handoff-hold={phase === "hold"}
		class:handoff-out={phase === "out"}
		data-handoff={phase}
		data-handoff-player={player.id}
		style="--livery: {player.livery}"
		role="status"
	>
		<span class="handoff-bar" aria-hidden="true"></span>
		<span class="handoff-mark" aria-hidden="true">
			<HullMark hull={player.hull} livery={player.livery} size={26} />
		</span>
		<span class="handoff-copy">
			<span class="handoff-kicker">COMMAND TRANSFERRED</span>
			<span class="handoff-name">{player.name} ASSUMES CONTROL</span>
		</span>
		<button
			type="button"
			class="handoff-dismiss"
			aria-label="Dismiss handoff banner"
			onclick={() => gameStore.dismissHandoff()}
		>
			<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
				<path d="M2 2 L10 10 M10 2 L2 10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
			</svg>
		</button>
	</div>
{/if}

<style>
	/* Non-intrusive: the banner never captures board input. */
	.handoff {
		position: fixed;
		top: 14px;
		left: 50%;
		z-index: 35;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 12px 8px 10px;
		border-radius: 10px;
		background:
			linear-gradient(160deg, rgba(233, 238, 251, 0.06), transparent 40%),
			var(--surface-elevated);
		border: 1px solid var(--border-strong);
		border-left: 3px solid var(--livery);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 14px 34px rgba(0, 0, 0, 0.55);
		pointer-events: none;
		transform: translate(-50%, -140%);
		opacity: 0;
		transition:
			transform 320ms cubic-bezier(0.22, 1.24, 0.36, 1),
			opacity 260ms ease;
	}

	.handoff-hold {
		transform: translate(-50%, 0);
		opacity: 1;
	}

	.handoff-out {
		transform: translate(-50%, -140%);
		opacity: 0;
		transition:
			transform 260ms cubic-bezier(0.45, 0, 0.85, 0.4),
			opacity 220ms ease-in;
	}

	.handoff-bar {
		width: 3px;
		align-self: stretch;
		border-radius: 2px;
		background: var(--livery);
		box-shadow: 0 0 8px color-mix(in srgb, var(--livery) 60%, transparent);
	}

	.handoff-mark {
		display: inline-flex;
		filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.5));
	}

	.handoff-copy {
		display: grid;
		gap: 1px;
	}

	.handoff-kicker {
		font-family: var(--font-mono);
		font-size: 8.5px;
		letter-spacing: 0.24em;
		color: var(--micro-foreground);
	}

	.handoff-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 12px;
		letter-spacing: 0.1em;
		color: var(--livery);
		white-space: nowrap;
	}

	/* Only the dismiss control is interactive. QA-8: full 44px touch target
	   (icon stays compact; negative margins keep the banner slim). */
	.handoff-dismiss {
		pointer-events: auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		margin: -6px -6px -6px 0;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--muted);
		color: var(--muted-foreground);
	}

	.handoff-dismiss:hover {
		color: var(--foreground);
		border-color: var(--border-strong);
	}

	@media (prefers-reduced-motion: reduce) {
		.handoff {
			transition: none;
		}
	}
</style>
