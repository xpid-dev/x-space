<script lang="ts">
	/**
	 * Interstellar card draw dialog (docs/4-milestone-twists.md §1, DESIGN-BRIEF §5 beat 6).
	 * The drawn card enters face-down on its deck's bespoke geometric back, then executes a
	 * 3D Y-axis flip (rotateY 180° → 0°) with a specular sheen sweep to reveal the Orbital
	 * Dispatch effect. Shares the `.od-dialog` depth-settle motion language with the
	 * Buy/Pass dialogs; reduced-motion collapses the flip to an instant reveal.
	 *
	 * Mandatory: the flip cannot be dismissed — ACKNOWLEDGE is the only way out, and the
	 * engine (actions.resolveCard) applies the effect and ends the turn.
	 */
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent } from '$lib/components/ui/dialog';
	import { cardDef } from '$lib/engine/game';
	import { play as playSfx } from '$lib/audio/sfx';
	import { game } from '$lib/stores/game.svelte';

	let open = $state(false);

	// Open only once the choreography director reports the arrival beat settled.
	$effect(() => {
		const current = game.state;
		open =
			current !== null &&
			current.prompt?.kind === 'draw' &&
			current.winnerId === null &&
			game.choreo.settled;
	});

	// Flip-reveal whoosh fires as the dialog locks in (also on resume mid-draw).
	$effect(() => {
		if (open) {
			playSfx('card-flip');
		}
	});

	// NOTE: never name this derived `state` — svelte2tsx collides it with the $state rune.
	const match = $derived(game.state);
	const prompt = $derived(match?.prompt?.kind === 'draw' ? match.prompt : null);
	const card = $derived(prompt ? cardDef(prompt.cardId) : null);
	const anomaly = $derived(prompt?.deck === 'anomaly');

	function preventDismiss(event: Event): void {
		event.preventDefault();
	}
</script>

<Dialog bind:open>
	{#if prompt && card}
		<DialogContent
			class="od-dialog od-card-dialog w-[min(92vw,380px)] gap-4 p-[clamp(14px,3vw,22px)]"
			showClose={false}
			onEscapeKeydown={preventDismiss}
			onInteractOutside={preventDismiss}
			data-testid="card-dialog"
		>
			<div class="od-card3d" class:od-card3d-anomaly={anomaly}>
				<div class="od-card-inner">
				<div class="od-card-face od-card-back" aria-hidden="true">
					{#if anomaly}
						<svg viewBox="0 0 120 168" fill="none" aria-hidden="true">
							<rect width="120" height="168" rx="10" fill="#160d0a" />
							<circle cx="60" cy="84" r="34" stroke="#ff7a59" stroke-width="1.4" opacity="0.9" />
							<circle cx="60" cy="84" r="22" stroke="#ff7a59" stroke-width="1" opacity="0.55" />
							<circle cx="60" cy="84" r="7" fill="#ff7a59" opacity="0.85" />
							<path d="M60 22v24M60 122v24M14 84h24M82 84h24" stroke="#ff7a59" stroke-width="1.2" opacity="0.7" />
							<path d="M26 36l14 14M94 36L80 50M26 132l14-14M94 132l-14-14" stroke="#ff7a59" stroke-width="1" opacity="0.4" />
							<text x="60" y="152" text-anchor="middle" fill="#ff7a59" font-size="8" letter-spacing="3" font-family="monospace">ANOMALY</text>
						</svg>
					{:else}
						<svg viewBox="0 0 120 168" fill="none" aria-hidden="true">
							<rect width="120" height="168" rx="10" fill="#08131a" />
							<path d="M12 84c12-26 24-26 36 0s24 26 36 0 24-26 24 0" stroke="#4be1ff" stroke-width="1.4" opacity="0.9" transform="translate(0,-14)" />
							<path d="M12 84c12-26 24-26 36 0s24 26 36 0 24-26 24 0" stroke="#4be1ff" stroke-width="1" opacity="0.5" transform="translate(0,14)" />
							<circle cx="60" cy="84" r="4" fill="#4be1ff" opacity="0.9" />
							<circle cx="60" cy="84" r="46" stroke="#4be1ff" stroke-width="0.8" opacity="0.35" stroke-dasharray="4 6" />
							<text x="60" y="152" text-anchor="middle" fill="#4be1ff" font-size="8" letter-spacing="3" font-family="monospace">SUBSPACE</text>
						</svg>
					{/if}
				</div>
				<div class="od-card-face od-card-front">
					<header class="card-head">
						<span class="card-kind" data-testid="card-deck">
							{anomaly ? 'COSMIC ANOMALY' : 'SUBSPACE TRANSMISSION'}
						</span>
						<h2 class="card-title" data-testid="card-title">{card.title}</h2>
					</header>
					<span class="card-accent"></span>
					<p class="card-summary" data-testid="card-summary">{card.summary}</p>
					<footer class="dlg-actions">
						<Button
							class="min-h-11 w-full font-bold tracking-[0.14em] shadow-[0_0_16px_rgba(75,225,255,0.35)]"
							data-testid="dialog-card-ack"
							onclick={() => game.resolveCard()}
						>
							{card.effect.kind === 'keep' ? 'SECURE CARD' : 'ACKNOWLEDGE'}
						</Button>
					</footer>
					<span class="od-card-sheen" aria-hidden="true"></span>
				</div>
				</div>
			</div>
			{#if card.effect.kind === 'keep'}
				<p class="keep-note font-mono">
					<Badge variant="secondary" class="px-2 py-0.5 text-[9px] tracking-[0.14em]">KEPT CARD</Badge>
					Escape Thrusters stay in your hand until spent at the Event Horizon.
				</p>
			{/if}
		</DialogContent>
	{/if}
</Dialog>

<style>
	.od-card3d {
		position: relative;
		width: min(240px, 62vw);
		aspect-ratio: 5 / 7;
		margin: 0 auto;
		perspective: 1200px;
	}

	.od-card-face {
		position: absolute;
		inset: 0;
		backface-visibility: hidden;
		border-radius: 10px;
		overflow: hidden;
	}

	.od-card-back svg {
		width: 100%;
		height: 100%;
		display: block;
	}

	.od-card-front {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 16px 14px;
		border: 1px solid color-mix(in srgb, var(--signal-ion) 30%, var(--border-strong));
		background:
			radial-gradient(120% 70% at 50% 0%, rgba(75, 225, 255, 0.09), transparent 55%),
			linear-gradient(180deg, var(--surface-elevated), var(--card));
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.09),
			0 10px 26px rgba(0, 0, 0, 0.5);
	}

	.od-card3d-anomaly .od-card-front {
		border-color: color-mix(in srgb, var(--space-anomaly) 40%, var(--border-strong));
		background:
			radial-gradient(120% 70% at 50% 0%, rgba(255, 122, 89, 0.1), transparent 55%),
			linear-gradient(180deg, var(--surface-elevated), var(--card));
	}

	.card-head {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.card-kind {
		font-family: var(--font-mono);
		font-size: clamp(8px, 2vw, 10px);
		letter-spacing: 0.26em;
		color: var(--signal-ion);
	}

	.od-card3d-anomaly .card-kind {
		color: var(--space-anomaly);
	}

	.card-title {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(16px, 4.4vw, 22px);
		letter-spacing: 0.04em;
		line-height: 1.1;
		color: var(--foreground);
	}

	.card-accent {
		display: block;
		height: 2px;
		background: linear-gradient(90deg, var(--signal-ion), transparent 85%);
	}

	.od-card3d-anomaly .card-accent {
		background: linear-gradient(90deg, var(--space-anomaly), transparent 85%);
	}

	.card-summary {
		margin: 0;
		flex: 1 1 auto;
		font-size: clamp(11px, 2.8vw, 13px);
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.dlg-actions {
		display: flex;
		gap: 8px;
		margin-top: 2px;
	}

	.keep-note {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		font-size: clamp(9px, 2.2vw, 11px);
		line-height: 1.4;
		color: var(--signal-mint);
	}
</style>