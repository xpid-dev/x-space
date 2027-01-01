<script lang="ts">
	import { faceRotation } from '$lib/choreography';

	let { value, rolling = false }: { value: number; rolling?: boolean } = $props();

	const pips: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};
	// Face layout: front 1, back 6, right 3, left 4, top 2, bottom 5 (opposites sum to 7).
	const faces = [
		{ face: 1, transform: 'rotateY(0deg) translateZ(22px)' },
		{ face: 6, transform: 'rotateY(180deg) translateZ(22px)' },
		{ face: 3, transform: 'rotateY(90deg) translateZ(22px)' },
		{ face: 4, transform: 'rotateY(-90deg) translateZ(22px)' },
		{ face: 2, transform: 'rotateX(90deg) translateZ(22px)' },
		{ face: 5, transform: 'rotateX(-90deg) translateZ(22px)' },
	];
</script>

<div class="dice-tray" data-testid="dice-tray">
	<div class="cube-scene">
		<div class="cube {rolling ? 'cube--rolling' : ''}" style:transform={rolling ? undefined : faceRotation(value)}>
			{#each faces as f (f.face)}
				<div class="cube-face" style="transform: {f.transform}">
					<span class="cube-face__value">{f.face}</span>
					<div class="pips">
						{#each Array.from({ length: 9 }, (_, i) => i) as i (i)}
							<span class="pip {pips[f.face]?.includes(i) ? 'pip--on' : ''}"></span>
						{/each}
					</div>
				</div>
			{/each}
		</div>
	</div>
	<span class="dice-value" data-testid="dice-value">{value}</span>
</div>

<style>
	.dice-tray {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
	}
	.cube-scene {
		width: 44px;
		height: 44px;
		perspective: 260px;
	}
	.cube {
		position: relative;
		width: 44px;
		height: 44px;
		transform-style: preserve-3d;
		transition: transform 180ms ease-out;
	}
	.cube--rolling {
		animation: dice-tumble 650ms ease-in-out;
	}
	@keyframes dice-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg);
		}
		30% {
			transform: rotateX(340deg) rotateY(260deg) rotateZ(120deg);
		}
		65% {
			transform: rotateX(620deg) rotateY(560deg) rotateZ(300deg);
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg);
		}
	}
	.cube-face {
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
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.cube-face__value {
		font-family: var(--font-mono);
		font-size: 0.6rem;
		font-weight: 700;
		color: var(--signal-ion);
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 6px);
		grid-template-rows: repeat(3, 6px);
		gap: 2px;
	}
	.pip {
		border-radius: 50%;
		background: transparent;
	}
	.pip--on {
		background: var(--signal-amber);
		box-shadow: 0 0 4px rgba(255, 184, 77, 0.6);
	}
	.dice-value {
		font-family: var(--font-mono);
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--foreground);
		font-variant-numeric: tabular-nums;
	}
	@media (prefers-reduced-motion: reduce) {
		.cube {
			transition: none;
		}
		.cube--rolling {
			animation: none;
		}
	}
</style>
