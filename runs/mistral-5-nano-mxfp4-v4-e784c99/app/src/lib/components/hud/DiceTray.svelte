<script lang="ts">
	import type { DiceRoll, DiceValue } from '$lib/engine/types';
	import { MOTION } from '$lib/components/motion/choreography';

	let {
		dice = null,
		phase = 'settled',
		motionScale = 1,
	}: { dice?: DiceRoll | null; phase?: string; motionScale?: number } = $props();

	const faces: readonly DiceValue[] = [1, 2, 3, 4, 5, 6];
	const pipLayouts: Record<DiceValue, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};
	let values = $derived<readonly DiceValue[] | null>(dice ? [dice[0], dice[1]] : null);
	const unrolledFaces: readonly DiceValue[] = [1, 6];

	function finalRotation(value: DiceValue): string {
		switch (value) {
			case 1:
				return 'rotateX(0deg) rotateY(0deg)';
			case 2:
				return 'rotateX(0deg) rotateY(180deg)';
			case 3:
				return 'rotateX(0deg) rotateY(-90deg)';
			case 4:
				return 'rotateX(0deg) rotateY(90deg)';
			case 5:
				return 'rotateX(-90deg) rotateY(0deg)';
			case 6:
				return 'rotateX(90deg) rotateY(0deg)';
		}
	}

	function pipStyle(index: number): string {
		return `grid-column: ${index % 3 + 1};grid-row: ${Math.floor(index / 3) + 1}`;
	}
</script>

<div
	class="dice-tray"
	data-phase={phase}
	role="group"
	aria-label="Tactical dice tray"
	style={`--dice-tumble-duration: ${MOTION.diceTumble * motionScale}ms;--dice-settle-duration: ${MOTION.diceSettle * motionScale}ms;--dice-face-duration: ${MOTION.diceSettle * motionScale}ms;`}
>
	<div class="dice-cubes">
		{#if values}
			{#each values as value, cubeIndex (cubeIndex)}
				<div
					class="die-cube"
					data-value={value}
					style={`--final-rotation: ${finalRotation(value)}`}
				>
					{#each faces as face (face)}
						<div class={`die-face face-${face}`} data-face={face}>
							{#each pipLayouts[face] as pip (pip)}
								<span class="pip" style={pipStyle(pip)}></span>
							{/each}
						</div>
					{/each}
				</div>
			{/each}
		{:else}
			<div class="unrolled-dice" role="img" aria-label="Dice not rolled">
				{#each unrolledFaces as face (face)}
					<span class="unrolled-die" aria-hidden="true">
						{#each pipLayouts[face] as pip (pip)}<span class="pip" style={pipStyle(pip)}></span>{/each}
					</span>
				{/each}
			</div>
		{/if}
	</div>
	<div class="dice-total">
		<span>2D6</span>
		<strong>{dice ? dice[0] + dice[1] : '—'}</strong>
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		min-width: 0;
		padding: 9px 12px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: radial-gradient(circle at 50% 20%, var(--surface-bezel), #050a13 75%);
		box-shadow: inset 0 4px 14px rgb(0 0 0 / 65%), 0 1px 0 rgb(233 238 251 / 6%);
		perspective: 500px;
	}
	.dice-cubes { display: flex; gap: 12px; transform-style: preserve-3d; }
	.unrolled-dice { display: flex; gap: 12px; }
	.unrolled-die { display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); width: 46px; height: 46px; padding: 7px; border: 1px solid var(--border-strong); border-radius: 6px; background: linear-gradient(145deg, #1a2940, #09111f); box-shadow: inset 0 1px 0 rgb(233 238 251 / 12%), inset 0 -3px 6px rgb(0 0 0 / 45%); transform: rotateX(55deg) rotateZ(-8deg); }
	.die-cube {
		position: relative;
		width: 46px;
		height: 46px;
		transform: var(--final-rotation);
		transform-style: preserve-3d;
		transition: transform var(--dice-face-duration, 180ms) cubic-bezier(.2, .8, .2, 1);
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 7px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: linear-gradient(145deg, #1a2940, #09111f);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 12%), inset 0 -3px 6px rgb(0 0 0 / 45%);
		backface-visibility: hidden;
	}
	.face-1 { transform: translateZ(23px); }
	.face-2 { transform: rotateY(180deg) translateZ(23px); }
	.face-3 { transform: rotateY(90deg) translateZ(23px); }
	.face-4 { transform: rotateY(-90deg) translateZ(23px); }
	.face-5 { transform: rotateX(90deg) translateZ(23px); }
	.face-6 { transform: rotateX(-90deg) translateZ(23px); }
	.pip {
		width: 6px;
		height: 6px;
		align-self: center;
		justify-self: center;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgb(75 225 255 / 45%);
	}
	.face-2 .pip, .face-4 .pip, .face-6 .pip { background: var(--signal-amber); box-shadow: 0 0 4px rgb(255 184 77 / 40%); }
	.dice-total {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 38px;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	.dice-total span { color: var(--micro-foreground); font-size: 10px; letter-spacing: .14em; }
	.dice-total strong { color: var(--signal-ion); font-size: 24px; line-height: 1; }
	.dice-tray[data-phase='tumbling'] .die-cube {
		animation: dice-tumble var(--dice-tumble-duration, 650ms) cubic-bezier(.25, .6, .3, 1) both;
	}
	.dice-tray[data-phase='settling'] .die-cube { animation: dice-settle var(--dice-settle-duration, 180ms) ease-out; }
	@keyframes dice-tumble {
		0% { transform: rotateX(0) rotateY(0) rotateZ(0) translateY(0); }
		35% { transform: rotateX(220deg) rotateY(150deg) rotateZ(18deg) translateY(-9px); }
		70% { transform: rotateX(510deg) rotateY(390deg) rotateZ(-12deg) translateY(3px); }
		100% { transform: var(--final-rotation) translateY(0); }
	}
	@keyframes dice-settle {
		0% { transform: var(--final-rotation) scale(1.08); }
		100% { transform: var(--final-rotation) scale(1); }
	}
	@media (max-width: 639px) {
		.dice-tray { gap: 9px; padding: 6px 9px; }
		.die-cube { width: 38px; height: 38px; }
		.face-1 { transform: translateZ(19px); }
		.face-2 { transform: rotateY(180deg) translateZ(19px); }
		.face-3 { transform: rotateY(90deg) translateZ(19px); }
		.face-4 { transform: rotateY(-90deg) translateZ(19px); }
		.face-5 { transform: rotateX(90deg) translateZ(19px); }
		.face-6 { transform: rotateX(-90deg) translateZ(19px); }
		.pip { width: 5px; height: 5px; }
		.dice-cubes, .unrolled-dice { gap: 9px; }
		.unrolled-die { width: 38px; height: 38px; font-size: 17px; }
		.dice-total strong { font-size: 20px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.die-cube, .dice-tray[data-phase='tumbling'] .die-cube, .dice-tray[data-phase='settling'] .die-cube { animation: none; transition: none; }
	}
</style>
