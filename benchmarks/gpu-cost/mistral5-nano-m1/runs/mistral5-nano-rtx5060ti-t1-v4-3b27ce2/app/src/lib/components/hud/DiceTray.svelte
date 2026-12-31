<script lang="ts" module>
	import type { DiceRoll } from '$lib/engine/types';

	const PIPS: Record<number, readonly (readonly [number, number])[]> = {
		1: [[2, 2]],
		2: [[1, 1], [3, 3]],
		3: [[1, 1], [2, 2], [3, 3]],
		4: [[1, 1], [1, 3], [3, 1], [3, 3]],
		5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
		6: [[1, 1], [1, 3], [2, 1], [2, 3], [3, 1], [3, 3]],
	};
	const ORIENTATION: Record<number, readonly [number, number]> = {
		1: [0, 0],
		2: [-90, 0],
		3: [0, -90],
		4: [0, 90],
		5: [90, 0],
		6: [0, 180],
	};
</script>

<script lang="ts">
	let {
		dice = null,
		rolling = false,
		locked = true,
	}: { dice?: DiceRoll | null; rolling?: boolean; locked?: boolean } = $props();
	const faces = [1, 2, 3, 4, 5, 6] as const;
</script>

<div class="dice-tray" class:rolling data-dice-total={locked && dice ? dice.total : '—'} role="group" aria-label="Tactical dice tray">
	<div class="dice-scene" aria-hidden="true">
		{#each [0, 1] as dieIndex (dieIndex)}
			<div
				class="die-cube"
				class:rolling
				style:--final-x="{dice ? ORIENTATION[dice[dieIndex === 0 ? 'first' : 'second']]?.[0] ?? 0 : 0}deg"
				style:--final-y="{dice ? ORIENTATION[dice[dieIndex === 0 ? 'first' : 'second']]?.[1] ?? 0 : 0}deg"
			>
				{#each faces as face (face)}
					<div class="die-face face-{face}">
						{#each PIPS[face] ?? [] as pip (pip.join('-'))}
							<span class="pip" style:grid-area="{pip[0]} / {pip[1]}"></span>
						{/each}
					</div>
				{/each}
			</div>
		{/each}
	</div>
	<div class="dice-readout" aria-live="polite">
		<span class="micro-label">2D6 TELEMETRY</span>
		<strong>{locked && dice ? `${dice.first} + ${dice.second} = ${dice.total}` : rolling ? 'TUMBLING…' : 'AWAITING ROLL'}</strong>
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		min-height: 92px;
		padding: 10px 12px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: radial-gradient(circle at 50% 30%, #17263c, #070d18 72%);
		box-shadow: inset 0 2px 12px rgb(0 0 0 / 65%), 0 1px 0 rgb(233 238 251 / 6%);
	}
	.dice-scene {
		display: flex;
		gap: 12px;
		perspective: 240px;
		transform-style: preserve-3d;
	}
	.die-cube {
		position: relative;
		width: 42px;
		height: 42px;
		transform-style: preserve-3d;
		transform: rotateX(var(--final-x)) rotateY(var(--final-y));
	}
	.die-cube.rolling {
		animation: dice-tumble 650ms cubic-bezier(.2, .75, .25, 1) both;
	}
	.die-face {
		position: absolute;
		display: grid;
		grid-template: repeat(3, 1fr) / repeat(3, 1fr);
		width: 42px;
		height: 42px;
		padding: 5px;
		box-sizing: border-box;
		border: 1px solid #38506a;
		border-radius: 6px;
		background: linear-gradient(145deg, #253b52, #0b1422 70%);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 18%), inset 0 -3px 5px rgb(0 0 0 / 45%);
		backface-visibility: hidden;
	}
	.face-1 { transform: translateZ(21px); }
	.face-2 { transform: rotateX(90deg) translateZ(21px); }
	.face-3 { transform: rotateY(90deg) translateZ(21px); }
	.face-4 { transform: rotateY(-90deg) translateZ(21px); }
	.face-5 { transform: rotateX(-90deg) translateZ(21px); }
	.face-6 { transform: rotateY(180deg) translateZ(21px); }
	.pip {
		width: 6px;
		height: 6px;
		place-self: center;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgb(75 225 255 / 45%);
	}
	.dice-readout { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
	.micro-label { color: var(--micro-foreground); font: 500 9px/1 var(--font-mono); letter-spacing: .14em; }
	.dice-readout strong { color: var(--signal-ion); font: 600 13px/1.2 var(--font-mono); white-space: nowrap; }
	@keyframes dice-tumble {
		0% { transform: rotateX(0) rotateY(0) rotateZ(0) translateZ(0); }
		35% { transform: rotateX(190deg) rotateY(230deg) rotateZ(24deg) translateZ(18px); }
		70% { transform: rotateX(410deg) rotateY(510deg) rotateZ(-12deg) translateZ(8px); }
		100% { transform: rotateX(var(--final-x)) rotateY(var(--final-y)) rotateZ(0) translateZ(0); }
	}
	@media (max-width: 600px) {
		.dice-tray { min-height: 64px; gap: 8px; padding: 6px; }
		.die-cube, .die-face { width: 36px; height: 36px; }
		.face-1, .face-2, .face-3, .face-4, .face-5, .face-6 { transform-origin: center; }
		.face-1 { transform: translateZ(18px); }
		.face-2 { transform: rotateX(90deg) translateZ(18px); }
		.face-3 { transform: rotateY(90deg) translateZ(18px); }
		.face-4 { transform: rotateY(-90deg) translateZ(18px); }
		.face-5 { transform: rotateX(-90deg) translateZ(18px); }
		.face-6 { transform: rotateY(180deg) translateZ(18px); }
		.dice-readout strong { font-size: 11px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.die-cube.rolling { animation: none; }
	}
</style>
