<script lang="ts">
	import { GALAXY_RENT, SECTOR_RIBBON_TOKEN, getSpace } from "$lib/engine/board";
	import {
		computeRent,
		holdsPair,
		mortgageValue,
		outpostCost,
		rentEscalation,
		sellBack,
		starbaseCost,
	} from "$lib/engine/economy";
	import { gameStore } from "$lib/stores/game.svelte";
	import { formatCR } from "$lib/format";
	import HullMark from "../board/HullMark.svelte";
	// Namespaced global stylesheet (component stays under the ratchet budget).
	import "./sector-dossier.css";

	/**
	 * M4 Sector Tactical Dossier (docs/DESIGN-BRIEF.md §6.4): a non-modal
	 * inspector sheet over any clicked tile — sector ribbon, owner livery,
	 * the full rent ladder with the live tier highlighted, upgrade/mortgage
	 * values, and rule copy for special spaces. Read-only: it never mutates
	 * the match, and the store only opens it while the turn is settled.
	 */
	const game = $derived(gameStore.game);
	const tile = $derived(gameStore.inspectedTile);
	const open = $derived(tile !== null && game !== null);
	const space = $derived(tile !== null ? getSpace(tile) : null);
	const holding = $derived(tile !== null && game ? (game.ownership[tile] ?? null) : null);
	const owner = $derived.by(() => {
		if (!game || !holding) return null;
		return game.players.find((p) => p.id === holding.ownerId) ?? null;
	});
	const liveRent = $derived(tile !== null && game ? computeRent(game, tile) : null);
	const bonus = $derived(tile !== null && game ? holdsPair(game, tile) : false);
	// Stellar Activity: the live ladder scales with the round (economy.ts).
	const escalation = $derived(game ? rentEscalation(game.round) : 1);

	const ribbon = $derived.by(() => {
		if (!space) return "var(--border-strong)";
		switch (space.kind) {
			case "earth":
				return "var(--corner-earth)";
			case "wormhole":
				return "var(--corner-wormhole)";
			case "blackhole":
				return "var(--corner-blackhole)";
			case "galaxy":
				return "var(--space-galaxy)";
			case "card":
				return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
			case "property":
				return SECTOR_RIBBON_TOKEN[space.group];
		}
	});

	const kindLabel = $derived.by(() => {
		if (!space) return "";
		switch (space.kind) {
			case "earth":
				return "EARTH · MISSION GRANT";
			case "wormhole":
				return "WORMHOLE PORTAL";
			case "blackhole":
				return "BLACK HOLE · HAZARD";
			case "galaxy":
				return "WARP GATE";
			case "card":
				return space.deck === "anomaly" ? "COSMIC ANOMALY DECK" : "SUBSPACE TRANSMISSION";
			case "property":
				return "SECTOR PROPERTY";
		}
	});

	/** Live tier highlight: starbase → outposts n → pair bonus → base. */
	const activeTierId = $derived.by(() => {
		if (!space || space.kind !== "property" || !holding || holding.mortgaged) return null;
		if (holding.starbase) return "starbase";
		if (holding.outposts > 0) return `outpost-${holding.outposts}`;
		if (bonus) return "pair";
		return "base";
	});

	const rentRows = $derived.by(() => {
		if (!space || space.kind !== "property") return [];
		const t = space.rentTiers;
		return [
			{ id: "base", label: "BASE DOCK", value: t[0] ?? 0 },
			{ id: "pair", label: "SYSTEM BONUS ×2", value: t[1] ?? 0 },
			{ id: "outpost-1", label: "OUTPOST I", value: t[2] ?? 0 },
			{ id: "outpost-2", label: "OUTPOST II", value: t[3] ?? 0 },
			{ id: "outpost-3", label: "OUTPOST III", value: t[4] ?? 0 },
			{ id: "starbase", label: "STARBASE ×8", value: t[5] ?? 0 },
		];
	});

	const galaxyRows = $derived.by(
		() =>
			space?.kind === "galaxy"
				? GALAXY_RENT.map((value, i) => ({
						id: `gate-${i + 1}`,
						label: `${i + 1} GATE${i > 0 ? "S" : ""} OWNED`,
						value,
					}))
				: [],
	);

	const activeGalaxyId = $derived.by(() => {
		if (liveRent === null) return null;
		return (
			galaxyRows.find((row) => row.value === liveRent && !holding?.mortgaged)?.id ?? null
		);
	});

	const costs = $derived.by(() => {
		if (!space || !("price" in space)) return null;
		return {
			price: space.price,
			outpost: space.kind === "property" ? outpostCost(space.price) : null,
			starbase: space.kind === "property" ? starbaseCost(space.price) : null,
			mortgage: mortgageValue(space.price),
			sellBack: space.kind === "property" ? sellBack(outpostCost(space.price)) : null,
		};
	});

	const specialCopy = $derived.by((): readonly string[] => {
		if (!space) return [];
		switch (space.kind) {
			case "earth":
				return ["Mission Grant: +200 CR whenever a ship lands on or passes Earth."];
			case "wormhole":
				return [
					`Wormhole portal — warps the ship +14 sectors clockwise to Sector ${String(space.target).padStart(2, "0")}.`,
					"Portals never re-trigger; the β jump crosses Earth and pays the grant.",
				];
			case "blackhole":
				return [
					"Event Horizon — landing here captures the ship.",
					"Escape: roll doubles, burn 50 CR fuel (auto-burns on the 3rd trapped turn), or fire a kept Escape Thrusters card.",
				];
			case "card":
				return [
					space.deck === "anomaly"
						? "Cosmic Anomaly deck — volatile solar-flare events."
						: "Subspace Transmission deck — patient telemetry rewards.",
					"Draw one card; its effect resolves immediately. Card movement never chains buys or rent.",
				];
			case "property":
			case "galaxy":
				// Rentable sectors render the ladder + values block instead.
				return [];
		}
	});

	let closeEl = $state<HTMLButtonElement | null>(null);
	let returnFocus: HTMLElement | null = null;

	// Focus discipline: focus the close control on open, hand focus back to
	// the invoking tile on close (the tile buttons are the natural anchor).
	$effect(() => {
		if (tile === null) {
			returnFocus?.focus();
			returnFocus = null;
			return;
		}
		returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		closeEl?.focus();
	});

	$effect(() => {
		if (tile === null) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				gameStore.closeDossier();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});
</script>

{#if open && space !== null}
	<aside
		class="dossier"
		style="--sector: {ribbon}"
		data-dossier="open"
		data-dossier-tile={tile}
		aria-label={`Sector tactical dossier — ${space.name}`}
	>
		<header class="dossier-head">
			<span class="dossier-ribbon" aria-hidden="true"></span>
			<div class="dossier-title">
				<span class="dossier-index">{String(tile).padStart(2, "0")}</span>
				<h2 class="dossier-name">{space.name.toUpperCase()}</h2>
				<span class="dossier-kind">{kindLabel}</span>
			</div>
			<button
				type="button"
				class="dossier-close"
				bind:this={closeEl}
				aria-label="Close dossier"
				onclick={() => gameStore.closeDossier()}
			>
				<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
					<path d="M2 2 L10 10 M10 2 L2 10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
				</svg>
			</button>
		</header>

		<div class="dossier-body">
			{#if space.kind === "property" || space.kind === "galaxy"}
				<div class="dossier-owner" data-owner={holding ? holding.ownerId : "none"}>
					{#if owner}
						<span class="owner-mark" aria-hidden="true">
							<HullMark hull={owner.hull} livery={owner.livery} size={20} />
						</span>
						<span class="owner-name" style="--livery: {owner.livery}">{owner.name}</span>
						{#if holding?.mortgaged}
							<span class="owner-flag flag-mortgaged">MORTGAGED</span>
						{:else}
							{#if space.kind === "property"}
								<span class="owner-flag">OUTPOSTS {holding?.outposts ?? 0}/3</span>
								{#if holding?.starbase}<span class="owner-flag flag-starbase">STARBASE</span>{/if}
								{#if bonus}<span class="owner-flag flag-bonus">PAIR BONUS</span>{/if}
							{/if}
						{/if}
					{:else}
						<span class="owner-none">UNCLAIMED SECTOR</span>
					{/if}
				</div>

				<div class="dossier-rent" data-rent={liveRent ?? ""}>
					{#if holding?.mortgaged}
						NO RENT DUE — SECTOR MORTGAGED
					{:else if liveRent !== null}
						LIVE RENT · {formatCR(liveRent)}
					{:else}
						NO RENT DUE — UNCLAIMED
					{/if}
				</div>

				{#if escalation > 1}
					<div class="dossier-escalation" data-escalation={escalation}>
						STELLAR ACTIVITY ×{escalation} — LADDER SCALED
					</div>
				{/if}

				{#if rentRows.length > 0}
					<div class="dossier-table" aria-label="Rent ladder">
						{#each rentRows as row (row.id)}
							<div
								class="rent-row"
								class:rent-active={activeTierId === row.id}
								data-rent-tier={row.id}
							>
								<span class="rent-label">{row.label}</span>
								<span class="rent-value">{formatCR(row.value)}</span>
							</div>
						{/each}
					</div>
				{/if}

				{#if galaxyRows.length > 0}
					<div class="dossier-table" aria-label="Warp gate rent schedule">
						{#each galaxyRows as row (row.id)}
							<div
								class="rent-row"
								class:rent-active={activeGalaxyId === row.id}
								data-rent-tier={row.id}
							>
								<span class="rent-label">{row.label}</span>
								<span class="rent-value">{formatCR(row.value)}</span>
							</div>
						{/each}
					</div>
				{/if}

				{#if costs}
					<dl class="dossier-costs" aria-label="Sector values">
						<div class="cost-cell"><dt>PRICE</dt><dd data-dossier-price={costs.price}>{formatCR(costs.price)}</dd></div>
						{#if costs.outpost !== null}
							<div class="cost-cell"><dt>OUTPOST BUILD</dt><dd>{formatCR(costs.outpost)}</dd></div>
						{/if}
						{#if costs.starbase !== null}
							<div class="cost-cell"><dt>STARBASE BUILD</dt><dd>{formatCR(costs.starbase)}</dd></div>
						{/if}
						<div class="cost-cell"><dt>MORTGAGE VALUE</dt><dd>{formatCR(costs.mortgage)}</dd></div>
						{#if costs.sellBack !== null}
							<div class="cost-cell"><dt>OUTPOST SELL-BACK</dt><dd>{formatCR(costs.sellBack)}</dd></div>
						{/if}
					</dl>
				{/if}
			{:else}
				<ul class="dossier-copy">
					{#each specialCopy as line (line)}
						<li>{line}</li>
					{/each}
				</ul>
			{/if}
		</div>
	</aside>
{/if}
