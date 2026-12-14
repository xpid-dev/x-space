<script lang="ts">
	import { Dialog as DialogPrimitive } from "bits-ui";
	import {
		CircleDollarSign,
		Disc3,
		Earth,
		Galaxy,
		House,
		RadioTower,
		Rocket,
		Satellite,
		Star,
		Sun,
		Tornado,
		X,
		Zap,
	} from "@lucide/svelte";
	import {
		BLACK_HOLE_FUEL_COST,
		EARTH_GRANT,
		GALAXY_RENT_BY_COUNT,
		MAX_OUTPOSTS,
		OUTPOST_COST,
		PROPERTY_GROUPS,
		STARBASE_COST,
		spaceAt,
		WARP_DISTANCE,
	} from "$lib/engine/board";
	import { computeRent, nextBuildCost, rentEscalation } from "$lib/engine/economy";
	import { game } from "$lib/stores/game.svelte";
	import { inspector } from "$lib/stores/inspector.svelte";
	import { SHIP_COLORS } from "$lib/ship-colors";
	import { cn } from "$lib/utils";
	import { playDialogEnter, playDialogExit } from "$lib/components/dialogs/dialog-motion";

	/**
	 * Property Inspector (Milestone 4): clicking any tile opens a read-only
	 * dossier — full rent ladder, upgrade costs, owner, mortgage state —
	 * without touching `GameState`, so the active turn is never disrupted.
	 * Unlike the forced decision dialogs, Esc and outside-click dismiss it.
	 */
	const space = $derived(inspector.space !== null ? spaceAt(inspector.space) : null);
	const gameState = $derived(game.state);

	let mounted = $state(false);
	let exiting = $state(false);
	let contentEl = $state<HTMLElement | null>(null);
	let overlayEl = $state<HTMLElement | null>(null);

	$effect(() => {
		if (space !== null && !mounted) {
			mounted = true;
			return;
		}
		if (space === null && mounted) {
			if (exiting) return;
			if (!contentEl || !overlayEl) {
				mounted = false;
				return;
			}
			exiting = true;
			void playDialogExit(contentEl, overlayEl).then(() => {
				exiting = false;
				if (space === null) mounted = false;
			});
			return;
		}
		if (space !== null && mounted && !exiting && contentEl && overlayEl) {
			playDialogEnter(contentEl, overlayEl);
		}
	});

	function close(): void {
		inspector.close();
	}

	/**
	 * Drive dismissal through the store (not bits-ui's internal close): a
	 * controlled dialog that closes itself would desync the mount latch and
	 * block the next open. preventDefault keeps the library out of the way.
	 */
	function onEscapeKeydown(event: Event): void {
		event.preventDefault();
		close();
	}

	function onInteractOutside(event: Event): void {
		event.preventDefault();
		close();
	}

	// ---- Derived dossier data (all figures come from the canonical engine) ----

	const ownerId = $derived(space !== null && gameState ? (gameState.ownership.owner[space.index] ?? null) : null);
	const owner = $derived(ownerId !== null && gameState ? gameState.players[ownerId] : null);
	const ownerShip = $derived(owner ? SHIP_COLORS[owner.shipColor] : null);
	const level = $derived(space !== null && gameState ? (gameState.ownership.buildings[space.index] ?? 0) : 0);
	const mortgaged = $derived(
		space !== null && gameState ? (gameState.ownership.mortgaged[space.index] ?? false) : false,
	);
	const quote = $derived(space !== null && gameState ? computeRent(gameState, space.index) : null);
	const escalation = $derived(gameState ? rentEscalation(gameState) : 1);
	const buildCost = $derived(
		space !== null && gameState && ownerId !== null ? nextBuildCost(gameState, ownerId, space.index) : null,
	);

	const group = $derived(space !== null && space.kind === "property" ? PROPERTY_GROUPS[space.group] : null);

	const kindLabel = $derived.by(() => {
		if (space === null) return "";
		switch (space.kind) {
			case "property":
				return PROPERTY_GROUPS[space.group].label;
			case "galaxy":
				return "Warp Gate";
			case "card":
				return space.deck === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission";
			case "earth":
				return "Home corner · Mission Grant";
			case "wormhole":
				return "Wormhole · instant warp";
			case "black-hole":
				return "Jail · Event Horizon";
		}
	});

	const kindIcon = $derived.by(() => {
		if (space === null) return Satellite;
		switch (space.kind) {
			case "earth":
				return Earth;
			case "wormhole":
				return Tornado;
			case "black-hole":
				return Disc3;
			case "galaxy":
				return Galaxy;
			case "card":
				return space.deck === "cosmic-anomaly" ? Zap : RadioTower;
			default:
				return Satellite;
		}
	});


	/** Rent ladder rows for planets/moons — effective values at this match's
	 *  escalation level, so the table always shows what a landing pays today. */
	const ladder = $derived.by(() => {
		if (space === null || space.kind !== "property") return [];
		const labels = ["Base", "1 Outpost", "2 Outposts", "3 Outposts", "Starbase"];
		const bonus = quote?.pairBonus ? 2 : 1;
		return space.rentTiers.map((value, index) => ({
			label: labels[index]!,
			value: Math.round(value * bonus * escalation),
			current: index === level,
		}));
	});

	const mechanic = $derived.by(() => {
		if (space === null) return null;
		switch (space.kind) {
			case "earth":
				return `Docks here or passes it to collect the Mission Grant: +${EARTH_GRANT} CR every lap.`;
			case "wormhole":
				return `Landing seizes your ship and flings it ${WARP_DISTANCE} spaces forward to the twin wormhole — Beta warps you past Earth on the way.`;
			case "black-hole":
				return `Caught in the Event Horizon. Escape by rolling doubles, burning ${BLACK_HOLE_FUEL_COST} CR of fuel, or playing kept Escape Thrusters. The third trapped turn auto-burns fuel.`;
			case "card":
				return space.deck === "cosmic-anomaly"
					? "High-variance deep-space events: gravity wells, solar flares, hyperjumps — and windfalls."
					: "Economy and utility traffic: mining dividends, repair bills, survey beacons — and Escape Thrusters.";
			default:
				return null;
		}
	});
</script>

{#if mounted && space}
	{@const KindIcon = kindIcon}
	<DialogPrimitive.Root open={mounted}>
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay
				bind:ref={overlayEl}
				class="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs"
				onclick={close}
				aria-hidden="true"
			/>
			<DialogPrimitive.Content
				bind:ref={contentEl}
				data-dialog="inspector"
				onEscapeKeydown={onEscapeKeydown}
				onInteractOutside={onInteractOutside}
				class={cn(
					"fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 gap-3 rounded-2xl border bg-card p-5 text-card-foreground shadow-2xl sm:p-6",
				)}
				style={group
					? `border-color: ${group.color}; box-shadow: 0 26px 70px -24px rgb(0 0 0 / 0.95), 0 0 48px -14px ${group.color}55`
					: undefined}
			>
				<header class="flex items-start gap-3">
					<span
						class="inspector__icon"
						style={group ? `color: ${group.color}; border-color: ${group.color}66` : undefined}
						aria-hidden="true"
					>
						<KindIcon size={17} />
					</span>
					<div class="min-w-0 flex-1">
						<h2 class="text-lg leading-tight font-bold tracking-tight text-balance">
							{space.name}
						</h2>
						<p class="text-[10px] tracking-[0.22em] text-muted-foreground uppercase">
							{kindLabel} · Space {String(space.index).padStart(2, "0")}
						</p>
					</div>
					<button
						type="button"
						class="inspector__close"
						aria-label="Close inspector"
						data-action="inspector-close"
						onclick={close}
					>
						<X size={15} />
					</button>
				</header>

				{#if escalation > 1}
					<p class="inspector__escalation" data-escalation>
						<Sun size={12} aria-hidden="true" />
						Solar Contraction — every toll this match is ×{escalation.toFixed(2).replace(/0$/, "")}
						(round {gameState?.turn})
					</p>
				{/if}

				{#if space.kind === "property" || space.kind === "galaxy"}
					<div class="inspector__row">
						<span class="inspector__label">Owner</span>
						{#if owner && ownerShip}
							<span class="inspector__owner" style="--ship: {ownerShip.css}">
								<span class="inspector__owner-dot" aria-hidden="true"></span>
								{owner.name}
							</span>
						{:else}
							<span class="text-muted-foreground">Unclaimed</span>
						{/if}
					</div>

					{#if space.kind === "property"}
						<div class="inspector__row">
							<span class="inspector__label">List price</span>
							<span class="inspector__value">{space.price} CR</span>
						</div>

						<section aria-label="Rent table" class="inspector__section">
							<h3 class="inspector__section-title">
								<CircleDollarSign size={12} aria-hidden="true" />
								Rent table
								{#if quote?.pairBonus}
									<span class="inspector__chip">System Bonus ×2</span>
								{/if}
							</h3>
							<ul class="inspector__ladder">
								{#each ladder as row (row.label)}
									<li class:inspector__ladder-row--current={row.current}>
										<span>{row.label}</span>
										<span class="inspector__value">
											{row.value} CR
											{#if row.current}
												<span class="inspector__here">current</span>
											{/if}
										</span>
									</li>
								{/each}
							</ul>
							{#if mortgaged}
								<p class="inspector__note inspector__note--danger">
									Mortgaged — collects no rent until the lien is lifted.
								</p>
							{/if}
						</section>

						<section aria-label="Upgrades" class="inspector__section">
							<h3 class="inspector__section-title">
								<Rocket size={12} aria-hidden="true" />
								Upgrades
							</h3>
							<ul class="inspector__ladder">
								<li>
									<span class="flex items-center gap-1.5">
										<Satellite size={11} aria-hidden="true" />
										Outpost · up to {MAX_OUTPOSTS}
									</span>
									<span class="inspector__value">{OUTPOST_COST} CR</span>
								</li>
								<li>
									<span class="flex items-center gap-1.5">
										<Star size={11} aria-hidden="true" />
										Starbase · needs full pair + 3 Outposts
									</span>
									<span class="inspector__value">{STARBASE_COST} CR</span>
								</li>
							</ul>
							{#if buildCost !== null}
								<p class="inspector__note">
									<House size={11} aria-hidden="true" />
									Next build here: {buildCost} CR
									{#if level > 0}
										({level === 4 ? "Starbase" : `${level} standing`})
									{/if}
									.
								</p>
							{/if}
						</section>
					{:else}
						<div class="inspector__row">
							<span class="inspector__label">List price</span>
							<span class="inspector__value">{space.price} CR</span>
						</div>
						<section aria-label="Warp Gate tolls" class="inspector__section">
							<h3 class="inspector__section-title">
								<Galaxy size={12} aria-hidden="true" />
								Toll by Gates controlled
							</h3>
							<ul class="inspector__ladder">
								{#each GALAXY_RENT_BY_COUNT.slice(1) as toll, index (index)}
									<li>
										<span>{index + 1} Gate{index > 0 ? "s" : ""}</span>
										<span class="inspector__value">{toll} CR</span>
									</li>
								{/each}
							</ul>
							<p class="inspector__note">No Outposts or Starbases can be built on a Warp Gate.</p>
						</section>
					{/if}
				{:else}
					<p class="text-sm leading-relaxed text-muted-foreground">{mechanic}</p>
					{#if space.kind !== "card"}
						<p class="inspector__note">Corners are never bought, mortgaged, or upgraded.</p>
					{/if}
				{/if}

				<footer class="mt-1 flex justify-end">
					<button type="button" class="inspector__done" data-action="inspector-done" onclick={close}>
						Close dossier
					</button>
				</footer>
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	</DialogPrimitive.Root>
{/if}

<style>
	.inspector__icon {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		flex-shrink: 0;
		border-radius: 10px;
		border: 1px solid oklch(0.45 0.08 250 / 0.6);
		color: oklch(0.85 0.12 220);
		background: oklch(0.2 0.04 262);
	}

	.inspector__close {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 8px;
		border: 1px solid oklch(0.36 0.04 262);
		color: oklch(0.7 0.03 250);
		background: oklch(0.16 0.025 262 / 0.8);
		cursor: pointer;
		transition: color 0.15s ease, border-color 0.15s ease;
	}

	.inspector__close:hover {
		color: oklch(0.93 0.01 240);
		border-color: oklch(0.55 0.1 240);
	}

	.inspector__escalation {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.45rem 0.7rem;
		border: 1px solid oklch(0.7 0.16 85 / 0.45);
		border-radius: 10px;
		font-size: 11px;
		font-weight: 600;
		color: oklch(0.88 0.14 90);
		background: oklch(0.24 0.06 85 / 0.14);
	}

	.inspector__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		font-size: 12.5px;
	}

	.inspector__label {
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: oklch(0.62 0.03 250);
	}

	.inspector__value {
		font-family: var(--font-mono);
		font-weight: 700;
		color: oklch(0.93 0.01 240);
	}

	.inspector__owner {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 700;
		color: var(--ship);
	}

	.inspector__owner-dot {
		width: 8px;
		height: 8px;
		border-radius: 999px;
		background: var(--ship);
		box-shadow: 0 0 8px var(--ship);
	}

	.inspector__section {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.inspector__section-title {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: oklch(0.66 0.03 250);
	}

	.inspector__chip {
		margin-left: auto;
		padding: 1px 7px;
		border-radius: 999px;
		border: 1px solid oklch(0.7 0.16 145 / 0.5);
		font-size: 9px;
		letter-spacing: 0.08em;
		color: oklch(0.85 0.15 145);
		background: oklch(0.24 0.06 145 / 0.18);
	}

	.inspector__ladder {
		display: flex;
		flex-direction: column;
		gap: 2px;
		border: 1px solid oklch(0.3 0.04 262 / 0.7);
		border-radius: 10px;
		padding: 0.4rem 0.65rem;
		background: oklch(0.15 0.025 262 / 0.6);
		font-size: 12px;
	}

	.inspector__ladder li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 2px 0;
		color: oklch(0.8 0.02 250);
	}

	.inspector__ladder-row--current {
		color: oklch(0.95 0.01 240);
	}

	.inspector__here {
		margin-left: 0.4rem;
		font-family: var(--font-sans);
		font-size: 8.5px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: oklch(0.8 0.14 145);
	}

	.inspector__note {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 11px;
		color: oklch(0.66 0.02 250);
	}

	.inspector__note--danger {
		color: oklch(0.75 0.16 25);
	}

	.inspector__done {
		padding: 0.45rem 1.1rem;
		border-radius: 10px;
		border: 1px solid oklch(0.5 0.1 240 / 0.7);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: oklch(0.9 0.02 240);
		background: oklch(0.24 0.05 262 / 0.8);
		cursor: pointer;
		transition: border-color 0.15s ease, box-shadow 0.15s ease;
	}

	.inspector__done:hover {
		border-color: oklch(0.65 0.14 220);
		box-shadow: 0 0 16px -6px oklch(0.6 0.15 220 / 0.8);
	}
</style>