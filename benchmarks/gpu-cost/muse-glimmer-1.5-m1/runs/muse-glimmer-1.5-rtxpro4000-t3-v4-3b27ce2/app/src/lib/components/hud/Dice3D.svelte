<script lang="ts">
	interface Props {
		dice: readonly [number, number];
		rolling: boolean;
	}
	let { dice, rolling }: Props = $props();

	/** CSS rotation that brings each face to the viewer. */
	const FACE_ROTATION: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(-90deg) rotateY(0deg)",
		3: "rotateX(0deg) rotateY(-90deg)",
		4: "rotateX(0deg) rotateY(90deg)",
		5: "rotateX(90deg) rotateY(0deg)",
		6: "rotateX(180deg) rotateY(0deg)",
	};

	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	// Face -> transform placing it on the cube (front=1, top=2, right=3, left=4, bottom=5, back=6)
	const FACE_TRANSFORM: Record<number, string> = {
		1: "rotateY(0deg) translateZ(1.6rem)",
		2: "rotateX(90deg) translateZ(1.6rem)",
		3: "rotateY(90deg) translateZ(1.6rem)",
		4: "rotateY(-90deg) translateZ(1.6rem)",
		5: "rotateX(-90deg) translateZ(1.6rem)",
		6: "rotateY(180deg) translateZ(1.6rem)",
	};
</script>

<div class="tray" role="group" aria-label="Dice tray">
	{#each dice as value, i (i)}
		<div class="die-wrap">
			<div
				class="die"
				class:rolling
				style="transform:{rolling ? 'none' : FACE_ROTATION[value]}"
				data-testid="dice-{i + 1}"
				data-value={value}
			>
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="face" style="transform:{FACE_TRANSFORM[face]}" aria-hidden="true">
						{#each Array.from({ length: 9 }, (_, cell) => cell) as cell (cell)}
							<span class="pip" class:on={(PIPS[face] ?? []).includes(cell)}></span>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/each}
	<p class="total" aria-live="polite" data-testid="dice-total">
		{#if dice[0] + dice[1] > 0}TOTAL {dice[0] + dice[1]}{:else}—{/if}
	</p>
</div>

<style>
	.tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		padding: 0.75rem;
		background: radial-gradient(ellipse at center, #0d1626 0%, #070d18 70%);
		border: 1px solid var(--border);
		border-radius: 0.5rem;
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7);
		perspective: 600px;
	}
	.die-wrap {
		width: 3.2rem;
		height: 3.2rem;
		perspective: 600px;
	}
	.die {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 240ms ease-out;
	}
	.die.rolling {
		animation: tumble 750ms cubic-bezier(0.2, 0.6, 0.3, 1);
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 18%;
		gap: 4px;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid var(--border-strong);
		border-radius: 0.35rem;
		backface-visibility: hidden;
	}
	.pip {
		border-radius: 50%;
		background: transparent;
	}
	.pip.on {
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.7);
	}
	.total {
		min-width: 4.5rem;
		font-family: var(--font-mono);
		font-size: 0.8rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--signal-ion);
		font-variant-numeric: tabular-nums;
	}
	@keyframes tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		25% { transform: rotateX(240deg) rotateY(180deg) rotateZ(60deg); }
		55% { transform: rotateX(480deg) rotateY(420deg) rotateZ(-40deg); }
		80% { transform: rotateX(680deg) rotateY(600deg) rotateZ(20deg); }
		100% { transform: rotateX(720deg) rotateY(720deg) rotateZ(0deg); }
	}
	@media (prefers-reduced-motion: reduce) {
		.die {
			transition: none;
		}
		.die.rolling {
			animation: none;
		}
	}
</style>
