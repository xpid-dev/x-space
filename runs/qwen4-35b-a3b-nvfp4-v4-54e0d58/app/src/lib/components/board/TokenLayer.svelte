<script lang="ts">
	import { onDestroy } from "svelte";
	import { SHIP_ICONS } from "$lib/card-copy";
	import { spaceAt } from "$lib/engine/game";
	import { graphics } from "$lib/stores/graphics.svelte";
	import { game } from "$lib/stores/game.svelte";
	import { tokenCenter } from "./geometry";
	import { buildTween, planEpisode, type Episode } from "./choreography";
	import SpaceEffects from "./SpaceEffects.svelte";

	/** Token diameter in px, derived from the live board size (see $effect below). */
	let tokenSize = $state(16);
	let root = $state<HTMLElement | undefined>(undefined);
	/** Latest episode for the effect overlay (Enhanced only; null in Classic). */
	let episode = $state<Episode | null>(null);

	// Ship tokens live in one persistent overlay (keyed by player id) so a move is
	// a pure left/top change the CSS transition animates — no reparenting, no FLIP.
	const placements = $derived.by(() => {
		const state = game.state;
		if (!state) return [];
		// Slot = count of earlier players sharing the same space (≤4 players, O(n²) is nothing).
		return state.players.map((p, i) => {
			let slot = 0;
			for (let j = 0; j < i; j += 1) {
				if (state.players[j].pos === p.pos) slot += 1;
			}
			const center = tokenCenter(p.pos, slot);
			return {
				player: p,
				ShipIcon: SHIP_ICONS[p.iconIndex % SHIP_ICONS.length],
				left: center.left,
				top: center.top,
				warping: game.events.some((e) => e.type === "warped" && e.playerId === p.id),
				active: state.players[state.currentPlayerIndex].id === p.id,
			};
		});
	});

	// Track board size so token glyphs stay proportional to tiles at any viewport.
	$effect(() => {
		if (!root) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			const { width, height } = entry.contentRect;
			if (width === 0 || height === 0) return;
			// Disc footprint fractions of a tile (0.42/0.27 × 0.74), tuned for
			// legibility and decoupled from the slot-band position: ships keep
			// their size after the band moved below the tile center line
			// (geometry.ts SLOT_REGION — see the PROBE-1 note there).
			const slotW = (width / 8) * 0.42;
			const slotH = (height / 8) * 0.27;
			tokenSize = Math.min(slotW, slotH) * 0.74;
		});
		observer.observe(root);
		return () => observer.disconnect();
	});

	/* ── Enhanced choreography driver (docs/6-milestone-graphics.md §3) ──
	 * Fire-and-forget: the engine has already settled; this only derives how
	 * the move looked. Position deltas (not `game.events` alone) trigger it,
	 * because a card-space landing replaces the dice-phase events. Episodes
	 * are always planned + recorded (test seam); visuals run only when
	 * Enhanced Visuals is effective. */

	/* Plain records, deliberately non-reactive: the driver must not retrigger
	 * itself by writing positions/animation handles it also reads. Each entry
	 * remembers the slot its final keyframe was computed for. */
	let lastPositions: Record<string, number> = {};
	let animations: Record<string, { anim: Animation; slot: number }> = {};

	function cancelAll(): void {
		for (const { anim } of Object.values(animations)) anim.cancel();
		animations = {};
		if (root) {
			for (const el of root.querySelectorAll(".token--stepping")) {
				el.classList.remove("token--stepping");
			}
		}
	}

	/* Another ship joining/leaving a space changes a token's slot, which
	 * invalidates the final keyframe of any in-flight animation pinned to the
	 * old slot. Cancel it and let the reactive inline placement take over —
	 * otherwise the stale keyframe renders two ships on top of each other. */
	function sweepStaleSlots(): void {
		for (const [id, entry] of Object.entries(animations)) {
			if (slotOf(id) === entry.slot) continue;
			entry.anim.cancel();
			delete animations[id];
			root?.querySelector(`[data-player="${id}"]`)?.classList.remove("token--stepping");
		}
	}

	function slotOf(playerId: string): number {
		const state = game.state;
		if (!state) return 0;
		const index = state.players.findIndex((p) => p.id === playerId);
		if (index < 0) return 0;
		let slot = 0;
		for (let j = 0; j < index; j += 1) {
			if (state.players[j].pos === state.players[index].pos) slot += 1;
		}
		return slot;
	}

	function runEpisode(ep: Episode): void {
		const state = game.state;
		const el = root?.querySelector<HTMLElement>(`[data-player="${ep.playerId}"]`);
		if (!state || !el) return;
		animations[ep.playerId]?.anim.cancel();
		const slot = slotOf(ep.playerId);
		const finalTo =
			state.players.find((p) => p.id === ep.playerId)?.pos ??
			ep.moves[ep.moves.length - 1]?.to;
		if (finalTo === undefined) return;
		const plan = buildTween(ep, (space) => tokenCenter(space, slot), finalTo);
		if (plan.durationMs <= 0 || plan.keyframes.length < 2) return;
		el.classList.add("token--stepping");
		const keyframes = plan.keyframes.map((kf) => ({
			offset: kf.offset,
			left: `${kf.left}%`,
			top: `${kf.top}%`,
			opacity: kf.opacity,
			transform: `translate(-50%, -50%) scale(${kf.scale})`,
			easing: kf.easing,
		}));
		// fill: "both" would keep applying the final keyframe after the animation
		// ends — and that keyframe pins the token to the slot it had at start,
		// forever, even once another ship changes the slot. So the finished
		// handler cancels the animation: the final keyframe equals the settled
		// inline position, making the handoff seamless.
		const anim = el.animate(keyframes, { duration: plan.durationMs, fill: "both" });
		animations[ep.playerId] = { anim, slot };
		anim.finished
			.then(() => {
				el.classList.remove("token--stepping");
				if (animations[ep.playerId]?.anim === anim) delete animations[ep.playerId];
				anim.cancel(); // release the fill-both pin → inline style takes over
			})
			.catch(() => {
				// Cancelled by a newer episode, a slot sweep, mode toggle, or
				// unmount — handled there.
			});
	}

	$effect(() => {
		const enhanced = graphics.enhanced;
		const state = game.state;
		const events = game.events;
		if (!state) {
			lastPositions = {};
			cancelAll();
			episode = null;
			return;
		}
		if (Object.keys(lastPositions).length === 0) {
			// First sight (mount / resume / new match): record positions, no choreography.
			for (const p of state.players) lastPositions[p.id] = p.pos;
			cancelAll();
			episode = null;
			return;
		}
		sweepStaleSlots();
		const episodes: Episode[] = [];
		for (const p of state.players) {
			const prev = lastPositions[p.id];
			if (prev === undefined) {
				lastPositions[p.id] = p.pos;
				continue;
			}
			if (prev !== p.pos) {
				lastPositions[p.id] = p.pos;
				const ep = planEpisode(p.id, prev, p.pos, events);
				if (ep) episodes.push(ep);
			}
		}
		if (!enhanced) {
			// Classic (or reduced motion): no stepping visuals; episodes stay
			// recorded for the test seam. Toggling mid-flight tears down here.
			cancelAll();
			episode = null;
			return;
		}
		if (episodes.length > 0) {
			episode = episodes[episodes.length - 1];
			for (const ep of episodes) runEpisode(ep);
		}
	});

	onDestroy(cancelAll);
</script>

<div
	bind:this={root}
	class="token-layer"
	class:token-layer--enhanced={graphics.enhanced}
	aria-hidden="true"
>
	{#each placements as item (item.player.id)}
		<div
			class="token"
			class:token--warp={item.warping}
			class:token--active={item.active}
			class:token--trapped={item.player.inBlackHole}
			data-player={item.player.id}
			data-space={item.player.pos}
			data-trapped={item.player.inBlackHole}
			aria-label={`${item.player.name}, ${spaceAt(item.player.pos).name}`}
			style="left: {item.left}%; top: {item.top}%; width: {tokenSize}px; height: {tokenSize}px; --ship: var(--ship-{item.player.colorIndex + 1})"
		>
			<span class="token-disc">
				<item.ShipIcon class="token-ship" size="100%" aria-hidden="true" />
			</span>
		</div>
	{/each}
	<SpaceEffects {episode} />
</div>