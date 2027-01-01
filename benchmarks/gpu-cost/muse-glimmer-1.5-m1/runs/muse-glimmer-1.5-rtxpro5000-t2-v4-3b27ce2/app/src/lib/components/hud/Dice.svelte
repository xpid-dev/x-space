<script lang="ts">
	let {
		values,
		rolling = false,
		reducedMotion = false,
	}: { values: [number, number]; rolling?: boolean; reducedMotion?: boolean } = $props();

	// Face placement: front 1, back 6, right 3, left 4, top 2, bottom 5 (opposites sum to 7).
	const FACE_TRANSFORM: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(-90deg)",
		3: "rotateY(-90deg)",
		4: "rotateY(90deg)",
		5: "rotateX(90deg)",
		6: "rotateY(180deg)",
	};
	const FACE_STYLE: Record<number, string> = {
		1: "transform: rotateY(0deg) translateZ(26px);",
		2: "transform: rotateX(90deg) translateZ(26px);",
		3: "transform: rotateY(90deg) translateZ(26px);",
		4: "transform: rotateY(-90deg) translateZ(26px);",
		5: "transform: rotateX(-90deg) translateZ(26px);",
		6: "transform: rotateY(180deg) translateZ(26px);",
	};
	function pips(value: number): [number, number][] {
		const all: Record<number, [number, number][]> = {
			1: [[50, 50]],
			2: [[28, 28], [72, 72]],
			3: [[28, 28], [50, 50], [72, 72]],
			4: [[28, 28], [72, 28], [28, 72], [72, 72]],
			5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
			6: [[28, 28], [72, 28], [28, 50], [72, 50], [28, 72], [72, 72]],
		};
		return all[value] ?? [[50, 50]];
	}
</script>

<div class="tray" aria-label="Dice tray" data-rolling={rolling}>
	{#each values as value, i (i)}
		<div class="die-scene" role="img" aria-label={`Die ${i + 1}: ${value}`}>
			<div
				class="cube"
				class:rolling={!reducedMotion && rolling}
				style="transform: {rolling || reducedMotion ? FACE_TRANSFORM[value] : FACE_TRANSFORM[value]};"
			>
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="face" style={FACE_STYLE[face]}>
						{#each pips(face) as [x, y] (x + "-" + y)}
							<span class="pip" style="left: {x}%; top: {y}%;"></span>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/each}
</div>

<style>
	.tray {
		display: flex;
		gap: 14px;
		justify-content: center;
		padding: 12px 8px;
		background: radial-gradient(ellipse at center, #16233b 0%, #0a101d 70%);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7), inset 0 -1px 0 rgba(233, 238, 251, 0.08);
	}
	.die-scene { width: 52px; height: 52px; perspective: 300px; flex: none; }
	.cube {
		position: relative;
		width: 52px;
		height: 52px;
		transform-style: preserve-3d;
		transition: transform 0.35s ease-out;
	}
	.cube.rolling {
		animation: tumble 0.6s linear infinite;
	}
	@keyframes tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		25% { transform: rotateX(240deg) rotateY(150deg) rotateZ(60deg); }
		50% { transform: rotateX(480deg) rotateY(330deg) rotateZ(140deg); }
		75% { transform: rotateX(720deg) rotateY(510deg) rotateZ(230deg); }
		100% { transform: rotateX(960deg) rotateY(690deg) rotateZ(320deg); }
	}
	.face {
		position: absolute;
		inset: 0;
		background: linear-gradient(145deg, #182640, #0e1628);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.15);
	}
	.pip {
		position: absolute;
		width: 9px;
		height: 9px;
		border-radius: 9999px;
		transform: translate(-50%, -50%);
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.7);
	}
	@media (prefers-reduced-motion: reduce) {
		.cube { transition: none; animation: none !important; }
	}
</style>
