<script lang="ts">
	import type { DiceView } from '$lib/stores/game.svelte';

	let { dice }: { dice: DiceView | null } = $props();

	const CUBE = 52;
	const HALF = CUBE / 2;

	/** Cube orientation (deg) that presents each die value to the viewer. */
	const FACE_ROT: Record<number, [number, number]> = {
		1: [0, 0],
		2: [90, 0],
		3: [0, -90],
		4: [0, 90],
		5: [-90, 0],
		6: [0, 180]
	};

	/** Pip coordinates per face value (24×24 viewBox). */
	const PIPS: Record<number, readonly (readonly [number, number])[]> = {
		1: [[12, 12]],
		2: [
			[7, 7],
			[17, 17]
		],
		3: [
			[6, 6],
			[12, 12],
			[18, 18]
		],
		4: [
			[7, 7],
			[17, 7],
			[7, 17],
			[17, 17]
		],
		5: [
			[7, 7],
			[17, 7],
			[12, 12],
			[7, 17],
			[17, 17]
		],
		6: [
			[7, 6],
			[17, 6],
			[7, 12],
			[17, 12],
			[7, 18],
			[17, 18]
		]
	};

	// Face placement inside the cube (which value sits on which physical face).
	const FACES: { value: number; placement: string }[] = [
		{ value: 1, placement: `translateZ(${HALF}px)` },
		{ value: 6, placement: `rotateY(180deg) translateZ(${HALF}px)` },
		{ value: 3, placement: `rotateY(90deg) translateZ(${HALF}px)` },
		{ value: 4, placement: `rotateY(-90deg) translateZ(${HALF}px)` },
		{ value: 5, placement: `rotateX(90deg) translateZ(${HALF}px)` },
		{ value: 2, placement: `rotateX(-90deg) translateZ(${HALF}px)` }
	];

	function faceTransform(value: number): string {
		const rot = FACE_ROT[value] ?? [0, 0];
		// Full extra rotations keep the tumble physical while the end pose
		// lands exactly on the rolled face (mod 360).
		return `rotateX(${rot[0] + 720}deg) rotateY(${rot[1] + 1080}deg) rotateZ(360deg)`;
	}

	const standby = $derived(dice === null);
	const a = $derived(dice?.a ?? 1);
	const b = $derived(dice?.b ?? 1);
	const total = $derived(a + b);
</script>

<div class="tray-wrap">
	<div class="tray" class:standby>
		{#each [a, b] as value, i (i)}
			<div class="die-slot">
				<div
					class="die"
					class:tumbling={dice?.tumbling ?? false}
					style="transform:{faceTransform(value)};width:{CUBE}px;height:{CUBE}px"
				>
					{#each FACES as face (face.value)}
						<div class="face" style="transform:{face.placement}">
							<span class="face-num">{face.value}</span>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								{#each PIPS[face.value] ?? [] as pip, pi (pi)}
									<circle
										cx={pip[0]}
										cy={pip[1]}
										r="2.1"
										fill={face.value === 6 ? 'var(--signal-amber)' : 'var(--signal-ion)'}
									/>
								{/each}
							</svg>
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	<div class="total" aria-live="polite">
		{standby ? 'DICE STANDBY' : dice?.tumbling ? 'TUMBLING…' : `TOTAL ${String(total).padStart(2, '0')}`}
	</div>
</div>

<style>
	.tray-wrap {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
	}

	.tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 18px;
		padding: 10px 18px;
		border-radius: 12px;
		border: 1px solid var(--border-strong);
		background:
			radial-gradient(ellipse at 50% 0%, rgba(75, 225, 255, 0.06), transparent 60%),
			linear-gradient(180deg, #070c16, #0d1526);
		box-shadow:
			inset 0 4px 14px rgba(0, 0, 0, 0.75),
			inset 0 -1px 0 rgba(233, 238, 251, 0.07),
			0 1px 0 rgba(233, 238, 251, 0.05);
		perspective: 520px;
		transition: opacity 200ms;
	}

	.tray.standby {
		opacity: 0.55;
	}

	.die-slot {
		width: 52px;
		height: 52px;
		transform-style: preserve-3d;
	}

	.die {
		position: relative;
		transform-style: preserve-3d;
		transition: transform 650ms cubic-bezier(0.22, 0.68, 0.32, 1);
	}

	.die.tumbling {
		filter: drop-shadow(0 10px 10px rgba(0, 0, 0, 0.6));
	}

	.face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background:
			linear-gradient(145deg, rgba(233, 238, 251, 0.1), rgba(233, 238, 251, 0) 42%),
			var(--surface-elevated);
		backface-visibility: hidden;
		box-shadow: inset 0 0 10px rgba(0, 0, 0, 0.55);
	}

	.face svg {
		width: 82%;
		height: 82%;
	}

	/* Etched tactical corner numeral (die value readout) */
	.face-num {
		position: absolute;
		top: 3px;
		left: 4px;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 8px;
		letter-spacing: 0.08em;
		color: var(--micro-foreground);
		opacity: 0.55;
	}

	.total {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 10px;
		letter-spacing: 0.22em;
		color: var(--muted-foreground);
		min-height: 14px;
	}

	@media (prefers-reduced-motion: reduce) {
		.die {
			transition: none;
		}
	}
</style>