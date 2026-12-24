<script lang="ts">
	import { shipFor } from "$lib/components/board/palette";
	import { game } from "$lib/stores/game.svelte";

	/**
	 * Hotseat turn-handoff banner. The store bumps `handoff.nonce` whenever the
	 * active player changes (match start, End Turn, post-bankruptcy pass), and
	 * this beacon slides in from the top of the board's center void — never
	 * over tiles, the title, or the primary buttons — announces the new pilot,
	 * and fades away on its own. Suppressed while a mandatory dialog owns the
	 * screen (victory, debt, or any pending prompt).
	 */
	const handoff = $derived(game.handoff);
	const color = $derived(
		handoff
			? (game.state?.players[handoff.playerId]?.ship.color ?? shipFor(handoff.playerId).color)
			: "#38bdf8",
	);
	const suppressed = $derived(
		game.state === null ||
			game.state.phase === "victory" ||
			game.prompt !== null ||
			game.state.debt !== null,
	);
	// Milestone 6: an AI seat announces itself as a pilot, not a hotseat player.
	const isAi = $derived(handoff !== null && game.controllerOf(handoff.playerId) === "ai");

	let visible = $state(false);
	let exiting = $state(false);
	let seen = -1;
	let exitTimer: ReturnType<typeof setTimeout> | undefined;
	let hideTimer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		const h = game.handoff;
		if (!h || h.nonce === seen) return;
		seen = h.nonce;
		clearTimeout(exitTimer);
		clearTimeout(hideTimer);
		exiting = false;
		visible = true;
		// Entrance holds ~2.2s, then a 280ms fade-out before unmount.
		exitTimer = setTimeout(() => {
			exiting = true;
			hideTimer = setTimeout(() => {
				visible = false;
			}, 280);
		}, 2200);
		return () => {
			clearTimeout(exitTimer);
			clearTimeout(hideTimer);
		};
	});
</script>

{#if visible && handoff && !suppressed}
	<div
		class="turn-banner"
		class:turn-banner--exit={exiting}
		style="--ship: {color}"
		role="status"
		aria-live="polite"
		data-testid="turn-banner"
	>
		<span class="turn-banner-pip" aria-hidden="true"></span>
		<span class="turn-banner-text">{handoff.name} — {isAi ? "AI pilot engaged" : "your move"}</span>
	</div>
{/if}