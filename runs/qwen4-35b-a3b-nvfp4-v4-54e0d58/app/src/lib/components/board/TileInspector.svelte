<script lang="ts">
	import { DECK_LABELS } from "$lib/card-copy";
	import { BOARD } from "$lib/engine/board";
	import {
		GALAXY_RENT_BY_OWNED,
		OUTPOST_COST,
		SELL_REFUND_RATE,
		STARBASE_COST,
		canRedeemAt,
		computeRent,
		mortgageValueOf,
		redeemCostOf,
	} from "$lib/engine/economy";
	import { rentPressure } from "$lib/engine/escalation";
	import { BLACK_HOLE_RELEASE_TURNS, FUEL_COST, spaceAt } from "$lib/engine/game";
	import type { CornerMechanic } from "$lib/engine/types";
	import { aiTurn } from "$lib/stores/ai.svelte";
	import { game } from "$lib/stores/game.svelte";
	import { X } from "@lucide/svelte";
	import { bandFor } from "./bands";

	/**
	 * Property Inspector (docs/5-milestone-polish.md §2): click any tile and a
	 * read-only panel opens — full rent table, upgrade costs, and owner. Pure
	 * view: it never gates or mutates the turn. Desktop anchors the panel to
	 * the tile; compact viewports get a bottom sheet. Escape, an outside
	 * click, or the close button dismisses it; clicking another tile
	 * re-anchors the panel instead of closing.
	 */

	const TIERS = ["Base rent", "1 outpost", "2 outposts", "3 outposts", "Starbase"] as const;

	const CORNER_COPY: Record<CornerMechanic, string> = {
		earth: "Mission Grant: collect +200 cr whenever you pass or land on Earth.",
		"wormhole-alpha":
			"Warp gate: ships entering here jump 14 spaces forward to Wormhole Beta — no grant.",
		"wormhole-beta":
			"Warp gate: ships entering here jump 14 spaces forward, past Earth — grant collected.",
		"black-hole": `Event horizon: trapped ships escape by rolling doubles, paying ${String(
			FUEL_COST,
		)} cr fuel, surviving ${String(
			BLACK_HOLE_RELEASE_TURNS,
		)} trapped rolls (fuel auto-pays on the last), or burning a held Escape Thrusters card.`,
	};

	const PANEL_WIDTH = 300;
	const EDGE = 12;
	const GAP = 10;
	/** Estimated panel height, used only to decide above/below placement. */
	const PANEL_GUESS_HEIGHT = 420;
	const COMPACT_QUERY = "(max-width: 699px)";

	const index = $derived(game.inspectIndex);
	const space = $derived(index === null ? null : spaceAt(index));
	const gameState = $derived(game.state);
	const ownership = $derived(
		index === null || !gameState ? undefined : gameState.ownership[index],
	);
	const owner = $derived(
		ownership && gameState
			? (gameState.players.find((p) => p.id === ownership.ownerId) ?? undefined)
			: undefined,
	);

	const kindLabel = $derived.by(() => {
		if (!space) return "";
		switch (space.kind) {
			case "property":
				return "Planet";
			case "galaxy":
				return "Galaxy";
			case "card":
				return "Card space";
			case "corner":
				return "Corner";
		}
	});

	/** Build tier highlighted in the rent table (-1 = unowned). */
	const currentTier = $derived(!ownership ? -1 : ownership.starbase ? 4 : ownership.outposts);

	const pairSpaces = $derived.by(() => {
		if (!space || space.kind !== "property") return [];
		return BOARD.filter(
			(s) => s.kind === "property" && s.colorGroup === space.colorGroup,
		);
	});

	/** System Bonus active: the owner holds both color-pair members, unmortgaged. */
	const pairHeld = $derived.by(() => {
		if (!owner) return false;
		return pairSpaces.every((mate) => {
			const own = gameState?.ownership[mate.index];
			return own?.ownerId === owner.id && !own.mortgaged;
		});
	});

	/** Galaxies the owner holds (unmortgaged) — indexes the galaxy rent table. */
	const galaxyCount = $derived.by(() => {
		if (!owner) return 0;
		return BOARD.filter((s) => {
			if (s.kind !== "galaxy") return false;
			const own = gameState?.ownership[s.index];
			return own?.ownerId === owner.id && !own.mortgaged;
		}).length;
	});

	/** Effective rent right now — the canonical engine formula, never re-derived. */
	const currentRent = $derived(
		index === null || !gameState ? 0 : computeRent(gameState, index),
	);

	/** Deep Orbit Pressure multiplier in force (1 during the grace rounds). */
	const pressure = $derived(gameState ? rentPressure(gameState.round) : 1);

	/** The active player may redeem this tile's mortgage (never mid-debt, and
	 * never while an AI seat holds the turn — redeemMortgage charges the
	 * ACTIVE player, so a human click would spend the AI's credits). */
	const canRedeem = $derived(
		index !== null && gameState && !game.pendingDebt && !aiTurn.acting
			? canRedeemAt(gameState, index)
			: false,
	);
	const redeemCost = $derived(
		space && (space.kind === "property" || space.kind === "galaxy")
			? redeemCostOf(space.price)
			: 0,
	);
	const canAffordRedeem = $derived(game.active !== null && game.active.credits >= redeemCost);

	/* ── Placement ─────────────────────────────────────────────────────────── */

	let panelEl = $state<HTMLDivElement | null>(null);
	let compact = $state(
		typeof window !== "undefined" && window.matchMedia(COMPACT_QUERY).matches,
	);
	let anchor = $state<{ left: number; top: number; above: boolean } | null>(null);
	let lastTile: HTMLElement | null = null;

	function position(): void {
		const idx = game.inspectIndex;
		if (idx === null || compact) {
			anchor = null;
			return;
		}
		const tile = document.querySelector(`[data-space="${String(idx)}"]`);
		if (!(tile instanceof HTMLElement)) {
			game.closeInspector();
			return;
		}
		lastTile = tile;
		const rect = tile.getBoundingClientRect();
		const above = rect.bottom + PANEL_GUESS_HEIGHT > window.innerHeight;
		const left = Math.max(
			EDGE,
			Math.min(
				rect.left + rect.width / 2 - PANEL_WIDTH / 2,
				window.innerWidth - PANEL_WIDTH - EDGE,
			),
		);
		anchor = { left, top: above ? rect.top - GAP : rect.bottom + GAP, above };
	}

	const panelStyle = $derived(
		anchor === null || compact
			? undefined
			: `left: ${String(anchor.left)}px; top: ${String(anchor.top)}px;`,
	);

	// Keep the compact breakpoint in sync and reposition on resize.
	$effect(() => {
		const mq = window.matchMedia(COMPACT_QUERY);
		const sync = (): void => {
			compact = mq.matches;
			if (!compact) position();
		};
		sync();
		mq.addEventListener("change", sync);
		window.addEventListener("resize", sync);
		return () => {
			mq.removeEventListener("change", sync);
			window.removeEventListener("resize", sync);
		};
	});

	// Open: anchor + move focus into the panel. Close: restore focus to the tile.
	$effect(() => {
		const idx = game.inspectIndex;
		if (idx === null) {
			if (lastTile) lastTile.focus();
			lastTile = null;
			return;
		}
		position();
		panelEl?.focus();
	});

	// Escape + outside click dismiss; clicking another tile re-anchors instead.
	$effect(() => {
		if (game.inspectIndex === null) return;
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") game.closeInspector();
		};
		const onPointer = (e: PointerEvent): void => {
			const target = e.target;
			if (!(target instanceof Element)) return;
			if (target.closest("[data-space]") !== null) return;
			if (panelEl !== null && target.closest(".tile-inspector") !== null) return;
			game.closeInspector();
		};
		window.addEventListener("keydown", onKey);
		window.addEventListener("pointerdown", onPointer);
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("pointerdown", onPointer);
		};
	});
</script>

{#if space}
	<div
		bind:this={panelEl}
		class="tile-inspector"
		class:tile-inspector--above={anchor?.above === true && !compact}
		style={panelStyle}
		role="dialog"
		aria-label={`Property inspector: ${space.name}`}
		tabindex="-1"
		data-testid="tile-inspector"
	>
		<header class="inspector-head" style="--band: {bandFor(space)}">
			<span class="inspector-kind">{kindLabel}</span>
			<h2 class="inspector-name">{space.name}</h2>
			{#if ownership && owner}
				<span class="inspector-owner" style="--ship: var(--ship-{owner.colorIndex + 1})">
					<span class="inspector-owner-dot" aria-hidden="true"></span>
					{owner.name}
				</span>
			{:else if space.kind === "property" || space.kind === "galaxy"}
				<span class="inspector-owner inspector-owner--free">Unowned</span>
			{/if}
			<button
				type="button"
				class="inspector-close"
				aria-label="Close inspector"
				onclick={() => game.closeInspector()}
			>
				<X aria-hidden="true" />
			</button>
		</header>

		<div class="inspector-body">
			{#if canRedeem}
				<button
					type="button"
					class="inspector-redeem"
					data-testid="redeem-mortgage"
					disabled={!canAffordRedeem}
					onclick={() => index !== null && game.redeem(index)}
				>
					Redeem mortgage — {redeemCost} cr
					{#if !canAffordRedeem}
						<span class="inspector-redeem-hint">(credits too low)</span>
					{/if}
				</button>
			{/if}
			{#if space.kind === "property"}
				<p class="inspector-fact">
					Price <strong>{space.price} cr</strong>
					{#if ownership}
						· Mortgage value {mortgageValueOf(space.price)} cr
						{#if ownership.mortgaged}· <span class="inspector-mortgaged">Mortgaged</span>{/if}
					{/if}
				</p>
				<h3 class="inspector-section">Rent table</h3>
				<ul class="inspector-rent">
					{#each space.rentTiers as rent, i (i)}
						<li class="inspector-rent-row" class:inspector-rent-row--on={i === currentTier}>
							<span class="inspector-rent-label">{TIERS[i]}</span>
							<span class="inspector-rent-value tabular-nums">
								{rent * (pairHeld ? 2 : 1)} cr{pairHeld ? " ×2" : ""}
							</span>
						</li>
					{/each}
				</ul>
				<p class="inspector-note">
					<strong>System Bonus:</strong> own both {pairSpaces[0]?.name} +
					{pairSpaces[1]?.name} and rent doubles at every tier.
				</p>
				{#if ownership && !ownership.mortgaged}
					<p class="inspector-note inspector-note--live tabular-nums">
						Current rent: <strong>{currentRent} cr</strong>
					</p>
				{/if}
				<p class="inspector-note">
					Build: outpost {OUTPOST_COST} cr · starbase {STARBASE_COST} cr (needs the full
					pair + 3 outposts). Selling a structure refunds {SELL_REFUND_RATE * 100}%.
				</p>
			{:else if space.kind === "galaxy"}
				<p class="inspector-fact">
					Price <strong>{space.price} cr</strong>
					{#if ownership}· Mortgage value {mortgageValueOf(space.price)} cr{/if}
				</p>
				<h3 class="inspector-section">Rent by galaxies held</h3>
				<ul class="inspector-rent">
					{#each GALAXY_RENT_BY_OWNED as rent, count (count)}
						<li
							class="inspector-rent-row"
							class:inspector-rent-row--on={count === galaxyCount && owner !== undefined}
						>
							<span class="inspector-rent-label">
								{count} {count === 1 ? "galaxy" : "galaxies"}
							</span>
							<span class="inspector-rent-value tabular-nums">{rent} cr</span>
						</li>
					{/each}
				</ul>
				{#if ownership && !ownership.mortgaged}
					<p class="inspector-note inspector-note--live tabular-nums">
						Current rent: <strong>{currentRent} cr</strong>
					</p>
				{/if}
				<p class="inspector-note">Galaxies take no structures — rent scales with the fleet.</p>
			{:else if space.kind === "card"}
				<p class="inspector-fact">
					Draw the top card of the <strong>{DECK_LABELS[space.deck]}</strong> deck on landing.
				</p>
				<p class="inspector-note">
					Effects resolve immediately and charge rent like any landing; an exhausted deck
					reshuffles its discard pile.
				</p>
			{:else}
				<p class="inspector-fact">{CORNER_COPY[space.mechanic]}</p>
				{#if space.mechanic === "earth"}
					<p class="inspector-note inspector-note--live">Earth is the Mission Grant hub — every lap pays.</p>
				{/if}
			{/if}
			{#if pressure > 1 && (space.kind === "property" || space.kind === "galaxy")}
				<p class="inspector-note inspector-note--pressure tabular-nums">
					Deep Orbit Pressure: late-round rents are scaled ×{pressure}.
				</p>
			{/if}
		</div>
	</div>
{/if}