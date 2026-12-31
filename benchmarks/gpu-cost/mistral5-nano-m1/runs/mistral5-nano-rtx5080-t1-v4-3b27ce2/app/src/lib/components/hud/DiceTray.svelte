<script lang="ts">
	import { totalDice } from '$lib/engine/game';
	import type { DieValue, DiceRoll } from '$lib/engine/types';

	interface Props {
		roll: DiceRoll | null;
		tumbling: boolean;
		reducedMotion: boolean;
	}

	let { roll, tumbling, reducedMotion }: Props = $props();
	const faces: readonly DieValue[] = [1, 2, 3, 4, 5, 6];
	const rotations: Record<DieValue, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(0deg) rotateY(180deg)',
		3: 'rotateX(0deg) rotateY(-90deg)',
		4: 'rotateX(0deg) rotateY(90deg)',
		5: 'rotateX(-90deg) rotateY(0deg)',
		6: 'rotateX(90deg) rotateY(0deg)',
	};
</script>

<div
	class={`dice-tray${tumbling ? ' is-tumbling' : ''}${reducedMotion ? ' motion-reduced' : ''}`}
	data-dice-settled={tumbling ? 'false' : 'true'}
	data-tumbling={tumbling ? 'true' : 'false'}
	data-dice-total={roll ? totalDice(roll) : ''}
	aria-label="Tactical dice tray"
>
	<div class="dice-pair">
		{#each [roll?.dieA ?? 1, roll?.dieB ?? 1] as value, index (index)}
			<div class="die">
				<div class={`cube${tumbling ? ' is-tumbling' : ''}`} style={`transform:${rotations[value]}`}>
					{#each faces as face (face)}
						<div class={`face face-${face}`} data-face={face}>
							<span>{face}</span>
							<i></i><i></i><i></i>
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	<div class="dice-total">
		<span>2D6 // VECTOR</span>
		<strong>{roll ? totalDice(roll) : '—'}</strong>
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 92px;
		padding: 10px 12px;
		border: 1px solid var(--border-strong);
		background: radial-gradient(circle at 50% 20%, #14243a, #070d18 72%);
		box-shadow: inset 0 5px 18px rgba(0, 0, 0, 0.65), 0 1px rgba(233, 238, 251, 0.05);
		perspective: 500px;
	}
	.dice-pair {
		display: flex;
		gap: 18px;
		padding: 8px 12px;
		transform-style: preserve-3d;
	}
	.die {
		width: 48px;
		height: 48px;
		perspective: 300px;
		transform-style: preserve-3d;
	}
	.cube {
		position: relative;
		width: 48px;
		height: 48px;
		transform-style: preserve-3d;
		transition: transform 180ms ease-out;
	}
	.cube.is-tumbling {
		animation: dice-tumble 650ms cubic-bezier(0.2, 0.7, 0.3, 1);
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border: 1px solid #40516b;
		background: linear-gradient(135deg, #25364e, #0c1625 70%);
		box-shadow: inset 0 1px rgba(233, 238, 251, 0.18), inset 0 -5px 10px rgba(0, 0, 0, 0.35);
		backface-visibility: hidden;
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 21px;
		font-weight: 700;
	}
	.face span { transform: translateZ(1px); }
	.face i {
		position: absolute;
		width: 4px;
		height: 4px;
		border-radius: 50%;
		background: var(--signal-amber);
		box-shadow: 0 0 4px rgba(255, 184, 77, 0.5);
	}
	.face i:nth-of-type(1) { left: 6px; top: 6px; }
	.face i:nth-of-type(2) { right: 6px; bottom: 6px; }
	.face i:nth-of-type(3) { right: 6px; top: 6px; }
	.face-1 { transform: translateZ(24px); }
	.face-2 { transform: rotateY(180deg) translateZ(24px); }
	.face-3 { transform: rotateY(90deg) translateZ(24px); }
	.face-4 { transform: rotateY(-90deg) translateZ(24px); }
	.face-5 { transform: rotateX(90deg) translateZ(24px); }
	.face-6 { transform: rotateX(-90deg) translateZ(24px); }
	.dice-total {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 2px;
		font-family: var(--font-mono);
	}
	.dice-total span {
		color: var(--micro-foreground);
		font-size: 8px;
		letter-spacing: 0.12em;
	}
	.dice-total strong {
		color: var(--signal-amber);
		font-size: 28px;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.motion-reduced .cube,
	.motion-reduced .cube.is-tumbling {
		animation: none;
		transition: none;
	}
	@media (max-width: 700px) {
		.dice-tray {
			min-height: 72px;
			padding: 6px 10px;
		}
		.dice-total strong { font-size: 24px; }
	}
	@keyframes dice-tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0); }
		35% { transform: rotateX(190deg) rotateY(130deg) rotateZ(18deg) translateZ(24px); }
		70% { transform: rotateX(430deg) rotateY(310deg) rotateZ(-12deg) translateZ(8px); }
		100% { transform: rotateX(720deg) rotateY(720deg) rotateZ(0deg) translateZ(0); }
	}
</style>
