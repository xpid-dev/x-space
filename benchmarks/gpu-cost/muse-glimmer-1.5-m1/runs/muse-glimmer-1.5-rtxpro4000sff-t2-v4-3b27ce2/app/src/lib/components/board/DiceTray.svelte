<script lang="ts">
	let {
		faces,
		rolling = false,
		showTotal = false,
	}: { faces: readonly [number, number]; rolling?: boolean; showTotal?: boolean } = $props();

	/** Pip coordinates (row, col) in a 3x3 grid for each face value. */
	const PIPS: Record<number, readonly (readonly [number, number])[]> = {
		1: [[1, 1]],
		2: [[0, 0], [2, 2]],
		3: [[0, 0], [1, 1], [2, 2]],
		4: [[0, 0], [0, 2], [2, 0], [2, 2]],
		5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
		6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
	};

	/** Face placement: front=1, back=6, right=3, left=4, top=2, bottom=5.
	 * Rotation needed to bring each face forward. */
	function rotationFor(face: number): string {
		switch (face) {
			case 1:
				return "rotateX(0deg) rotateY(0deg)";
			case 6:
				return "rotateX(0deg) rotateY(180deg)";
			case 3:
				return "rotateX(0deg) rotateY(-90deg)";
			case 4:
				return "rotateX(0deg) rotateY(90deg)";
			case 2:
				return "rotateX(-90deg) rotateY(0deg)";
			case 5:
				return "rotateX(90deg) rotateY(0deg)";
			default:
				return "rotateX(0deg) rotateY(0deg)";
		}
	}

	const FACE_ORDER = [1, 6, 3, 4, 2, 5] as const;
	const FACE_TRANSFORM: Record<number, string> = {
		1: "rotateY(0deg) translateZ(20px)",
		6: "rotateY(180deg) translateZ(20px)",
		3: "rotateY(90deg) translateZ(20px)",
		4: "rotateY(-90deg) translateZ(20px)",
		2: "rotateX(90deg) translateZ(20px)",
		5: "rotateX(-90deg) translateZ(20px)",
	};

	function pipsFor(face: number): readonly (readonly [number, number])[] {
		return PIPS[face] ?? [];
	}
</script>

<div class="tray" data-testid="dice-tray" aria-label="Dice: {faces[0]} and {faces[1]}">
	{#each faces as face, dieIndex (dieIndex)}
		<div class="die-scene">
			<div class="die {rolling ? 'rolling' : ''}" style:transform={rotationFor(face)}>
				{#each FACE_ORDER as faceValue (faceValue)}
					<div class="face" style:transform={FACE_TRANSFORM[faceValue]} data-face={faceValue}>
						{#each pipsFor(faceValue) as pip (pip[0] * 3 + pip[1])}
							<span class="pip" style:grid-row={pip[0] + 1} style:grid-column={pip[1] + 1}></span>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/each}
	<p class="total" data-testid="dice-total">
		{#if showTotal}{faces[0]} + {faces[1]} = {faces[0] + faces[1]}{:else}—{/if}
	</p>
</div>

<style>
	.tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1.1rem;
		padding: 0.85rem 0.6rem;
		background: radial-gradient(ellipse at center, #16233b 0%, #0a101d 72%);
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		box-shadow: inset 0 3px 12px rgb(0 0 0 / 0.7), inset 0 -1px 0 rgb(233 238 251 / 0.08);
		perspective: 500px;
	}
	.die-scene {
		width: 44px;
		height: 44px;
		perspective: 500px;
	}
	.die {
		position: relative;
		width: 44px;
		height: 44px;
		transform-style: preserve-3d;
		transition: transform 650ms cubic-bezier(0.2, 0.7, 0.3, 1);
	}
	.die.rolling {
		animation: tumble 650ms cubic-bezier(0.3, 0.6, 0.4, 1);
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 6px;
		background: linear-gradient(145deg, #1b2a47, #0d1526);
		border: 1px solid var(--border-strong);
		backface-visibility: hidden;
	}
	.pip {
		width: 7px;
		height: 7px;
		justify-self: center;
		align-self: center;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 5px rgb(75 225 255 / 0.8);
	}
	.face[data-face="6"] .pip,
	.face[data-face="4"] .pip {
		background: var(--signal-amber);
		box-shadow: 0 0 5px rgb(255 184 77 / 0.8);
	}
	.total {
		font-family: var(--font-mono);
		font-size: 0.8rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--signal-ion);
		font-variant-numeric: tabular-nums;
		min-width: 5.5rem;
		text-align: center;
	}
	@keyframes tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg);
		}
		30% {
			transform: rotateX(340deg) rotateY(260deg) rotateZ(120deg);
		}
		65% {
			transform: rotateX(620deg) rotateY(540deg) rotateZ(300deg);
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg);
		}
	}
	@media (max-width: 560px) {
		.tray {
			padding: 0.45rem 0.6rem;
		}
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
