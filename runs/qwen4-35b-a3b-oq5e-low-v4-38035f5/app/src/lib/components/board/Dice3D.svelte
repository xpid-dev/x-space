<script lang="ts">
	/**
	 * Recessed tactical dice tray with two physical CSS 3D cube dice (preserve-3d).
	 * Tumbles across rotateX/rotateY/rotateZ during the roll beat, then locks cleanly
	 * onto the rolled faces with a landing recoil. Collapses to instant faces under
	 * prefers-reduced-motion (tumbleMs = 0 + media query).
	 */
	let {
		value1 = 0,
		value2 = 0,
		rolling = false,
		tumbleMs = 700,
		size = 52,
	}: {
		value1?: number;
		value2?: number;
		rolling?: boolean;
		tumbleMs?: number;
		size?: number;
	} = $props();

	/** Rotation that brings each face to the front (opposite faces sum to 7). */
	const SETTLE_TRANSFORMS: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(-90deg)',
		3: 'rotateY(-90deg)',
		4: 'rotateY(90deg)',
		5: 'rotateX(90deg)',
		6: 'rotateY(180deg)',
	};

	/** Pip cells (3×3 grid, row-major) per die face. */
	const PIP_CELLS: Record<number, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	const faces = [
		{ value: 1, transform: 'translateZ(calc(var(--dice-size) / 2))' },
		{ value: 6, transform: 'rotateY(180deg) translateZ(calc(var(--dice-size) / 2))' },
		{ value: 3, transform: 'rotateY(90deg) translateZ(calc(var(--dice-size) / 2))' },
		{ value: 4, transform: 'rotateY(-90deg) translateZ(calc(var(--dice-size) / 2))' },
		{ value: 2, transform: 'rotateX(90deg) translateZ(calc(var(--dice-size) / 2))' },
		{ value: 5, transform: 'rotateX(-90deg) translateZ(calc(var(--dice-size) / 2))' },
	];
</script>

<div
	class="tray"
	style:--dice-size="{size}px"
	data-testid="dice-tray"
	data-rolling={rolling}
	role="img"
	aria-label={
		rolling ? 'Dice tumbling' : value1 === 0 || value2 === 0 ? 'Dice idle — standby' : `Dice showing ${value1} and ${value2}`
	}
>
	{#each [value1, value2] as value, index (index)}
		<div class="cube-slot">
			{#if !rolling && value === 0}
				<!-- QA-6: armed standby dash on each idle cube — reads as "spun up,
				     awaiting roll" instead of blank placeholder faces. -->
				<span class="standby-mark font-mono" aria-hidden="true">–</span>
			{/if}
			<div
				class="tumbler"
				class:tumbling={rolling && tumbleMs > 0}
				style:--tumble-duration="{tumbleMs}ms"
			>
				<div
					class="cube"
					class:locked={!rolling && value > 0}
					style:--settle-transform={SETTLE_TRANSFORMS[value] ?? 'rotateX(0deg)'}
				>
					{#each faces as face (face.value)}
						<div class="face" style:transform={face.transform}>
							{#each Array.from({ length: 9 }, (_, cell) => cell) as cell (cell)}
								{@const pips = value > 0 ? (PIP_CELLS[face.value] ?? []) : []}
								<span
									class="pip-cell"
									class:pip-visible={pips.includes(cell)}
									class:pip-ace={face.value === 1}
								></span>
							{/each}
						</div>
					{/each}
				</div>
			</div>
		</div>
	{/each}
</div>

<style>
	.tray {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: calc(var(--dice-size) * 0.42);
		padding: calc(var(--dice-size) * 0.3);
		border-radius: calc(var(--radius) + 2px);
		border: 1px solid var(--border);
		background:
			radial-gradient(120% 90% at 50% 0%, rgba(75, 225, 255, 0.05), transparent 60%),
			linear-gradient(180deg, #05080f, #0a101d);
		box-shadow:
			inset 0 2px 10px rgba(0, 0, 0, 0.75),
			inset 0 0 0 1px rgba(27, 37, 55, 0.6),
			0 1px 0 rgba(233, 238, 251, 0.06);
		perspective: 520px;
		/* QA-8: the recessed tray clips the tumble — cube faces can no longer sweep
		   past the rim and occlude the TOTAL badge on phone widths. */
		overflow: hidden;
		--tumble-lift: 0.55;
	}

	/* Phone void: compress the tumble's Z-lift so the 3D sweep stays inside the tray. */
	@container (max-width: 330px) {
		.tray {
			--tumble-lift: 0.28;
		}
	}

	.standby-mark {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: calc(var(--dice-size) * 0.42);
		font-weight: 700;
		color: color-mix(in srgb, var(--signal-ion) 70%, var(--foreground));
		text-shadow: 0 0 10px rgba(75, 225, 255, 0.35);
		pointer-events: none;
		/* Float in front of the cube's front face so the 3D stack can't bury it. */
		transform: translateZ(calc(var(--dice-size) / 2 + 2px));
	}

	.cube-slot {
		position: relative;
		/* The standby dash floats on its own translateZ; the slot must share the
		   cube's 3D rendering context or the cube's front face buries it. */
		transform-style: preserve-3d;
		width: var(--dice-size);
		height: var(--dice-size);
	}

	.tumbler {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		will-change: transform;
	}

	.tumbler.tumbling {
		animation: dice-tumble var(--tumble-duration) cubic-bezier(0.3, 0.1, 0.25, 1) both;
	}

	.cube {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transform: var(--settle-transform);
		transition: transform 120ms ease-out;
	}

	.cube.locked {
		animation: dice-lock 200ms ease-out;
	}

	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 14%;
		border-radius: 18%;
		border: 1px solid var(--border-strong);
		background:
			radial-gradient(90% 90% at 30% 20%, rgba(233, 238, 251, 0.1), transparent 55%),
			linear-gradient(160deg, #16233b, #0b1220 70%);
		box-shadow: inset 0 0 8px rgba(0, 0, 0, 0.6);
		backface-visibility: hidden;
	}

	.pip-cell {
		border-radius: 50%;
		place-self: center;
		width: 62%;
		height: 62%;
		opacity: 0;
		transform: scale(0.4);
	}

	.pip-cell.pip-visible {
		opacity: 1;
		transform: scale(1);
		background: radial-gradient(circle at 35% 30%, #9beeff, var(--signal-ion) 60%, #147a94);
		box-shadow:
			0 0 6px rgba(75, 225, 255, 0.55),
			inset 0 -1px 2px rgba(3, 18, 26, 0.7);
	}

	.pip-cell.pip-visible.pip-ace {
		background: radial-gradient(circle at 35% 30%, #ffd9a0, var(--signal-amber) 60%, #8a5a17);
		box-shadow:
			0 0 6px rgba(255, 184, 77, 0.55),
			inset 0 -1px 2px rgba(26, 15, 3, 0.7);
	}

	@keyframes dice-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0);
		}
		45% {
			transform: rotateX(400deg) rotateY(520deg) rotateZ(160deg) translateZ(calc(var(--dice-size) * var(--tumble-lift)));
		}
		78% {
			transform: rotateX(660deg) rotateY(730deg) rotateZ(320deg) translateZ(calc(var(--dice-size) * var(--tumble-lift) * 0.33));
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg) translateZ(0);
		}
	}

	@keyframes dice-lock {
		0% {
			filter: brightness(1.6);
		}
		100% {
			filter: brightness(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.tumbler.tumbling {
			animation: none;
		}
		.cube.locked {
			animation: none;
		}
		.cube {
			transition: none;
		}
	}
</style>