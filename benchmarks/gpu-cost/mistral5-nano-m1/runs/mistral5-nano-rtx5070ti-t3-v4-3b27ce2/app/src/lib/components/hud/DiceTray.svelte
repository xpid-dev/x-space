<script lang="ts">
	import type { Dice } from '$lib/engine/types';
	import DieCube from './DieCube.svelte';

	interface Props {
		dice: Dice | null;
		tumbling: boolean;
		rollSerial: number;
	}

	let { dice, tumbling, rollSerial }: Props = $props();
	let total = $derived(dice ? dice[0] + dice[1] : null);
</script>

<section class="dice-tray" aria-label="Tactical dice tray" data-dice-total={total ?? '—'}>
	<div class="tray-label">
		<span>2D6 // TACTICAL ROLL</span>
		<span class="total-lock">{total ?? '—'}</span>
	</div>
	<div class="cube-row">
		{#key rollSerial}
			<DieCube value={dice?.[0] ?? null} {tumbling} />
			<DieCube value={dice?.[1] ?? null} {tumbling} />
		{/key}
	</div>
	<div class="tray-footer">
		<span class="status-light" class:live={tumbling}></span>
		{tumbling ? 'TUMBLING VECTORS' : dice ? 'ROLL LOCKED' : 'AWAITING VECTOR'}
	</div>
</section>

<style>
	.dice-tray {
		display: flex;
		min-width: 0;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 10px;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: #070d18;
		box-shadow: inset 0 5px 16px rgb(0 0 0 / 55%), 0 1px 0 rgb(233 238 251 / 6%);
	}
	.tray-label,
	.tray-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.1em;
	}
	.total-lock {
		color: var(--signal-amber);
		font-size: 15px;
		font-weight: 700;
	}
	.cube-row {
		display: flex;
		gap: 18px;
		padding: 14px 8px;
		perspective: 500px;
		transform-style: preserve-3d;
	}
	.tray-footer {
		justify-content: center;
		gap: 6px;
	}
	.status-light {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--border-strong);
	}
	.status-light.live {
		background: var(--signal-amber);
		box-shadow: 0 0 7px var(--signal-amber);
	}
	@media (max-width: 600px) {
		.dice-tray { padding: 2px; line-height: 1; }
		.tray-label, .tray-footer { font-size: 10px; line-height: 1; }
		.total-lock { font-size: 13px; }
		.cube-row { gap: 8px; padding: 1px; }
		.dice-tray :global(.die-cube) {
			--die-depth: 18px;
			width: 36px;
			height: 36px;
			flex-basis: 36px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.status-light.live { box-shadow: none; }
	}
</style>
