<!-- @path PropertyInspector.svelte -->
<script lang="ts">
	import { onMount } from "svelte";
	import { boardAt } from "$lib/engine/board";
	import {
		buildTierLabel,
		galaxiesOwned,
		hasSystemBonus,
		nextBuildCost,
		rentDue,
		topBuildingLabel,
	} from "$lib/engine/economy";
	import { INSPECTOR_H, INSPECTOR_W, inspectorBox } from "./tokenGeometry";
	import type { GameState } from "$lib/engine/types";

	let {
		game,
		spaceIndex,
		onclose,
	}: {
		game: GameState;
		/** Space index currently under inspection (never null — the parent keys this component). */
		spaceIndex: number;
		/** Any dismissal gesture (✕, Esc, click outside) answers through here. */
		onclose: () => void;
	} = $props();

	let panel = $state<HTMLDivElement | null>(null);

	const space = $derived(boardAt(spaceIndex));
	const rec = $derived(game.properties[spaceIndex] ?? null);
	const owner = $derived(game.players.find((p) => p.id === rec?.ownerId));
	const rentNow = $derived(rec && !rec.mortgaged ? rentDue(game, spaceIndex) : 0);
	const pairComplete = $derived(hasSystemBonus(game, spaceIndex));
	const box = $derived(inspectorBox(space));

	/** Full rent ladder — every tier the tile can ever charge, current tier flagged. */
	const tiers = $derived.by(() => {
		if (space.type === "property") {
			const labels = ["Base rent", "Outpost I", "Outpost II", "Outpost III", "Starbase"];
			const double = space.members.length > 0 && pairComplete;
			return space.rentTiers.map((rent, i) => ({
				label: labels[i] ?? "—",
				rent: double ? rent * 2 : rent,
				current: (rec?.buildings ?? -1) === i,
			}));
		}
		if (space.type === "galaxy") {
			const gates = rec ? Math.min(galaxiesOwned(game, rec.ownerId), 4) : 0;
			return space.rentTiers.map((rent, i) => ({
				label: `${i + 1} gate${i === 0 ? "" : "s"} held`,
				rent,
				current: gates === i + 1,
			}));
		}
		return [];
	});

	const kindLabel = $derived(
		space.type === "property"
			? "Planet / moon"
			: space.type === "galaxy"
				? "Warp gate"
				: space.type === "anomaly"
					? "Cosmic Anomaly — event deck"
					: space.type === "transmission"
						? "Subspace Transmission — bulletin deck"
						: "Corner",
	);

	const ownership = $derived.by(() => {
		if (space.type !== "property" && space.type !== "galaxy") return space.flavor;
		if (!rec) return `Unclaimed — deed ${space.price} ₡`;
		if (rec.mortgaged) return "Mortgaged to the bank — rent waived";
		const towers =
			rec.buildings === 4 ? `★ ${topBuildingLabel(game, spaceIndex)}` : `◆ ×${rec.buildings}`;
		return `Owner ${owner?.name ?? "??"} · charges ${rentNow} ₡ · ${towers}`;
	});

	const upgrade = $derived.by(() => {
		const cost = nextBuildCost(game, spaceIndex);
		if (cost > 0) return `Next upgrade — ${buildTierLabel(game, spaceIndex)} · ${cost} ₡`;
		if (rec && !rec.mortgaged && rec.buildings === 3) return "Starbase locked — needs full pair";
		if (rec?.mortgaged) return "Debt service required before building";
		return "";
	});

	// Dismissal plumbing lives with the panel: Esc + any pointerdown outside
	// close it, and BOTH listeners detach on unmount (docs/ENGINEERING.md §5).
	$effect(() => {
		const panelNode = panel;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onclose();
		};
		const onPointer = (e: PointerEvent) => {
			if (panelNode !== null && !panelNode.contains(e.target as Node | null)) onclose();
		};
		window.addEventListener("keydown", onKey);
		window.addEventListener("pointerdown", onPointer, true);
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("pointerdown", onPointer, true);
		};
	});

	onMount(() => {
		// Tiles are buttons too — a tile click is a re-target, handled by the
		// parent; this just keeps focus inside the dialog for keyboard users.
		panel?.focus();
	});
</script>

<div
	class="inspector"
	data-testid="inspector"
	role="dialog"
	aria-label={`Property Inspector — ${space.name}`}
	bind:this={panel}
	tabindex="-1"
	style="left: {box.x}%; top: {box.y}%; width: min({INSPECTOR_W}%, 21rem); max-height: {INSPECTOR_H}%;"
	style:--tile-color={space.color}
>
	<header>
		<span class="title">{space.name}</span>
		<button
			type="button"
			class="close"
			aria-label="Close Property Inspector"
			data-testid="inspector-close"
			onclick={onclose}
		>
			✕
		</button>
	</header>
	<p class="kind">
		{kindLabel}
		{#if pairComplete}<span class="bonus">System Bonus ×2</span>{/if}
	</p>
	<p class="flavor">{space.flavor}</p>
	{#if tiers.length > 0}
		<dl class="rent" data-testid="inspector-rent-table">
			{#each tiers as tier (tier.label)}
				<div class="row" class:current={tier.current}>
					<dt>{tier.label}</dt>
					<dd>{tier.rent} ₡</dd>
				</div>
			{/each}
		</dl>
	{/if}
	<p class="own" data-testid="inspector-owner">{ownership}</p>
	{#if upgrade !== ""}<p class="next">{upgrade}</p>{/if}
</div>

<style>
	/* A transient, READ-ONLY card: it floats inside the board box, anchored to
	   the edge side of its tile (never covering the tile it describes or any
	   ring label — see `inspectorBox`). Click outside, press Esc, click a tile
	   again, or hit ✕ to dismiss — the turn never waits for the inspector. */
	.inspector {
		position: absolute;
		z-index: 40;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 0.55rem 0.65rem;
		border-radius: 0.55rem;
		border: 1px solid color-mix(in oklab, var(--tile-color) 55%, transparent);
		background: color-mix(in oklab, #0b1120 94%, transparent);
		box-shadow:
			0 10px 32px rgba(0, 0, 0, 0.62),
			inset 0 0 18px color-mix(in oklab, var(--tile-color) 7%, transparent);
		overflow: hidden auto;
		overscroll-behavior: contain;
		animation: inspector-in 150ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}
	@keyframes inspector-in {
		from {
			opacity: 0;
			translate: 0 6px;
			scale: 0.97;
		}
		to {
			opacity: 1;
			translate: 0 0;
			scale: 1;
		}
	}
	header {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}
	.title {
		font-family: var(--font-display);
		font-size: 0.78rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--tile-color) 72%, white);
		text-shadow: 0 0 12px color-mix(in oklab, var(--tile-color) 40%, transparent);
	}
	.close {
		margin-inline-start: auto;
		padding: 0 0.3rem;
		border: 0;
		border-radius: 0.3rem;
		background: transparent;
		color: var(--muted-foreground);
		font-size: 0.72rem;
		line-height: 1.3;
		cursor: pointer;
	}
	.close:hover {
		color: white;
		background: color-mix(in oklab, var(--tile-color) 22%, transparent);
	}
	.kind {
		font-family: var(--font-data);
		font-size: 0.58rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}
	.bonus {
		margin-inline-start: 0.4rem;
		padding: 0.1rem 0.35rem;
		border: 1px solid color-mix(in oklab, #fde047 55%, transparent);
		border-radius: 9999px;
		color: #fde047;
		letter-spacing: 0.08em;
	}
	.flavor {
		font-size: 0.66rem;
		line-height: 1.5;
		font-style: italic;
		color: color-mix(in oklab, var(--muted-foreground) 78%, white);
	}
	.rent {
		display: flex;
		flex-direction: column;
		gap: 0.08rem;
		padding-block: 0.28rem;
		margin: 0;
		border-block: 1px dashed color-mix(in oklab, var(--ring) 26%, transparent);
		font-family: var(--font-data);
		font-size: 0.62rem;
	}
	.rent :global(dd) {
		margin: 0;
	}
	.row {
		display: flex;
		justify-content: space-between;
		gap: 0.6rem;
		padding-inline: 0.25rem;
		border-radius: 0.25rem;
		color: color-mix(in oklab, var(--muted-foreground) 82%, white);
	}
	.row.current {
		background: color-mix(in oklab, var(--tile-color) 16%, transparent);
		color: white;
		font-weight: 700;
		box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--tile-color) 34%, transparent);
	}
	.own {
		font-family: var(--font-data);
		font-size: 0.64rem;
		color: color-mix(in oklab, white 84%, var(--tile-color));
	}
	.next {
		font-family: var(--font-data);
		font-size: 0.6rem;
		letter-spacing: 0.04em;
		color: #4ade80;
	}
</style>
