<script lang="ts">
	import { FACE_ROTATION, facePlacementTransform } from '$lib/dieFaces';
	// Physical CSS 3D cube die. Faces: front 3, right 2, back 6, left 5, top 1, bottom 4.
	// Display rotation is the inverse of each face's placement (see $lib/dieFaces).

	let {
		face,
		tumbling = false,
		reducedMotion = false,
	}: { face: number; tumbling?: boolean; reducedMotion?: boolean } = $props();

	const [rx, ry] = $derived(FACE_ROTATION[face] ?? [0, 0]);
	const transform = $derived(
		reducedMotion || !tumbling
			? `rotateX(${rx}deg) rotateY(${ry}deg)`
			: `rotateX(${rx + 720}deg) rotateY(${ry + 720}deg)`,
	);
	const faces = [1, 2, 3, 4, 5, 6].map((value) => ({ value, transform: facePlacementTransform(value) }));

	function pipPositions(value: number): [number, number][] {
		const a = 14;
		const b = 26;
		const c = 38;
		switch (value) {
			case 1:
				return [[b, b]];
			case 2:
				return [
					[a, a],
					[c, c],
				];
			case 3:
				return [
					[a, a],
					[b, b],
					[c, c],
				];
			case 4:
				return [
					[a, a],
					[a, c],
					[c, a],
					[c, c],
				];
			case 5:
				return [
					[a, a],
					[a, c],
					[b, b],
					[c, a],
					[c, c],
				];
			default:
				return [
					[a, a],
					[a, b],
					[a, c],
					[c, a],
					[c, b],
					[c, c],
				];
		}
	}
</script>

<div class="die-stage" role="img" aria-label="Die showing {face}">
	<div class="die-cube {tumbling && !reducedMotion ? 'tumbling' : ''}" style:transform>
		{#each faces as f (f.value)}
			<div class="die-face" style:transform={f.transform}>
				{#each pipPositions(f.value) as [x, y] (x + '-' + y)}
					<span class="pip" style="left: {x}px; top: {y}px"></span>
				{/each}
			</div>
		{/each}
	</div>
</div>

<style>
	.die-stage {
		perspective: 420px;
		width: 52px;
		height: 52px;
		display: grid;
		place-items: center;
	}
	.die-cube {
		position: relative;
		width: 52px;
		height: 52px;
		transform-style: preserve-3d;
		transition: transform 220ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
	}
	.die-cube.tumbling {
		animation: tumble 700ms linear;
	}
	.die-face {
		position: absolute;
		inset: 0;
		background: linear-gradient(145deg, #16233b, #0a101d 70%);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.14);
		backface-visibility: hidden;
	}
	.pip {
		position: absolute;
		width: 9px;
		height: 9px;
		margin: -4.5px 0 0 -4.5px;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 5px color-mix(in srgb, var(--signal-ion) 70%, transparent);
	}
	@keyframes tumble {
		0% { rotate: 0deg; }
		25% { rotate: 90deg; }
		50% { rotate: 180deg; }
		75% { rotate: 270deg; }
		100% { rotate: 360deg; }
	}
	@media (prefers-reduced-motion: reduce) {
		.die-cube { transition: none; animation: none; }
	}
</style>
