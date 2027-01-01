<script lang="ts">
	// Physical CSS 3D cube dice. Opposite faces sum to 7:
	// front 1 / back 6, right 3 / left 4, top 5 / bottom 2.
	const FACE_ROTATION: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(90deg) rotateY(0deg)",
		3: "rotateX(0deg) rotateY(-90deg)",
		4: "rotateX(0deg) rotateY(90deg)",
		5: "rotateX(-90deg) rotateY(0deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};
	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};
	const FACE_TRANSFORM: Record<number, string> = {
		1: "translateZ(var(--die))",
		6: "rotateY(180deg) translateZ(var(--die))",
		3: "rotateY(90deg) translateZ(var(--die))",
		4: "rotateY(-90deg) translateZ(var(--die))",
		5: "rotateX(90deg) translateZ(var(--die))",
		2: "rotateX(-90deg) translateZ(var(--die))",
	};

	let {
		value,
		rolling,
		spin = 0,
	}: { value: number; rolling: boolean; spin?: number } = $props();

	const cubeTransform = $derived(
		rolling
			? `rotateX(${720 + spin * 360}deg) rotateY(${540 + spin * 360}deg) rotateZ(${spin * 120}deg)`
			: FACE_ROTATION[value] ?? FACE_ROTATION[1],
	);
</script>

<div class="die-stage" aria-hidden="true">
	<div class="die {rolling ? 'die--rolling' : ''}" style="transform: {cubeTransform}">
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="die__face {face % 2 === 0 ? 'die__face--amber' : 'die__face--cyan'}" style="transform: {FACE_TRANSFORM[face]}">
				<div class="die__pips">
					{#each Array.from({ length: 9 }, (_, i) => i) as cell (cell)}
						<span class="die__pip {(PIPS[face] ?? []).includes(cell) ? 'die__pip--on' : ''}"></span>
					{/each}
				</div>
				<span class="die__number">{face}</span>
			</div>
		{/each}
	</div>
</div>

<style>
	.die-stage {
		--die: 22px;
		width: 44px;
		height: 44px;
		perspective: 400px;
		flex: none;
	}
	.die {
		position: relative;
		width: 44px;
		height: 44px;
		transform-style: preserve-3d;
		transition: transform 700ms cubic-bezier(0.2, 0.7, 0.3, 1);
	}
	.die--rolling {
		transition-duration: 750ms;
	}
	.die__face {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		background: linear-gradient(160deg, #16233b, #0a101d);
		border: 1px solid var(--border-strong);
		backface-visibility: hidden;
		border-radius: 6px;
	}
	.die__face--cyan .die__pip--on { background: var(--signal-ion); box-shadow: 0 0 6px rgb(75 225 255 / 0.8); }
	.die__face--amber .die__pip--on { background: var(--signal-amber); box-shadow: 0 0 6px rgb(255 184 77 / 0.8); }
	.die__pips {
		display: grid;
		grid-template-columns: repeat(3, 7px);
		grid-template-rows: repeat(3, 7px);
		gap: 2px;
	}
	.die__pip {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: transparent;
	}
	.die__number {
		font-family: var(--font-mono);
		font-size: 0.55rem;
		font-weight: 700;
		color: var(--muted-foreground);
	}
	@media (prefers-reduced-motion: reduce) {
		.die { transition: none; }
	}
</style>
