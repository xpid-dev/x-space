<script lang="ts">
	import { BOARD, BLACK_HOLE_INDEX, boardAt } from '$lib/engine/board';
	import { rentDue } from '$lib/engine/economy';
	import ActionDialog from '$lib/components/hud/ActionDialog.svelte';
	import CommandHud from '$lib/components/hud/CommandHud.svelte';
	import VictoryDialog from '$lib/components/hud/VictoryDialog.svelte';
	import PropertyInspector from './PropertyInspector.svelte';
	import Starfield from './Starfield.svelte';
	import { sfx } from '$lib/audio/sfx';
	import { graphics } from '$lib/stores/graphics.svelte';
	import type { GameSession } from '$lib/stores/session.svelte';
	import type { GameState } from '$lib/engine/types';
	import Token, { type ShipView } from './Token.svelte';
	import { chordLeg, isChordHop, slotCenter } from './tokenGeometry';
	import type { Space } from '$lib/engine/types';

	let { session, game }: { session: GameSession; game: GameState } = $props();

	const SHIP_ICONS = ['✦', '▲', '◆', '✳'];

	const active = $derived(game.players[game.currentPlayerIndex]);

	/** One persistent token per active ship; `slot` keeps docked ships visually separate. */
	const tokenViews = $derived.by(
		(): ShipView[] =>
			game.players
				.filter((p) => !p.bankrupt) // eliminated crews have left the board
				.map((p, i) => ({
					id: p.id,
					name: p.name,
					color: p.color,
					icon: SHIP_ICONS[i % SHIP_ICONS.length] ?? '●',
					space: p.position,
					slot: i % 4,
					path:
						game.lastMove && game.lastMove.playerId === p.id && game.lastMove.path.length >= 2
							? game.lastMove.path
							: null,
				})),
	);

	/** Tooltip keeps the design-brief promise: rent + ownership never go stale. */
	function tileTitle(spaceIndex: number): string {
		const space = boardAt(spaceIndex);
		const rec = game.properties[spaceIndex];
		if (!rec) return `${space.name} — ${space.flavor}`;
		const owner = game.players.find((p) => p.id === rec.ownerId);
		if (rec.mortgaged) return `${space.name} — mortgaged to the bank (rent waived) — ex-${owner?.name ?? 'former'}'s claim.`;
		const rent = rentDue(game, spaceIndex);
		return `${space.name} — Owner ${owner?.name ?? '??'} · charges ${rent} ₡ rent${rec.buildings === 4 ? ' · Starbase' : rec.buildings > 0 ? ` · ${'◆'.repeat(rec.buildings)} tower${rec.buildings > 1 ? 's' : ''}` : ''}`;
	}

	/** Tower glyphs painted on an owned tile (◆ = Outpost, ★ = Starbase). */
	function towerGlyphs(buildings: number): string {
		return buildings === 4 ? '★' : '◆'.repeat(buildings);
	}

	/* ------------------------------ Property Inspector ------------------------- */
	/* The board's one read-only inspector: any perimeter tile can be opened
	   mid-turn without touching engine state. Re-clicking the open tile (or
	   clicking any other tile) re-targets; Esc / outside click / ✕ dismiss. */

	let inspected = $state<number | null>(null);

	function inspect(spaceIndex: number): void {
		if (inspected !== spaceIndex) sfx.play('ui');
		inspected = inspected === spaceIndex ? null : spaceIndex;
	}

	/* --------------------------------- audio cues ------------------------------ */

	let heardMove: string | null = null;

	/**
	 * Movement is scored while the token glide already runs (the engine
	 * settled the turn before this effect fires — audio never blocks play):
	 * one thruster blip per hop, a warp whoosh over chord jumps, and the
	 * Event Horizon rumble when a ship ends its travel in the Black Hole.
	 */
	$effect(() => {
		const g = game;
		const move = g.lastMove;
		if (move === null) return;
		const key = `${g.turn}:${move.playerId}:${move.dice[0]}${move.dice[1]}:${move.path.join(',')}`;
		if (heardMove === key) return;
		heardMove = key;
		const path = move.path;
		if (path.length < 2) return;
		const hops = path.length - 1;
		const beat = Math.min(70, 1500 / hops);
		for (let hop = 0; hop < hops; hop++) {
			const t = (hop * beat) / 1000;
			if (isChordHop(path[hop] as number, path[hop + 1] as number)) sfx.play('warp', t);
			else sfx.play('step', t);
		}
		if (path[path.length - 1] === BLACK_HOLE_INDEX) {
			sfx.play('blackhole', Math.max(hops * beat, 420) / 1000);
		}
	});

	/* ------------------------------ enhanced visuals FX ----------------------- */
	/* One transient effect bundle per turn, derived from the SAME snapshot the
	 * engine already settled (docs/6-milestone-graphics.md §3): the hyperlane
	 * streak marks the warp chord, the +200 CR badge floats over the Earth
	 * anchor ONLY while the move's grant flag is set, and a trapped ship keeps
	 * its vortex rings while `inBlackHole` holds. Everything unmounts on the
	 * next turn (or after ~1.25 s), and `prefers-reduced-motion` / Classic HUD
	 * render NONE of this (docs/6-milestone-graphics.md §4). */

	interface BoardFx {
		/** Changes once per turn — re-keys the transient FX so stale FX unmounts. */
		readonly key: string;
		/** The warp chord [from, to] this move jumped, if any. */
		readonly sweep: readonly [number, number] | null;
		/** True while this move's Mission Grant (+200 CR) is still fresh. */
		readonly earth: boolean;
	}

	let fx = $state<BoardFx | null>(null);

	/** Vortex rings stay on the Black Hole while ANY ship is trapped inside. */
	const trappedFx = $derived(
		game.players.some((p) => !p.bankrupt && p.inBlackHole) && graphics.enhanced,
	);

	$effect(() => {
		const g = game;
		const move = g.lastMove;
		if (move === null || !graphics.enhanced) {
			fx = null;
			return;
		}
		const sweep = chordLeg(move.path);
		const earth = move.grant > 0; // the engine's own paid-grant flag — never a recompute
		if (sweep === null && !earth) {
			fx = null;
			return;
		}
		fx = { key: `${g.turn}:${move.playerId}:${move.dice.join('')}`, sweep, earth };
		const timer = setTimeout(() => {
			fx = null;
		}, 1250);
		return () => clearTimeout(timer);
	});

	/** Centre a % box on a tile cell (width = height = `sizePct` % of the board). */
	function cellBox(space: Space, sizePct: number): string {
		const cx = (space.col + 0.5) * 12.5;
		const cy = (space.row + 0.5) * 12.5; // % from the TOP (CSS `bottom` needs the flip)
		const half = sizePct / 2;
		return `left: calc(${cx}% - ${half}%); bottom: calc(${100 - cy - half}%); width: ${sizePct}%; height: ${sizePct}%;`;
	}

	/** A hairline hyperlane streak anchored at the chord's departure slot. */
	function sweepStyle([a, b]: readonly [number, number]): string {
		const p1 = slotCenter(boardAt(a), 1);
		const p2 = slotCenter(boardAt(b), 1);
		const dx = p2.x - p1.x;
		const dy = p2.y - p1.y; // % from the BOTTOM — CSS rotates in y-down screen space
		const len = Math.hypot(dx, dy);
		const angle = (Math.atan2(-dy, dx) * 180) / Math.PI;
		return `left: ${p1.x}%; bottom: calc(${p1.y}% - 1px); width: ${len}%; transform: rotate(${angle}deg);`;
	}

	const earthBox = $derived.by(() => cellBox(boardAt(0), 24));
</script>

<div
	class="board-screen"
	data-testid="board-screen"
	data-phase={game.phase}
	data-active={active?.id ?? ''}
	aria-label="Game board"
>
	<div class="board-grid" data-testid="board-grid">
		{#if graphics.enhanced}
			<Starfield />
		{/if}

		<div class="fx-layer" aria-hidden="true">
			{#if trappedFx}
				<span
					class="bh-vortex"
					data-fx="vortex"
					style={cellBox(boardAt(BLACK_HOLE_INDEX), 26)}
				></span>
			{/if}
			{#key fx?.key ?? 'idle'}
				{#if fx?.sweep}
					<span class="warp-sweep" data-fx="warp" style={sweepStyle(fx.sweep)}></span>
				{/if}
				{#if fx?.earth}
					<span class="cr-badge" data-fx="flyby" style={earthBox}>+200 CR</span>
				{/if}
			{/key}
		</div>

		{#each BOARD as space (space.index)}
			{@const rec = game.properties[space.index]}
			{@const owner = rec ? game.players.find((pl) => pl.id === rec.ownerId) : undefined}
			<button
				type="button"
				class="tile"
				class:lone={space.type === 'corner'}
				class:owned={owner !== undefined}
				class:inspected={inspected === space.index}
				aria-label="{space.name} — open Property Inspector"
				data-testid="tile"
				data-space={space.index}
				data-owner={owner?.id ?? ''}
				data-buildings={rec?.buildings ?? ''}
				style="grid-column: {space.col + 1}; grid-row: {space.row + 1}; --tile-color: {space.color}; {owner
					? `--tile-color: ${owner.color};`
					: ''}"
				title={tileTitle(space.index)}
				onclick={() => inspect(space.index)}
			>
				<span class="tile-label">{space.short}</span>
				{#if owner && rec}
					<span
						class="tile-badges"
						class:mortgaged={rec.mortgaged}
						aria-hidden="true"
						data-testid={`tile-owner-${space.index}`}
					>
						<span class="towers">{towerGlyphs(rec.buildings)}</span>
						<i class="pip" style={`--ship: ${owner.color}`}></i>
					</span>
				{/if}
			</button>
		{/each}

		<div class="void-hud">
			<CommandHud {session} {game} />
		</div>

		<div class="token-layer" aria-hidden="true">
			{#each tokenViews as tv (tv.id)}
				<Token {game} ship={tv} />
			{/each}
		</div>

		{#key inspected}
			{#if inspected !== null}
						<PropertyInspector {game} spaceIndex={inspected} onclose={() => (inspected = null)} />
			{/if}
		{/key}
	</div>

	<ActionDialog {session} {game} />
	<VictoryDialog {session} {game} />
</div>

<style>
	/* ---- board shell -----------------------------------------------------------
	   The whole board is one square: an 8×8 CSS grid whose perimeter holds the
	   28 tiles, with the command HUD floating in the central 6×6 void. Sized to
	   fit either viewport cleanly (width-capped by height) — never scrolls. */
	.board-screen {
		width: min(calc(100vw - 1.5rem), calc(100vh - 7.5rem));
		margin-inline: auto;
	}
	.board-grid {
		position: relative;
		overflow: hidden;
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: 0.55%;
		aspect-ratio: 1;
		padding: 0.9%;
		border: 1px solid color-mix(in oklab, var(--ring) 35%, transparent);
		border-radius: 14px;
		background:
			radial-gradient(circle at 50% 42%, color-mix(in oklab, var(--primary) 7%, transparent), transparent 62%),
			#070a12;
		box-shadow:
			inset 0 0 60px rgba(2, 6, 16, 0.9),
			0 10px 42px rgba(0, 0, 0, 0.55);
	}

	/* ---- tiles ------------------------------------------------------------------ */
	/* Tiles are REAL buttons: pointer, keyboard (Tab/Enter) and screen
	   readers all reach the inspector. The grid stretches them from the
	   default `center`, so `align-items` must be restored. */
	.tile {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 2px 3px;
		border-radius: 5px;
		border: 1px solid color-mix(in oklab, var(--tile-color) 34%, transparent);
		background:
			linear-gradient(180deg, color-mix(in oklab, var(--tile-color) 13%, transparent), transparent 55%),
			#0d1220;
		box-shadow: inset 0 0 14px color-mix(in oklab, var(--tile-color) 6%, transparent);
		cursor: pointer;
		transition:
			border-color 140ms linear,
			box-shadow 140ms linear;
	}
	.tile:hover {
		border-color: color-mix(in oklab, var(--tile-color) 72%, transparent);
	}
	.tile:focus-visible {
		outline: 2px solid color-mix(in oklab, var(--tile-color) 70%, transparent);
		outline-offset: -1px;
	}
	.tile.inspected {
		border-color: white;
		box-shadow:
			inset 0 0 14px color-mix(in oklab, var(--tile-color) 10%, transparent),
			0 0 0 1.5px color-mix(in oklab, var(--tile-color) 60%, transparent);
	}
	.tile.lone {
		background:
			radial-gradient(circle at 50% 40%, color-mix(in oklab, var(--tile-color) 26%, transparent), transparent 68%),
			#100e1c;
	}
	/* An annexed tile glows in its owner's colour — the group bar stays visible
	   underneath (the --tile-color swap is deliberately the border + underglow,
	   never the label). */
	.tile.owned {
		border-color: color-mix(in oklab, var(--tile-color) 78%, transparent);
		box-shadow:
			inset 0 0 14px color-mix(in oklab, var(--tile-color) 10%, transparent),
			inset 0 0 3px color-mix(in oklab, var(--tile-color) 55%, transparent);
	}
	.tile-label {
		font-family: var(--font-display);
		font-size: clamp(6px, 1.06vw, 9.5px);
		font-weight: 700;
		letter-spacing: 0.035em;
		line-height: 1.15;
		text-align: center;
		text-wrap: balance;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--tile-color) 74%, white);
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
		pointer-events: none;
	}
	/* Ownership chrome — bottom strip of the tile (token sub-slots ride the
	   middle band, so this can never sit under a ship dot). */
	.tile-badges {
		position: absolute;
		inset-inline: 3px;
		bottom: 2px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-family: var(--font-data);
		font-size: clamp(5px, 0.78vw, 7px);
		line-height: 1;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: color-mix(in oklab, var(--tile-color) 85%, white);
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
		pointer-events: none;
	}
	.tile-badges.mortgaged {
		opacity: 0.55;
	}
	.tile-badges .towers {
		white-space: pre;
	}
	.tile-badges .pip {
		width: 5px;
		height: 5px;
		border-radius: 9999px;
		background: var(--ship);
		box-shadow: 0 0 4px color-mix(in oklab, var(--ship) 80%, transparent);
	}

	/* ---- command HUD in the central void ---------------------------------------- */
	/* The command HUD fills the central 6×6 void (block flow: the panel
	   inside can stretch to the full cell instead of shrinking). */
	.void-hud {
		position: relative;
		z-index: 10;
		grid-column: 2 / span 6;
		grid-row: 2 / span 6;
		padding: clamp(10px, 2.2%, 22px);
	}

	/* ---- token layer ------------------------------------------------------------ */
	.token-layer {
		position: absolute;
		inset: 0;
		z-index: 5;
		pointer-events: none;
	}

	/* ---- Enhanced Visuals FX layer ----------------------------------------------
	 * Transient set dressing ONLY (renders while Enhanced Visuals is on): it
	 * floats above the token layer, ignores pointer events so tiles and
	 * inspectors stay clickable, and unmounts with the turn that spawned it. */
	.fx-layer {
		position: absolute;
		inset: 0;
		z-index: 7;
		pointer-events: none;
	}
	/* Event Horizon marker: two coaxial swirl rings + a breathing core. */
	.bh-vortex {
		position: absolute;
		border-radius: 9999px;
		background: conic-gradient(
			from 0deg,
			transparent 0deg,
			color-mix(in oklab, #a78bfa 55%, transparent) 70deg,
			transparent 150deg,
			color-mix(in oklab, #22d3ee 45%, transparent) 230deg,
			transparent 320deg
		);
		box-shadow: inset 0 0 18px color-mix(in oklab, #7c3aed 45%, transparent);
		opacity: 0.8;
		animation: bh-spin 1.15s linear infinite;
	}
	.bh-vortex::before {
		content: '';
		position: absolute;
		inset: 22%;
		border-radius: 9999px;
		background: radial-gradient(circle, color-mix(in oklab, #7c3aed 60%, transparent) 0%, transparent 68%);
		animation: bh-core 1.15s ease-in-out infinite alternate;
	}
	@keyframes bh-spin {
		to {
			rotate: 360deg;
		}
	}
	@keyframes bh-core {
		from {
			opacity: 0.55;
			scale: 0.82;
		}
		to {
			opacity: 1;
			scale: 1.08;
		}
	}
	/* Hyperlane streak for warp chords (7 ↔ 14 ↔ 21): one 2 px light line. */
	.warp-sweep {
		position: absolute;
		height: 2px;
		border-radius: 2px;
		background: linear-gradient(
			90deg,
			transparent,
			color-mix(in oklab, white 70%, transparent) 22%,
			color-mix(in oklab, var(--primary) 75%, transparent) 68%,
			transparent
		);
		box-shadow: 0 0 8px color-mix(in oklab, var(--primary) 55%, transparent);
		transform-origin: 0% 50%;
		animation: sweep-fade 560ms linear both;
	}
	@keyframes sweep-fade {
		0% {
			opacity: 0;
			clip-path: inset(0 100% 0 0);
		}
		35% {
			opacity: 0.95;
			clip-path: inset(0 0% 0 0);
		}
		100% {
			opacity: 0;
			clip-path: inset(0 0% 0 0);
		}
	}
	/* Earth Flyby: the +200 CR badge floats up over the Earth anchor and fades. */
	.cr-badge {
		position: absolute;
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-data);
		font-size: clamp(11px, 1.5vw, 15px);
		font-weight: 700;
		letter-spacing: 0.08em;
		color: color-mix(in oklab, #4ade80 78%, white);
		text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
		background: radial-gradient(circle, rgba(5, 8, 16, 0.72) 0%, transparent 72%);
		animation: cr-float 1250ms ease-out both;
	}
	@keyframes cr-float {
		0% {
			opacity: 0;
			translate: 0 6px;
			scale: 0.82;
		}
		18% {
			opacity: 1;
			translate: 0 0;
			scale: 1;
		}
		72% {
			opacity: 0.9;
		}
		100% {
			opacity: 0;
			translate: 0 -16px;
			scale: 1;
		}
	}
</style>
