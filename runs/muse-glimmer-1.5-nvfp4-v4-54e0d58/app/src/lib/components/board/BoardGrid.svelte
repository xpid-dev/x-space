<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Building2, Compass, Orbit, Radar, Rocket, Satellite, Sparkles, Star, Worm } from '@lucide/svelte';
	import { BOARD } from '$lib/engine/board';
	import type { GameState, Space } from '$lib/engine/types';
	import { analyzeRoll, effectDurationMs, planMovement, trappedPlayerIds, type WarpJump } from '$lib/graphics/effects';
	import { graphics } from '$lib/stores/graphics';
	import type { PlayerId } from '$lib/engine/types';
	import CenterHud from '$lib/components/hud/CenterHud.svelte';
	import SpaceBackdrop from '$lib/components/graphics/SpaceBackdrop.svelte';
	import PropertyInspector from './PropertyInspector.svelte';
	import { Content as PopoverContent, Root as PopoverRoot, Trigger as PopoverTrigger } from '$lib/components/ui/popover';
	import {
		cellForIndex,
		GROUP_COLORS,
		NARROW_LONG_NAMES,
		SHORT_NAMES,
		tokenPercent,
		type OverlaySize,
	} from './ring';

	interface Props {
		game: GameState;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onUseThrusters: () => void;
		onHelp: () => void;
		onOpenTrade?: () => void;
		isAiTurn?: boolean;
	}

	let { game, onRoll, onEndTurn, onPayEscape, onUseThrusters, onHelp, onOpenTrade, isAiTurn = false }: Props = $props();
	// Tokens glide only after first paint, so initial placement does not animate.
	let animated = $state(false);
	onMount(() => {
		animated = true;
	});
	// Real overlay geometry for gap-aware token placement (falls back to a
	// gapless model until first measurement; placement is unanimated then).
	let overlayEl: HTMLDivElement | undefined = $state();
	let overlaySize: OverlaySize | null = $state(null);
	$effect(() => {
		if (!overlayEl) return;
		const el = overlayEl;
		const measure = () => {
			const cs = getComputedStyle(el);
			overlaySize = {
				width: el.clientWidth,
				height: el.clientHeight,
				gapX: Number.parseFloat(cs.columnGap) || 0,
				gapY: Number.parseFloat(cs.rowGap) || 0,
			};
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(overlayEl);
		return () => ro.disconnect();
	});

	// Enhanced Visuals: JS-stepped display positions (data-position always
	// shows the settled engine position; only left/top animate).
	// Plain (non-reactive) tracker: the effect below reads it, so making
	// it $state would re-trigger the effect on its own write and clear
	// the very effects/timers it just set up.
	let prevGame: GameState | null = null;
	let displayPositions: Partial<Record<PlayerId, number>> = $state({});
	let trailPositions: { playerId: PlayerId; position: number }[] = $state([]);
	type RollEffects = { warp?: WarpJump; earth: boolean };
	let activeEffects: RollEffects | null = $state(null);
	// Expiry timer for one-shot roll effects. Kept outside the $effect
	// below so dialog-resolution commits (which re-run that effect) do
	// not cancel it — only a new roll replaces it, and unmount clears it.
	let effectsTimer: ReturnType<typeof setTimeout> | undefined;
	const STEP_MS = 110;

	function showEffects(effects: RollEffects | null) {
		clearTimeout(effectsTimer);
		effectsTimer = undefined;
		activeEffects = effects;
		const duration = effectDurationMs(effects?.warp !== undefined, effects?.earth ?? false);
		if (duration > 0) {
			effectsTimer = setTimeout(() => {
				effectsTimer = undefined;
				activeEffects = null;
			}, duration);
		}
	}
	// No reactive reads: runs once on mount, cleanup only on unmount.
	$effect(() => {
		return () => clearTimeout(effectsTimer);
	});

	function snapDisplay(next: GameState) {
		displayPositions = Object.fromEntries(next.players.map((p) => [p.id, p.position]));
		trailPositions = [];
	}

	$effect(() => {
		const next = game;
		const enhanced = $graphics.effectiveMode === 'enhanced';
		// Everything below works on display state this effect itself
		// writes (displayPositions via the stepping timer). Reading those
		// inside the effect would make its own writes re-trigger it and
		// cancel the timer — so run the body untracked, depending only
		// on `game` and the effective graphics mode.
		return untrack(() => {
		const previous = prevGame;
		if (previous === next) return;
		prevGame = next;
		if (!previous) {
			snapDisplay(next);
			return;
		}
		const analysis = analyzeRoll(previous, next);
		// Effects belong to the roll; dialog-resolution commits (buy/pass,
		// card dismiss) follow in the same turn and must not clear them.
		// `undefined` means "not a roll: leave any live effect alone".
		const pendingEffects: RollEffects | null | undefined = analysis.isRoll
			? analysis.warped && analysis.warp
				? { warp: analysis.warp, earth: analysis.earthPayout }
				: analysis.earthPayout
					? { earth: true }
					: null
				: undefined;
		const plan = planMovement(previous, next);
		if (!enhanced || plan.kind === 'direct' || analysis.playerId === null) {
			snapDisplay(next);
			if (pendingEffects !== undefined) showEffects(pendingEffects);
			return;
		}
		const playerId = analysis.playerId;
		const startPosition = previous.players.find((p) => p.id === playerId)?.position ?? plan.to;
		displayPositions = { ...displayPositions, [playerId]: startPosition };
		trailPositions = [];
		// Show the effect once the token arrives (or if stepping is
		// cancelled by a newer commit), then let showEffects expire it.
		let shown = false;
		const flushEffects = () => {
			if (!shown && pendingEffects !== undefined) {
				shown = true;
				showEffects(pendingEffects);
			}
		};
		let visitIndex = 0;
		const timer = setInterval(() => {
			const visit = plan.visits[visitIndex];
			if (!visit) {
				clearInterval(timer);
				snapDisplay(next);
				return;
			}
			const current = displayPositions[playerId];
			if (current !== undefined && current !== visit.position) {
				trailPositions = [...trailPositions.slice(-2), { playerId, position: current }];
			}
			displayPositions = { ...displayPositions, [playerId]: visit.position };
			visitIndex += 1;
			if (visitIndex >= plan.visits.length) {
				clearInterval(timer);
				snapDisplay(next);
				flushEffects();
			}
		}, STEP_MS);
		return () => {
			clearInterval(timer);
			// Cancelled by a newer commit, a mode toggle, or unmount:
			// snap to the latest settled state rather than a stale path.
			// flushEffects keeps a roll's effect from being lost when a
			// dialog commit cancels stepping mid-path.
			flushEffects();
			snapDisplay(next);
		};
		});
	});

	function cornerIcon(space: Space) {
		if (space.kind !== 'corner') return null;
		return space.cornerKind === 'earth' ? Sparkles : space.cornerKind === 'black-hole' ? Worm : Rocket;
	}
</script>

<div
	class="relative grid min-h-0 w-full flex-1 grid-cols-8 grid-rows-8 gap-1 overflow-x-clip bg-slate-950 p-1 sm:gap-1.5 sm:p-2"
	data-testid="board"
>
	{#if $graphics.effectiveMode === 'enhanced'}
		<SpaceBackdrop hardwareConcurrency={typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency ?? 4) : 4} />
	{/if}
	{#each BOARD as space (space.index)}
		{@const cell = cellForIndex(space.index)}
		{@const Icon = cornerIcon(space)}
		{@const ownership = game.ownership[space.index]}
		{@const owner = ownership ? game.players.find((p) => p.id === ownership.ownerId) : undefined}
		{@const tier = ownership?.starbase ? 4 : ownership?.outposts ?? 0}
		<PopoverRoot>
		<PopoverTrigger
			type="button"
			aria-label="Inspect {space.name}"
			class="relative flex min-w-0 cursor-pointer flex-col items-center justify-start overflow-hidden rounded-md border bg-slate-900/90 px-0 pt-1 pb-0.5 text-center shadow-inner focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:outline-none {space.kind === 'corner' ? 'border-cyan-300/50 bg-slate-800/90' : ''} {ownership?.mortgaged ? 'opacity-55' : ''}"
			style="grid-column: {cell.col}; grid-row: {cell.row}; {owner ? `border-color: ${owner.color}; border-width: 3px; box-shadow: inset 0 0 0 1px ${owner.color}66, 0 0 12px ${owner.color}33;` : space.kind === 'corner' ? '' : 'border-color: rgb(51 65 85 / 0.8);'}"
			title={space.name}
			data-testid="tile-{space.index}"
			data-owner={owner?.id}
			data-tier={tier}
			data-mortgaged={ownership?.mortgaged ? 'true' : undefined}
		>
			{#if space.kind === 'property'}
				<span class="absolute inset-x-0 top-0 h-1.5 sm:h-2" style="background-color: {GROUP_COLORS[space.colorGroup]}"></span>
			{:else if space.kind === 'galaxy'}
				<span class="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-violet-500 via-cyan-400 to-fuchsia-500 sm:h-2"></span>
			{:else if space.kind === 'card'}
				<span class="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-amber-400 to-orange-500 sm:h-2"></span>
			{/if}
			{#if Icon}
				<Icon class="mt-1 h-4 w-4 shrink-0 text-cyan-300 sm:h-5 sm:w-5" />
			{/if}
			<!-- break-normal: wrap only at word boundaries, never mid-word.
				 Narrow tiles use the concise label; full name shows at sm+. -->
			<div class="mt-1 w-full min-w-0 text-center leading-tight font-bold text-slate-100" data-testid="space-name-{space.index}">
				<span class="block break-normal sm:hidden {NARROW_LONG_NAMES.has(space.name) ? 'text-[7.5px]' : 'text-[8px]'}">{SHORT_NAMES[space.name] ?? space.name}</span>
				<span class="hidden break-normal text-[11px] sm:block lg:text-xs">{space.name}</span>
			</div>
			{#if space.kind === 'property' || space.kind === 'galaxy'}
				<span class="mt-auto hidden text-[9px] font-semibold text-cyan-200/80 min-[420px]:block sm:text-[10px]">
					{space.price} cr
				</span>
			{/if}
			{#if ownership}
				<span class="flex min-h-3 items-center justify-center gap-0.5 text-[8px] font-black sm:text-[9px]" aria-label="Owned by {owner?.name}">
					{#if ownership.mortgaged}
						<span class="rounded bg-slate-700 px-1 text-white line-through">MORTGAGED</span>
					{:else}
						<span class="flex h-3 w-3 items-center justify-center rounded-full text-[8px] text-slate-950 sm:h-3.5 sm:w-3.5" style="background-color: {owner?.color}">{owner ? owner.id + 1 : ''}</span>
						{#if ownership.starbase}
							<Star class="h-3 w-3 fill-amber-300 text-amber-300 sm:h-3.5 sm:w-3.5" />
						{:else if ownership.outposts > 0}
							<span class="flex items-center gap-0.5 text-cyan-200">
								<Building2 class="h-3 w-3 sm:h-3.5 sm:w-3.5" /> ×{ownership.outposts}
							</span>
						{/if}
						{/if}
				</span>
			{/if}
		</PopoverTrigger>
		<PopoverContent side="bottom" collisionPadding={8} class="inspector-popover max-h-[80dvh] overflow-y-auto p-3">
			<PropertyInspector {game} {space} />
		</PopoverContent>
		</PopoverRoot>
	{/each}

	<div class="relative z-10 min-h-0 min-w-0" style="grid-column: 2 / 8; grid-row: 2 / 8">
		<CenterHud {game} {onRoll} {onEndTurn} {onPayEscape} {onUseThrusters} {onHelp} {onOpenTrade} {isAiTurn} />
	</div>

	<!-- Token overlay: inset matches board padding so % maps to the grid. -->
	<div bind:this={overlayEl} class="pointer-events-none absolute z-10 inset-1 sm:inset-2" aria-hidden="true">
		{#if $graphics.effectiveMode === 'enhanced' && activeEffects?.warp}
			{@const warpPos = tokenPercent(activeEffects.warp.to, 0, overlaySize ?? { width: 800, height: 800, gapX: 0, gapY: 0 })}
			<div
				class="warp-streak pointer-events-none absolute z-20 flex items-center justify-center rounded-full border-2 border-fuchsia-300/80 bg-fuchsia-400/30"
				style="left: {warpPos.left}%; top: {warpPos.top}%; transform: translate(-50%, -50%); width: clamp(28px, 6vmin, 48px); height: clamp(28px, 6vmin, 48px);"
				data-testid="warp-effect"
				data-from={activeEffects.warp.from}
				data-to={activeEffects.warp.to}
			></div>
		{/if}
		{#if $graphics.effectiveMode === 'enhanced' && activeEffects?.earth}
			{@const earthPos = tokenPercent(0, 1, overlaySize ?? { width: 800, height: 800, gapX: 0, gapY: 0 })}
			<div
				class="earth-flyby pointer-events-none absolute z-20 rounded-full border border-amber-300/80 bg-amber-400/90 px-2 py-0.5 text-[10px] font-black whitespace-nowrap text-slate-950 shadow-lg"
				style="left: {earthPos.left}%; top: {earthPos.top}%; transform: translate(-50%, -50%);"
				data-testid="earth-flyby"
				>+200 CR</div
			>
		{/if}
		{#if $graphics.effectiveMode === 'enhanced' && trappedPlayerIds(game).length > 0}
			{@const vortexPos = tokenPercent(14, 0, overlaySize ?? { width: 800, height: 800, gapX: 0, gapY: 0 })}
			<div
				class="black-hole-vortex pointer-events-none absolute z-20 flex items-center justify-center rounded-full border-2 border-violet-300/70"
				style="left: {vortexPos.left}%; top: {vortexPos.top}%; transform: translate(-50%, -50%); width: clamp(30px, 6.5vmin, 52px); height: clamp(30px, 6.5vmin, 52px); background: radial-gradient(circle, #020617 30%, rgba(139,92,246,0.45) 65%, rgba(34,211,238,0.25) 100%);"
				data-testid="black-hole-vortex"
				aria-label="Black Hole vortex"
			></div>
		{/if}
		{#each trailPositions as trail, i (i)}
			{@const trailPos = tokenPercent(trail.position, trail.playerId, overlaySize ?? { width: 800, height: 800, gapX: 0, gapY: 0 })}
			{@const trailPlayer = game.players.find((p) => p.id === trail.playerId)}
			{#if trailPlayer}
				<div
					class="ship-trail pointer-events-none absolute rounded-full border"
					style="left: {trailPos.left}%; top: {trailPos.top}%; transform: translate(-50%, -50%); width: clamp(12px, 2.6vmin, 22px); height: clamp(12px, 2.6vmin, 22px); background-color: {trailPlayer.color}55; border-color: {trailPlayer.color}88;"
					data-testid="ship-trail"
				></div>
			{/if}
		{/each}
		{#each game.players.filter((p) => !p.bankrupt) as player (player.id)}
			{@const shownPosition = $graphics.effectiveMode === 'enhanced' ? (displayPositions[player.id] ?? player.position) : player.position}
			{@const pos = tokenPercent(shownPosition, player.id, overlaySize ?? { width: 800, height: 800, gapX: 0, gapY: 0 })}
			<div
				class="ship-token pointer-events-none absolute flex items-center justify-center rounded-full border-2 border-white/70 shadow-lg {$graphics.effectiveMode === 'enhanced' ? 'ship-token-enhanced' : ''}"
				style="left: {pos.left}%; top: {pos.top}%; transform: translate(-50%, -50%); width: clamp(16px, 3.2vmin, 28px); height: clamp(16px, 3.2vmin, 28px); background-color: {player.color}; {animated && $graphics.effectiveMode !== 'enhanced' ? 'transition: left 450ms ease, top 450ms ease;' : ''}"
				data-testid="token-{player.id}"
				data-position={player.position}
				data-trapped={player.inBlackHole}
			>
				<span class="flex h-full w-full items-center justify-center text-slate-950" title="{player.name} — {player.icon}">
					{#if player.icon === 'rocket'}<Rocket class="h-3 w-3 sm:h-4 sm:w-4" />
					{:else if player.icon === 'satellite'}<Satellite class="h-3 w-3 sm:h-4 sm:w-4" />
					{:else if player.icon === 'orbit'}<Orbit class="h-3 w-3 sm:h-4 sm:w-4" />
					{:else if player.icon === 'star'}<Star class="h-3 w-3 sm:h-4 sm:w-4" />
					{:else if player.icon === 'radar'}<Radar class="h-3 w-3 sm:h-4 sm:w-4" />
					{:else}<Compass class="h-3 w-3 sm:h-4 sm:w-4" />{/if}
				</span>
			</div>
		{/each}
	</div>
</div>

<style>
	.ship-token {
		will-change: left, top;
	}
	.ship-token-enhanced {
		box-shadow:
			0 0 14px 3px color-mix(in srgb, currentColor 45%, transparent),
			0 0 28px 8px rgba(34, 211, 238, 0.35),
			0 4px 12px rgba(0, 0, 0, 0.5);
	}
	.warp-streak {
		animation: warp-streak 900ms ease-out forwards;
	}
	.earth-flyby {
		animation: earth-flyby 1.6s ease-out forwards;
	}
	.black-hole-vortex {
		animation: vortex-spin 2.4s linear infinite;
	}
	@keyframes warp-streak {
		0% {
			opacity: 0.2;
			transform: translate(-50%, -50%) scale(0.6) rotate(0deg);
		}
		50% {
			opacity: 1;
			transform: translate(-50%, -50%) scale(1.25) rotate(180deg);
		}
		100% {
			opacity: 0.2;
			transform: translate(-50%, -50%) scale(0.6) rotate(360deg);
		}
	}
	@keyframes earth-flyby {
		0% {
			opacity: 0;
			transform: translate(-50%, -30%);
		}
		25% {
			opacity: 1;
		}
		70% {
			opacity: 1;
			transform: translate(-50%, -90%);
		}
		100% {
			opacity: 0;
			transform: translate(-50%, -140%);
		}
	}
	@keyframes vortex-spin {
		from {
			transform: translate(-50%, -50%) rotate(0deg) scale(1);
		}
		50% {
			transform: translate(-50%, -50%) rotate(180deg) scale(1.12);
		}
		to {
			transform: translate(-50%, -50%) rotate(360deg) scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token {
			transition: none !important;
		}
		.warp-streak,
		.earth-flyby,
		.black-hole-vortex {
			animation: none;
		}
	}
</style>
