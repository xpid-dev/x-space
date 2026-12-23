<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import { shipIcon } from "$lib/components/board/visuals";

	/**
	 * Hotseat turn-handoff banner: a slim, non-blocking toast that names the
	 * next pilot. Re-arms on every handoff (keyed by id), holds ~2s, then
	 * slides away. A persistent sr-only live region announces each handoff to
	 * screen readers; the visual toast is pointer-events-none by design.
	 */
	const handoff = $derived(gameStore.handoff);
	const ShipGlyph = $derived(handoff ? shipIcon(handoff.icon) : null);

	let leaving = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		const current = handoff;
		if (!current) return;
		leaving = false;
		clearTimeout(timer);
		timer = setTimeout(() => {
			leaving = true;
		}, 2100);
		return () => clearTimeout(timer);
	});
</script>

<span class="sr-only" aria-live="polite" data-testid="turn-banner-live">
	{handoff ? (handoff.ai ? `${handoff.name}, AI Pilot, taking the controls` : `${handoff.name}, your turn`) : ""}
</span>

{#if handoff && ShipGlyph}
	{#key handoff.id}
		<div
			class="turn-banner"
			class:turn-banner--leaving={leaving}
			class:turn-banner--ai={handoff.ai}
			style="--ship: {handoff.color || 'oklch(0.87 0.15 199)'}"
			data-testid="turn-banner"
		>
			<ShipGlyph class="turn-banner-icon" aria-hidden="true" />
			<span class="turn-banner-text">
				{#if handoff.ai}
					{handoff.name} — AI Pilot takes the controls
				{:else}
					{handoff.name}, you're up
				{/if}
			</span>
		</div>
	{/key}
{/if}