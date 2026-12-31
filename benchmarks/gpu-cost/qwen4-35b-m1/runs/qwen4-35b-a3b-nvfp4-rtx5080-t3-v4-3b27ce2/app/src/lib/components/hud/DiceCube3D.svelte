<script lang="ts">
	import { choreography } from '../../stores/choreography.svelte';

	let { value }: { value: number | null } = $props();

	let cubeEl = $state<HTMLElement | null>(null);
	const phase = $derived(choreography.dicePhase);
	const seq = $derived(choreography.diceSeq);

	/** Cube orientation that presents each face value to the viewer. */
	const ORIENT: Record<number, { rx: number; ry: number }> = {
		1: { rx: 0, ry: 0 },
		2: { rx: 90, ry: 0 },
		3: { rx: 0, ry: -90 },
		4: { rx: 0, ry: 90 },
		5: { rx: -90, ry: 0 },
		6: { rx: 0, ry: 180 },
	};

	/** Pip layouts on a 3×3 grid (positions 1–9, row-major). */
	const PIPS: Record<number, readonly number[]> = {
		1: [5],
		2: [1, 9],
		3: [1, 5, 9],
		4: [1, 3, 7, 9],
		5: [1, 3, 5, 7, 9],
		6: [1, 3, 4, 6, 7, 9],
	};

	const faces = [1, 2, 3, 4, 5, 6];

	$effect(() => {
		const el = cubeEl;
		// Re-run on every roll (seq) and phase change.
		void seq;
		if (!el) return;
		if (value === null) {
			// Idle tray: drop any leftover settle transform so the dormant pose shows.
			el.style.transform = "";
			return;
		}
		const orient = ORIENT[value];
		if (!orient) return;

		if (phase !== 'tumbling' || choreography.reducedMotion) {
			el.style.transform = `rotateX(${orient.rx}deg) rotateY(${orient.ry}deg)`;
			return;
		}

		const startRx = orient.rx - 720 - Math.random() * 360;
		const startRy = orient.ry + 540 + Math.random() * 360;
		const startRz = (Math.random() - 0.5) * 240;
		const endRx = orient.rx + 720;
		const endRy = orient.ry + 720;
		const animation = el.animate(
			[
				{
					transform: `rotateX(${startRx}deg) rotateY(${startRy}deg) rotateZ(${startRz}deg) scale(0.92)`,
					offset: 0,
					easing: 'cubic-bezier(0.3, 0.1, 0.4, 1)',
				},
				{
					transform: `rotateX(${startRx + 420}deg) rotateY(${startRy + 300}deg) rotateZ(${startRz + 200}deg) scale(1.08)`,
					offset: 0.62,
					easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)',
				},
				{
					transform: `rotateX(${endRx}deg) rotateY(${endRy}deg) rotateZ(0deg) scale(1)`,
					offset: 1,
				},
			],
			{ duration: 680, fill: 'forwards' },
		);
		animation.finished
			.then(() => {
				el.style.transform = `rotateX(${orient.rx}deg) rotateY(${orient.ry}deg)`;
				animation.cancel();
			})
			.catch(() => {
				// Animation was cancelled by a newer roll or unmount — nothing to settle.
			});
		return () => animation.cancel();
	});
</script>

<div class="dice-cube-wrap" class:idle={value === null} bind:this={cubeEl}>
	{#each faces as face (face)}
		<div class="cube-face face-{face}">
			<div class="pip-grid">
				{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as cell (cell)}
					<span class="pip-slot">
						{#if PIPS[face]?.includes(cell + 1)}<span class="pip"></span>{/if}
					</span>
				{/each}
			</div>
			<span class="face-num">{face}</span>
		</div>
	{/each}
</div>

<style>
	.dice-cube-wrap {
		position: relative;
		width: var(--die-size, 52px);
		height: var(--die-size, 52px);
		transform-style: preserve-3d;
		will-change: transform;
		transition:
			opacity 220ms ease,
			filter 220ms ease;
	}

	/* Dormant pose before the first roll of a turn — never reads as a settled result. */
	.dice-cube-wrap.idle {
		opacity: 0.42;
		filter: saturate(0.4) brightness(0.72);
		transform: rotateX(-18deg) rotateY(30deg);
	}

	.idle .pip {
		opacity: 0.22;
	}

	.idle .face-num {
		display: none;
	}

	.cube-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background:
			radial-gradient(80% 80% at 30% 20%, rgba(233, 238, 251, 0.09) 0%, transparent 55%),
			linear-gradient(160deg, var(--surface-bezel) 0%, var(--surface-elevated) 100%);
		box-shadow:
			inset 0 0 10px rgba(0, 0, 0, 0.55),
			inset 0 1px 0 rgba(233, 238, 251, 0.1);
		backface-visibility: hidden;
	}

	/* Cube half-size offsets: faces sit at ±50% of the die size. */
	.face-1 {
		transform: rotateY(0deg) translateZ(calc(var(--die-size, 52px) / 2));
	}
	.face-6 {
		transform: rotateY(180deg) translateZ(calc(var(--die-size, 52px) / 2));
	}
	.face-3 {
		transform: rotateY(90deg) translateZ(calc(var(--die-size, 52px) / 2));
	}
	.face-4 {
		transform: rotateY(-90deg) translateZ(calc(var(--die-size, 52px) / 2));
	}
	.face-5 {
		transform: rotateX(90deg) translateZ(calc(var(--die-size, 52px) / 2));
	}
	.face-2 {
		transform: rotateX(-90deg) translateZ(calc(var(--die-size, 52px) / 2));
	}

	.pip-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		width: 76%;
		height: 76%;
	}

	.pip-slot {
		display: grid;
		place-items: center;
	}

	.pip {
		width: 62%;
		height: 62%;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow:
			0 0 6px rgba(75, 225, 255, 0.65),
			inset 0 -1px 2px rgba(0, 0, 0, 0.4);
	}

	.face-num {
		position: absolute;
		right: 9%;
		bottom: 5%;
		font-family: var(--font-mono);
		font-size: calc(var(--die-size, 52px) * 0.19);
		font-weight: 700;
		color: var(--signal-amber);
		font-variant-numeric: tabular-nums;
		opacity: 0.9;
	}
</style>