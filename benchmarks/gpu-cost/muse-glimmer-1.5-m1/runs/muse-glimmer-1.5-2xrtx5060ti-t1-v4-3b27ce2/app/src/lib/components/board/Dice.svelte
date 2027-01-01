<script lang="ts">
	interface Props {
		/** Settled face value 1–6. */
		value: number;
		rolling: boolean;
		size?: number;
	}

	let { value, rolling, size = 56 }: Props = $props();

	// Opposite faces sum to 7: 1↔6, 2↔5, 3↔4.
	const ORIENTATION: Record<number, { rx: number; ry: number }> = {
		1: { rx: 0, ry: 0 },
		2: { rx: -90, ry: 0 },
		3: { rx: 0, ry: -90 },
		4: { rx: 0, ry: 90 },
		5: { rx: 90, ry: 0 },
		6: { rx: 0, ry: 180 },
	};

	const orientation = $derived(ORIENTATION[value] ?? { rx: 0, ry: 0 });
	const half = $derived(size / 2);

	function pips(face: number): { x: number; y: number }[] {
		const layout: Record<number, [number, number][]> = {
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
				[2, 0],
				[0, 2],
				[2, 2],
			],
			5: [
				[0, 0],
				[2, 0],
				[1, 1],
				[0, 2],
				[2, 2],
			],
			6: [
				[0, 0],
				[2, 0],
				[0, 1],
				[2, 1],
				[0, 2],
				[2, 2],
			],
		};
		return (layout[face] ?? []).map(([col, row]) => ({
			x: 25 + col * 25,
			y: 25 + row * 25,
		}));
	}

	const FACES = $derived(
		[
			{ face: 1, axis: "rotateX(0deg)" },
			{ face: 6, axis: "rotateY(180deg)" },
			{ face: 3, axis: "rotateY(90deg)" },
			{ face: 4, axis: "rotateY(-90deg)" },
			{ face: 2, axis: "rotateX(90deg)" },
			{ face: 5, axis: "rotateX(-90deg)" },
		].map(({ face, axis }) => ({ face, transform: `${axis} translateZ(${half}px)` })),
	);
</script>

<div
	class="dice-scene"
	style="width:{size}px;height:{size}px;perspective:{size * 3}px"
	aria-label="Die showing {value}"
	role="img"
>
	<div
		class="dice-cube"
		class:rolling
		class:idle={!rolling}
		style="--size:{size}px;--rx:{orientation.rx}deg;--ry:{orientation.ry}deg"
	>
		{#each FACES as { face, transform } (face)}
			<div class="dice-face" style="transform:{transform}">
				<svg viewBox="0 0 75 75" width={size} height={size} aria-hidden="true">
					<rect x="2" y="2" width="71" height="71" rx="10" fill="#111b2f" stroke="#2a3852" />
					<rect x="6" y="6" width="63" height="63" rx="8" fill="none" stroke="rgba(233,238,251,0.08)" />
					{#each pips(face) as pip (pip.x + "-" + pip.y)}
						<circle cx={pip.x} cy={pip.y} r="7" fill={face % 2 === 0 ? "#ffb84d" : "#4be1ff"} />
					{/each}
				</svg>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
	}
	.dice-cube {
		position: relative;
		width: var(--size);
		height: var(--size);
		transform-style: preserve-3d;
	}
	.dice-cube {
		transform: rotateX(var(--rx)) rotateY(var(--ry));
	}
	.dice-cube.idle {
		transform: rotateX(calc(var(--rx) + 14deg)) rotateY(calc(var(--ry) - 20deg));
	}
	.dice-cube.rolling {
		animation: dice-tumble 720ms cubic-bezier(0.3, 0.7, 0.4, 1) both;
	}
	.dice-face {
		position: absolute;
		inset: 0;
		backface-visibility: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	@keyframes dice-tumble {
		0% {
			transform: rotateX(calc(var(--rx) - 720deg)) rotateY(calc(var(--ry) - 720deg)) rotateZ(0deg);
		}
		50% {
			transform: rotateX(calc(var(--rx) + 360deg)) rotateY(calc(var(--ry) - 360deg)) rotateZ(180deg);
		}
		100% {
			transform: rotateX(var(--rx)) rotateY(var(--ry)) rotateZ(0deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube.rolling {
			animation: none;
		}
	}
</style>
