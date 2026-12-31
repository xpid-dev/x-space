<script lang="ts">
	import type { DiceState } from '$lib/stores/game.svelte';

	let { dice }: { dice: DiceState | null } = $props();

	let cube1 = $state<HTMLDivElement | null>(null);
	let cube2 = $state<HTMLDivElement | null>(null);
	let tray = $state<HTMLDivElement | null>(null);

	/** Face placement on the cube (each face pushed out to --die-half). */
	const FACE_PLACEMENT: Record<number, string> = {
		1: 'translateZ(var(--die-half))',
		2: 'rotateX(90deg) translateZ(var(--die-half))',
		3: 'rotateY(90deg) translateZ(var(--die-half))',
		4: 'rotateY(-90deg) translateZ(var(--die-half))',
		5: 'rotateX(-90deg) translateZ(var(--die-half))',
		6: 'rotateY(180deg) translateZ(var(--die-half))'
	};

	/** Cube orientation that brings each face to the viewer. */
	const FACE_ORIENTATION: Record<number, { x: number; y: number }> = {
		1: { x: 0, y: 0 },
		2: { x: -90, y: 0 },
		3: { x: 0, y: -90 },
		4: { x: 0, y: 90 },
		5: { x: 90, y: 0 },
		6: { x: 0, y: 180 }
	};

	const PIPS: Record<number, readonly (readonly [number, number])[]> = {
		1: [[50, 50]],
		2: [
			[27, 27],
			[73, 73]
		],
		3: [
			[27, 27],
			[50, 50],
			[73, 73]
		],
		4: [
			[27, 27],
			[73, 27],
			[27, 73],
			[73, 73]
		],
		5: [
			[27, 27],
			[73, 27],
			[50, 50],
			[27, 73],
			[73, 73]
		],
		6: [
			[27, 24],
			[73, 24],
			[27, 50],
			[73, 50],
			[27, 76],
			[73, 76]
		]
	};

	const FACES = [1, 2, 3, 4, 5, 6] as const;

	function orient(value: number | undefined): { x: number; y: number } {
		return FACE_ORIENTATION[value ?? 1] ?? { x: 0, y: 0 };
	}

	function cubeTransform(value: number | undefined): string {
		const o = orient(value);
		return `rotateX(${o.x}deg) rotateY(${o.y}deg)`;
	}

	// Physical tumble: spin from offset orientations into the rolled faces,
	// with a tray bounce; the CSS spring transition then settles the recoil.
	$effect(() => {
		if (!dice?.tumbling) return;
		const animations: Animation[] = [];
		const cubes = [cube1, cube2];
		cubes.forEach((el, i) => {
			if (!el) return;
			const value = i === 0 ? dice.d1 : dice.d2;
			const o = orient(value);
			const spins = 2 + i;
			animations.push(
				el.animate(
					[
						{
							transform: `rotateX(${o.x - 720 * spins}deg) rotateY(${o.y - 1080 * spins}deg) rotateZ(${-360 * spins}deg)`
						},
						{ transform: `rotateX(${o.x}deg) rotateY(${o.y}deg) rotateZ(0deg)` }
					],
					{ duration: dice.tumbleMs, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' }
				)
			);
		});
		if (tray) {
			animations.push(
				tray.animate(
					[
						{ transform: 'translateY(0)' },
						{ transform: 'translateY(-12%)', offset: 0.3 },
						{ transform: 'translateY(0)', offset: 0.55 },
						{ transform: 'translateY(-5%)', offset: 0.75 },
						{ transform: 'translateY(0)', offset: 1 }
					],
					{ duration: dice.tumbleMs, easing: 'ease-out' }
				)
			);
		}
		return () => {
			for (const animation of animations) animation.cancel();
		};
	});

	const total = $derived(dice ? dice.d1 + dice.d2 : null);
</script>

{#snippet cubeFaces()}
	{#each FACES as face (face)}
		<div class="die-face" style="transform: {FACE_PLACEMENT[face]}">
			{#each PIPS[face] ?? [] as pip, pipIndex (pipIndex)}
				<span
					class="die-pip {face === 1 ? 'accent' : ''}"
					style="left: {pip[0]}%; top: {pip[1]}%"
				></span>
			{/each}
		</div>
	{/each}
{/snippet}

<div class="dice-tray" bind:this={tray} data-testid="dice-tray" aria-label="Tactical dice tray">
	<div class="die {dice ? '' : 'die-idle'}">
		<div
			class="die-cube"
			bind:this={cube1}
			style="transform: {cubeTransform(dice?.d1)}"
		>
			{@render cubeFaces()}
		</div>
	</div>
	<div class="die {dice ? '' : 'die-idle'}">
		<div
			class="die-cube"
			bind:this={cube2}
			style="transform: {cubeTransform(dice?.d2)}"
		>
			{@render cubeFaces()}
		</div>
	</div>
	<div class="dice-total" data-testid="dice-total">
		{#if total !== null}
			<span class="micro-label">TOTAL</span>
			<span class="total-value">{String(total).padStart(2, '0')}</span>
		{:else}
			<span class="micro-label">STANDBY</span>
		{/if}
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(10px, 2vmin, 18px);
		padding: clamp(8px, 1.6vmin, 14px) clamp(12px, 2.4vmin, 20px);
		--die-size: clamp(30px, 5.6vmin, 44px);
		--die-half: calc(var(--die-size) / 2);
	}
	.die {
		transform-style: preserve-3d;
	}
	.die-cube {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}
	.die-idle {
		opacity: 0.45;
	}
	.die-face {
		position: absolute;
	}
	.die-pip {
		position: absolute;
		width: 17%;
		aspect-ratio: 1;
		transform: translate(-50%, -50%);
		border-radius: 9999px;
	}
	.dice-total {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1px;
		min-width: 52px;
	}
	.total-value {
		font-family: var(--font-mono);
		font-size: clamp(16px, 2.6vmin, 22px);
		font-weight: 700;
		color: var(--signal-ion);
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}
</style>