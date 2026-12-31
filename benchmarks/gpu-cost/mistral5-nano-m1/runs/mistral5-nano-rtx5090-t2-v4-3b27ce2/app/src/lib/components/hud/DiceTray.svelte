<script lang="ts">
	import type { DieValue, DiceRoll } from '$lib/engine/types';
	import { diceView } from './dice';

	let { roll, phase }: { roll: DiceRoll | null; phase: 'idle' | 'tumble' | 'settle' } = $props();
	const faces: readonly DieValue[] = [1, 2, 3, 4, 5, 6];
	let view = $derived(diceView(roll, phase));

	function faceTransform(face: DieValue): string {
		switch (face) {
			case 1: return 'translateZ(23px)';
			case 2: return 'rotateY(180deg) translateZ(23px)';
			case 3: return 'rotateY(90deg) translateZ(23px)';
			case 4: return 'rotateY(-90deg) translateZ(23px)';
			case 5: return 'rotateX(90deg) translateZ(23px)';
			case 6: return 'rotateX(-90deg) translateZ(23px)';
		}
	}

	function settledTransform(value: DieValue): string {
		switch (value) {
			case 1: return 'rotateX(-10deg) rotateY(0deg)';
			case 2: return 'rotateX(-10deg) rotateY(180deg)';
			case 3: return 'rotateX(-10deg) rotateY(-90deg)';
			case 4: return 'rotateX(-10deg) rotateY(90deg)';
			case 5: return 'rotateX(-100deg) rotateY(0deg)';
			case 6: return 'rotateX(80deg) rotateY(0deg)';
		}
	}
</script>

<div
	class="dice-tray"
	data-phase={phase}
	data-empty={roll === null}
	data-revealed={view.revealed}
	role="group"
	aria-label={view.label}
>
	<div class="dice-cubes" aria-hidden="true">
		{#each [view.displayRoll.first, view.displayRoll.second] as value, index (index)}
			<div class="die" class:tumbling={phase === 'tumble'} class:settling={phase === 'settle'} data-value={value}>
				<div class="cube" style={`transform: ${settledTransform(value)}`}>
					{#each faces as face (face)}
						<span class="face" style={`transform: ${faceTransform(face)}`} data-face={face}>
							<span class:pip={face > 1}>{face}</span>
						</span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	<div class="dice-total">
		<span aria-hidden="true">{view.totalLabel}</span>
		<strong aria-hidden="true">{view.total}</strong>
		<span class="sr-only">{view.announcement}</span>
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 82px;
		padding: 10px 12px;
		border: 1px solid var(--border-strong);
		border-radius: 4px;
		background: radial-gradient(circle at 50% 20%, var(--surface-bezel), var(--background) 75%);
		box-shadow: inset 0 5px 18px rgb(0 0 0 / 55%);
		perspective: 650px;
	}
	.dice-cubes { display: flex; gap: 14px; padding: 5px 8px; }
	.dice-tray[data-empty='true'] .die { opacity: .45; }
	.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
	.die { width: 46px; height: 46px; transform-style: preserve-3d; }
	.cube { position: relative; width: 46px; height: 46px; transform-style: preserve-3d; }
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: linear-gradient(135deg, var(--surface-elevated), #080e1a);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 12%), inset 0 -4px 8px rgb(0 0 0 / 35%);
		backface-visibility: hidden;
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 20px;
		font-weight: 700;
	}
	.face .pip { color: var(--signal-amber); font-size: 16px; }
	.die.tumbling .cube { animation: dice-tumble 650ms cubic-bezier(.2,.7,.3,1); }
	.die.settling .cube { animation: dice-settle 180ms ease-out; }
	.dice-total { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; font-family: var(--font-mono); }
	.dice-total span { color: var(--micro-foreground); font-size: 8px; letter-spacing: .14em; }
	.dice-total strong { color: var(--signal-amber); font-size: 25px; line-height: 1; font-variant-numeric: tabular-nums; }
	@keyframes dice-tumble {
		0% { transform: rotateX(0) rotateY(0) rotateZ(0); }
		45% { transform: rotateX(420deg) rotateY(760deg) rotateZ(160deg); }
		100% { transform: rotateX(720deg) rotateY(1080deg) rotateZ(360deg); }
	}
	@keyframes dice-settle {
		0% { translate: 0 -5px; }
		70% { translate: 0 2px; }
		100% { translate: 0 0; }
	}
	@media (max-width: 599px) {
		.dice-tray { min-height: 70px; padding: 7px 9px; }
		.die, .cube { width: 38px; height: 38px; }
		.face { font-size: 17px; }
		.face:nth-child(1) { transform: translateZ(19px) !important; }
		.face:nth-child(2) { transform: rotateY(180deg) translateZ(19px) !important; }
		.face:nth-child(3) { transform: rotateY(90deg) translateZ(19px) !important; }
		.face:nth-child(4) { transform: rotateY(-90deg) translateZ(19px) !important; }
		.face:nth-child(5) { transform: rotateX(90deg) translateZ(19px) !important; }
		.face:nth-child(6) { transform: rotateX(-90deg) translateZ(19px) !important; }
		.dice-cubes { gap: 9px; padding: 4px; }
		.dice-total strong { font-size: 21px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.die.tumbling .cube, .die.settling .cube { animation: none; }
	}
</style>
