<script lang="ts">
	import type { DiceRoll } from '$lib/engine/types';

	let {
		roll,
		tumbling = false,
		settled = false,
		cubeSize = 52,
		stacked = false,
	}: {
		roll: DiceRoll | null;
		tumbling?: boolean;
		settled?: boolean;
		cubeSize?: number;
		/** Docked-phone layout: badge beside the well instead of beneath it. */
		stacked?: boolean;
	} = $props();

	const PIPS: Record<number, readonly (readonly [number, number])[]> = {
		1: [[50, 50]],
		2: [
			[30, 30],
			[70, 70],
		],
		3: [
			[30, 30],
			[50, 50],
			[70, 70],
		],
		4: [
			[30, 30],
			[70, 30],
			[30, 70],
			[70, 70],
		],
		5: [
			[30, 30],
			[70, 30],
			[50, 50],
			[30, 70],
			[70, 70],
		],
		6: [
			[30, 26],
			[70, 26],
			[30, 50],
			[70, 50],
			[30, 74],
			[70, 74],
		],
	};

	const FACE_TRANSFORMS: readonly string[] = [
		'', // front (1)
		'rotateY(180deg)', // back (6)
		'rotateY(90deg)', // right (3)
		'rotateY(-90deg)', // left (4)
		'rotateX(90deg)', // top (5)
		'rotateX(-90deg)', // bottom (2)
	];

	// Face order: front=1, back=6, right=3, left=4, top=5, bottom=2.
	const FACE_VALUES = [1, 6, 3, 4, 5, 2] as const;

	const SETTLE: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		6: 'rotateY(180deg)',
		3: 'rotateY(-90deg)',
		4: 'rotateY(90deg)',
		5: 'rotateX(-90deg)',
		2: 'rotateX(90deg)',
	};

	const half = $derived(cubeSize / 2);
	const d1 = $derived(roll?.d1 ?? 1);
	const d2 = $derived(roll?.d2 ?? 1);
	const total = $derived(d1 + d2);

	function settleTransform(value: number): string {
		return SETTLE[value] ?? 'rotateX(0deg) rotateY(0deg)';
	}
</script>

<div class="tray" class:tray-stacked={stacked} aria-label="Dice tray">
	<div class="tray-well">
		{#each [d1, d2] as value, i (i)}
			<div class="cube-slot" class:locked={settled && !tumbling} style="perspective: {cubeSize * 5}px;">
				<div
					class="cube"
					class:tumbling={tumbling}
					style="--settle: {settleTransform(value)}; --half: {half}px; width: {cubeSize}px; height: {cubeSize}px; animation-delay: {i * 60}ms;"
					aria-label="Die {i + 1}: {value}"
					role="img"
				>
					{#each FACE_VALUES as faceValue, faceIdx (faceValue)}
						<span class="face" style="transform: {FACE_TRANSFORMS[faceIdx]} translateZ(var(--half));">
							<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
								{#each PIPS[faceValue] ?? [] as [px, py] ( `${px}-${py}` )}
									<circle
										cx={px}
										cy={py}
										r="9"
										class={roll ? (faceValue === 1 ? 'pip pip-ace' : 'pip') : 'pip-dormant'}
									/>
								{/each}
							</svg>
						</span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	{#if settled && roll}
		<span class="total-badge" data-dice-total={total}>TOTAL {total}</span>
	{/if}
</div>

<style>
	.tray {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}

	/* Stacked (docked-phone) tray: total badge rides beside the well so the
	   deck never grows a third row (QA-1 vertical budget). */
	.tray-stacked {
		flex-direction: row;
		gap: 10px;
	}

	.tray-stacked .tray-well {
		padding: 6px 10px;
		gap: 14px;
	}

	.tray-well {
		display: flex;
		gap: 18px;
		padding: 10px 16px;
		border-radius: 10px;
		background:
			radial-gradient(120% 90% at 50% 0%, rgba(75, 225, 255, 0.06), transparent 60%),
			linear-gradient(180deg, #05080f, #0b1322);
		border: 1px solid var(--border);
		box-shadow:
			inset 0 2px 10px rgba(0, 0, 0, 0.75),
			inset 0 -1px 0 rgba(233, 238, 251, 0.06),
			0 1px 0 rgba(233, 238, 251, 0.05);
		/* QA-2: the recessed well contains the 3D tumble — cubes never escape
		   over the fleet standings chips at any viewport. */
		overflow: hidden;
	}

	.cube-slot {
		transform-style: preserve-3d;
	}

	/* QA-1: the settle glow rides the 2D slot, never the cube — a filter on
	   the preserve-3d container flattens the 3D context and collapses cubes
	   settled at ±90° (values 2–5) to zero projected size. */
	.cube-slot.locked {
		border-radius: 10px;
		box-shadow: 0 0 8px 1px rgba(75, 225, 255, 0.35);
	}

	.cube {
		position: relative;
		transform-style: preserve-3d;
		transform: var(--settle);
		transition: transform 240ms cubic-bezier(0.34, 1.3, 0.5, 1);
	}

	.cube.tumbling {
		animation: dice-tumble 720ms cubic-bezier(0.3, 0.42, 0.36, 1) both;
	}

	.face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: stretch;
		border-radius: 7px;
		background:
			linear-gradient(150deg, rgba(233, 238, 251, 0.16), rgba(233, 238, 251, 0.03) 45%),
			linear-gradient(180deg, #14203a, #0b1224);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 0 10px rgba(0, 0, 0, 0.6);
		backface-visibility: hidden;
	}

	.face svg {
		width: 100%;
		height: 100%;
	}

	/* QA-4: rolled pips carry a faint ion/amber glow so the value reads at
	   a glance; dormant pips stay visible-but-quiet (loaded, not blank). */
	.pip {
		fill: var(--signal-ion);
		filter: drop-shadow(0 0 2.5px rgba(75, 225, 255, 0.55));
	}

	.pip-ace {
		fill: var(--signal-amber);
		filter: drop-shadow(0 0 2.5px rgba(255, 184, 77, 0.55));
	}

	/* QA-1: pre-roll cubes carry dormant slate pips so the tray reads as
	   loaded dice at rest instead of blank placeholders. */
	.pip-dormant {
		fill: rgba(154, 167, 192, 0.55);
	}

	.total-badge {
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--primary-foreground);
		background: var(--signal-ion);
		padding: 2px 8px;
		border-radius: 4px;
		font-variant-numeric: tabular-nums;
		animation: badge-lock 240ms cubic-bezier(0.34, 1.5, 0.5, 1) both;
	}

	@keyframes dice-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0px);
		}
		28% {
			transform: rotateX(190deg) rotateY(150deg) rotateZ(55deg) translateZ(9px);
		}
		55% {
			transform: rotateX(400deg) rotateY(310deg) rotateZ(-35deg) translateZ(5px);
		}
		80% {
			transform: rotateX(560deg) rotateY(470deg) rotateZ(12deg) translateZ(2px);
		}
		100% {
			transform: rotateX(630deg) rotateY(540deg) rotateZ(0deg) translateZ(0px);
		}
	}

	@keyframes badge-lock {
		from {
			transform: scale(0.6) rotateX(24deg);
			opacity: 0;
		}
		to {
			transform: scale(1) rotateX(0deg);
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cube {
			transition: none;
		}
		.cube.tumbling {
			animation: none;
		}
		.total-badge {
			animation: none;
		}
	}
</style>
