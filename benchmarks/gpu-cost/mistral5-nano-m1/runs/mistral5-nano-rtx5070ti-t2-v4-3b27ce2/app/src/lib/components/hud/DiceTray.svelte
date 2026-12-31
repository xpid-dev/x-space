<script lang="ts">
	import type { DiceRoll } from '$lib/engine/types';
	import type { Phase } from '$lib/stores/game.svelte';
	import { dieOrientation, diceAnimationFor, rollTotalVisible } from './dice';

	let {
		roll,
		phase,
		reducedMotion,
	}: { roll: DiceRoll | null; phase: Phase; reducedMotion: boolean } = $props();
	const faces = [1, 2, 3, 4, 5, 6] as const;
	const animation = $derived(diceAnimationFor(phase, reducedMotion));
</script>

<div
	class="dice-tray"
	role="group"
	data-phase={phase}
	data-total-visible={rollTotalVisible(phase, roll)}
	aria-label={phase === 'tumble' ? 'Dice tumbling' : roll ? `Dice total ${roll.total}` : 'Dice awaiting roll'}
>
	<div class="dice-cubes">
		{#each [0, 1] as cube (cube)}
			{@const die = cube === 0 ? roll?.first : roll?.second}
			{@const orientation = die ? dieOrientation(die) : { x: '0deg', y: '0deg' }}
			<div
				class="die-cube"
				class:tumbling={animation === 'tumble'}
				class:locked={animation === 'lock'}
				data-die={die ?? 0}
				style={`--rest-x:${orientation.x};--rest-y:${orientation.y}`}
			>
				{#each faces as face (face)}
					<span class={`die-face face-${face}`}>{face}</span>
				{/each}
			</div>
		{/each}
	</div>
	<div class="dice-total">
		<span>2D6</span>
		<strong>{roll && rollTotalVisible(phase, roll) ? roll.total : '—'}</strong>
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		min-height: 82px;
		padding: 8px 12px;
		border: 1px solid var(--border-strong);
		background: radial-gradient(circle at 50% 20%, var(--surface-bezel), var(--background) 75%);
		box-shadow: inset 0 5px 14px rgb(0 0 0 / 55%), 0 1px rgb(255 255 255 / 5%);
		perspective: 500px;
	}

	.dice-cubes {
		display: flex;
		gap: 14px;
		transform-style: preserve-3d;
	}

	.die-cube {
		position: relative;
		width: 44px;
		height: 44px;
		transform: rotateX(var(--rest-x, 0deg)) rotateY(var(--rest-y, 0deg));
		transform-style: preserve-3d;
	}

	.die-cube.tumbling { animation: dice-tumble 650ms cubic-bezier(.2, .75, .25, 1) both; }
	.die-cube.locked { animation: dice-lock 180ms ease-out both; }

	.die-face {
		position: absolute;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border: 1px solid var(--border-strong);
		background: linear-gradient(135deg, var(--surface-bezel), var(--card));
		box-shadow: inset 0 1px rgb(255 255 255 / 12%), inset 0 -4px 8px rgb(0 0 0 / 35%);
		color: var(--primary);
		font-family: var(--font-mono);
		font-size: 17px;
		font-weight: 700;
		backface-visibility: hidden;
	}

	.face-1 { transform: translateZ(22px); }
	.face-2 { transform: rotateY(90deg) translateZ(22px); color: var(--signal-amber); }
	.face-3 { transform: rotateY(180deg) translateZ(22px); }
	.face-4 { transform: rotateY(-90deg) translateZ(22px); color: var(--signal-amber); }
	.face-5 { transform: rotateX(90deg) translateZ(22px); }
	.face-6 { transform: rotateX(-90deg) translateZ(22px); color: var(--signal-amber); }

	.dice-total {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 42px;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
	}

	.dice-total span { font-size: 9px; letter-spacing: .14em; }
	.dice-total strong { color: var(--foreground); font-size: 25px; line-height: 1; }

	@keyframes dice-tumble {
		0% { transform: translateZ(0) rotateX(0) rotateY(0) rotateZ(0); }
		35% { transform: translateZ(28px) rotateX(190deg) rotateY(240deg) rotateZ(35deg); }
		70% { transform: translateZ(12px) rotateX(410deg) rotateY(510deg) rotateZ(-20deg); }
		100% {
			transform: translateZ(0) rotateX(calc(var(--rest-x, 0deg) + 720deg)) rotateY(calc(var(--rest-y, 0deg) + 720deg)) rotateZ(0);
		}
	}

	@keyframes dice-lock {
		0% {
			transform: translateZ(8px) rotateX(calc(var(--rest-x, 0deg) - 12deg)) rotateY(calc(var(--rest-y, 0deg) + 12deg)) scale(1.12);
		}
		100% { transform: translateZ(0) rotateX(var(--rest-x, 0deg)) rotateY(var(--rest-y, 0deg)) scale(1); }
	}

	@media (prefers-reduced-motion: reduce) {
		.die-cube.tumbling,
		.die-cube.locked { animation: none; }
	}

	@media (max-width: 760px) {
		.dice-tray { min-height: 56px; gap: 5px; padding: 3px 5px; }
		.dice-cubes { gap: 5px; }
		.die-cube, .die-face { width: 30px; height: 30px; }
		.die-face { font-size: 13px; }
		.dice-total { min-width: 28px; }
		.dice-total strong { font-size: 18px; }
		.face-1 { transform: translateZ(15px); }
		.face-2 { transform: rotateY(90deg) translateZ(15px); }
		.face-3 { transform: rotateY(180deg) translateZ(15px); }
		.face-4 { transform: rotateY(-90deg) translateZ(15px); }
		.face-5 { transform: rotateX(90deg) translateZ(15px); }
		.face-6 { transform: rotateX(-90deg) translateZ(15px); }
	}
</style>
