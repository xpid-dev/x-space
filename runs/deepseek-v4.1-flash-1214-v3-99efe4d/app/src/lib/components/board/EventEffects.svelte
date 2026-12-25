<script lang="ts">
	import { Portal } from "bits-ui";
	import { untrack } from "svelte";
	import { BLACK_HOLE_INDEX } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import type { GraphicsMode } from "$lib/stores/graphicsPrefs";
	import { mountCueAnchor, startCueAnimation } from "./cueMotion";
	import { type EffectCue, planEffects } from "./effectPlan";
	import { gridCellForSpace } from "./layout";
	import { buildMoveTiming, NO_MOVE_TIMING } from "./tokenMotion";

	let {
		gameState,
		moveId,
		mode,
		reducedMotion,
	}: {
		gameState: GameState;
		moveId: number;
		mode: GraphicsMode;
		reducedMotion: boolean;
	} = $props();

	let watermark = $state(untrack(() => moveId));
	let activeCues = $state.raw<EffectCue[]>([]);
	const runningAnimations = new Map<string, Animation>();

	const timing = $derived(
		gameState.lastMove ? buildMoveTiming(gameState.lastMove, mode === "enhanced") : NO_MOVE_TIMING,
	);
	const plan = $derived(
		planEffects({
			move: gameState.lastMove,
			players: gameState.players,
			phase: gameState.phase,
			mode,
			reducedMotion,
			timing,
			moveId,
			watermark,
		}),
	);

	function removeCue(id: string): void {
		activeCues = activeCues.filter((cue) => cue.id !== id);
	}

	/**
	 * One-shot cues portal above modal scrims (z-50) so event feedback stays
	 * visible when landing immediately opens Buy/Upgrade/Card/Takeover chrome.
	 */
	function anchorCue(node: HTMLElement, space: number): { destroy: () => void } {
		return { destroy: mountCueAnchor(node, space) };
	}

	function animateCue(node: HTMLElement, cue: EffectCue): { destroy: () => void } {
		const animation = startCueAnimation(node, cue);
		if (!animation) {
			queueMicrotask(() => removeCue(cue.id));
			return { destroy: () => {} };
		}
		runningAnimations.set(cue.id, animation);
		animation.onfinish = () => {
			runningAnimations.delete(cue.id);
			removeCue(cue.id);
		};
		return {
			destroy: () => {
				animation.onfinish = null;
				animation.cancel();
				runningAnimations.delete(cue.id);
			},
		};
	}

	$effect(() => {
		const next = plan;
		if (next.nextWatermark <= watermark) return;
		const incoming = next.cues;
		untrack(() => {
			if (incoming.length > 0) {
				activeCues = [...activeCues, ...incoming];
			}
		});
		watermark = next.nextWatermark;
	});

	$effect(() => {
		const allowed = mode === "enhanced" && !reducedMotion;
		if (allowed) return;
		untrack(() => {
			activeCues = [];
			for (const animation of runningAnimations.values()) {
				animation.onfinish = null;
				animation.cancel();
			}
			runningAnimations.clear();
		});
	});

	$effect(() => {
		return () => {
			for (const animation of runningAnimations.values()) {
				animation.onfinish = null;
				animation.cancel();
			}
			runningAnimations.clear();
		};
	});

	const vortexCell = gridCellForSpace(BLACK_HOLE_INDEX);
</script>

{#if mode === "enhanced" && !reducedMotion}
	{#if plan.vortex}
		<div
			class="event-effect vortex-layer"
			data-effect="event-horizon-vortex"
			data-testid="black-hole-vortex"
			style:grid-row={vortexCell.row}
			style:grid-column={vortexCell.col}
			aria-hidden="true"
		>
			<span class="vortex-ring vortex-ring-a"></span>
			<span class="vortex-ring vortex-ring-b"></span>
			<span class="vortex-ring vortex-ring-c"></span>
			<span class="vortex-core"></span>
		</div>
	{/if}
	{#if activeCues.length > 0}
		<Portal to="body">
			<div class="effect-cue-layer" aria-hidden="true">
				{#each activeCues as cue (cue.id)}
					<div
						class="event-effect cue-anchor effect-{cue.kind}"
						data-effect={cue.kind}
						use:anchorCue={cue.space}
						use:animateCue={cue}
						aria-hidden="true"
					>
						{#if cue.kind === "earth-flyby"}
							<span class="earth-badge" data-testid="earth-flyby-badge">{cue.label}</span>
						{:else if cue.kind === "wormhole-warp"}
							<span class="warp-streaks"></span>
							<span class="warp-core"></span>
						{:else}
							<span class="pull-ring"></span>
							<span class="pull-core"></span>
						{/if}
					</div>
				{/each}
			</div>
		</Portal>
	{/if}
{/if}

<style>
	.effect-cue-layer {
		position: fixed;
		inset: 0;
		z-index: 70;
		overflow: visible;
		pointer-events: none;
	}

	.event-effect {
		position: relative;
		z-index: 15;
		min-width: 0;
		min-height: 0;
		overflow: visible;
		pointer-events: none;
	}

	.event-effect.cue-anchor {
		position: absolute;
	}

	.vortex-layer {
		z-index: 11;
		display: grid;
		place-items: center;
		overflow: hidden;
		border-radius: inherit;
		background: radial-gradient(circle, rgba(129, 140, 248, 0.34), rgba(2, 6, 23, 0) 68%);
		mix-blend-mode: screen;
	}

	.vortex-ring {
		position: absolute;
		width: 72%;
		aspect-ratio: 1;
		border-radius: 999px;
		border: 2px solid transparent;
		border-top-color: rgba(165, 180, 252, 0.92);
		border-right-color: rgba(56, 189, 248, 0.55);
		filter: drop-shadow(0 0 7px rgba(129, 140, 248, 0.85));
		animation: vortex-spin 1.8s linear infinite;
	}

	.vortex-ring-a {
		width: 84%;
		border-top-color: rgba(196, 181, 253, 0.95);
		border-left-color: rgba(56, 189, 248, 0.5);
	}

	.vortex-ring-b {
		width: 58%;
		animation-duration: 1.25s;
		animation-direction: reverse;
		border-top-color: rgba(56, 189, 248, 0.8);
		border-bottom-color: rgba(192, 132, 252, 0.6);
	}

	.vortex-ring-c {
		width: 34%;
		animation-duration: 0.9s;
		border-top-color: rgba(224, 231, 255, 0.95);
		border-right-color: rgba(129, 140, 248, 0.8);
	}

	.vortex-core {
		width: 16%;
		aspect-ratio: 1;
		border-radius: 999px;
		background: radial-gradient(circle, rgba(224, 231, 255, 0.95), rgba(99, 102, 241, 0.35) 52%, transparent 72%);
		box-shadow: 0 0 18px rgba(165, 180, 252, 0.8);
		animation: vortex-pulse 1.7s ease-in-out infinite;
	}

	.effect-wormhole-warp {
		display: grid;
		place-items: center;
	}

	.warp-streaks {
		position: absolute;
		inset: -12%;
		border-radius: 999px;
		background:
			repeating-conic-gradient(
				from 0deg,
				rgba(186, 230, 253, 0) 0deg 10deg,
				rgba(125, 211, 252, 0.9) 12deg,
				rgba(186, 230, 253, 0) 15deg 30deg
			),
			radial-gradient(circle, rgba(224, 242, 254, 0.75), rgba(56, 189, 248, 0.2) 48%, transparent 70%);
		mask-image: radial-gradient(circle, transparent 24%, black 46%, transparent 84%);
		filter: drop-shadow(0 0 14px rgba(56, 189, 248, 0.95));
	}

	.warp-core {
		width: 48%;
		aspect-ratio: 1;
		border-radius: 999px;
		background: radial-gradient(circle, #ffffff 0%, rgba(186, 230, 253, 0.95) 28%, rgba(56, 189, 248, 0.4) 58%, transparent 76%);
		box-shadow:
			0 0 20px rgba(186, 230, 253, 0.95),
			0 0 42px rgba(56, 189, 248, 0.7);
	}

	.effect-black-hole-pull {
		display: grid;
		place-items: center;
	}

	.pull-ring {
		position: absolute;
		inset: 4%;
		border-radius: 999px;
		border: 3px solid rgba(165, 180, 252, 0.9);
		border-left-color: rgba(56, 189, 248, 0.3);
		border-bottom-color: rgba(192, 132, 252, 0.85);
		box-shadow:
			0 0 22px rgba(129, 140, 248, 0.75),
			inset 0 0 24px rgba(56, 189, 248, 0.35);
	}

	.pull-core {
		width: 30%;
		aspect-ratio: 1;
		border-radius: 999px;
		background: radial-gradient(circle, rgba(224, 231, 255, 0.9), rgba(79, 70, 229, 0.35) 48%, transparent 72%);
		box-shadow: 0 0 18px rgba(165, 180, 252, 0.85);
	}

	.effect-earth-flyby {
		display: grid;
		place-items: center;
	}

	.earth-badge {
		position: absolute;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		display: inline-flex;
		align-items: center;
		white-space: nowrap;
		padding: 0.18rem 0.42rem;
		border-radius: 999px;
		border: 1px solid rgba(253, 224, 71, 0.75);
		background: linear-gradient(150deg, rgba(253, 224, 71, 0.26), rgba(2, 6, 23, 0.92));
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: clamp(0.52rem, 1.2vw, 0.78rem);
		font-weight: 900;
		letter-spacing: 0.06em;
		color: rgb(254 240 138);
		text-shadow: 0 0 12px rgba(253, 224, 71, 0.75);
		box-shadow:
			0 0 18px rgba(253, 224, 71, 0.48),
			0 4px 12px rgba(0, 0, 0, 0.55);
	}

	@keyframes vortex-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes vortex-pulse {
		0%,
		100% {
			transform: scale(0.86);
			opacity: 0.7;
		}
		50% {
			transform: scale(1.18);
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.vortex-layer,
		.vortex-ring,
		.vortex-core {
			animation: none;
		}
		.event-effect {
			display: none;
		}
	}
</style>
