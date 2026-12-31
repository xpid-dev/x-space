<script lang="ts">
	import { DICE_SETTLE_MS, DICE_TUMBLE_MS } from '../game/choreography';
	import { DIE_FACES, dieRestTransform } from './dieCube';

	interface Props {
		value: number | null;
		tumbling: boolean;
	}

	let { value, tumbling }: Props = $props();
	let restTransform = $derived(dieRestTransform(value));
</script>

<div
	class="die-cube"
	class:tumbling
	style="--rest-transform: {restTransform}; --tumble-duration: {DICE_TUMBLE_MS}ms; --settle-duration: {DICE_SETTLE_MS}ms;"
	data-value={value ?? '—'}
	data-rest-transform={restTransform}
	aria-label={value === null ? 'Die awaiting roll' : `Die showing ${value}`}
>
	{#each DIE_FACES as face (face.value)}
		<div class="die-face" style="transform: {face.transform};" data-face={face.value}>
			<span class="face-number">{value === null ? '?' : face.value}</span>
			<span class="face-dot"></span>
		</div>
	{/each}
</div>

<style>
	.die-cube {
		--die-depth: 28px;
		position: relative;
		width: 56px;
		height: 56px;
		flex: 0 0 56px;
		transform: var(--rest-transform);
		transform-style: preserve-3d;
		transition: transform var(--settle-duration) cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.die-cube.tumbling {
		animation: die-tumble var(--tumble-duration) cubic-bezier(0.25, 0.7, 0.25, 1);
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border: 1px solid #385069;
		border-radius: 7px;
		background:
			radial-gradient(circle at 30% 20%, rgb(255 255 255 / 10%), transparent 45%),
			#101c2d;
		box-shadow: inset 0 0 0 3px #09111e, inset 0 1px 0 rgb(233 238 251 / 12%);
		backface-visibility: hidden;
		color: var(--signal-ion);
		font-family: var(--font-mono);
	}
	.face-number {
		font-size: 25px;
		font-weight: 700;
		line-height: 1;
		text-shadow: 0 0 8px rgb(75 225 255 / 35%);
	}
	.face-dot {
		position: absolute;
		right: 7px;
		bottom: 7px;
		width: 4px;
		height: 4px;
		border-radius: 50%;
		background: var(--signal-amber);
		box-shadow: 0 0 5px var(--signal-amber);
	}
	@keyframes die-tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0); }
		25% { transform: rotateX(195deg) rotateY(110deg) rotateZ(24deg) translateZ(16px); }
		50% { transform: rotateX(410deg) rotateY(250deg) rotateZ(-18deg) translateZ(24px); }
		75% { transform: rotateX(630deg) rotateY(410deg) rotateZ(12deg) translateZ(10px); }
		100% { transform: var(--rest-transform) translateZ(0); }
	}
	@media (prefers-reduced-motion: reduce) {
		.die-cube, .die-cube.tumbling {
			animation: none;
			transition: none;
		}
	}
</style>
