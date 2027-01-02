<script lang="ts">
	import { untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { MOTION } from '$lib/components/motion/choreography';
	import type { Card } from '$lib/engine/types';

	let {
		card,
		animationsEnabled = true,
		motionScale = 1,
		revealed = false,
		onReveal = () => {},
	}: {
		card: Card;
		animationsEnabled?: boolean;
		motionScale?: number;
		revealed?: boolean;
		onReveal?: () => void;
	} = $props();
	const restoredCard = untrack(() => (revealed ? card.id : null));
	const restored = restoredCard !== null;
	let phase = $state<'back' | 'flipping' | 'front'>(restored ? 'front' : 'back');
	const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)', false);
	let instantMotion = $derived(reducedMotion.current || !animationsEnabled || motionScale === 0);

	$effect(() => {
		const reduce = instantMotion;
		const cardId = card.id;
		const alreadyRevealed = untrack(() => revealed && restoredCard === cardId);
		if (reduce || alreadyRevealed) {
			phase = 'front';
			if (reduce && !alreadyRevealed) untrack(() => onReveal());
			return;
		}
		phase = 'back';
		const anticipation = setTimeout(() => (phase = 'flipping'), MOTION.cardAnticipation * motionScale);
		const reveal = setTimeout(() => {
			phase = 'front';
			onReveal();
		}, (MOTION.cardAnticipation + MOTION.cardFlip) * motionScale);
		return () => {
			clearTimeout(anticipation);
			clearTimeout(reveal);
		};
	});
</script>

<div
	class="card-reveal"
	class:front={phase === 'front'}
	class:restored
	data-card-reveal
	data-revealed={phase === 'front'}
	style={`--card-accent: ${card.deck === 'anomaly' ? 'var(--space-anomaly)' : 'var(--space-subspace)'};--card-flip-duration: ${MOTION.cardFlip * motionScale}ms;--card-sheen-duration: ${MOTION.cardFlip * motionScale}ms;`}
	aria-label={`${card.name} mission card`}
>
	<div class="card-flipper" class:flipping={phase !== 'back'}>
		<div class="card-face card-back" aria-hidden={phase === 'front'}>
			<svg viewBox="0 0 220 300" aria-hidden="true">
				<rect x="8" y="8" width="204" height="284" rx="8" fill="none" stroke="var(--card-accent)" stroke-width="2" />
				<rect x="20" y="20" width="180" height="260" rx="4" fill="none" stroke="var(--border-strong)" />
				<circle cx="110" cy="142" r="62" fill="none" stroke="var(--card-accent)" stroke-width="2" stroke-dasharray="5 8" />
				<circle cx="110" cy="142" r="34" fill="none" stroke="var(--signal-ion)" />
				<path d="M110 62v160M30 142h160M52 84l116 116M52 200l116-116" stroke="var(--card-accent)" opacity=".45" />
				<path d="m110 105 12 25 28 4-20 20 5 28-25-13-25 13 5-28-20-20 28-4Z" fill="var(--card-accent)" opacity=".85" />
			</svg>
			<span>{card.deck === 'anomaly' ? 'COSMIC ANOMALY' : 'SUBSPACE TRANSMISSION'}</span>
			<small>ORBITAL OPERATIONS · ENCRYPTED</small>
		</div>
		<div class="card-face card-front" aria-hidden={phase !== 'front'}>
			<div class="card-front-kicker">MISSION DISPATCH · {card.deck === 'anomaly' ? 'ANOMALY' : 'TRANSMISSION'}</div>
			<svg class="card-glyph" viewBox="0 0 100 100" aria-hidden="true">
				{#if card.effect.type === 'keep'}
					<path d="M25 70 50 15l25 55-25 15Z" fill="none" stroke="var(--card-accent)" stroke-width="5" />
					<path d="M35 65h30M50 30v50" stroke="var(--signal-ion)" stroke-width="3" />
				{:else if card.effect.type === 'move'}
					<circle cx="50" cy="50" r="30" fill="none" stroke="var(--card-accent)" stroke-width="4" stroke-dasharray="8 5" />
					<path d="m50 12 9 25 25 13-25 13-9 25-9-25-25-13 25-13Z" fill="var(--card-accent)" />
				{:else if card.effect.type === 'fee'}
					<path d="M50 12 86 82H14Z" fill="none" stroke="var(--card-accent)" stroke-width="5" />
					<path d="M50 35v25M50 70v2" stroke="var(--signal-crimson)" stroke-width="6" stroke-linecap="round" />
				{:else}
					<circle cx="50" cy="50" r="31" fill="none" stroke="var(--card-accent)" stroke-width="4" />
					<path d="M50 25v50M25 50h50" stroke="var(--signal-mint)" stroke-width="5" stroke-linecap="round" />
				{/if}
			</svg>
			<h3>{card.name}</h3>
			<p>{card.summary}</p>
			<span class="card-code">{card.id.toUpperCase()}</span>
		</div>
	</div>
</div>

<style>
	.card-reveal { width: min(250px, 72vw); aspect-ratio: 220 / 300; margin: 0 auto; perspective: 1000px; }
	.card-flipper { position: relative; width: 100%; height: 100%; transform: rotateY(180deg); transform-style: preserve-3d; transition: transform var(--card-flip-duration, 550ms) cubic-bezier(.2, .75, .25, 1); }
	.card-flipper.flipping { transform: rotateY(0deg); }
	.card-face { position: absolute; inset: 0; overflow: hidden; border: 1px solid var(--card-accent); border-radius: 10px; backface-visibility: hidden; box-shadow: inset 0 1px 0 rgb(233 238 251 / 12%), 0 16px 35px rgb(0 0 0 / 55%); }
	.card-back { display: flex; align-items: center; flex-direction: column; justify-content: center; gap: 14px; background: radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--card-accent) 18%, transparent), transparent 45%), var(--card); transform: rotateY(180deg); }
	.card-back svg { width: 82%; height: auto; }
	.card-back span, .card-back small { color: var(--card-accent); font-family: var(--font-mono); font-size: 10px; letter-spacing: .12em; }
	.card-back small { color: var(--micro-foreground); font-size: 7px; }
	.card-front { display: flex; align-items: center; flex-direction: column; padding: 20px 17px; background: linear-gradient(155deg, var(--surface-elevated), var(--card) 75%); text-align: center; }
	.card-front::after { content: ''; position: absolute; inset: -40% -80%; background: linear-gradient(115deg, transparent 35%, rgb(233 238 251 / 22%) 48%, transparent 60%); transform: translateX(-70%); }
	.card-reveal.front .card-front::after { animation: card-sheen var(--card-sheen-duration, 550ms) ease-out; }
	.card-reveal.restored .card-front::after { animation: none; }
	.card-front-kicker { color: var(--card-accent); font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; }
	.card-glyph { width: 82px; height: 82px; margin: 18px 0 10px; }
	.card-front h3 { margin: 0; color: var(--foreground); font-size: 23px; line-height: 1; }
	.card-front p { margin: 12px 0; color: var(--muted-foreground); font-size: 12px; line-height: 1.45; }
	.card-code { margin-top: auto; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 7px; letter-spacing: .08em; }
	@keyframes card-sheen { from { transform: translateX(-70%); } to { transform: translateX(70%); } }
	@media (prefers-reduced-motion: reduce) {
		.card-flipper { transform: none; transition: none; }
		.card-front::after { animation: none; }
	}
</style>
