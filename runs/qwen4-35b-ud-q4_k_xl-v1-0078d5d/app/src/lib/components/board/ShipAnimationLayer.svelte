<script lang="ts">
	import ShipGlyph from '$lib/components/hud/ShipGlyph.svelte';
	import { movement, type MovementSignal } from '$lib/stores/game.svelte';
	import { setAnimatingPlayer } from '$lib/stores/ship-anim.svelte';
	import { cn } from '$lib/utils';

	/** Milliseconds per stepped tile (long card voyages compress to fit). */
	const STEP_MS_MAX = 150;
	const STEP_MS_MIN = 85;
	const STEP_BUDGET_MS = 1700;
	/** Duration of the wormhole hyperspace streak before the ship reappears. */
	const WARP_MS = 750;
	/** Duration of the Black Hole vortex ring flourish. */
	const VORTEX_MS = 1500;
	/** Duration of the floating +200 CR Earth flyby badge. */
	const BADGE_MS = 1600;

	const TOKEN_GLOW: Record<string, string> = {
		cyan: 'bg-cyan-400 shadow-[0_0_10px_2px] shadow-cyan-400/70',
		amber: 'bg-amber-400 shadow-[0_0_10px_2px] shadow-amber-400/70',
		fuchsia: 'bg-fuchsia-400 shadow-[0_0_10px_2px] shadow-fuchsia-400/70',
		emerald: 'bg-emerald-400 shadow-[0_0_10px_2px] shadow-emerald-400/70',
	};

	interface Point {
		x: number;
		y: number;
	}

	interface ShipState {
		playerId: number;
		color: MovementSignal['color'];
		icon: MovementSignal['icon'];
		point: Point;
		/** Jump without a transition (wormhole exit / animation start). */
		instant: boolean;
		/** Hidden while inside the wormhole streak. */
		hidden: boolean;
	}

	let layerEl = $state<HTMLDivElement | null>(null);
	let ship = $state<ShipState | null>(null);
	let warpFx = $state<Point | null>(null);
	let vortexFx = $state<Point | null>(null);
	let badgeFx = $state<Point | null>(null);

	let timers: ReturnType<typeof setTimeout>[] = [];

	function after(ms: number, fn: () => void): void {
		timers.push(setTimeout(fn, ms));
	}

	function clearTimers(): void {
		for (const timer of timers) clearTimeout(timer);
		timers = [];
	}

	function resetFx(): void {
		ship = null;
		warpFx = null;
		vortexFx = null;
		badgeFx = null;
	}

	/** Center of a board tile in layer coordinates, or null when not found. */
	function tileCenter(index: number): Point | null {
		const board = layerEl === null ? null : layerEl.parentElement;
		if (layerEl === null || board === null) return null;
		const tile = board.querySelector<HTMLElement>(`[data-space-index="${index}"]`);
		if (tile === null) return null;
		const layerRect = layerEl.getBoundingClientRect();
		const tileRect = tile.getBoundingClientRect();
		return {
			x: tileRect.left - layerRect.left + tileRect.width / 2,
			y: tileRect.top - layerRect.top + tileRect.height / 2,
		};
	}

	function showFlybyBadge(): void {
		const point = tileCenter(0);
		if (point === null) return;
		badgeFx = point;
		after(BADGE_MS, () => {
			badgeFx = null;
		});
	}

	function runMovement(signal: MovementSignal): void {
		const report = signal.report;
		resetFx();
		setAnimatingPlayer(report.playerId);

		const start = tileCenter(report.from);
		if (start === null || report.steps.length === 0) {
			// Nothing to animate (e.g. tile not laid out yet): settle quietly.
			after(0, () => setAnimatingPlayer(null));
			return;
		}

		ship = {
			playerId: report.playerId,
			color: signal.color,
			icon: signal.icon,
			point: start,
			instant: true,
			hidden: false,
		};

		const stepCount = report.steps.length;
		const stepMs = Math.max(STEP_MS_MIN, Math.min(STEP_MS_MAX, STEP_BUDGET_MS / stepCount));
		let badgeShown = false;
		let elapsed = 40; // brief lead-in so the departure tile registers

		report.steps.forEach((step) => {
			const delay = elapsed;
			elapsed += step.warp ? WARP_MS : stepMs;
			after(delay, () => {
				const point = tileCenter(step.tile);
				if (point === null || ship === null) return;
				if (step.warp) {
					// Hyperspace: streak at the source wormhole, ship reappears at the exit.
					warpFx = tileCenter(report.warpFrom ?? step.tile) ?? point;
					ship = { ...ship, hidden: true };
					after(WARP_MS - 60, () => {
						warpFx = null;
						if (ship !== null) {
							ship = { ...ship, point, instant: true, hidden: false };
							after(40, () => {
								if (ship !== null) ship = { ...ship, instant: false };
							});
						}
						if (report.earthGrant && !badgeShown) {
							badgeShown = true;
							showFlybyBadge();
						}
					});
				} else {
					ship = { ...ship, point, instant: false };
					if (step.tile === 0 && report.earthGrant && !badgeShown) {
						badgeShown = true;
						showFlybyBadge();
					}
				}
			});
		});

		after(elapsed + 60, () => {
			if (report.captured) {
				const point = tileCenter(report.steps[report.steps.length - 1].tile);
				if (point !== null) {
					vortexFx = point;
					after(VORTEX_MS, () => {
						vortexFx = null;
					});
				}
			}
			if (report.earthGrant && !badgeShown) showFlybyBadge();
			// Retire the overlay ship; the static tile token takes over.
			after(report.captured ? VORTEX_MS : 120, () => {
				resetFx();
				setAnimatingPlayer(null);
			});
		});
	}

	$effect(() => {
		const signal = movement();
		if (signal === null) {
			resetFx();
			return;
		}
		runMovement(signal);
		return () => {
			// Unmount, mode toggle or a newer roll: cancel everything cleanly.
			clearTimers();
			resetFx();
			setAnimatingPlayer(null);
		};
	});
</script>

<div
	bind:this={layerEl}
	class="pointer-events-none absolute inset-0 z-20"
	aria-hidden="true"
	data-testid="ship-anim-layer"
>
	{#if ship !== null && !ship.hidden}
		<div
			class={cn(
				'absolute flex size-4 items-center justify-center rounded-full text-background',
				TOKEN_GLOW[ship.color]
			)}
			style:transform="translate({ship.point.x}px, {ship.point.y}px) translate(-50%, -50%)"
			style:transition={ship.instant ? 'none' : 'transform 130ms linear'}
			data-testid="anim-ship"
			data-player={ship.playerId}
		>
			<ShipGlyph icon={ship.icon} class="size-2.5" />
		</div>
	{/if}

	{#if warpFx !== null}
		<div
			class="warp-streak"
			style:left="{warpFx.x}px"
			style:top="{warpFx.y}px"
			data-testid="warp-streak"
		></div>
	{/if}

	{#if vortexFx !== null}
		<div
			class="vortex-ring"
			style:left="{vortexFx.x}px"
			style:top="{vortexFx.y}px"
			data-testid="blackhole-vortex"
		></div>
	{/if}

	{#if badgeFx !== null}
		<div
			class="flyby-badge"
			style:left="{badgeFx.x}px"
			style:top="{badgeFx.y}px"
			data-testid="flyby-badge"
		>
			+200 CR
		</div>
	{/if}
</div>

<style>
	/* Wormhole Warp: hyperspace streak + expanding ring flash. */
	.warp-streak {
		position: absolute;
		width: 120px;
		height: 120px;
		transform: translate(-50%, -50%);
		border-radius: 9999px;
		background:
			radial-gradient(
				circle,
				oklch(0.9 0.12 220 / 0.9) 0%,
				oklch(0.72 0.16 265 / 0.5) 35%,
				transparent 70%
			),
			repeating-conic-gradient(
				from 0deg,
				oklch(0.85 0.14 220 / 0.7) 0deg 4deg,
				transparent 4deg 24deg
			);
		mask: radial-gradient(circle, black 0%, transparent 68%);
		animation: warp-burst 750ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	@keyframes warp-burst {
		0% {
			opacity: 0;
			scale: 0.2;
			rotate: 0deg;
		}
		20% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			scale: 1.7;
			rotate: 120deg;
		}
	}

	/* Black Hole Pull: swirling accretion ring tightening onto the tile. */
	.vortex-ring {
		position: absolute;
		width: 84px;
		height: 84px;
		transform: translate(-50%, -50%);
		border-radius: 9999px;
		background: conic-gradient(
			from 90deg,
			transparent 0deg,
			oklch(0.65 0.22 300 / 0.85) 70deg,
			transparent 140deg,
			oklch(0.55 0.2 265 / 0.7) 220deg,
			transparent 300deg,
			oklch(0.7 0.18 320 / 0.6) 340deg,
			transparent 360deg
		);
		mask: radial-gradient(circle, transparent 30%, black 34%, black 52%, transparent 60%);
		animation: vortex-pull 1500ms cubic-bezier(0.36, 0, 0.66, 1) forwards;
	}

	@keyframes vortex-pull {
		0% {
			opacity: 0;
			scale: 1.5;
			rotate: 0deg;
		}
		15% {
			opacity: 1;
		}
		100% {
			opacity: 0.9;
			scale: 0.35;
			rotate: 540deg;
		}
	}

	/* Earth Flyby: floating Mission Grant badge. */
	.flyby-badge {
		position: absolute;
		transform: translate(-50%, -50%);
		padding: 2px 8px;
		border-radius: 9999px;
		border: 1px solid oklch(0.72 0.16 220 / 0.6);
		background: oklch(0.17 0.025 260 / 0.9);
		color: oklch(0.9 0.14 160);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.08em;
		white-space: nowrap;
		box-shadow: 0 4px 14px oklch(0 0 0 / 0.45);
		animation: badge-float 1600ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	@keyframes badge-float {
		0% {
			opacity: 0;
			translate: 0 6px;
			scale: 0.8;
		}
		12% {
			opacity: 1;
			scale: 1.05;
		}
		22% {
			scale: 1;
		}
		75% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			translate: 0 -30px;
		}
	}

	/* Safety net: if the user flips the OS motion setting mid-animation the
	   layer unmounts anyway, but keep transitions cheap regardless. */
	@media (prefers-reduced-motion: reduce) {
		.warp-streak,
		.vortex-ring,
		.flyby-badge {
			animation-duration: 1ms;
		}
	}
</style>