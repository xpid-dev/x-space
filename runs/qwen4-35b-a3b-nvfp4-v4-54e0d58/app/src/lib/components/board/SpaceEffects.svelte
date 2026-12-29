<script lang="ts">
	import { tileCenter } from "./geometry";
	import type { Episode, FxCue } from "./choreography";

	/**
	 * Board-anchored Enhanced-Visuals effects (docs/6-milestone-graphics.md §3):
	 * wormhole warp streak, Black Hole vortex, Earth flyby +200 CR badge.
	 *
	 * Cue nodes are keyed by `episode.seq` so a new episode replaces the old
	 * set (CSS animations restart) and persist — faded out, never removed —
	 * until then, which keeps them deterministically assertable in E2E while
	 * staying bounded (one episode's worth of nodes at any time). Unmount and
	 * mode-toggle (episode → null) clear them via Svelte's own teardown.
	 */
	let { episode }: { episode: Episode | null } = $props();

	let container = $state<HTMLDivElement | undefined>(undefined);

	type FxNode =
		| {
				readonly key: string;
				readonly kind: "warp-streak";
				readonly left: number;
				readonly top: number;
				readonly length: number;
				readonly angle: number;
		  }
		| { readonly key: string; readonly kind: "vortex"; readonly left: number; readonly top: number }
		| {
				readonly key: string;
				readonly kind: "grant-badge";
				readonly left: number;
				readonly top: number;
				readonly amount: number;
		  };

	let nodes = $state<FxNode[]>([]);

	function pxOf(space: number, rect: DOMRect): { x: number; y: number } {
		const center = tileCenter(space);
		return { x: (center.left / 100) * rect.width, y: (center.top / 100) * rect.height };
	}

	function buildNodes(ep: Episode, rect: DOMRect): FxNode[] {
		const next: FxNode[] = [];
		ep.cues.forEach((cue: FxCue, i) => {
			const key = `${ep.seq}:${i}`;
			if (cue.kind === "warp-streak") {
				const a = pxOf(cue.from, rect);
				const b = pxOf(cue.to, rect);
				next.push({
					key,
					kind: "warp-streak",
					left: a.x,
					top: a.y,
					length: Math.hypot(b.x - a.x, b.y - a.y),
					angle: Math.atan2(b.y - a.y, b.x - a.x),
				});
			} else if (cue.kind === "vortex") {
				const c = pxOf(cue.at, rect);
				next.push({ key, kind: "vortex", left: c.x, top: c.y });
			} else {
				const c = pxOf(cue.at, rect);
				next.push({ key, kind: "grant-badge", left: c.x, top: c.y, amount: cue.amount });
			}
		});
		return next;
	}

	$effect(() => {
		const el = container;
		const ep = episode;
		if (!el || !ep) {
			nodes = [];
			return;
		}
		const rect = el.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) {
			nodes = [];
			return;
		}
		nodes = buildNodes(ep, rect);
	});
</script>

<div bind:this={container} class="fx-layer" aria-hidden="true">
	{#each nodes as node (node.key)}
		{#if node.kind === "warp-streak"}
			<div
				class="fx-warp"
				style="left: {node.left}px; top: {node.top}px; width: {node.length}px; --warp-angle: {node.angle}rad"
			>
				<span class="fx-warp-beam"></span>
				<span class="fx-warp-flash fx-warp-flash--from"></span>
				<span class="fx-warp-flash fx-warp-flash--to"></span>
			</div>
		{:else if node.kind === "vortex"}
			<div class="fx-vortex" style="left: {node.left}px; top: {node.top}px">
				<span></span>
				<span></span>
				<span></span>
			</div>
		{:else}
			<div class="fx-badge" style="left: {node.left}px; top: {node.top}px">
				+{node.amount} CR
			</div>
		{/if}
	{/each}
</div>