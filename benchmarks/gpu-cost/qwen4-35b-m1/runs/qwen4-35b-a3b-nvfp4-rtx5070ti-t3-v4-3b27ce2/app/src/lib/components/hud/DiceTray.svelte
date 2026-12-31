<script lang="ts">
	import { MOTION } from "../board/motion";

	let { dice, rolling }: { dice: readonly [number, number] | null; rolling: boolean } = $props();

	const shown = $derived(dice ?? [1, 1]);
	const total = $derived(shown[0] + shown[1]);

	// Face rotations that bring each pip value to the front of the cube.
	const FACE_TRANSFORMS: Record<number, string> = {
		1: "rotateY(0deg)",
		2: "rotateX(-90deg)",
		3: "rotateY(-90deg)",
		4: "rotateY(90deg)",
		5: "rotateX(90deg)",
		6: "rotateY(180deg)",
	};

	// Pip coordinates (%) per face value on a 3×3 layout.
	const PIPS: Record<number, readonly (readonly [number, number])[]> = {
		1: [[50, 50]],
		2: [
			[30, 30],
			[70, 70],
		],
		3: [
			[27, 27],
			[50, 50],
			[73, 73],
		],
		4: [
			[30, 30],
			[70, 30],
			[30, 70],
			[70, 70],
		],
		5: [
			[28, 28],
			[72, 28],
			[50, 50],
			[28, 72],
			[72, 72],
		],
		6: [
			[30, 25],
			[70, 25],
			[30, 50],
			[70, 50],
			[30, 75],
			[70, 75],
		],
	};

	let landed = $state(false);
	$effect(() => {
		if (rolling || !dice) {
			landed = false;
			return;
		}
		landed = true;
		const timer = setTimeout(() => {
			landed = false;
		}, 320);
		return () => clearTimeout(timer);
	});
</script>

<div class="dice-tray" data-dice-tray style="--tumble-ms: {MOTION.diceTumbleMs}ms">
	<div class="dice-slot" class:landed>
		<div class="dice-tumbler" class:tumbling={rolling}>
			<div class="dice-cube dice-cube-ion" style="transform: {FACE_TRANSFORMS[shown[0]] ?? FACE_TRANSFORMS[1]}">
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="dice-face dice-face-{face}">
						{#each PIPS[face] ?? [] as pip, pipIndex (pipIndex)}
							<i class="pip" style="left: {pip[0]}%; top: {pip[1]}%"></i>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	</div>
	<div class="dice-slot" class:landed>
		<div class="dice-tumbler" class:tumbling={rolling}>
			<div class="dice-cube dice-cube-amber" style="transform: {FACE_TRANSFORMS[shown[1]] ?? FACE_TRANSFORMS[1]}">
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="dice-face dice-face-{face}">
						{#each PIPS[face] ?? [] as pip, pipIndex (pipIndex)}
							<i class="pip" style="left: {pip[0]}%; top: {pip[1]}%"></i>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	</div>
	<div class="dice-readout">
		{#if dice && !rolling}
			{#key `${dice[0]}-${dice[1]}`}
				<span class="dice-total" data-dice-total>
					TOTAL {String(total).padStart(2, "0")}
				</span>
			{/key}
		{:else}
			<span class="dice-standby">STANDBY</span>
		{/if}
	</div>
</div>

<style>
	.dice-tray {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(14px, 4vw, 26px);
		padding: clamp(10px, 2.4vh, 16px) clamp(14px, 3vw, 22px);
		border-radius: 10px;
		border: 1px solid var(--border);
		background:
			radial-gradient(120% 140% at 50% -20%, rgba(75, 225, 255, 0.06) 0%, transparent 55%),
			#070c16;
		box-shadow:
			inset 0 3px 10px rgba(0, 0, 0, 0.72),
			inset 0 -1px 0 rgba(233, 238, 251, 0.06),
			0 1px 0 rgba(233, 238, 251, 0.04);
		perspective: 460px;
	}

	/* Recessed tactical tray corner ticks. */
	.dice-tray::before,
	.dice-tray::after {
		content: "";
		position: absolute;
		width: 10px;
		height: 10px;
		border-color: color-mix(in srgb, var(--signal-ion) 55%, transparent);
		border-style: solid;
		pointer-events: none;
	}
	.dice-tray::before {
		left: 4px;
		top: 4px;
		border-width: 1px 0 0 1px;
	}
	.dice-tray::after {
		right: 4px;
		bottom: 4px;
		border-width: 0 1px 1px 0;
	}

	.dice-slot {
		--dice-size: clamp(38px, 8.5vmin, 54px);
		width: var(--dice-size);
		height: var(--dice-size);
	}

	.dice-slot.landed {
		animation: dice-land 260ms ease-out;
	}

	@keyframes dice-land {
		0% {
			transform: scale(1);
		}
		35% {
			transform: scale(1.14);
		}
		70% {
			transform: scale(0.96);
		}
		100% {
			transform: scale(1);
		}
	}

	.dice-tumbler {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
	}

	/* Tumble ends on exact 360° multiples so class removal never snaps. */
	.dice-tumbler.tumbling {
		animation: dice-tumble var(--tumble-ms, 700ms) cubic-bezier(0.24, 0.1, 0.3, 1);
	}

	@keyframes dice-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0);
		}
		28% {
			transform: rotateX(290deg) rotateY(190deg) rotateZ(70deg) translateY(-16%);
		}
		62% {
			transform: rotateX(540deg) rotateY(400deg) rotateZ(150deg) translateY(7%);
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg) translateY(0);
		}
	}

	.dice-cube {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 180ms ease-out;
	}

	.dice-face {
		position: absolute;
		inset: 0;
		backface-visibility: hidden;
		border-radius: 7px;
		border: 1px solid var(--border-strong);
		background: linear-gradient(158deg, var(--surface-bezel) 0%, #0a101d 78%);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.1),
			inset 0 -2px 5px rgba(0, 0, 0, 0.5);
	}

	.dice-face-1 {
		transform: rotateY(0deg) translateZ(calc(var(--dice-size) / 2));
	}
	.dice-face-6 {
		transform: rotateY(180deg) translateZ(calc(var(--dice-size) / 2));
	}
	.dice-face-3 {
		transform: rotateY(90deg) translateZ(calc(var(--dice-size) / 2));
	}
	.dice-face-4 {
		transform: rotateY(-90deg) translateZ(calc(var(--dice-size) / 2));
	}
	.dice-face-2 {
		transform: rotateX(90deg) translateZ(calc(var(--dice-size) / 2));
	}
	.dice-face-5 {
		transform: rotateX(-90deg) translateZ(calc(var(--dice-size) / 2));
	}

	.dice-cube-ion {
		--pip: var(--signal-ion);
	}
	.dice-cube-amber {
		--pip: var(--signal-amber);
	}

	.pip {
		position: absolute;
		width: 15%;
		height: 15%;
		transform: translate(-50%, -50%);
		border-radius: 50%;
		background: var(--pip);
		box-shadow:
			0 0 5px color-mix(in srgb, var(--pip) 70%, transparent),
			inset 0 -1px 1px rgba(0, 0, 0, 0.4);
	}

	.dice-readout {
		position: absolute;
		right: 10px;
		top: 50%;
		transform: translateY(-50%);
		min-width: 74px;
		text-align: right;
	}

	.dice-total {
		display: inline-block;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 11px;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		border: 1px solid color-mix(in srgb, var(--signal-ion) 45%, transparent);
		border-radius: 4px;
		padding: 3px 6px;
		background: color-mix(in srgb, var(--signal-ion) 10%, transparent);
		animation: badge-lock 240ms ease-out;
	}

	@keyframes badge-lock {
		0% {
			transform: scale(1.35);
			opacity: 0.2;
		}
		100% {
			transform: scale(1);
			opacity: 1;
		}
	}

	.dice-standby {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	@media (prefers-reduced-motion: reduce) {
		.dice-slot.landed,
		.dice-total,
		.dice-tumbler.tumbling {
			animation: none;
		}
		.dice-cube {
			transition: none;
		}
	}
</style>