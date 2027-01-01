<script lang="ts">
	// Face layout: front=1, back=6, right=3, left=4, top=2, bottom=5 (opposites sum to 7).
	const FACE_TRANSFORMS: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(-90deg)',
		3: 'rotateY(-90deg)',
		4: 'rotateY(90deg)',
		5: 'rotateX(90deg)',
		6: 'rotateY(180deg)',
	};
	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};
	let { value = 1, rolling = false }: { value?: number; rolling?: boolean } = $props();
	const SIZE = 44;
</script>

<div class="dice-scene" style="width:{SIZE}px;height:{SIZE}px">
	<div
		class="dice-cube {rolling ? 'tumbling' : ''}"
		style={rolling ? undefined : `transform: rotateX(-14deg) rotateY(20deg) ${FACE_TRANSFORMS[value]}`}
		aria-label="Die showing {value}"
		role="img"
	>
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div
				class="dice-face"
				style="transform: {face === 1
					? `translateZ(${SIZE / 2}px)`
					: face === 6
						? `rotateY(180deg) translateZ(${SIZE / 2}px)`
						: face === 3
							? `rotateY(90deg) translateZ(${SIZE / 2}px)`
							: face === 4
								? `rotateY(-90deg) translateZ(${SIZE / 2}px)`
								: face === 2
									? `rotateX(90deg) translateZ(${SIZE / 2}px)`
									: `rotateX(-90deg) translateZ(${SIZE / 2}px)`}"
			>
				<div class="pips">
					{#each Array.from({ length: 9 }, (_, i) => i) as i (i)}
						<span class="pip {PIPS[face]?.includes(i) ? 'on' : ''}"></span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-scene {
		perspective: 320px;
	}
	.dice-cube {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 160ms ease-out;
	}
	.dice-cube.tumbling {
		animation: dice-tumble 650ms cubic-bezier(0.2, 0.6, 0.3, 1) forwards;
	}
	@keyframes dice-tumble {
		from {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg);
		}
		to {
			transform: rotateX(720deg) rotateY(1080deg) rotateZ(360deg);
		}
	}
	.dice-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: #10192b;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 3px;
		width: 62%;
		height: 62%;
	}
	.pip {
		border-radius: 9999px;
		background: transparent;
	}
	.pip.on {
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.8);
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube.tumbling {
			animation: none;
		}
		.dice-cube {
			transition: none;
		}
	}
</style>
