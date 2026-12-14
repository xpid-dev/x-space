<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { RefreshCw } from '@lucide/svelte';
	import { BLACK_HOLE_INDEX, EARTH_INDEX, SPACES } from '$lib/engine/board';
	import type { RollResult } from '$lib/engine/types';
	import Hud from '$lib/components/hud/Hud.svelte';
	import ActionDialogs from '$lib/components/dialogs/ActionDialogs.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import Tile from '$lib/components/board/Tile.svelte';
	import { game } from '$lib/stores/game-store.svelte';
	import { isTestMode, type SpaceMonopolyTestSeam } from '$lib/stores/test-seam';
import MuteToggle from '$lib/components/hud/MuteToggle.svelte';
import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
import { graphics } from '$lib/stores/graphics.svelte';
import {
	diceRattle,
	movementSequence,
	playRollEvents,
} from '$lib/audio/sfx';

	interface Props {
		onNewMatch: () => void;
		onHelp: () => void;
	}

	let { onNewMatch, onHelp }: Props = $props();

	import { playerColor } from '$lib/utils';
	import { shipIcon } from '$lib/ship-icons';

	const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)');

/** Enhanced visuals only when the user asked — and motion is allowed. */
const enhanced = $derived(graphics.enhanced && !reducedMotion.current);
/** Suppresses the per-step CSS transition for the origin jump that starts an animation. */
let suppressTransition = $state(false);

// Clear any in-flight ghost trail when Enhanced mode flips off.
$effect(() => {
	void enhanced;
	if (!enhanced) clearTrailGhosts();
});

/** Monotonic animation id — stale animations bail out when a newer one starts. */
let animSeq = 0;

/** ms of one tile step in enhanced mode. */
const ENHANCED_STEP_MS = 96;

// ── Effects ──────────────────────────────────────────────────────────────────

/** Same pacing the token animation uses — the step sounds ride the animation. */
const totalMsFor = (pathLength: number) =>
	Math.min(2400, Math.max(420, 240 + pathLength * (pathLength > 14 ? 78 : 95)));

const warpIndexOf = (result: RollResult) => {
	const warp = result.events.find((e) => e.type === 'warp');
	return warp ? result.path.indexOf(warp.via) : undefined;
};
const grantIndexOf = (result: RollResult) =>
	result.events.some((e) => e.type === 'earth-grant') ? result.path.indexOf(EARTH_INDEX) : undefined;

	let boardEl: HTMLDivElement | null = $state(null);
	/** Which tile owns the open Property Inspector (one at a time). */
	let inspectorSpaceId = $state<number | null>(null);

	const gameState = $derived.by(() => game.state);
	const activeIndex = $derived(gameState?.currentPlayerIndex ?? 0);
	const blackHoleOccupied = $derived(gameState?.players.some((p) => p.inBlackHole) ?? false);

	// ── Token layout ──────────────────────────────────────────────────────────
	const tileCenter = (pos: number): [number, number] => {
		const s = SPACES[pos];
		return [((s.col + 0.5) / 8) * 100, ((s.row + 0.5) / 8) * 100];
	};

	const SLOT_OFFSETS: Record<number, Array<[number, number]>> = {
		1: [[0, 0]],
		2: [[-2.1, 0], [2.1, 0]],
		3: [[-2.2, -2.2], [2.2, -2.2], [0, 2.1]],
		4: [[-2.15, -2.15], [2.15, -2.15], [-2.15, 2.15], [2.15, 2.15]],
	};
	const TOKEN_SIZES: Record<number, string> = {
		1: '4.6cqw',
		2: '3.85cqw',
		3: '3.45cqw',
		4: '3.1cqw',
	};

	const layout = $derived.by(() => {
		if (!gameState) return { slotByPlayer: new Map<number, [number, number]>(), sizeByPlayer: new Map<number, string>() };
		const counts = new Map<number, number>();
		for (const p of gameState.players) counts.set(p.position, (counts.get(p.position) ?? 0) + 1);
		const used = new Map<number, number>();
		const slotByPlayer = new Map<number, [number, number]>();
		const sizeByPlayer = new Map<number, string>();
		for (const p of gameState.players) {
			const density = counts.get(p.position) ?? 1;
			const slot = used.get(p.position) ?? 0;
			used.set(p.position, slot + 1);
			const offsets = SLOT_OFFSETS[density];
			slotByPlayer.set(p.id, offsets[slot] ?? [0, 0]);
			sizeByPlayer.set(p.id, TOKEN_SIZES[density] ?? TOKEN_SIZES[4]);
		}
		return { slotByPlayer, sizeByPlayer };
	});

	// Displayed (rendered) positions — the ship tokens move toward gameState.
	let displayPositions: number[] = $state([]);
	$effect(() => {
		// Keep rendered positions in sync when not mid-animation.
		if (gameState && !game.animating) {
			displayPositions = gameState.players.map((p) => p.position);
		}
	});

	function tokenLeftTop(playerIndex: number): [string, string] {
		if (!gameState) return ['0%', '0%'];
		const player = gameState.players[playerIndex];
		const rendered = displayPositions[playerIndex] ?? player.position;
		const [cx, cy] = tileCenter(rendered);
		const [dx, dy] = layout.slotByPlayer.get(player.id) ?? [0, 0];
		return [`${cx + dx}%`, `${cy + dy}%`];
	}

	// ── Effects ────────────────────────────────────────────────────────────────
	let grantFlash: { space: number; id: number } | null = $state(null);
	let warpPulses: Array<{ space: number; id: number }> = $state([]);
	/** Hyperspace streak across the board — rendered only in Enhanced Visuals. */
	let warpStreak: { id: number; fromSpace: number; toSpace: number } | null = $state(null);
	/** Fading ghost discs trailing the active ship (Enhanced Visuals only). */
	let trailGhosts: Array<{ id: number; left: string; top: string; size: string; color: string }> = $state([]);
	let fxCounter = 0;
	let ghostId = 0;
	let pendingTimeouts: ReturnType<typeof setTimeout>[] = [];
	let ghostTimers: ReturnType<typeof setTimeout>[] = [];

	function clearFxTimeouts() {
		for (const t of pendingTimeouts) clearTimeout(t);
		pendingTimeouts = [];
		for (const t of ghostTimers) clearTimeout(t);
		ghostTimers = [];
	}

	function clearTrailGhosts() {
		for (const t of ghostTimers) clearTimeout(t);
		ghostTimers = [];
		trailGhosts = [];
	}

	function clearFx() {
		clearFxTimeouts();
		clearTrailGhosts();
		grantFlash = null;
		warpPulses = [];
		warpStreak = null;
	}

	function showGrantFloat() {
		const id = ++fxCounter;
		grantFlash = { space: EARTH_INDEX, id };
		pendingTimeouts.push(
			setTimeout(() => {
				if (grantFlash?.id === id) grantFlash = null;
			}, 950)
		);
	}

	function showWarpPulses(sourceSpace: number, targetSpace: number, delayMs: number) {
		pendingTimeouts.push(
			setTimeout(() => {
				const id = ++fxCounter;
				warpPulses = [
					{ space: sourceSpace, id },
					{ space: targetSpace, id },
				];
				pendingTimeouts.push(
					setTimeout(() => {
						if (warpPulses.some((p) => p.id === id)) {
							warpPulses = warpPulses.filter((p) => p.id !== id);
						}
					}, 1000)
				);
			}, delayMs)
		);
	}

	/** Hyperspace streak across the board, rendered for one warp (Enhanced Visuals). */
	function showWarpStreak(sourceSpace: number, targetSpace: number) {
		clearTrailGhosts();
		const id = ++fxCounter;
		warpStreak = { id, fromSpace: sourceSpace, toSpace: targetSpace };
		pendingTimeouts.push(
			setTimeout(() => {
				if (warpStreak?.id === id) warpStreak = null;
			}, 780)
		);
	}

	/** A fading ghost disc left behind as the ship steps tile to tile. */
	function spawnGhost(left: string, top: string, size: string, color: string) {
		if (trailGhosts.length > 22) trailGhosts = trailGhosts.slice(-14);
		const id = ++ghostId;
		trailGhosts = [...trailGhosts, { id, left, top, size, color }];
		ghostTimers.push(
			setTimeout(() => {
				trailGhosts = trailGhosts.filter((g) => g.id !== id);
			}, 400)
		);
	}

	const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

	// ── Animation ──────────────────────────────────────────────────────────────
	function tokenElement(playerId: number): HTMLElement | null {
		if (!boardEl) return null;
		return boardEl.querySelector<HTMLElement>(`[data-testid="ship-token-${playerId}"]`);
	}

	async function animateToken(playerIndex: number, origin: number, path: number[], warpEvent: Extract<RollResult['events'][number], { type: 'warp' }> | undefined) {
		if (path.length === 0) return;
		const el = tokenElement(playerIndex);
		if (!el || reducedMotion.current) return;

		const steps: Array<[number, number]> = [tileCenter(origin), ...path.map((p) => tileCenter(p))];
		const totalMs = totalMsFor(path.length);
		const keyframes = steps.map(([x, y], i) => ({
			left: `${x}%`,
			top: `${y}%`,
			offset: i / (steps.length - 1),
		}));

		const animation = el.animate(keyframes, {
			duration: totalMs,
			easing: 'ease-in-out',
			fill: 'forwards',
		});

		// Scheduled effects (non-blocking).
		const grantIndex = path.indexOf(EARTH_INDEX);
		if (grantIndex >= 0) {
			const atMs = (totalMs * (grantIndex + 1)) / path.length;
			pendingTimeouts.push(setTimeout(showGrantFloat, atMs));
		}
		if (warpEvent) {
			const warpIndex = path.indexOf(warpEvent.via);
			if (warpIndex >= 0) {
				const targetSpace = path[path.length - 1];
				const atMs = (totalMs * (warpIndex + 1)) / path.length;
				showWarpPulses(warpEvent.via, targetSpace, atMs);
			}
		}

		try {
			await animation.finished;
		} catch {
			// Cancellation is fine during unmount.
		}
		animation.cancel();
	}

	// ── Enhanced animation (tile-by-tile stepping + ghost trail) ───────────────
	/**
	 * Enhanced stepping: the ship glides one tile at a time with a short
	 * per-step transition, leaving a fading trail of ghost discs behind it.
	 * Warp legs collapse into a single hyperspace flash + streak — crawling
	 * through 14 tile-hops through a wormhole would read as lag, not motion.
	 */
	async function animateTokenEnhanced(
		playerIndex: number,
		origin: number,
		path: number[],
		warpEvent: Extract<RollResult['events'][number], { type: 'warp' }> | undefined,
		earthGrant: boolean,
		animId: number,
	) {
		if (path.length === 0) return;
		const player = gameState?.players[playerIndex];
		if (!player) return;
		const size = layout.sizeByPlayer.get(player.id) ?? '4.6cqw';
		const color = playerColor(player.id, player.color);
		const warpIndex = warpEvent ? path.indexOf(warpEvent.via) : -1;
		let grantShown = false;

		clearTrailGhosts();

		for (let i = 0; i < path.length; i++) {
			if (animId !== animSeq) return; // superseded — the newer animation owns the frame

			// Warp leg → collapse the 14-space jump into a flash + streak.
			if (warpIndex >= 0 && i > warpIndex) {
				const final = path[path.length - 1];
				showWarpStreak(warpEvent!.via, final);
				showWarpPulses(warpEvent!.via, final, 0);
				// A warp can carry the ship past Earth (e.g. Beta → Alpha) —
				// grant the +200 float on the arrival moment, not the 14-tile hop.
				if (earthGrant && !grantShown) {
					grantShown = true;
					pendingTimeouts.push(setTimeout(showGrantFloat, 320));
				}
				displayPositions[playerIndex] = final;
				await sleep(230);
				displayPositions[playerIndex] = final;
				return;
			}

			const rendered = displayPositions[playerIndex] ?? origin;
			const [gx, gy] = tileCenter(rendered);
			spawnGhost(`${gx}%`, `${gy}%`, size, color);
			displayPositions[playerIndex] = path[i];
			await sleep(ENHANCED_STEP_MS);

			// Fire the grant float exactly when the ship lands on Earth.
			if (path[i] === EARTH_INDEX && earthGrant && !grantShown) {
				grantShown = true;
				showGrantFloat();
			}
		}
		displayPositions[playerIndex] = path[path.length - 1];
	}

	// ── Handlers ───────────────────────────────────────────────────────────────
	/**
	 * Shared movement pipeline for every move-capable action (roll, pay fuel,
	 * escape thrusters). The engine has already settled state by the time we
	 * get here; we animate the active ship toward it — Classic HUD glides on
	 * WAAPI, Enhanced Visuals steps tile-by-tile with a ghost trail.
	 */
	async function runMovement(result: RollResult | null, dice?: boolean) {
		if (!result) return;
		if (dice) diceRattle();

		const path = result.path;
		const current = game.state;
		if (!current) return;
		const active = current.currentPlayerIndex;
		const origin = current.players[active].position;

		const reduced = reducedMotion.current;
		const useEnhanced = enhanced && !reduced;
		const totalMs = useEnhanced ? path.length * ENHANCED_STEP_MS : totalMsFor(path.length);
		if (!reduced && path.length > 0) {
			movementSequence(path.length, {
				totalMs,
				warpAt: warpIndexOf(result),
				grantAt: grantIndexOf(result),
			});
		}

		if (reduced || path.length === 0) {
			playRollEvents(result.events);
			if (game.state) displayPositions = game.state.players.map((p) => p.position);
			return;
		}

		// Set the token's base position to the origin before animating.
		const useSuppress = useEnhanced;
		if (useSuppress) suppressTransition = true;
		displayPositions = current.players.map((p) => p.position);
		displayPositions[active] = origin;
		game.animating = true;

		const animId = ++animSeq;
		const warp = result.events.find((e) => e.type === 'warp');
		await tick();
		if (useSuppress) suppressTransition = false;
		if (animId === animSeq) {
			if (useEnhanced) {
				await animateTokenEnhanced(active, origin, path, warp, result.events.some((e) => e.type === 'earth-grant'), animId);
			} else {
				await animateToken(active, origin, path, warp);
			}
		}

		if (animId !== animSeq) return; // superseded — a newer animation owns the frame
		if (!game.state) {
			clearTrailGhosts();
			return;
		}
		displayPositions = game.state.players.map((p) => p.position);
		game.animating = false;
		playRollEvents(result.events);
	}

	async function handleRoll() {
		if (!game.state || game.animating) return;
		const result = game.roll();
		await runMovement(result, true);
	}

	async function handlePayFuel() {
		if (!game.state || game.animating) return;
		const result = game.payFuel();
		await runMovement(result);
	}

	async function handlePlayThrusters() {
		if (!game.state || game.animating) return;
		const result = game.playThrusters();
		await runMovement(result);
	}

	function handleEndTurn() {
		if (game.animating) return;
		clearFx();
		game.endTurn();
		displayPositions = game.state?.players.map((p) => p.position) ?? [];
	}

	// ── Test seam (?test=1) ────────────────────────────────────────────────────
	$effect(() => {
		if (!isTestMode() || !game.state) return;
		const seam: SpaceMonopolyTestSeam = {
			getState: () => game.snapshot(),
			isAnimating: () => game.animating,
			setDice: (d1: number, d2: number) => game.setDiceForTest(d1, d2),
			setPosition: (playerIndex: number, position: number) => game.setPositionForTest(playerIndex, position),
			setOwnership: (spaceId: number, ownerId: number | null) => game.setOwnershipForTest(spaceId, ownerId),
			setCredits: (playerIndex: number, credits: number) => game.setCreditsForTest(playerIndex, credits),
			roll: () => handleRoll(),
			endTurn: () => handleEndTurn(),
			buy: () => { game.buySpace(); },
			pass: () => { game.passSpace(); },
			build: (kind) => { game.buildUpgrade(kind); },
			continueUpgrade: () => { game.dismissUpgrade(); },
			sellUpgrade: (spaceId, kind) => { game.sellUpgrade(spaceId, kind); },
			mortgage: (spaceId) => { game.mortgageSpace(spaceId); },
			declareBankruptcy: () => { game.declareBankruptcy(); },
			dismissCard: () => { game.dismissCard(); },
			buyTakeover: () => { game.buyTakeover(); },
			passTakeover: () => { game.passTakeover(); },
			playThrusters: () => handlePlayThrusters(),
			setKeepCards: (playerIndex: number, cardIds: string[]) => game.setKeepCardsForTest(playerIndex, cardIds),
			setCard: (cardId: string) => game.setCardForNextDraw(cardId),
		};
		window.__SPACE_MONOPOLY__ = seam;
		return () => {
			if (window.__SPACE_MONOPOLY__ === seam) delete window.__SPACE_MONOPOLY__;
		};
	});

	// ── Turn handoff banner ──────────────────────────────────────────────────
	let handoff = $state({ key: 0, playerId: -1, name: '', color: '#38bdf8' });
	let lastActiveId: number | null = null;
	let handoffTimer: ReturnType<typeof setTimeout> | null = null;
	const handoffVisible = $derived(handoff.playerId >= 0);

	$effect(() => {
		const playerId = gameState?.currentPlayerIndex ?? null;
		if (playerId === null || !gameState) return;
		if (lastActiveId === null) {
			// First render: sync without showing a banner (game start is not a handoff).
			lastActiveId = playerId;
			return;
		}
		if (lastActiveId === playerId) return;
		lastActiveId = playerId;
		const p = gameState.players[playerId];
		if (!p) return;
		const color = playerColor(p.id, p.color);
		handoff = { key: Date.now(), playerId: p.id, name: p.name, color };
		if (handoffTimer) clearTimeout(handoffTimer);
		handoffTimer = setTimeout(() => {
			handoff = { key: 0, playerId: -1, name: '', color: '#38bdf8' };
		}, 3400);
	});

	const handoffIcon = $derived(
		handoffVisible ? shipIcon(gameState?.players[handoff.playerId]?.icon) : null,
	);

	// Reset when the game goes away (New Match / Setup).
	$effect(() => {
		const s = game.state;
		if (!s) {
			inspectorSpaceId = null;
			clearFx();
			displayPositions = [];
			if (handoffTimer) clearTimeout(handoffTimer);
			handoff = { key: 0, playerId: -1, name: '', color: '#38bdf8' };
			lastActiveId = null;
			animSeq++; // in-flight movement bails out
		}
	});

	// Hard teardown on unmount — nothing fires behind the scenes.
	onDestroy(() => {
		animSeq++;
		clearFx();
		if (handoffTimer) clearTimeout(handoffTimer);
	});
</script>

<div class="board-shell">
	<header class="board-header">
		<div class="brand">
			<span class="brand-mark" aria-hidden="true">
				<span class="brand-dot"></span>
			</span>
			<div class="brand-text">
				<span class="brand-title">Space Monopoly</span>
				<span class="brand-sub">Command Deck</span>
			</div>
		</div>
		<div class="header-actions">
			<GraphicsToggle />
			<MuteToggle />
			<button type="button" class="new-match" onclick={onNewMatch} aria-label="Start a new match">
				<RefreshCw class="size-4" aria-hidden="true" />
				<span>New Match</span>
			</button>
		</div>
	</header>

	{#if handoffVisible && handoffIcon}
		{#key handoff.key}
			{@const HandoffIcon = handoffIcon}
			<div class="handoff-banner" role="status" aria-live="polite" style="--handoff-color: {handoff.color};">
				<HandoffIcon class="handoff-icon" aria-hidden="true" />
				<span class="handoff-kicker">Your turn</span>
				<span class="handoff-name">{handoff.name}</span>
			</div>
		{/key}
	{/if}

	{#if gameState}
		<div class="board-wrap">
			<div
				class="board"
				bind:this={boardEl}
				data-animating={game.animating ? 'true' : 'false'}
				data-testid="board"
			>
				{#each SPACES as space (space.id)}
					<Tile
						{space}
						inspectorOpen={inspectorSpaceId === space.id}
						onInspectorOpenChange={(open) => { inspectorSpaceId = open ? space.id : null; }}
					/>
				{/each}

				<div class="hud-void" data-testid="center-hud">
					<Hud
					disabled={game.animating}
					onRoll={handleRoll}
					onEndTurn={handleEndTurn}
					onPayFuel={handlePayFuel}
					onPlayThrusters={handlePlayThrusters}
					onHelp={onHelp}
				/>
				</div>

				{#each gameState.players as player, i (player.id)}
					{@const [left, top] = tokenLeftTop(i)}
					<ShipToken
						player={player}
						color={playerColor(player.id, player.color)}
						left={left}
						top={top}
						size={layout.sizeByPlayer.get(player.id) ?? '4.6cqw'}
						trapped={player.inBlackHole}
						active={i === activeIndex}
						enhanced={enhanced}
						noTransition={suppressTransition && i === activeIndex}
					/>
				{/each}

				{#if grantFlash}
					<div class="grant-float" class:grant-float-enhanced={enhanced} data-testid="earth-grant-float" style="left: 93.75%; top: 88%">
						{#if enhanced}
							<span class="grant-sparks" aria-hidden="true">
								<span class="grant-spark grant-spark-1"></span>
								<span class="grant-spark grant-spark-2"></span>
								<span class="grant-spark grant-spark-3"></span>
								<span class="grant-spark grant-spark-4"></span>
								<span class="grant-spark grant-spark-5"></span>
							</span>
						{/if}
						<span class="grant-amount">{enhanced ? '+200 CR' : '+200'}</span>
						<span class="grant-label">Mission Grant</span>
					</div>
				{/if}

				{#each warpPulses as pulse (pulse.space)}
					{@const [cx, cy] = tileCenter(pulse.space)}
					<span class="warp-pulse" data-testid="warp-pulse" style="left: {cx}%; top: {cy}%;"></span>
				{/each}

				{#if enhanced && warpStreak}
					{@const [streakFromX, streakFromY] = tileCenter(warpStreak.fromSpace)}
					{@const [streakToX, streakToY] = tileCenter(warpStreak.toSpace)}
					{@const streakDx = streakToX - streakFromX}
					{@const streakDy = streakToY - streakFromY}
					{@const streakLen = Math.hypot(streakDx, streakDy)}
					{@const streakAngle = (Math.atan2(streakDy, streakDx) * 180) / Math.PI}
					<div class="warp-flash" data-testid="warp-flash" aria-hidden="true"></div>
					<div
						class="warp-streak"
						data-testid="warp-streak"
						aria-hidden="true"
						style="left: {streakFromX}%; top: {streakFromY}%; width: {streakLen}%; --streak-angle: {streakAngle}deg"
					></div>
				{/if}

				{#each trailGhosts as ghost (ghost.id)}
					<span
						class="trail-ghost"
						aria-hidden="true"
						style="left: {ghost.left}; top: {ghost.top}; width: {ghost.size}; --ghost-color: {ghost.color}"
					></span>
				{/each}

				{#if blackHoleOccupied && enhanced}
					{@const [bhX, bhY] = tileCenter(BLACK_HOLE_INDEX)}
					<div class="blackhole-vortex" style="left: {bhX}%; top: {bhY}%;" data-testid="blackhole-vortex" aria-hidden="true">
						<span class="bh-ring"></span>
						<span class="bh-core"></span>
					</div>
				{/if}

				<div class="scanline" aria-hidden="true"></div>
			</div>
		</div>
	{/if}

	<ActionDialogs onNewMatch={onNewMatch} />
</div>

<style>
	.board-shell {
		position: relative;
		z-index: 1;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: clamp(8px, 1.6vh, 18px) clamp(10px, 2.4vw, 28px);
		gap: clamp(8px, 1.6vh, 16px);
	}
	.board-header {
		width: 100%;
		max-width: min(100%, calc(100dvh - 120px), 940px);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.brand-mark {
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background: #0b1220;
		border: 1px solid rgba(125, 211, 252, 0.35);
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}
	.brand-dot {
		width: 12px;
		height: 12px;
		border-radius: 999px;
		background: radial-gradient(circle at 35% 30%, #a5f3fc, #0ea5b7 70%);
		box-shadow: 0 0 12px rgba(34, 211, 238, 0.8);
	}
	.brand-text { display: flex; flex-direction: column; line-height: 1.15; }
	.brand-title {
		font-weight: 800;
		font-size: 15px;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: #eaf2ff;
	}
	.brand-sub {
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: #6f7c96;
	}
	.header-actions {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		flex-shrink: 0;
	}
	.new-match {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-height: 38px;
		padding: 0 14px;
		border-radius: 10px;
		border: 1px solid rgba(125, 211, 252, 0.28);
		background: rgba(13, 20, 36, 0.6);
		color: #c9d7ec;
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		cursor: pointer;
		transition: background 180ms ease, border-color 180ms ease, transform 180ms ease;
	}
	.new-match:hover {
		background: rgba(34, 211, 238, 0.12);
		border-color: rgba(125, 211, 252, 0.55);
		transform: translateY(-1px);
	}

	.board-wrap {
		width: min(100%, calc(100dvh - 118px), 940px);
		max-width: 100%;
	}
	.board {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: 2px;
		aspect-ratio: 1 / 1;
		width: 100%;
		padding: 6px;
		border-radius: 18px;
		background:
			linear-gradient(150deg, #101728 0%, #070b16 55%, #0b1020 100%);
		border: 1px solid oklch(0.3 0.05 255);
		box-shadow:
			0 26px 70px -24px rgba(0, 0, 0, 0.85),
			0 0 0 1px rgba(125, 211, 252, 0.06),
			inset 0 1px 0 rgba(190, 214, 245, 0.07);
		container-type: inline-size;
		container-name: board;
	}
	.hud-void {
		position: absolute;
		inset: 13.2cqw;
		z-index: 30;
		border-radius: 14px;
		background:
			radial-gradient(ellipse 70% 60% at 50% 44%, rgba(34, 211, 238, 0.22), rgba(6, 10, 22, 0.66) 66%, rgba(5, 7, 15, 0.92) 100%);
		box-shadow:
			0 0 0 1px rgba(125, 211, 252, 0.30),
			0 18px 44px -18px rgba(0, 0, 0, 0.85),
			inset 0 0 60px rgba(34, 211, 238, 0.16);
		overflow: hidden;
	}
	.hud-void::before {
		content: "";
		position: absolute;
		inset: 8%;
		border-radius: 999px;
		background: repeating-radial-gradient(
			circle at 50% 46%,
			rgba(125, 211, 252, 0.16) 0 1px,
			transparent 1px 24px
		);
		animation: vortex-breathe 7s ease-in-out infinite;
		pointer-events: none;
	}
	.hud-void::after {
		content: "";
		position: absolute;
		inset: -58%;
		border-radius: 999px;
		background: conic-gradient(
			from 0deg,
			rgba(125, 211, 252, 0) 0deg,
			rgba(125, 211, 252, 0.16) 48deg,
			rgba(125, 211, 252, 0) 96deg
		);
		animation: radar-sweep 16s linear infinite;
		pointer-events: none;
	}
	.grant-float {
		position: absolute;
		z-index: 60;
		transform: translate(-50%, -100%);
		display: flex;
		flex-direction: column;
		align-items: center;
		pointer-events: none;
		animation: float-grant 900ms ease-out forwards;
		filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.6));
	}
	.grant-amount {
		font-size: 22px;
		font-weight: 900;
		color: #6ef3a8;
		letter-spacing: -0.02em;
		line-height: 1;
		text-shadow: 0 0 16px rgba(110, 243, 168, 0.55);
	}
	.grant-label {
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: #a7ecc6;
		margin-top: 3px;
	}
	.warp-pulse {
		position: absolute;
		width: 9cqw;
		height: 9cqw;
		border-radius: 999px;
		border: 3px solid #a78bfa;
		box-shadow: 0 0 22px rgba(167, 139, 250, 0.8), inset 0 0 14px rgba(167, 139, 250, 0.5);
		transform: translate(-50%, -50%);
		z-index: 55;
		pointer-events: none;
		animation: warp-pulse 850ms ease-out forwards;
	}
	.handoff-banner {
		position: absolute;
		top: 12px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 70;
		display: inline-flex;
		align-items: center;
		gap: 10px;
		padding: 7px 16px 7px 9px;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--handoff-color) 55%, transparent);
		background:
			linear-gradient(120deg, color-mix(in srgb, var(--handoff-color) 22%, #060a18) 0%, #070b16 55%, #060a18 100%);
		box-shadow:
			0 0 0 1px color-mix(in srgb, var(--handoff-color) 20%, transparent),
			0 10px 30px -10px color-mix(in srgb, var(--handoff-color) 55%, transparent);
		animation: handoff-in 420ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
		pointer-events: none;
		max-width: min(92vw, 560px);
	}
	:global(.handoff-icon) {
		width: 18px;
		height: 18px;
		color: var(--handoff-color);
		filter: drop-shadow(0 0 5px color-mix(in srgb, var(--handoff-color) 80%, transparent));
		transform: rotate(38deg);
		flex-shrink: 0;
	}
	.handoff-kicker {
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.26em;
		text-transform: uppercase;
		color: #8ea2c2;
		white-space: nowrap;
	}
	.handoff-name {
		font-size: 14px;
		font-weight: 800;
		letter-spacing: 0.03em;
		color: #f2f7ff;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	@keyframes handoff-in {
		from { opacity: 0; transform: translateX(-50%) translateY(-16px) scale(0.92); }
		to { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
	}
	.scanline {
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		height: 14%;
		z-index: 45;
		pointer-events: none;
		background: linear-gradient(180deg, transparent, rgba(125, 211, 252, 0.05) 70%, transparent);
		animation: scanline-drift 11s linear infinite;
	}

	/* ── Enhanced Visuals ─────────────────────────────────────────────────── */
	.trail-ghost {
		position: absolute;
		z-index: 19;
		aspect-ratio: 1;
		border-radius: 999px;
		background: radial-gradient(circle, color-mix(in srgb, var(--ghost-color) 65%, transparent) 0%, color-mix(in srgb, var(--ghost-color) 18%, transparent) 55%, transparent 75%);
		filter: blur(1.5px);
		transform: translate(-50%, -50%) scale(1);
		pointer-events: none;
		animation: trail-ghost 400ms ease-out forwards;
	}

	.warp-streak {
		position: absolute;
		z-index: 54;
		height: 4px;
		border-radius: 999px;
		transform-origin: 0 50%;
		transform: rotate(var(--streak-angle, 0deg));
		background: linear-gradient(90deg, transparent 0%, rgba(196, 181, 253, 0.92) 16%, #ffffff 50%, rgba(139, 92, 246, 0.9) 84%, transparent 100%);
		box-shadow: 0 0 16px rgba(167, 139, 250, 0.85), 0 0 44px rgba(124, 58, 237, 0.5);
		pointer-events: none;
		animation: warp-streak 720ms cubic-bezier(0.3, 0.7, 0.3, 1) forwards;
	}

	.warp-flash {
		position: absolute;
		inset: 0;
		z-index: 53;
		pointer-events: none;
		background: radial-gradient(ellipse at center, rgba(167, 139, 250, 0.42) 0%, rgba(124, 58, 237, 0.18) 45%, transparent 72%);
		animation: warp-flash 620ms ease-out forwards;
	}

	.blackhole-vortex {
		position: absolute;
		z-index: 15;
		width: 12.5cqw;
		height: 12.5cqw;
		transform: translate(-50%, -50%);
		pointer-events: none;
	}
	.bh-ring {
		position: absolute;
		inset: 0;
		border-radius: 999px;
		background: conic-gradient(
			from 0deg,
			transparent 0deg,
			rgba(251, 113, 133, 0.85) 55deg,
			transparent 125deg,
			transparent 195deg,
			rgba(244, 63, 94, 0.7) 262deg,
			transparent 335deg
		);
		filter: blur(1.6px);
		animation: vortex-spin 1.5s linear infinite;
	}
	.bh-core {
		position: absolute;
		inset: 24%;
		border-radius: 999px;
		background: radial-gradient(circle, rgba(251, 113, 133, 0.6) 0%, rgba(127, 29, 29, 0.4) 48%, transparent 74%);
		box-shadow: 0 0 26px rgba(251, 113, 133, 0.55), inset 0 0 18px rgba(255, 209, 220, 0.35);
		animation: vortex-breathe 1.5s ease-in-out infinite;
	}

	.grant-float-enhanced {
		filter: drop-shadow(0 0 14px rgba(110, 243, 168, 0.4));
	}
	.grant-float-enhanced .grant-amount {
		color: #8cf5ba;
		text-shadow: 0 0 22px rgba(110, 243, 168, 0.75);
		font-size: 24px;
	}
	.grant-sparks {
		position: absolute;
		inset: -10px;
		pointer-events: none;
	}
	.grant-spark {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 6px;
		height: 6px;
		border-radius: 999px;
		background: #b7f7cd;
		box-shadow: 0 0 8px rgba(167, 255, 187, 0.9);
		animation: grant-spark 720ms ease-out forwards;
	}
	.grant-spark-1 { --dx: -26px; --dy: -18px; }
	.grant-spark-2 { --dx: 22px; --dy: -24px; }
	.grant-spark-3 { --dx: -32px; --dy: 8px; }
	.grant-spark-4 { --dx: 30px; --dy: 10px; }
	.grant-spark-5 { --dx: 4px; --dy: -30px; }
</style>
