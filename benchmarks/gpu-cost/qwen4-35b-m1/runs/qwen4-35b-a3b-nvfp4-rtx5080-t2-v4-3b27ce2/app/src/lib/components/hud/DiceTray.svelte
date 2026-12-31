<script lang="ts">
	import { cn } from '$lib/utils';

	let {
		dice,
		rolling = false,
		tumbleMs = 720,
		seq = 0,
		class: className,
	}: {
		/** Settled dice faces once the roll has resolved (null before first roll). */
		dice: [number, number] | null;
		/** True while the tumble beat should play for the current seq. */
		rolling?: boolean;
		tumbleMs?: number;
		/** Increments per roll; re-keys the dice and badge so their CSS
		 *  animations (tumble, badge-lock) restart on every roll. */
		seq?: number;
		class?: string;
	} = $props();

	/**
	 * Cube face placements (CSS: Y down, Z toward viewer) and the cube
	 * orientation that brings each value's face to the viewer:
	 *   1 front · 6 back · 3 right · 4 left · 2 top · 5 bottom.
	 */
	const FACE_PLACE: Record<number, string> = {
		1: 'translateZ(var(--die-half))',
		2: 'rotateX(90deg) translateZ(var(--die-half))',
		3: 'rotateY(90deg) translateZ(var(--die-half))',
		4: 'rotateY(-90deg) translateZ(var(--die-half))',
		5: 'rotateX(-90deg) translateZ(var(--die-half))',
		6: 'rotateY(180deg) translateZ(var(--die-half))',
	};

	const FACE_UP: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(-90deg) rotateY(0deg)',
		3: 'rotateX(0deg) rotateY(-90deg)',
		4: 'rotateX(0deg) rotateY(90deg)',
		5: 'rotateX(90deg) rotateY(0deg)',
		6: 'rotateX(0deg) rotateY(180deg)',
	};

	const PIP_CELLS: Record<number, number[]> = {
		1: [5],
		2: [1, 9],
		3: [1, 5, 9],
		4: [1, 3, 7, 9],
		5: [1, 3, 5, 7, 9],
		6: [1, 3, 4, 6, 7, 9],
	};

	const faces = [1, 2, 3, 4, 5, 6];
	const total = $derived(dice ? dice[0] + dice[1] : 0);
	const doubles = $derived(dice ? dice[0] === dice[1] : false);

	function orientation(value: number): string {
		return FACE_UP[value] ?? 'rotateX(0deg) rotateY(0deg)';
	}
</script>

<div class={cn('dice-tray', className)} style:--tumble-ms="{tumbleMs}ms" data-dice-tray data-seq={seq}>
	<div class="dice-row">
		{#if dice}
			<!-- Keyed on seq so each roll recreates the die nodes and the
			     tumble animation restarts (a persisted node would only ever
			     play it once). -->
			{#each [0, 1] as dieIndex (`${seq}:${dieIndex}`)}
				{@const value = dice[dieIndex] ?? 1}
				<div
					class="die"
					class:die--tumble={rolling}
					class:die--doubles={doubles}
					style:animation-delay={dieIndex === 1 ? 'calc(var(--tumble-ms) * -0.07)' : '0ms'}
				>
					<div class="cube" style:transform={orientation(value)}>
						{#each faces as face (face)}
							<div class="face" style:transform={FACE_PLACE[face] ?? ''}>
								{#each Array.from({ length: 9 }, (_, i) => i + 1) as cell (cell)}
									<span class="pip-slot">
										{#if PIP_CELLS[value]?.includes(cell)}
											<span class="pip"></span>
										{/if}
									</span>
								{/each}
							</div>
						{/each}
					</div>
				</div>
			{/each}
		{:else}
			<div class="die die--idle" aria-hidden="true">
				<div class="cube" style:transform="rotateX(0deg) rotateY(0deg)">
					{#each faces as face (face)}
						<div class="face" style:transform={FACE_PLACE[face] ?? ''}>
							{#each Array.from({ length: 9 }, (_, i) => i + 1) as cell (cell)}
								<span class="pip-slot">
									{#if face === 1 && PIP_CELLS[1]?.includes(cell)}
										<span class="pip"></span>
									{/if}
								</span>
							{/each}
						</div>
					{/each}
				</div>
			</div>
			<div class="die die--idle" aria-hidden="true">
				<div class="cube" style:transform="rotateX(0deg) rotateY(0deg)">
					{#each faces as face (face)}
						<div class="face" style:transform={FACE_PLACE[face] ?? ''}>
							{#each Array.from({ length: 9 }, (_, i) => i + 1) as cell (cell)}
								<span class="pip-slot">
									{#if face === 1 && PIP_CELLS[1]?.includes(cell)}
										<span class="pip"></span>
									{/if}
								</span>
							{/each}
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</div>

	{#if !dice}
		<div class="standby-caption font-mono" aria-hidden="true">AWAITING ROLL</div>
	{/if}

	{#if dice}
		{#key seq}
			<div class="total-badge font-mono" class:total-badge--doubles={doubles} data-dice-total={total}>
				<span>TOTAL {String(total).padStart(2, '0')}</span>
				{#if doubles}<span class="doubles-tag">DOUBLES</span>{/if}
			</div>
		{/key}
	{/if}
</div>

<style>
	.dice-tray {
		--die: clamp(30px, 9vw, 42px);
		--die-half: calc(var(--die) / 2);
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 10px 14px 8px;
		border-radius: 10px;
		background:
			radial-gradient(120% 90% at 50% 0%, rgb(75 225 255 / 0.05), transparent 55%),
			linear-gradient(180deg, #050810, #0a101d);
		border: 1px solid var(--border);
		box-shadow:
			inset 0 2px 10px rgb(0 0 0 / 0.8),
			inset 0 -1px 0 rgb(233 238 251 / 0.06),
			0 1px 0 rgb(233 238 251 / 0.05);
		perspective: 460px;
	}

	.dice-row {
		display: flex;
		gap: 18px;
		align-items: center;
		justify-content: center;
		min-height: calc(var(--die) + 14px);
		transform-style: preserve-3d;
	}

	.die {
		width: var(--die);
		height: var(--die);
		transform-style: preserve-3d;
		will-change: transform;
	}

	.die--tumble {
		animation: dice-tumble var(--tumble-ms) cubic-bezier(0.32, 0.18, 0.36, 1) both;
	}

	.cube {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 160ms ease-out;
	}

	.die--idle .cube {
		opacity: 0.4;
	}

	.standby-caption {
		font-size: 8px;
		font-weight: 700;
		letter-spacing: 0.26em;
		color: var(--micro-foreground);
	}

	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 14%;
		border-radius: 18%;
		background:
			linear-gradient(145deg, #1a2740, #0c1424 70%);
		border: 1px solid #2a3852;
		box-shadow: inset 0 0 8px rgb(0 0 0 / 0.55);
		backface-visibility: hidden;
	}

	.pip-slot {
		display: grid;
		place-items: center;
	}

	.pip {
		width: 62%;
		height: 62%;
		border-radius: 999px;
		background: radial-gradient(circle at 35% 30%, #9beeff, var(--signal-ion) 65%);
		box-shadow: 0 0 5px rgb(75 225 255 / 0.55);
	}

	.die--doubles .pip {
		background: radial-gradient(circle at 35% 30%, #ffd9a0, var(--signal-amber) 65%);
		box-shadow: 0 0 6px rgb(255 184 77 / 0.6);
	}

	.total-badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		opacity: 0;
		animation: badge-lock 240ms ease-out forwards;
		animation-delay: var(--tumble-ms);
		text-shadow: 0 0 8px rgb(75 225 255 / 0.4);
	}

	.total-badge--doubles {
		color: var(--signal-amber);
		text-shadow: 0 0 8px rgb(255 184 77 / 0.45);
	}

	.doubles-tag {
		font-size: 8px;
		padding: 1px 5px;
		border-radius: 4px;
		border: 1px solid currentColor;
		letter-spacing: 0.18em;
	}

	@keyframes dice-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translate3d(0, 0, 0);
		}
		25% {
			transform: rotateX(300deg) rotateY(160deg) rotateZ(90deg) translate3d(5px, -13px, 24px);
		}
		55% {
			transform: rotateX(540deg) rotateY(340deg) rotateZ(190deg) translate3d(-4px, -7px, 12px);
		}
		80% {
			transform: rotateX(690deg) rotateY(560deg) rotateZ(300deg) translate3d(2px, -2px, 3px);
		}
		92% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg) translate3d(0, 1px, 0) scale(1.05);
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg) translate3d(0, 0, 0) scale(1);
		}
	}

	@keyframes badge-lock {
		from {
			opacity: 0;
			transform: translateY(4px) scale(0.85);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.die--tumble {
			animation: none;
		}
		.total-badge {
			animation: none;
			animation-delay: 0ms;
			opacity: 1;
		}
		.cube {
			transition: none;
		}
	}
</style>