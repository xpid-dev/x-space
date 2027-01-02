<script lang="ts">
	import { GALAXY_RENT, getSpace } from "$lib/engine/board";
	import { upgradeOptions } from "$lib/engine/economy";
	import { aiTurnActive } from "$lib/stores/ai.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "../ui/button";
	import DialogFrame from "./DialogFrame.svelte";

	const pending = $derived(gameStore.pending);
	const game = $derived(gameStore.game);
	const open = $derived(pending.kind === "buy" || pending.kind === "upgrade");
	const tile = $derived.by(() => (pending.kind === "buy" || pending.kind === "upgrade" ? pending.tile : -1));
	const space = $derived(tile >= 0 ? getSpace(tile) : null);
	const me = $derived.by(() => {
		const g = game;
		return g ? g.players[g.currentPlayerIndex] : undefined;
	});
	const holding = $derived(tile >= 0 && game ? (game.ownership[tile] ?? null) : null);
	const opts = $derived(game && tile >= 0 && pending.kind === "upgrade" ? upgradeOptions(game, tile) : null);
	const tiers = $derived(space !== null && space.kind === "property" ? space.rentTiers : []);
	const isGalaxy = $derived(space !== null && space.kind === "galaxy");
	const price = $derived(space !== null && "price" in space ? space.price : 0);
	const affordable = $derived(me !== undefined && me.credits >= price);
	const isBuy = $derived(pending.kind === "buy");
	// M6: AI pilot holds command — the dialog stays as a spectator readout
	// and the controller commits the decision within the pacing budget.
	const aiDeciding = $derived(aiTurnActive());

	function buy(): void {
		if (!affordable) return;
		gameStore.buy();
	}
</script>

{#if space !== null && me !== undefined}
	<DialogFrame
		{open}
		kicker={isBuy ? "SECTOR CLAIM · UNCHARTERED" : "ORBITAL WORKS · UPGRADE"}
		title={space.name.toUpperCase()}
		accent={isBuy ? "var(--signal-mint)" : "var(--signal-amber)"}
		escapeAction={isBuy ? () => gameStore.pass() : () => gameStore.skipUpgrade()}
		autoCloseWhen={pending.kind === "upgrade" && opts === null && !aiDeciding}
		autoCloseCommit={() => gameStore.skipUpgrade()}
		aiDeciding={aiDeciding}
	>
		{#if isBuy}
			<p class="dialog-note" data-dialog="buy">
				{#if isGalaxy}
					Unclaimed warp gate — claim it before any rival docks here. Rent scales
					with every unmortgaged gate you hold.
				{:else}
					Unclaimed sector — claim it before any rival docks here. Rent flows to you
					from every landing commander.
				{/if}
			</p>
			<dl class="stat-grid" aria-label="Sector terms">
				<div class="stat"><dt>PRICE</dt><dd data-buy-price={price}>{price} CR</dd></div>
				{#if isGalaxy}
					<div class="stat"><dt>RESERVE</dt><dd data-buy-reserve={me.credits}>{me.credits} CR</dd></div>
					<div class="stat stat-wide">
						<dt>WARP RENT · BY GATES OWNED</dt>
						<dd data-buy-gate-rent={GALAXY_RENT.join(",")}>
							{GALAXY_RENT.map((rent, i) => `${i + 1}→${rent}`).join(" · ")} CR
						</dd>
					</div>
				{:else}
					<div class="stat"><dt>BASE RENT</dt><dd>{tiers[0] ?? 0} CR</dd></div>
					<div class="stat"><dt>PAIR RENT</dt><dd>{tiers[1] ?? 0} CR</dd></div>
					<div class="stat"><dt>RESERVE</dt><dd data-buy-reserve={me.credits}>{me.credits} CR</dd></div>
				{/if}
			</dl>
			<div class="dialog-actions">
				<Button
					class="dialog-primary"
					data-action="buy"
					disabled={!affordable}
					onclick={buy}
				>
					BUY{affordable ? ` — ${price} CR` : " — SHORT ON CREDITS"}
				</Button>
				<Button class="dialog-secondary" variant="secondary" data-action="pass" onclick={() => gameStore.pass()}>
					PASS
				</Button>
			</div>
		{:else}
			<p class="dialog-note" data-dialog="upgrade">
				Own sector — raise Outpost beacons (up to 3) or crown the Starbase once the
				color pair is yours and all 3 outposts are lit.
			</p>
			<dl class="stat-grid" aria-label="Current structures">
				<div class="stat"><dt>OUTPOSTS</dt><dd data-upgrade-outposts={holding?.outposts ?? 0}>{holding?.outposts ?? 0} / 3</dd></div>
				<div class="stat"><dt>STARBASE</dt><dd data-upgrade-starbase={holding?.starbase ? "1" : "0"}>{holding?.starbase ? "ONLINE" : "OFFLINE"}</dd></div>
				<div class="stat"><dt>RESERVE</dt><dd data-upgrade-reserve={me.credits}>{me.credits} CR</dd></div>
			</dl>
			<div class="dialog-actions">
				<Button
					class="dialog-primary"
					data-action="build-outpost"
					disabled={!opts?.canOutpost}
					onclick={() => gameStore.build("outpost")}
				>
					BUILD OUTPOST{opts ? ` — ${opts.outpostCost} CR` : ""}
				</Button>
				{#if holding && !holding.starbase}
					<Button
						class="dialog-starbase"
						variant="secondary"
						data-action="build-starbase"
						disabled={!opts?.canStarbase}
						onclick={() => gameStore.build("starbase")}
					>
						RAISE STARBASE{opts ? ` — ${opts.starbaseCost} CR` : ""}
					</Button>
				{/if}
				<Button class="dialog-secondary" variant="secondary" data-action="skip-upgrade" onclick={() => gameStore.skipUpgrade()}>
					DONE
				</Button>
			</div>
		{/if}
	</DialogFrame>
{/if}

<style>
	.dialog-note {
		margin: 0;
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 1.5;
		letter-spacing: 0.03em;
		color: var(--muted-foreground);
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 6px;
		margin: 0;
	}

	.stat {
		display: grid;
		gap: 2px;
		padding: 7px 9px;
		border-radius: 8px;
		background: var(--muted);
		border: 1px solid var(--border);
	}

	/* Full-width row for the multi-value Galaxy rent schedule (REV-2). */
	.stat-wide {
		grid-column: 1 / -1;
	}

	.stat dt {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.stat dd {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
	}

	.dialog-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	:global(.dialog-primary) {
		flex: 1 1 180px;
		background: var(--signal-ion);
		color: var(--primary-foreground);
		box-shadow:
			0 0 14px rgba(75, 225, 255, 0.3),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}

	:global(.dialog-starbase) {
		flex: 1 1 180px;
		border-color: var(--signal-amber);
		color: var(--signal-amber);
	}

	:global(.dialog-secondary) {
		flex: 0 0 auto;
		color: var(--muted-foreground);
	}
</style>