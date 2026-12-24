<script lang="ts">
	import type { Player } from "$lib/engine/types";
	import { game, type MoveRecord } from "$lib/stores/game.svelte";
	import { graphics } from "$lib/stores/graphics.svelte";
	import { stepPath } from "./motion";
	import { shipIconFor } from "./palette";

	let { player }: { player: Player } = $props();

	// Hull identity is per-player data (engine ships), not a slot default.
	const ShipIcon = $derived(shipIconFor(player.ship.icon));

	let el = $state<HTMLDivElement | null>(null);
	// Nonce of the last move this token animated for; plain (non-reactive)
	// because it is only read/written inside the effect below.
	let consumed = -1;

	/**
	 * In-flight step/warp chain bookkeeping. `cancelled` marks a superseded
	 * chain; `ended` guarantees `game.endAnimation()` fires exactly once per
	 * chain — a mode toggle mid-chain cancels the steps and still settles the
	 * animation gate, so `data-animating` can never wedge true.
	 */
	interface Chain {
		cancelled: boolean;
		ended: boolean;
	}
	let chain: Chain | null = null;

	/**
	 * E2E seams, settled synchronously with the move (Enhanced Visuals only):
	 * the clockwise stepping path and the warp flag of the last consumed move.
	 */
	let stepAttr = $state("");
	let warpAttr = $state(false);
	let stepping = $state(false);

	/** Fires endAnimation exactly once — natural completion or cancellation. */
	function endChain(): void {
		const current = chain;
		if (current === null || current.ended) return;
		current.ended = true;
		if (chain === current) chain = null;
		stepping = false;
		game.endAnimation();
	}

	/** Cancels the in-flight chain (superseded move, mode toggle, reduced motion). */
	function cancelChain(): void {
		stepAttr = "";
		warpAttr = false;
		const current = chain;
		if (current === null) return;
		current.cancelled = true;
		for (const animation of el?.getAnimations() ?? []) animation.cancel();
		if (el !== null) el.style.transform = "";
		endChain();
	}

	function translate(offset: { x: number; y: number }): string {
		return `translate(${offset.x}px, ${offset.y}px)`;
	}

	/**
	 * Enhanced movement: tile-by-tile stepping. The engine settled the token
	 * at `to` already, so we measure every waypoint of the clockwise path
	 * against the resting center, snap visually back to `from`, then chain one
	 * WAAPI step per tile with a thruster-glow scale pulse. Purely cosmetic —
	 * gameplay never waits on it.
	 */
	function runSteps(move: MoveRecord): void {
		const node = el;
		if (node === null) return;
		const path = stepPath(move.from, move.to);
		if (path.length < 2) return; // trapped hold — the vortex covers feedback
		const resting = node.getBoundingClientRect();
		const cx = resting.left + resting.width / 2;
		const cy = resting.top + resting.height / 2;
		const offsets: { x: number; y: number }[] = [];
		for (const index of path) {
			const tileEl = document.querySelector<HTMLElement>(`[data-tile="${index}"]`);
			if (tileEl === null) return;
			const rect = tileEl.getBoundingClientRect();
			offsets.push({
				x: rect.left + rect.width / 2 - cx,
				y: rect.top + rect.height / 2 - cy,
			});
		}
		const current: Chain = { cancelled: false, ended: false };
		chain = current;
		stepAttr = path.join(",");
		warpAttr = false;
		stepping = true;
		game.beginAnimation();
		// Long paths get shorter steps so the whole glide stays snappy.
		const duration = Math.min(120, Math.max(64, Math.round(760 / offsets.length)));
		const run = async (): Promise<void> => {
			// Snap back to the origin tile, then step forward tile by tile.
			node.style.transform = translate(offsets[0]);
			let previous = offsets[0];
			for (let index = 1; index < offsets.length; index++) {
				if (current.cancelled || current.ended) return;
				const target = offsets[index];
				const midpoint = { x: (previous.x + target.x) / 2, y: (previous.y + target.y) / 2 };
				const animation = node.animate(
					[
						{ transform: `${translate(previous)} scale(1)` },
						{ transform: `${translate(midpoint)} scale(0.86)`, offset: 0.5 },
						{ transform: `${translate(target)} scale(1)` },
					],
					{ duration, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
				);
				await animation.finished; // rejects on cancel → caught below
				previous = target;
				// Keep the inline transform synced so steps never flicker back.
				node.style.transform = translate(previous);
			}
			node.style.transform = "";
		};
		void run()
			.catch(() => {
				/* Cancelled mid-chain — endChain below settles it. */
			})
			.finally(() => {
				node.style.transform = "";
				endChain();
			});
	}

	/** Enhanced wormhole warp: a hyperspace flicker in place (no tile-stepping). */
	function runWarp(): void {
		const node = el;
		if (node === null) return;
		const current: Chain = { cancelled: false, ended: false };
		chain = current;
		stepAttr = "";
		warpAttr = true;
		stepping = true;
		game.beginAnimation();
		const animation = node.animate(
			[
				{ transform: "scale(1) rotate(0deg)", opacity: 1, offset: 0 },
				{ transform: "scale(0.12) rotate(22deg)", opacity: 0.15, offset: 0.45 },
				{ transform: "scale(0.9) rotate(-5deg)", opacity: 0.9, offset: 0.78 },
				{ transform: "scale(1) rotate(0deg)", opacity: 1, offset: 1 },
			],
			{ duration: 560, easing: "cubic-bezier(0.55, 0.05, 0.95, 0.4)" },
		);
		void animation.finished
			.catch(() => {})
			.finally(() => {
				node.style.transform = "";
				endChain();
			});
	}

	/**
	 * Classic HUD movement — the baseline Milestone 1 FLIP glide. The engine
	 * settles synchronously, so by the time the effect runs the token already
	 * lives in its destination tile; we measure the delta from the origin tile
	 * and glide (or "slingshot", for wormhole warps) back to identity.
	 */
	function runClassicFlip(move: MoveRecord): void {
		const node = el;
		if (node === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const fromTile = document.querySelector<HTMLElement>(`[data-tile="${move.from}"]`);
		if (fromTile === null) return;
		const from = fromTile.getBoundingClientRect();
		const to = node.getBoundingClientRect();
		const dx = from.left + from.width / 2 - (to.left + to.width / 2);
		const dy = from.top + from.height / 2 - (to.top + to.height / 2);
		if (dx === 0 && dy === 0) return;

		// A fresh roll supersedes any in-flight animation on this token.
		for (const animation of node.getAnimations()) animation.cancel();

		const steps = (((move.to - move.from) % 28) + 28) % 28 || 28;
		const keyframes: Keyframe[] = move.warped
			? [
					{ transform: `translate(${dx}px, ${dy}px) scale(1)`, offset: 0 },
					{ transform: `translate(${dx * 0.45}px, ${dy * 0.45}px) scale(0.4)`, offset: 0.5 },
					{ transform: "translate(0px, 0px) scale(1)", offset: 1 },
				]
			: [
					{ transform: `translate(${dx}px, ${dy}px)`, offset: 0 },
					{ transform: "translate(0px, 0px)", offset: 1 },
				];

		const animation = node.animate(keyframes, {
			duration: move.warped ? 540 : Math.min(640, 150 + 52 * steps),
			easing: move.warped
				? "cubic-bezier(0.55, 0.05, 0.95, 0.4)"
				: "cubic-bezier(0.22, 1, 0.36, 1)",
		});
		game.beginAnimation();
		animation.finished.catch(() => {}).finally(() => game.endAnimation());
	}

	/**
	 * Move dispatcher. Enhanced Visuals replays the clockwise path tile by
	 * tile (warp moves get the hyperspace flicker instead — a warp never
	 * tile-steps through the Black Hole); Classic HUD keeps the FLIP glide.
	 * Both are gated by `graphics.effective`, which collapses to Classic under
	 * prefers-reduced-motion. A mode toggle mid-chain cancels the steps and
	 * settles the animation gate exactly once.
	 */
	$effect(() => {
		const enhanced = graphics.effective === "enhanced";
		const move = game.lastMove;
		if (!enhanced) {
			cancelChain();
			if (move === null || move.playerId !== player.id || move.to !== player.position) return;
			if (move.nonce === consumed) return;
			consumed = move.nonce;
			runClassicFlip(move);
			return;
		}
		if (move === null || move.playerId !== player.id || move.to !== player.position) return;
		if (move.nonce === consumed) return;
		consumed = move.nonce;
		cancelChain();
		if (el === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		// A real warp (ship actually changed tiles) flickers; a trapped hold
		// that reports warped=false-positive steps nowhere and rests.
		if (move.warped && move.from !== move.to) {
			runWarp();
			return;
		}
		runSteps(move);
	});
</script>

<div
	class="token"
	bind:this={el}
	style="--ship: {player.ship.color}"
	data-player={player.id}
	data-space={player.position}
	data-credits={player.credits}
	data-trapped={player.inBlackHole ? "true" : "false"}
	data-step-path={stepAttr}
	data-warp={warpAttr ? "true" : "false"}
	data-stepping={stepping ? "true" : "false"}
	role="img"
	aria-label={`${player.name} at space ${player.position}`}
	title={`${player.name} — ${player.credits} CR`}
>
	<ShipIcon class="token-ship" aria-hidden="true" />
</div>