<script lang="ts">
	import type { DiceResult } from "$lib/engine/types";
	import { cn } from "$lib/utils";

	/**
	 * Recessed tactical dice tray with two physical CSS 3D cubes
	 * (preserve-3d, six pipped faces). Cubes tumble on rotateX/Y/Z during
	 * the roll beat, then lock onto the rolled faces with a recoil pulse.
	 */
	let {
		roll,
		rolling,
		tumbleMs,
		nonce,
		compact,
		class: className,
	}: {
		roll: DiceResult | null;
		rolling: boolean;
		tumbleMs: number;
		/** Roll counter — remounts the cubes so each tumble restarts. */
		nonce: number;
		compact: boolean;
		class?: string;
	} = $props();

	// Cube orientation that brings each face value to the front.
	const FACE_ROTATION: Record<number, { rx: number; ry: number }> = {
		1: { rx: 0, ry: 0 },
		2: { rx: 90, ry: 0 },
		3: { rx: 0, ry: -90 },
		4: { rx: 0, ry: 90 },
		5: { rx: -90, ry: 0 },
		6: { rx: 0, ry: 180 },
	};

	// Pip cells (3×3 grid, 0–8) per face value.
	const PIP_CELLS: Record<number, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	const FACES = [
		{ v: 1, t: "translateZ(calc(var(--cube) / 2))" },
		{ v: 6, t: "rotateY(180deg) translateZ(calc(var(--cube) / 2))" },
		{ v: 3, t: "rotateY(90deg) translateZ(calc(var(--cube) / 2))" },
		{ v: 4, t: "rotateY(-90deg) translateZ(calc(var(--cube) / 2))" },
		{ v: 5, t: "rotateX(90deg) translateZ(calc(var(--cube) / 2))" },
		{ v: 2, t: "rotateX(-90deg) translateZ(calc(var(--cube) / 2))" },
	];

	const CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
	const DICE_INDICES = [0, 1];
</script>

<div
	class={cn("flex flex-col items-center gap-1.5", className)}
	data-dice={roll ? `${String(roll.dice[0])},${String(roll.dice[1])}` : ""}
>
	<div
		class={cn(
			"tray-well flex items-center justify-center rounded-lg border border-border",
			compact ? "h-16 gap-4 px-5" : "h-24 gap-6 px-8",
		)}
	>
		{#if roll}
			<div class="dice-perspective flex items-center justify-center gap-5">
				{#key nonce}
					{#each DICE_INDICES as dieIndex (dieIndex)}
						{@const value = roll.dice[dieIndex] ?? 1}
						<div
							class="cube-slot"
							class:rolling
							class:locked={!rolling}
							style="--fx: {FACE_ROTATION[value]?.rx ?? 0}deg; --fy: {FACE_ROTATION[value]?.ry ?? 0}deg; --delay: {dieIndex * 80}ms; --tumble: {Math.max(dieIndex === 0 ? 200 : 120, tumbleMs - dieIndex * 80)}ms"
						>
							<div class="cube" style="--cube: {compact ? 30 : 40}px">
								{#each FACES as face (face.v)}
									<div class="face" style="transform: {face.t}">
										<div class="pips">
											{#each CELLS as cell (cell)}
												<i class:pip={PIP_CELLS[value]?.includes(cell) ?? false}></i>
											{/each}
										</div>
									</div>
								{/each}
							</div>
						</div>
					{/each}
				{/key}
			</div>
		{:else}
			<span class="font-mono text-[9px] text-micro-foreground" style="letter-spacing: 0.22em">
				DICE TRAY · STANDBY
			</span>
		{/if}
	</div>

	{#if roll && !rolling}
		<div
			class={cn(
				"total-badge font-mono rounded border px-2 py-0.5",
				roll.doubles
					? "border-signal-amber/50 text-signal-amber"
					: "border-border-strong text-signal-ion",
				compact ? "text-[9px]" : "text-[10px]",
			)}
			style="letter-spacing: 0.14em"
			data-dice-total={roll.total}
		>
			TOTAL {roll.total}{roll.doubles ? " · DOUBLES" : ""}
		</div>
	{/if}
</div>

<style>
	.tray-well {
		background:
			radial-gradient(120% 90% at 50% 0%, rgba(75, 225, 255, 0.05), transparent 60%),
			linear-gradient(180deg, #0a101d, #060a13);
		box-shadow:
			inset 0 3px 12px rgba(0, 0, 0, 0.75),
			inset 0 -1px 0 rgba(233, 238, 251, 0.07),
			0 1px 0 rgba(233, 238, 251, 0.05);
	}
	.dice-perspective {
		perspective: 460px;
	}
	.cube-slot {
		position: relative;
		width: var(--cube, 40px);
		height: var(--cube, 40px);
		transform-style: preserve-3d;
		transform: rotateX(var(--fx)) rotateY(var(--fy));
	}
	.cube-slot.rolling {
		animation: dice-tumble var(--tumble) cubic-bezier(0.32, 0.42, 0.38, 1) both;
		animation-delay: var(--delay);
	}
	.cube-slot.locked {
		animation: dice-lock 220ms cubic-bezier(0.34, 1.9, 0.64, 1) both;
	}
	.cube {
		position: absolute;
		inset: 0;
		transform-style: preserve-3d;
	}
	.face {
		position: absolute;
		inset: 0;
		border-radius: 5px;
		background:
			radial-gradient(80% 80% at 30% 20%, rgba(233, 238, 251, 0.12), transparent 55%),
			linear-gradient(160deg, #16233b, #0c1424);
		border: 1px solid #2a3852;
		box-shadow: inset 0 0 8px rgba(0, 0, 0, 0.6);
		backface-visibility: hidden;
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		place-items: center;
		width: 100%;
		height: 100%;
		padding: 14%;
	}
	.pips i {
		width: 72%;
		height: 72%;
		border-radius: 9999px;
	}
	.pips i.pip {
		background: radial-gradient(circle at 35% 30%, #9defff, var(--signal-ion) 70%);
		box-shadow: 0 0 6px color-mix(in srgb, var(--signal-ion) 70%, transparent);
	}
	.total-badge {
		animation: badge-pop 240ms cubic-bezier(0.34, 1.6, 0.64, 1) both;
		background: rgba(6, 10, 19, 0.85);
	}

	@keyframes dice-tumble {
		0% {
			transform: rotateX(520deg) rotateY(680deg) rotateZ(160deg) translateZ(24px);
		}
		60% {
			transform: rotateX(230deg) rotateY(310deg) rotateZ(50deg) translateZ(9px);
		}
		100% {
			transform: rotateX(var(--fx)) rotateY(var(--fy)) rotateZ(0deg) translateZ(0px);
		}
	}
	@keyframes dice-lock {
		0% {
			transform: rotateX(var(--fx)) rotateY(var(--fy)) scale(1);
		}
		45% {
			transform: rotateX(var(--fx)) rotateY(var(--fy)) scale(1.13);
		}
		100% {
			transform: rotateX(var(--fx)) rotateY(var(--fy)) scale(1);
		}
	}
</style>