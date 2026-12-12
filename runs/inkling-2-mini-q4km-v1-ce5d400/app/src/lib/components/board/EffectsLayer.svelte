<script lang="ts">
	import { EARTH_PAYOUT, getSpace } from '$lib/engine/board';
	import type { GameState, Player } from '$lib/engine/types';
	import { setMovingPlayer } from '$lib/stores/animation.svelte';

	/**
	 * Transient visual layer for the enhanced graphics mode.
	 *
	 * Mounted inside the board container. Renders:
	 * - a synthetic travel token that steps tile-by-tile from a player's
	 *   previous position to its new position (replacing the teleport),
	 * - a hyperspace streak + flash on wormhole warps,
	 * - a floating "+200 CR" badge when a Mission Grant is collected,
	 * - a swirling vortex ring on the Black Hole (Space 14) — flash on trap,
	 *   persistent while any ship is trapped.
	 *
	 * All loops and timers are torn down on unmount or when the mode is
	 * disabled or reduced motion is requested.
	 */

	const BOARD_SIZE = 28;
	const EARTH = 0;
	const BLACK_HOLE = 14;
	const WORMHOLE_ALPHA = 7;
	const WORMHOLE_BETA = 21;

	interface TravelAnim {
		playerId: number;
		color: string;
		path: number[];
		mode: 'steps' | 'warp';
		duration: number;
	}

	interface EarthEffect {
		kind: 'earth';
		key: number;
		spaceIndex: number;
	}

	interface BlackHoleEffect {
		kind: 'blackhole';
		key: number;
		spaceIndex: number;
	}

	interface WormholeEffect {
		kind: 'wormhole';
		key: number;
		from: number;
		to: number;
	}

	type Effect = EarthEffect | BlackHoleEffect | WormholeEffect;

	let { game, enabled }: { game: GameState; enabled: boolean } = $props();

	let travel = $state<TravelAnim | null>(null);
	let travelPos = $state({ x: 50, y: 50 });
	let effects = $state<Effect[]>([]);

	let effectSeq = 0;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let prevPositions = new Map<number, number>();
	let prevLogSeq = -1;
	let lastWarpTurn = false;

	const trappedNow = $derived(game.players.some((p) => p.inBlackHole));

	function centerOf(index: number): { x: number; y: number } {
		const space = getSpace(index);
		return { x: ((space.col + 0.5) / 8) * 100, y: ((space.row + 0.5) / 8) * 100 };
	}

	function smoothstep(t: number): number {
		return t * t * (3 - 2 * t);
	}

	function lerp(a: number, b: number, t: number): number {
		return a + (b - a) * t;
	}

	function clearTimers(): void {
		for (const t of timers) clearTimeout(t);
		timers = [];
	}

	function scheduleEffect(key: number, ttl: number): void {
		const t = setTimeout(() => {
			effects = effects.filter((e) => e.key !== key);
		}, ttl);
		timers.push(t);
	}

	function pushEffect(effect: Effect, ttl: number): void {
		effects = [...effects, effect];
		scheduleEffect(effect.key, ttl);
	}

	function pushEarth(spaceIndex: number, ttl: number): void {
		pushEffect({ kind: 'earth', key: ++effectSeq, spaceIndex }, ttl);
	}

	function pushBlackHole(spaceIndex: number, ttl: number): void {
		pushEffect({ kind: 'blackhole', key: ++effectSeq, spaceIndex }, ttl);
	}

	function pushWormhole(from: number, to: number, ttl: number): void {
		pushEffect({ kind: 'wormhole', key: ++effectSeq, from, to }, ttl);
	}

	function startTravel(anim: TravelAnim): void {
		const start = centerOf(anim.path[0]);
		travelPos = { x: start.x, y: start.y };
		travel = anim;
		setMovingPlayer(anim.playerId);
	}

	// Tear down stray timers when the component goes away.
	$effect(() => () => clearTimers());

	// Detection effect: snapshot previous state, then compute what just happened.
	$effect(() => {
		const g = game;
		const ok = enabled;

		const nextPositions = new Map(g.players.map((p) => [p.id, p.position]));

		if (!ok) {
			clearTimers();
			effects = [];
			travel = null;
			setMovingPlayer(null);
			prevPositions = nextPositions;
			prevLogSeq = g.logSeq;
			return;
		}

		const fresh = g.log.filter((e) => e.id > prevLogSeq);
		prevLogSeq = g.logSeq;

		const moved: { p: Player; from: number; to: number }[] = [];
		for (const p of g.players) {
			const before = prevPositions.get(p.id);
			if (before !== undefined && before !== p.position) {
				moved.push({ p, from: before, to: p.position });
			}
		}
		prevPositions = nextPositions;

		if (fresh.length > 0) {
			const text = fresh.map((e) => e.text).join(' ');
			if (/trapped inside the Black Hole/.test(text)) {
				pushBlackHole(BLACK_HOLE, 1500);
			}
			if (/passed Earth|landed on Earth|collected the Mission Grant/.test(text)) {
				pushEarth(EARTH, 1700);
			}
			if (/warped through/.test(text)) {
				// Mark the warp turn; applied per moved player below.
				lastWarpTurn = true;
			} else {
				lastWarpTurn = false;
			}
		}

		for (const { p, from, to } of moved) {
			const steps = (to - from + BOARD_SIZE) % BOARD_SIZE;
			if (steps === 0) continue;
			if (lastWarpTurn && (to === WORMHOLE_ALPHA || to === WORMHOLE_BETA)) {
				// A warp jumps 14 spaces directly; rebuild the path from the
				// corner the ship actually landed on.
				const origin = to === WORMHOLE_BETA ? WORMHOLE_ALPHA : WORMHOLE_BETA;
				pushWormhole(origin, to, 950);
				startTravel({
					playerId: p.id,
					color: p.color,
					path: [origin, to],
					mode: 'warp',
					duration: 520,
				});
			} else {
				const path = Array.from({ length: steps + 1 }, (_, i) => (from + i) % BOARD_SIZE);
				const stepMs = Math.min(110, 1600 / steps);
				startTravel({
					playerId: p.id,
					color: p.color,
					path,
					mode: 'steps',
					duration: steps * stepMs,
				});
			}
		}
	});

	// rAF driver for the travel token.
	$effect(() => {
		const anim = travel;
		if (!anim) return;
		let raf = 0;
		let t0: number | null = null;
		const segs = Math.max(1, anim.path.length - 1);

		const tick = () => {
			if (t0 === null) t0 = performance.now();
			const t = Math.min(1, (performance.now() - t0) / anim.duration);
			const scaled = t * segs;
			const seg = Math.max(0, Math.min(segs - 1, Math.floor(scaled)));
			const segT = smoothstep(scaled - seg);
			const c0 = centerOf(anim.path[seg]);
			const c1 = centerOf(anim.path[Math.min(seg + 1, anim.path.length - 1)]);
			travelPos = { x: lerp(c0.x, c1.x, segT), y: lerp(c0.y, c1.y, segT) };
			if (t < 1) {
				raf = requestAnimationFrame(tick);
			} else {
				travel = null;
				setMovingPlayer(null);
			}
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	});

	const travelColor = $derived(travel?.color ?? '#22d3ee');

	const earthEffects = $derived(effects.filter((e): e is EarthEffect => e.kind === 'earth'));
	const blackHoleEffects = $derived(effects.filter((e): e is BlackHoleEffect => e.kind === 'blackhole'));
	const wormholeEffects = $derived(effects.filter((e): e is WormholeEffect => e.kind === 'wormhole'));
	const persistedVortexCenter = $derived(centerOf(BLACK_HOLE));
</script>

<div class="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">
	<!-- Travel token -->
	{#if travel}
		<div
			class="absolute z-40"
			style={`left:${travelPos.x}%;top:${travelPos.y}%;transform:translate(-50%,-50%)`}
			data-testid="travel-token"
			data-travel-player={travel.playerId}
		>
			<span
				class="block size-[clamp(9px,1.35vw,14px)] rounded-full ring-1 ring-black/60"
				style={`background-color:${travelColor};box-shadow:0 0 12px ${travel.color},0 0 4px ${travel.color}`}
			></span>
		</div>
	{/if}

	<!-- Wormhole hyperspace streaks -->
	{#each wormholeEffects as effect (effect.key)}
		{@const from = centerOf(effect.from)}
		{@const to = centerOf(effect.to)}
		<svg
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			class="warp-svg absolute inset-0 z-30 h-full w-full"
			data-effect="wormhole"
			data-from={effect.from}
			data-to={effect.to}
		>
			<defs>
				<linearGradient id={`warp-gradient-${effect.key}`} gradientUnits="userSpaceOnUse" x1={from.x} y1={from.y} x2={to.x} y2={to.y}>
					<stop offset="0" stop-color="#c4b5fd" />
					<stop offset="0.5" stop-color="#67e8f9" />
					<stop offset="1" stop-color="#e9d5ff" />
				</linearGradient>
			</defs>
			<line
				x1={from.x}
				y1={from.y}
				x2={to.x}
				y2={to.y}
				class="warp-line warp-line-glow"
				stroke={`url(#warp-gradient-${effect.key})`}
				stroke-width="10"
				stroke-linecap="round"
				vector-effect="non-scaling-stroke"
			/>
			<line
				x1={from.x}
				y1={from.y}
				x2={to.x}
				y2={to.y}
				class="warp-line"
				stroke={`url(#warp-gradient-${effect.key})`}
				stroke-width="3"
				stroke-linecap="round"
				vector-effect="non-scaling-stroke"
			/>
			<circle cx={from.x} cy={from.y} r="2.6" class="warp-dot" fill="#e9d5ff" />
			<circle cx={to.x} cy={to.y} r="2.6" class="warp-dot" fill="#67e8f9" />
		</svg>
	{/each}

	<!-- Earth Mission Grant badge -->
	{#each earthEffects as effect (effect.key)}
		{@const center = centerOf(effect.spaceIndex)}
		<div class="earth-badge absolute z-30" style={`left:${center.x}%;top:${center.y}%`} data-effect="earth-grant">
			+{EARTH_PAYOUT} CR
		</div>
	{/each}

	<!-- Black Hole trap vortex (flash) -->
	{#each blackHoleEffects as effect (effect.key)}
		{@const center = centerOf(effect.spaceIndex)}
		<div
			class="vortex-shell absolute z-30"
			style={`left:${center.x}%;top:${center.y}%`}
			data-effect="black-hole-vortex"
		>
			<span class="vortex-disc vortex-flash"></span>
			<span class="vortex-core vortex-flash-core"></span>
		</div>
	{/each}

	<!-- Persistent trapped vortex -->
	{#if trappedNow && enabled}
		<div
			class="vortex-shell absolute z-20"
			style={`left:${persistedVortexCenter.x}%;top:${persistedVortexCenter.y}%`}
			data-effect="black-hole-persistent"
		>
			<span class="vortex-disc"></span>
			<span class="vortex-core"></span>
		</div>
	{/if}
</div>

<style>
	.vortex-shell {
		width: clamp(28px, 4.2vw, 48px);
		height: clamp(28px, 4.2vw, 48px);
		transform: translate(-50%, -50%);
	}
	.vortex-disc {
		display: block;
		position: absolute;
		inset: 0;
		border-radius: 9999px;
		background: conic-gradient(
			from 0deg,
			transparent 0%,
			#e879f9 18%,
			#67e8f9 38%,
			transparent 55%,
			#a855f7 78%,
			transparent 100%
		);
		-webkit-mask: radial-gradient(farthest-side, transparent 52%, #000 55%, #000 78%, transparent 82%);
		mask: radial-gradient(farthest-side, transparent 52%, #000 55%, #000 78%, transparent 82%);
		filter: blur(0.5px);
		animation: vortex-spin 2.6s linear infinite;
	}
	.vortex-core {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		width: clamp(4px, 0.65vw, 7px);
		height: clamp(4px, 0.65vw, 7px);
		border-radius: 9999px;
		background: #f0abfc;
		box-shadow: 0 0 14px 4px #e879f9;
		animation: vortex-pulse 1.3s ease-in-out infinite alternate;
		pointer-events: none;
	}
	.vortex-flash {
		animation: vortex-flash 1.35s ease-out forwards;
	}
	.vortex-flash-core {
		animation: vortex-core-flash 1.35s ease-out forwards;
	}
	@keyframes vortex-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes vortex-pulse {
		from {
			transform: translate(-50%, -50%) scale(0.55);
			opacity: 0.65;
		}
		to {
			transform: translate(-50%, -50%) scale(1.3);
			opacity: 1;
		}
	}
	@keyframes vortex-flash {
		0% {
			opacity: 0;
			transform: scale(0.35) rotate(0deg);
		}
		25% {
			opacity: 0.95;
		}
		100% {
			opacity: 0;
			transform: scale(1.55) rotate(360deg);
		}
	}
	@keyframes vortex-core-flash {
		0% {
			opacity: 0;
			transform: translate(-50%, -50%) scale(0.3);
		}
		25% {
			opacity: 1;
			transform: translate(-50%, -50%) scale(1.6);
		}
		100% {
			opacity: 0;
			transform: translate(-50%, -50%) scale(0.6);
		}
	}

	.earth-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.3rem 0.6rem;
		border-radius: 9999px;
		border: 1px solid rgba(52, 211, 153, 0.5);
		background: rgba(6, 78, 59, 0.88);
		box-shadow: 0 0 18px rgba(52, 211, 153, 0.55);
		color: #6ee7b7;
		font-size: clamp(10px, 1.35vw, 13px);
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
		transform: translate(-50%, -50%);
		animation: badge-float 1.6s ease-out forwards;
	}
	@keyframes badge-float {
		0% {
			opacity: 0;
			transform: translate(-50%, -40%) scale(0.75);
		}
		16% {
			opacity: 1;
			transform: translate(-50%, -80%) scale(1);
		}
		100% {
			opacity: 0;
			transform: translate(-50%, -180%) scale(1.06);
		}
	}

	.warp-svg {
		transform-origin: center;
		animation: warp-svg-fade 0.95s ease-out forwards;
	}
	@keyframes warp-svg-fade {
		0% {
			opacity: 0;
			transform: scale(0.82);
		}
		12% {
			opacity: 1;
			transform: scale(1);
		}
		100% {
			opacity: 0;
			transform: scale(1.18);
		}
	}
	.warp-line {
		filter: drop-shadow(0 0 6px rgba(103, 232, 249, 0.8));
	}
	.warp-line-glow {
		opacity: 0.45;
		filter: blur(5px);
	}
	.warp-dot {
		transform-box: fill-box;
		transform-origin: center;
		animation: warp-dot 0.95s ease-out forwards;
	}
	@keyframes warp-dot {
		0% {
			opacity: 0;
			transform: scale(0.2);
		}
		20% {
			opacity: 1;
			transform: scale(1.4);
		}
		100% {
			opacity: 0;
			transform: scale(2.4);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.vortex-disc,
		.vortex-core,
		.vortex-flash,
		.vortex-flash-core,
		.earth-badge,
		.warp-svg,
		.warp-dot {
			animation: none;
		}
	}
</style>
