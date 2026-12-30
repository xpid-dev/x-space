<script lang="ts">
	/**
	 * Hotseat turn-handoff banner (docs/4-milestone-twists.md §4, DESIGN-BRIEF §5 beat 9).
	 * Locks into view whenever command *passes* to a new commander — livery bar, hull
	 * silhouette, callsign — holds long enough to read (1.6s), then glides out.
	 * The opening announcement of a match (fresh launch or resume) never fires it: no
	 * transfer has happened, the Command Deck already names the opening commander, and
	 * a top-pinned banner would sit on the top row's dossier buttons (M4-R1 probe:
	 * CONTROL_OVERLAP). Click/tap dismisses early. Purely informational: never blocks
	 * the CTA, and reduced-motion collapses the entrance/exit to instant show/hide.
	 */
	import { onDestroy } from "svelte";
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { game } from '$lib/stores/game.svelte';
	import type { HullId } from '$lib/engine/types';

	const HOLD_MS = 1600;
	const EXIT_MS = 260;

	let banner = $state<{ name: string; livery: string; hull: HullId } | null>(null);
	let leaving = $state(false);
	/**
	 * Plain (non-reactive) announce-once marker. It must NOT be a `$state` the
	 * effect depends on: reading a `$state` here and writing it back re-triggered
	 * the effect, whose cleanup cleared the armed hold timer — the banner then
	 * stuck on screen forever (QA-1). Timers are managed explicitly below.
	 */
	let lastAnnounced: number | null = null;
	let hideTimer: ReturnType<typeof setTimeout> | null = null;
	let exitTimer: ReturnType<typeof setTimeout> | null = null;

	function clearTimers(): void {
		if (hideTimer !== null) {
			clearTimeout(hideTimer);
			hideTimer = null;
		}
		if (exitTimer !== null) {
			clearTimeout(exitTimer);
			exitTimer = null;
		}
	}

	function dismiss(): void {
		if (banner === null || leaving) {
			return;
		}
		clearTimers();
		leaving = true;
		exitTimer = setTimeout(() => {
			banner = null;
			leaving = false;
			exitTimer = null;
		}, EXIT_MS);
	}

	onDestroy(clearTimers);

	$effect(() => {
		const screen = game.screen;
		const state = game.state;
		if (screen !== 'board' || state === null || state.winnerId !== null) {
			lastAnnounced = null;
			clearTimers();
			banner = null;
			leaving = false;
			return;
		}
		const index = state.currentPlayerIndex;
		if (lastAnnounced === index) {
			// Same commander: any engine transition replaces the state object and
			// re-runs this effect — keep the in-flight hold/exit choreography
			// running untouched (QA-1: clearing timers here stuck the banner).
			return;
		}
		const openingTurn = lastAnnounced === null;
		lastAnnounced = index;
		if (openingTurn) {
			// First announcement of this match (launch or resume): command has not
			// transferred, so there is nothing to hand off — stay silent (M4-R1).
			return;
		}
		const player = state.players[index];
		if (!player || player.bankrupt) {
			return;
		}
		clearTimers();
		banner = { name: player.name, livery: player.livery, hull: player.hull };
		leaving = false;
		hideTimer = setTimeout(dismiss, HOLD_MS);
	});
</script>

{#if banner}
	<!-- QA-9 (M4 rework): a full-width void band dims the entire top board row
	     behind the handoff so no clipped tile fragments, ribbon seams, or glyph
	     edges can peek out from under the banner — the hold reads as a deliberate
	     command-attention layer on every viewport. -->
	<span class="banner-band" data-leaving={leaving ? 'true' : 'false'} aria-hidden="true"></span>
	<div class="banner-wrap" data-leaving={leaving ? 'true' : 'false'}>
		<button
			type="button"
			class="od-banner"
			class:banner-leaving={leaving}
			data-leaving={leaving ? 'true' : 'false'}
			data-testid="turn-banner"
			aria-live="polite"
			style:--livery={banner.livery}
			onclick={dismiss}
			aria-label={"Turn handoff — COMMAND TRANSFER: " + banner.name + ". THE BRIDGE IS YOURS. Activate to dismiss."}
		>
			<span class="banner-bar" aria-hidden="true"></span>
			<span class="banner-hull"><ShipToken hull={banner.hull} livery={banner.livery} class="glow" /></span>
			<span class="banner-copy">
				<span class="banner-kicker font-mono">COMMAND TRANSFER</span>
				<span class="banner-name" data-testid="turn-banner-name">{banner.name}</span>
			</span>
			<span class="banner-cta font-mono">THE BRIDGE IS YOURS</span>
		</button>
	</div>
{/if}

<style>
	.banner-wrap {
		position: fixed;
		top: clamp(10px, 2.4vmin, 22px);
		left: 50%;
		translate: -50% 0;
		z-index: 40;
		max-width: min(92vw, 460px);
	}

	.banner-band {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: clamp(120px, 20vmin, 190px);
		z-index: 39;
		pointer-events: none;
		background: linear-gradient(
			180deg,
			rgba(6, 10, 19, 0.97) 0%,
			rgba(6, 10, 19, 0.9) 55%,
			rgba(6, 10, 19, 0) 100%
		);
		transition: opacity 260ms ease-out;
	}

	.banner-band[data-leaving='true'] {
		opacity: 0;
	}

	.od-banner {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 16px 8px 10px;
		border-radius: var(--radius);
		border: 1px solid color-mix(in srgb, var(--livery) 55%, var(--border-strong));
		background:
			linear-gradient(90deg, color-mix(in srgb, var(--livery) 16%, transparent), transparent 60%),
			linear-gradient(180deg, var(--surface-elevated), var(--popover));
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.09),
			0 14px 34px rgba(0, 0, 0, 0.6),
			0 0 18px color-mix(in srgb, var(--livery) 25%, transparent);
		cursor: pointer;
		max-width: 100%;
		font: inherit;
		color: inherit;
		text-align: left;
	}

	.banner-bar {
		align-self: stretch;
		width: 4px;
		flex: none;
		border-radius: 2px;
		background: linear-gradient(180deg, var(--livery), color-mix(in srgb, var(--livery) 30%, transparent));
		box-shadow: 0 0 10px color-mix(in srgb, var(--livery) 60%, transparent);
	}

	.banner-hull {
		width: clamp(26px, 4.4vmin, 36px);
		height: clamp(26px, 4.4vmin, 36px);
		flex: none;
		filter: drop-shadow(0 0 8px color-mix(in srgb, var(--livery) 55%, transparent));
	}

	.banner-copy {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.banner-kicker {
		font-size: clamp(7px, 1.4vmin, 9px);
		letter-spacing: 0.28em;
		color: var(--livery);
	}

	.banner-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(14px, 2.8vmin, 19px);
		letter-spacing: 0.06em;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.banner-cta {
		flex: none;
		font-size: clamp(7px, 1.4vmin, 9px);
		letter-spacing: 0.18em;
		color: var(--muted-foreground);
		border-left: 1px solid var(--border);
		padding-left: 10px;
	}

	@media (max-width: 480px) {
		.banner-cta {
			display: none;
		}
	}
</style>