<script lang="ts">
	import type { DicePair } from '$lib/engine/types';

	let {
		dice,
		tumbling = false,
		settled = false,
	}: { dice: DicePair; tumbling?: boolean; settled?: boolean } = $props();
	const faces = [1, 2, 3, 4, 5, 6] as const;
</script>

<div
	class="dice-tray"
	class:tumbling
	data-testid="dice-tray"
	data-motion={tumbling ? 'tumbling' : settled ? 'settled' : 'idle'}
	aria-label="Tactical dice tray"
>
	<div class="dice-pair">
		{#each dice as die, dieIndex (dieIndex)}
			<div
				class="die-cube"
				class:tumbling
				data-value={die}
				data-testid={`die-${dieIndex}`}
			>
				{#each faces as face (face)}
					<span class="die-face face-{face}">{face}</span>
				{/each}
			</div>
		{/each}
	</div>
	<div class="dice-total" class:locked={settled} data-testid="dice-total">
		<span>TOTAL</span>
		<strong>{dice[0] + dice[1]}</strong>
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
		min-width: 154px;
		padding: 9px 10px;
		background: radial-gradient(circle at 50% 20%, var(--surface-bezel), #050912 75%);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 5px 14px rgb(0 0 0 / 65%), 0 1px rgb(233 238 251 / 6%);
	}

	.dice-pair {
		display: flex;
		gap: 9px;
		perspective: 500px;
	}

	.die-cube {
		position: relative;
		width: 44px;
		height: 44px;
		transform-style: preserve-3d;
		transition: transform 180ms ease-out;
	}

	.die-cube[data-value='1'] { transform: rotateX(0) rotateY(0); }
	.die-cube[data-value='2'] { transform: rotateX(0) rotateY(-90deg); }
	.die-cube[data-value='3'] { transform: rotateX(0) rotateY(180deg); }
	.die-cube[data-value='4'] { transform: rotateX(0) rotateY(90deg); }
	.die-cube[data-value='5'] { transform: rotateX(-90deg) rotateY(0); }
	.die-cube[data-value='6'] { transform: rotateX(90deg) rotateY(0); }

	.die-cube.tumbling {
		animation: dice-tumble 650ms cubic-bezier(0.2, 0.75, 0.25, 1) backwards;
	}

	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		backface-visibility: hidden;
		color: var(--signal-amber);
		background: linear-gradient(145deg, #1b2a43, #080e1a);
		border: 1px solid #39516c;
		box-shadow: inset 0 1px rgb(233 238 251 / 14%), inset 0 -5px 10px rgb(0 0 0 / 45%);
		font-family: var(--font-mono);
		font-size: 19px;
		font-weight: 700;
	}

	.face-1 { transform: translateZ(22px); }
	.face-2 { transform: rotateY(90deg) translateZ(22px); }
	.face-3 { transform: rotateY(180deg) translateZ(22px); }
	.face-4 { transform: rotateY(-90deg) translateZ(22px); }
	.face-5 { transform: rotateX(90deg) translateZ(22px); }
	.face-6 { transform: rotateX(-90deg) translateZ(22px); }

	.dice-total {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 40px;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
	}

	.dice-total span {
		font-size: 8px;
		letter-spacing: 0.14em;
	}

	.dice-total strong {
		color: var(--foreground);
		font-size: 25px;
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}

	.dice-total.locked strong {
		color: var(--signal-ion);
	}

	@keyframes dice-tumble {
		0% { transform: rotateX(0) rotateY(0) rotateZ(0) translateZ(0); }
		35% { transform: rotateX(220deg) rotateY(150deg) rotateZ(35deg) translateZ(18px); }
		70% { transform: rotateX(510deg) rotateY(390deg) rotateZ(-20deg) translateZ(8px); }
		100% { transform: rotateX(720deg) rotateY(720deg) rotateZ(0) translateZ(0); }
	}

	@media (max-width: 700px) {
		.dice-total span {
			font-size: 11px;
		}

		.dice-total strong {
			font-size: 28px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.die-cube,
		.die-cube.tumbling {
			animation: none !important;
			transition: none !important;
		}
	}
</style>
