<script lang="ts">
	import { onMount } from 'svelte';
	import { HOP_MS } from '$lib/choreography';
	import type { FlightMotion } from '$lib/choreography';
	import { BOARD_SPACES } from '$lib/engine/board';
	import { EARTH_INDEX } from '$lib/engine/types';
	import { gameController } from '$lib/stores/game.svelte';
	import type { GameController } from '$lib/stores/game.svelte';
	import CommandDeck from '../hud/CommandDeck.svelte';
	import BoardTile from './BoardTile.svelte';
	import ShipToken from './ShipToken.svelte';
	import { getBoardLayout } from './layout';

	interface FlightFrame {
		x: number;
		y: number;
		width: number;
		height: number;
		position: number;
	}

	interface WarpVector {
		x1: number;
		y1: number;
		x2: number;
		y2: number;
		delay: number;
		duration: number;
	}

	let { controller = gameController }: { controller?: GameController } = $props();
	let viewportWidth = $state(1440);
	let game = $derived(controller.game);
	let layout = $derived(getBoardLayout(viewportWidth));
	let activePlayerId = $derived(game ? (game.players[game.currentPlayerIndex]?.id ?? null) : null);
	let activePosition = $derived.by(() => {
		if (!game || !activePlayerId) return -1;
		return controller.visualPositions[activePlayerId] ?? game.players[game.currentPlayerIndex]?.position ?? -1;
	});
	let warpVector = $state<WarpVector | null>(null);
	let gridElement: HTMLDivElement | undefined;
	const frames: Record<string, FlightFrame> = {};
	const running: Record<string, Animation> = {};
	const motionNonces: Record<string, number> = {};
	let lastLayoutKey = '';

	function handleResize(): void {
		viewportWidth = window.innerWidth;
	}

	function measure(position: number, slot: number): FlightFrame | null {
		if (!gridElement) return null;
		const anchor = gridElement.querySelector<HTMLElement>(
			`[data-space="${position}"] [data-dock-slot="${slot}"]`,
		);
		if (!anchor) return null;
		const gridRect = gridElement.getBoundingClientRect();
		const rect = anchor.getBoundingClientRect();
		return {
			x: rect.left - gridRect.left,
			y: rect.top - gridRect.top,
			width: rect.width,
			height: rect.height,
			position,
		};
	}

	function transformAt(
		frame: FlightFrame,
		z = 0,
		rotateX = 0,
		rotateZ = 0,
		scale = 1,
	): string {
		return `translate(${frame.x}px, ${frame.y}px) translateZ(${z}px) rotateX(${rotateX}deg) rotateZ(${rotateZ}deg) scale(${scale})`;
	}

	function setFrame(element: HTMLElement, frame: FlightFrame): void {
		element.style.width = `${frame.width}px`;
		element.style.height = `${frame.height}px`;
		element.style.transform = `translate(${frame.x}px, ${frame.y}px)`;
	}

	function interpolate(from: FlightFrame, to: FlightFrame, amount: number): FlightFrame {
		return {
			...to,
			x: from.x + (to.x - from.x) * amount,
			y: from.y + (to.y - from.y) * amount,
		};
	}

	function heading(from: FlightFrame, to: FlightFrame): number {
		return (Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI;
	}

	function appendHop(
		keys: Keyframe[],
		from: FlightFrame,
		to: FlightFrame,
		startMs: number,
		endMs: number,
		duration: number,
	): void {
		const middle = interpolate(from, to, 0.5);
		const bank = Math.max(-24, Math.min(24, heading(from, to) * 0.22));
		keys.push(
			{
				transform: transformAt(middle, 18, -12, bank, 1.08),
				offset: (startMs + (endMs - startMs) * 0.45) / duration,
			},
			{ transform: transformAt(to), offset: endMs / duration },
		);
	}

	function animateFlight(element: HTMLElement, motion: FlightMotion, slot: number): Animation | null {
		const frameAt = (position: number): FlightFrame | null => measure(position, slot);
		const start = frameAt(motion.startPosition);
		if (!start) return null;
		const keys: Keyframe[] = [{ transform: transformAt(start), offset: 0 }];
		let current = start;
		const addHop = (to: FlightFrame, startMs: number, endMs: number): void => {
			appendHop(keys, current, to, startMs, endMs, motion.duration);
			current = to;
		};

		if (!motion.special) {
			for (let index = 0; index < motion.path.length; index += 1) {
				const position = motion.path[index];
				if (position === undefined) return null;
				const next = frameAt(position);
				if (!next) return null;
				addHop(next, index * HOP_MS, (index + 1) * HOP_MS);
			}
			const arrivalStart = motion.path.length * HOP_MS;
			keys.push(
				{ transform: transformAt(current, 8, 0, 0, 1.12), offset: arrivalStart / motion.duration },
				{ transform: transformAt(current), offset: 1 },
			);
		} else {
			const specialStartMs = motion.specialStart * HOP_MS;
			for (let index = 0; index < motion.specialStart; index += 1) {
				const position = motion.path[index];
				if (position === undefined) return null;
				const next = frameAt(position);
				if (!next) return null;
				addHop(next, index * HOP_MS, (index + 1) * HOP_MS);
			}
			for (let index = motion.specialStart; index < motion.path.length; index += 1) {
				const position = motion.path[index];
				if (position === undefined) return null;
				const next = frameAt(position);
				if (!next) return null;
				const startMs = specialStartMs + (index - motion.specialStart) * HOP_MS;
				addHop(next, startMs, startMs + HOP_MS);
			}
			const entryPosition = motion.path.at(-1) ?? motion.finalPosition;
			const entry = frameAt(entryPosition) ?? current;
			const approachEndMs = specialStartMs + motion.special.approachMs;
			const remaining = Math.max(1, motion.special.duration - motion.special.approachMs);
			if (motion.special.type === 'warp') {
				const exit = frameAt(motion.finalPosition);
				if (!exit) return null;
				const middle = interpolate(entry, exit, 0.46);
				const latter = interpolate(entry, exit, 0.78);
				const travelEndMs = approachEndMs + motion.special.travelMs;
				keys.push(
					{
						transform: transformAt(middle, 34, -18, heading(entry, exit) * 0.3, 0.9),
						offset: (approachEndMs + motion.special.travelMs * 0.45) / motion.duration,
					},
					{
						transform: transformAt(latter, 24, -8, heading(entry, exit) * 0.18, 0.95),
						offset: (approachEndMs + motion.special.travelMs * 0.78) / motion.duration,
					},
					{ transform: transformAt(exit), offset: travelEndMs / motion.duration },
					{ transform: transformAt(exit), offset: 1 },
				);
			} else {
				for (let step = 1; step <= 4; step += 1) {
					const amount = step / 4;
					const radius = 20 * (1 - amount) + 2;
					const angle = amount * Math.PI * 3;
					const spiral = {
						...entry,
						x: entry.x + Math.cos(angle) * radius,
						y: entry.y + Math.sin(angle) * radius * 0.55,
					};
					keys.push({
						transform: transformAt(spiral, 10 * (1 - amount), 20 * amount, amount * 300, 1 - amount * 0.12),
						offset: (approachEndMs + remaining * amount) / motion.duration,
					});
				}
				keys.push({ transform: transformAt(entry), offset: 1 });
			}
		}
		return element.animate(keys, { duration: motion.duration, easing: 'linear', fill: 'forwards' });
	}

	function clearRecord<T>(record: Record<string, T>): void {
		for (const key of Object.keys(record)) delete record[key];
	}

	function cancelAll(): void {
		for (const animation of Object.values(running)) animation.cancel();
		clearRecord(running);
		clearRecord(motionNonces);
	}

	$effect(() => {
		const currentGame = game;
		const positions = controller.visualPositions;
		const flight = controller.flight;
		const special = controller.special;
		const settled = controller.settled;
		const layoutKey = `${viewportWidth}:${layout.reflowed}`;
		if (!gridElement || !currentGame) return;
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const layoutChanged = layoutKey !== lastLayoutKey;
		if (layoutChanged) {
			cancelAll();
			clearRecord(frames);
			lastLayoutKey = layoutKey;
		}

		for (const [index, player] of currentGame.players.entries()) {
			const position = positions[player.id] ?? player.position;
			const element = gridElement.querySelector<HTMLElement>(`[data-flight-token="${player.id}"]`);
			if (!element) continue;
			const frame = measure(position, index);
			if (!frame) continue;
			const activeFlight = flight?.playerId === player.id ? flight : null;
			const activeNonce = motionNonces[player.id];

			if (activeFlight && activeNonce !== activeFlight.nonce) {
				if (reduced) {
					setFrame(element, frame);
					frames[player.id] = frame;
					motionNonces[player.id] = activeFlight.nonce;
					continue;
				}
				const animation = animateFlight(element, activeFlight, index);
				if (animation) {
					running[player.id]?.cancel();
					running[player.id] = animation;
					motionNonces[player.id] = activeFlight.nonce;
				}
				frames[player.id] = frame;
				continue;
			}
			if (activeFlight && activeNonce === activeFlight.nonce) {
				if (reduced) {
					running[player.id]?.cancel();
					delete running[player.id];
					setFrame(element, frame);
				}
				frames[player.id] = frame;
				continue;
			}
			if (!activeFlight && activeNonce !== undefined) {
				running[player.id]?.cancel();
				delete running[player.id];
				delete motionNonces[player.id];
				setFrame(element, frame);
				frames[player.id] = frame;
				continue;
			}

			const previous = frames[player.id];
			if (!previous || previous.position === position || layoutChanged || reduced || (!settled && !flight)) {
				setFrame(element, frame);
				frames[player.id] = frame;
				continue;
			}
			const keys: Keyframe[] = [
				{ transform: transformAt(previous), offset: 0 },
				{
					transform: transformAt(interpolate(previous, frame, 0.5), 18, -12, heading(previous, frame) * 0.22, 1.08),
					offset: 0.45,
				},
				{ transform: transformAt(frame), offset: 1 },
			];
			running[player.id]?.cancel();
			running[player.id] = element.animate(keys, { duration: HOP_MS, easing: 'ease-in-out', fill: 'forwards' });
			frames[player.id] = frame;
		}

		if (special?.type === 'warp') {
			const playerIndex = Math.max(0, currentGame.players.findIndex((player) => player.id === special.playerId));
			const from = measure(special.from, playerIndex);
			const to = measure(special.to, playerIndex);
			warpVector = from && to ? {
				x1: from.x + from.width / 2,
				y1: from.y + from.height / 2,
				x2: to.x + to.width / 2,
				y2: to.y + to.height / 2,
				delay: special.approachMs,
				duration: special.travelMs,
			} : null;
		} else {
			warpVector = null;
		}
	});

	onMount(() => {
		handleResize();
		return cancelAll;
	});
</script>

<svelte:window onresize={handleResize} />

<section
	class={`board-shell ${layout.reflowed ? 'reflowed' : ''}`}
	data-board-layout={layout.reflowed ? 'reflowed' : 'perimeter'}
	aria-label="Tactical orbital star chart"
>
	<header class="board-topline">
		<div class="board-brand">
			<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="6" /><ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(-25 16 16)" /></svg>
			<div><strong>SPACE MONOPOLY</strong><span>ORBITAL FLIGHT DECK · CASSINI TELEMETRY</span></div>
		</div>
		<div class="board-meta"><span>HOTSEAT MISSION</span><span class="live-dot"></span><span class="mobile-scroll-label">SCROLL FOR SECTORS</span><span class="desktop-telemetry">LIVE TELEMETRY</span></div>
	</header>

	<div
		class="board-grid"
		style:--board-columns={layout.columns}
		style:--board-rows={layout.rows}
		bind:this={gridElement}
	>
		{#each BOARD_SPACES as space (space.index)}
			<BoardTile
				{space}
				cell={layout.cells[space.index] ?? { row: 0, column: 0 }}
				active={activePosition === space.index}
				special={controller.special}
				flybyNonce={space.index === EARTH_INDEX ? (controller.flyby?.nonce ?? null) : null}
			/>
		{/each}
		{#if !layout.reflowed}
			<div class="center-deck"><CommandDeck {controller} /></div>
		{/if}
		<div class="flight-layer" aria-label="Fleet ship flight layer">
			{#if warpVector}
				<svg class="warp-vector" aria-hidden="true">
					<defs><linearGradient id="warp-gradient"><stop offset="0" stop-color="var(--signal-violet)" /><stop offset="1" stop-color="var(--signal-ion)" /></linearGradient></defs>
					<line
						class="warp-vector-line"
						x1={warpVector.x1}
						y1={warpVector.y1}
						x2={warpVector.x2}
						y2={warpVector.y2}
						pathLength="1"
						style:--fx-delay={`${warpVector.delay}ms`}
						style:--fx-duration={`${warpVector.duration}ms`}
					/>
				</svg>
			{/if}
			{#each game?.players ?? [] as player (player.id)}
				<div
					class="flight-token"
					data-flight-token={player.id}
					data-motion={controller.flight?.playerId === player.id ? (controller.flight.special?.type ?? 'flight') : 'idle'}
				>
					<ShipToken
						hull={player.hull}
						livery={player.livery}
						name={player.name}
						playerId={player.id}
						position={controller.visualPositions[player.id] ?? player.position}
						settled={activePlayerId !== player.id || (controller.settled && controller.flight?.playerId !== player.id)}
						trapped={player.inBlackHole}
						capturing={controller.special?.type === 'capture' && controller.special.playerId === player.id}
						active={activePlayerId === player.id}
					/>
				</div>
			{/each}
		</div>
	</div>

	{#if layout.reflowed}
		<div class="docked-deck"><CommandDeck {controller} docked /></div>
	{/if}
</section>

<style>
	.board-shell { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; width: 100%; height: 100dvh; min-height: 100dvh; padding: 10px; overflow: hidden; background: radial-gradient(ellipse at 50% 40%, rgb(27 56 82 / 22%), transparent 62%), var(--background); }
	.board-topline { display: flex; flex: 0 0 42px; align-items: center; justify-content: space-between; gap: 12px; min-width: 0; padding: 0 4px; }
	.board-brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
	.board-brand svg { width: 30px; height: 30px; flex: 0 0 30px; fill: none; stroke: var(--signal-ion); stroke-width: 1.3; }
	.board-brand strong, .board-brand span { display: block; white-space: nowrap; }
	.board-brand strong { color: var(--foreground); font: 700 15px/1 var(--font-sans); letter-spacing: 0.08em; }
	.board-brand span { margin-top: 4px; color: var(--micro-foreground); font: 500 7px/1 var(--font-mono); letter-spacing: 0.12em; }
	.board-meta { display: flex; align-items: center; gap: 7px; color: var(--micro-foreground); font: 500 8px/1 var(--font-mono); letter-spacing: 0.1em; white-space: nowrap; }
	.live-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 6px var(--signal-mint); }
	.mobile-scroll-label { display: none; }
	.board-grid { position: relative; display: grid; flex: 1 1 auto; grid-template-columns: repeat(var(--board-columns), minmax(0, 1fr)); grid-template-rows: repeat(var(--board-rows), minmax(0, 1fr)); gap: 6px; min-width: 0; min-height: 0; perspective: 1200px; }
	.center-deck { grid-row: 2 / 8; grid-column: 2 / 8; min-width: 0; min-height: 0; }
	.center-deck :global(.command-deck) { width: 100%; height: 100%; }
	.docked-deck { width: 100%; }
	.flight-layer { position: absolute; z-index: 20; inset: 0; overflow: visible; pointer-events: none; }
	.flight-token { position: absolute; z-index: 20; top: 0; left: 0; transform-origin: center; will-change: transform; }
	.flight-token :global(.ship-token) { width: 100%; height: 100%; }
	.warp-vector { position: absolute; z-index: 15; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
	.warp-vector-line { stroke: url(#warp-gradient); stroke-width: 4; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; filter: drop-shadow(0 0 5px var(--signal-violet)); animation: warp-streak var(--fx-duration, 590ms) linear var(--fx-delay, 320ms) both; }
	.board-shell.reflowed { height: auto; min-height: 100dvh; overflow: visible; padding: 8px; }
	.reflowed .board-topline { flex-basis: 38px; }
	.reflowed .board-grid { flex: none; order: 2; grid-template-rows: repeat(7, minmax(108px, auto)); gap: 5px; }
	.reflowed .docked-deck { order: 1; }
	@keyframes warp-streak { 0% { opacity: 0; stroke-dashoffset: 1; } 15% { opacity: 1; } 90% { opacity: 1; stroke-dashoffset: 0; } 100% { opacity: 0; stroke-dashoffset: 0; } }
	@media (max-width: 699px) {
		.board-shell { padding: 7px; gap: 6px; }
		.board-topline { flex-basis: 36px; }
		.board-brand svg { width: 25px; height: 25px; flex-basis: 25px; }
		.board-brand strong { font-size: 12px; }
		.board-brand span { font-size: 6px; letter-spacing: 0.07em; }
		.board-meta { font-size: 6px; gap: 4px; }
		.board-meta span:first-child { display: none; }
		.desktop-telemetry { display: none; }
		.mobile-scroll-label { display: inline; }
		.board-grid { gap: 4px; }
		.reflowed .board-grid { gap: 5px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.board-shell * { scroll-behavior: auto; }
		.flight-token, .warp-vector-line { animation: none; transition: none; }
		.warp-vector { display: none; }
	}
</style>
