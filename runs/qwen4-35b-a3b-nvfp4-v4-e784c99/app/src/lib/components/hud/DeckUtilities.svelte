<script lang="ts">
	import { ai, toggleAiSpeed } from "$lib/stores/ai.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { graphics, toggleGraphics } from "$lib/stores/graphics.svelte";
	import { Button } from "../ui/button";

	/**
	 * M6: the deck utility bar, extracted from CommandDeck so the AI SPEED
	 * preference toggle rides alongside HELP / SOUND / FX / NEW GAME as one
	 * atomic control group (QA-4 single-line rule on phones). Every control
	 * is a view preference or navigation — none touch game state, so none
	 * are busy-guarded except NEW GAME (which resets the session).
	 */
	const muted = $derived(gameStore.muted);
	const busy = $derived(gameStore.busy);
</script>

<div class="utility-bar" role="group" aria-label="Deck utilities">
	<Button class="cta cta-utility" variant="outline" aria-label="HELP" onclick={() => gameStore.openHelp()}>
		<span class="util-icon" aria-hidden="true">
			<svg viewBox="0 0 16 16" width="15" height="15">
				<circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.4" />
				<path d="M6.1 6.1 A2 2 0 1 1 8 8.8 L8 9.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				<circle cx="8" cy="11.8" r="0.75" fill="currentColor" />
			</svg>
		</span>
		<span class="util-label">HELP</span>
	</Button>
	<Button
		class="cta cta-utility"
		variant="outline"
		data-action="toggle-mute"
		data-muted={muted ? "1" : "0"}
		aria-pressed={!muted}
		aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
		onclick={() => gameStore.toggleMute()}
	>
		<span class="util-icon" aria-hidden="true">
			{#if muted}
				<svg viewBox="0 0 16 16" width="15" height="15">
					<path d="M2.5 6.2 H5 L8.2 3.4 V12.6 L5 9.8 H2.5 Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
					<path d="M10.6 6.4 L13.8 9.6 M13.8 6.4 L10.6 9.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				</svg>
			{:else}
				<svg viewBox="0 0 16 16" width="15" height="15">
					<path d="M2.5 6.2 H5 L8.2 3.4 V12.6 L5 9.8 H2.5 Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
					<path d="M10.4 6 A3.4 3.4 0 0 1 10.4 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
					<path d="M12.2 4.4 A5.8 5.8 0 0 1 12.2 11.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				</svg>
			{/if}
		</span>
		<span class="util-label">SOUND</span>
	</Button>
	{#if !graphics.reducedMotion}
		<!-- M5: Graphics Mode toggle — swaps presentation only, never game
		     state; deliberately NOT busy-guarded (mid-flight toggling is an
		     acceptance criterion). Hidden under prefers-reduced-motion. -->
		<Button
			class="cta cta-utility cta-graphics"
			variant="outline"
			data-action="toggle-graphics"
			data-graphics={graphics.mode}
			aria-pressed={graphics.mode === "enhanced"}
			aria-label={graphics.mode === "enhanced" ? "FX graphics: Enhanced Visuals active — switch to Classic HUD" : "FX graphics: Classic HUD — switch to Enhanced Visuals"}
			onclick={() => toggleGraphics()}
		>
			<span class="util-icon" aria-hidden="true">
				<svg viewBox="0 0 16 16" width="15" height="15">
					<circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.2 2.6" opacity="0.85" />
					<path d="M8 3.4 L9 7 L12.6 8 L9 9 L8 12.6 L7 9 L3.4 8 L7 7 Z" fill="currentColor" />
				</svg>
			</span>
			<span class="util-label">FX</span>
		</Button>
	{/if}
	<!-- M6: AI Speed preference toggle — Normal (readable beats) vs Fast
	     (compressed). View preference only; persisted under AI_SPEED_KEY and
	     read at each beat boundary. aria-label contains the visible text so
	     the axe label-content-name rule passes. -->
	<Button
		class="cta cta-utility cta-ai-speed"
		variant="outline"
		data-action="toggle-ai-speed"
		data-speed={ai.speed}
		aria-pressed={ai.speed === "fast"}
		aria-label={ai.speed === "fast" ? "AI SPEED: Fast pacing — switch to Normal" : "AI SPEED: Normal pacing — switch to Fast"}
		onclick={() => toggleAiSpeed()}
	>
		<span class="util-icon" aria-hidden="true">
			<svg viewBox="0 0 16 16" width="15" height="15">
				<path d="M2.8 11.6 A6 6 0 1 1 13.2 11.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				<path d="M8 8.8 L11.1 5.7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				<circle cx="8" cy="8.8" r="1.1" fill="currentColor" />
			</svg>
		</span>
		<span class="util-label">AI SPEED</span>
	</Button>
	<Button
		class="cta cta-utility"
		variant="outline"
		data-action="new-game"
		aria-label="NEW GAME"
		disabled={busy}
		onclick={() => gameStore.newGame()}
	>
		<span class="util-icon" aria-hidden="true">
			<svg viewBox="0 0 16 16" width="15" height="15">
				<path d="M13.2 8 A5.2 5.2 0 1 1 8 2.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
				<path d="M8 0.9 L8 4.7 L11.6 2.8 Z" fill="currentColor" />
			</svg>
		</span>
		<span class="util-label">NEW GAME</span>
	</Button>
</div>

<style>
	/* QA-4: the utility controls ride as one atomic bar so they never split
	   across rows the way loose buttons used to on phones. */
	.utility-bar {
		display: flex;
		gap: 6px;
		flex: 0 0 auto;
	}

	:global(.cta) {
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.14em;
		font-size: 13px;
	}

	:global(.cta-utility) {
		flex: 0 0 auto;
		min-width: 44px;
		gap: 6px;
		padding-inline: 10px;
		color: var(--muted-foreground);
	}

	/* M5: the graphics toggle lights up Ion Cyan while Enhanced is active. */
	:global(.cta-graphics[aria-pressed="true"]) {
		color: var(--signal-ion);
		border-color: rgba(75, 225, 255, 0.5);
		box-shadow: 0 0 10px rgba(75, 225, 255, 0.25);
	}

	/* M6: the AI speed toggle lights up Signal Amber while Fast is active. */
	:global(.cta-ai-speed[aria-pressed="true"]) {
		color: var(--signal-amber);
		border-color: rgba(255, 184, 77, 0.5);
		box-shadow: 0 0 10px rgba(255, 184, 77, 0.25);
	}

	.util-icon {
		display: inline-flex;
		flex: 0 0 auto;
	}

	.util-label {
		font-size: 10px;
		letter-spacing: 0.1em;
		white-space: nowrap;
	}

	/* Phones: icon-only utility bar keeps the action row on a single line.
	   The gap tightens to 4px so five 44px toggles still share the row with
	   the primary CTA without wrapping (which would squeeze the dispatch log
	   inside the fixed-height dock). */
	@media (max-width: 559px) {
		.utility-bar {
			gap: 4px;
		}

		.util-label {
			display: none;
		}

		:global(.cta-utility) {
			width: 44px;
			padding-inline: 0;
			justify-content: center;
		}
	}
</style>