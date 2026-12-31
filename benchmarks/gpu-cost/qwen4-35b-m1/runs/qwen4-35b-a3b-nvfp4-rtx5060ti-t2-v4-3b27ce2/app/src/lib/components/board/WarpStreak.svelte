<script lang="ts">
	import { choreography } from '$lib/stores/choreography.svelte';

	/**
	 * Wormhole warp set-piece: spinning portal rings flare on the entry and
	 * exit tiles while a luminous violet-cyan streak carries the ship across
	 * the board. Pure view layer — animates DOM directly with the Web
	 * Animations API and removes every node/animation on cleanup.
	 */
	let { boardEl = null }: { boardEl: HTMLElement | null } = $props();

	$effect(() => {
		const warp = choreography.warp;
		const host = boardEl;
		if (warp === null || host === null) return;
		const fromTile = host.querySelector(`[data-space-index="${warp.from}"]`);
		const toTile = host.querySelector(`[data-space-index="${warp.to}"]`);
		if (!fromTile || !toTile) return;

		const hostRect = host.getBoundingClientRect();
		const centerOf = (el: Element): { x: number; y: number } => {
			const rect = el.getBoundingClientRect();
			return {
				x: rect.left + rect.width / 2 - hostRect.left,
				y: rect.top + rect.height / 2 - hostRect.top,
			};
		};
		const from = centerOf(fromTile);
		const to = centerOf(toTile);
		const duration = choreography.timings.warp;

		const layer = document.createElement('div');
		layer.className = 'warp-layer';
		layer.setAttribute('aria-hidden', 'true');

		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const length = Math.hypot(dx, dy);
		const angle = (Math.atan2(dy, dx) * 180) / Math.PI;

		const streak = document.createElement('div');
		streak.className = 'warp-streak';
		streak.style.left = `${from.x}px`;
		streak.style.top = `${from.y}px`;
		streak.style.width = `${length}px`;
		streak.style.transform = `rotate(${angle}deg)`;
		layer.appendChild(streak);

		const rings: HTMLElement[] = [];
		for (const point of [from, to]) {
			const ring = document.createElement('div');
			ring.className = 'warp-ring';
			ring.style.left = `${point.x}px`;
			ring.style.top = `${point.y}px`;
			layer.appendChild(ring);
			rings.push(ring);
		}
		host.appendChild(layer);

		const animations = [
			streak.animate(
				[
					{ opacity: 0, scale: '0.08 1' },
					{ opacity: 1, scale: '1 1', offset: 0.45 },
					{ opacity: 0, scale: '0.08 1' },
				],
				{ duration, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' },
			),
			...rings.map((ring) =>
				ring.animate(
					[{ opacity: 0.9, scale: '0.2' }, { opacity: 0, scale: '1.6' }],
					{ duration, easing: 'ease-out', fill: 'forwards' },
				),
			),
		];

		return () => {
			for (const animation of animations) animation.cancel();
			layer.remove();
		};
	});
</script>
