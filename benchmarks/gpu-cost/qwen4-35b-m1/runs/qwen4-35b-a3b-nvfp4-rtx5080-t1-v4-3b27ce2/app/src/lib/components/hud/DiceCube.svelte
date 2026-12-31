<script lang="ts">
	/**
	 * One physical CSS 3D die: six pip faces on a `preserve-3d` cube, tumbling
	 * via the Web Animations API and settling cleanly on the rolled face with
	 * a landing recoil. Reduced motion snaps to the settled face (the global
	 * CSS kill-switch also flattens the recoil).
	 */
	import type { DieValue } from '$lib/engine/types';

	let {
		face,
		tumbling,
		tumbleKey,
		durationMs,
	}: {
		face: DieValue;
		tumbling: boolean;
		tumbleKey: number;
		durationMs: number;
	} = $props();

	/** Cube rotation that brings each face to the viewer (opposite faces sum to 7). */
	const LANDING: Record<DieValue, { x: number; y: number }> = {
		1: { x: 0, y: 0 },
		2: { x: -90, y: 0 },
		3: { x: 0, y: -90 },
		4: { x: 0, y: 90 },
		5: { x: 90, y: 0 },
		6: { x: 0, y: 180 },
	};

	const PIPS: Record<DieValue, ReadonlyArray<readonly [number, number]>> = {
		1: [[1, 1]],
		2: [
			[0, 0],
			[2, 2],
		],
		3: [
			[0, 0],
			[1, 1],
			[2, 2],
		],
		4: [
			[0, 0],
			[0, 2],
			[2, 0],
			[2, 2],
		],
		5: [
			[0, 0],
			[0, 2],
			[1, 1],
			[2, 0],
			[2, 2],
		],
		6: [
			[0, 0],
			[1, 0],
			[2, 0],
			[0, 2],
			[1, 2],
			[2, 2],
		],
	};

	const FACES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];

	const landing = $derived(LANDING[face]);
	const landingTransform = $derived(`rotateX(${landing.x}deg) rotateY(${landing.y}deg)`);

	let orient = $state<HTMLDivElement | null>(null);

	$effect(() => {
		const node = orient;
		if (!node || !tumbling) return;
		const spins = 2 + (tumbleKey % 3);
		const anim = node.animate(
			[
				{
					transform: `rotateX(${landing.x + 360 * spins}deg) rotateY(${landing.y - 360 * (spins + 1)}deg) rotateZ(${200 * spins}deg) scale(0.82)`,
					easing: 'cubic-bezier(0.3, 0.1, 0.4, 1)',
				},
				{
					transform: `rotateX(${landing.x + 120 * (spins - 1)}deg) rotateY(${landing.y - 140 * spins}deg) rotateZ(60deg) scale(1.06)`,
					offset: 0.72,
					easing: 'cubic-bezier(0.35, 0.1, 0.3, 1)',
				},
				{ transform: landingTransform },
			],
			{ duration: durationMs },
		);
		return () => anim.cancel();
	});
</script>

{#key tumbleKey}
	<div class="cube-orient" bind:this={orient} style:transform={landingTransform}>
		{#each FACES as f (f)}
			<div class="cube-face cube-face-{f}">
				{#each PIPS[f] as pip (pip)}
					<i
						class="cube-pip"
						class:cube-pip-accent={f === 1}
						style:grid-row={`${pip[0] + 1}`}
						style:grid-column={`${pip[1] + 1}`}
					></i>
				{/each}
			</div>
		{/each}
	</div>
{/key}

<style>
	.cube-orient {
		position: relative;
		width: var(--dice-size);
		height: var(--dice-size);
		transform-style: preserve-3d;
		animation: cube-recoil 200ms ease-out;
		animation-delay: v-bind('`${durationMs}ms`');
		will-change: transform;
	}

	@keyframes cube-recoil {
		0% {
			scale: 1;
		}
		45% {
			scale: 1.09;
		}
		100% {
			scale: 1;
		}
	}

	.cube-face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 14%;
		background:
			linear-gradient(160deg, rgba(233, 238, 251, 0.1), rgba(233, 238, 251, 0) 42%),
			var(--surface-elevated);
		border: 1px solid var(--border-strong);
		border-radius: calc(var(--dice-size) * 0.16);
		backface-visibility: hidden;
		box-shadow: inset 0 0 8px rgba(0, 0, 0, 0.55);
	}

	.cube-face-1 {
		transform: translateZ(calc(var(--dice-size) / 2));
	}
	.cube-face-6 {
		transform: rotateY(180deg) translateZ(calc(var(--dice-size) / 2));
	}
	.cube-face-3 {
		transform: rotateY(90deg) translateZ(calc(var(--dice-size) / 2));
	}
	.cube-face-4 {
		transform: rotateY(-90deg) translateZ(calc(var(--dice-size) / 2));
	}
	.cube-face-2 {
		transform: rotateX(90deg) translateZ(calc(var(--dice-size) / 2));
	}
	.cube-face-5 {
		transform: rotateX(-90deg) translateZ(calc(var(--dice-size) / 2));
	}

	.cube-pip {
		width: 62%;
		height: 62%;
		place-self: center;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 6px rgba(75, 225, 255, 0.75);
	}

	.cube-pip-accent {
		background: var(--signal-amber);
		box-shadow: 0 0 6px rgba(255, 184, 77, 0.75);
	}

	@media (prefers-reduced-motion: reduce) {
		.cube-orient {
			animation: none;
		}
	}
</style>