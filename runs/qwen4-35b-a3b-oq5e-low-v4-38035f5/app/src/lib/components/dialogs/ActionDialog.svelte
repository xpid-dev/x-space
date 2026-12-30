<script lang="ts">
	/**
	 * Orbital Operations action dialog — the single mandatory-decision surface for
	 * Milestones 2–3: Buy/Pass sector claims, on-landing Outpost/Starbase construction,
	 * Debt Collection liquidation, and Hostile Takeover offers. One component, four
	 * variants, one 3D depth-settle motion language (app.css `.od-dialog`). Card draws
	 * route to CardDialog instead (3D flip reveal), so this gate never opens over it.
	 *
	 * Decisions are mandatory: Escape and outside-click never dismiss (both paths
	 * preventDefault-ed); the dialog opens only after the ship's arrival beat settles.
	 */
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent } from '$lib/components/ui/dialog';
	import { spaceAt } from '$lib/engine/board';
	import { buildCost, computeRent, isPurchasable, liquidationValue, tierLabel } from '$lib/engine/economy';
	import { game } from '$lib/stores/game.svelte';

	let open = $state(false);

	// Open only once the choreography director reports the arrival beat settled, and only
	// for economy/takeover prompts — `draw` prompts render in CardDialog (flip reveal).
	$effect(() => {
		const current = game.state;
		const kind = current?.prompt?.kind ?? null;
		open =
			current !== null &&
			(kind === 'buy' || kind === 'upgrade' || kind === 'liquidation' || kind === 'takeover') &&
			current.winnerId === null &&
			game.choreo.settled;
	});

	// NOTE: never name this derived `state` — svelte2tsx collides it with the $state rune.
	const match = $derived(game.state);
	const prompt = $derived(match?.prompt ?? null);
	const actor = $derived(
		match ? (match.players[match.currentPlayerIndex] ?? null) : null,
	);

	const buySpace = $derived.by(() => {
		if (!match || prompt?.kind !== 'buy') {
			return null;
		}
		const space = spaceAt(prompt.spaceIndex);
		return space.kind === 'property' || space.kind === 'galaxy' ? space : null;
	});

	const upgradeSpace = $derived.by(() => {
		if (!match || prompt?.kind !== 'upgrade' || !actor) {
			return null;
		}
		const space = spaceAt(prompt.spaceIndex);
		if (space.kind !== 'property') {
			return null;
		}
		const owned = match.ownership[prompt.spaceIndex];
		return owned && owned.ownerId === actor.id ? { space, owned } : null;
	});

	const liquidation = $derived(prompt?.kind === 'liquidation' ? prompt : null);
	const takeover = $derived(prompt?.kind === 'takeover' ? prompt : null);
	const takeoverSpace = $derived(
		takeover ? spaceAt(takeover.spaceIndex) : null,
	);
	const takeoverOwner = $derived(
		match && takeover ? (match.players[takeover.ownerId] ?? null) : null,
	);
	const canTakeover = $derived(
		actor !== null && takeover !== null && actor.credits >= takeover.price,
	);
	const creditor = $derived.by(() => {
		if (!match || !liquidation || liquidation.creditorId === null) {
			return null;
		}
		return match.players[liquidation.creditorId] ?? null;
	});
	const holdings = $derived.by(() => {
		if (!match || !actor) {
			return [];
		}
		return Object.entries(match.ownership)
			.filter(([, owned]) => owned.ownerId === actor.id)
			.map(([key, owned]) => ({ space: spaceAt(Number(key)), owned }))
			.sort((a, b) => a.space.index - b.space.index);
	});
	const canPay = $derived(
		actor !== null && liquidation !== null && actor.credits >= liquidation.debt,
	);
	// The engine withholds unaffordable upgrade prompts (movement.ts); this binding is the
	// UI-level twin of the SETTLE disabled pattern so the control can never be a dead end.
	const canBuild = $derived(
		upgradeSpace !== null &&
			actor !== null &&
			actor.credits >= buildCost(upgradeSpace.space),
	);

	function preventDismiss(event: Event): void {
		event.preventDefault();
	}
</script>

<Dialog bind:open>
	{#if match && actor && prompt}
		<DialogContent
			class="od-dialog w-[min(92vw,430px)] gap-3 p-[clamp(14px,3vw,22px)]"
			showClose={false}
			onEscapeKeydown={preventDismiss}
			onInteractOutside={preventDismiss}
			data-testid="action-dialog"
		>
			{#if prompt.kind === 'buy' && buySpace}
				<header class="dlg-head">
					<span class="dlg-kind">SECTOR CLAIM</span>
					<h2 class="dlg-title" data-testid="dialog-space">{buySpace.name}</h2>
					<span class="dlg-accent" style:--accent={buySpace.ribbonVar}></span>
				</header>
				<p class="dlg-copy">
					{buySpace.kind === 'galaxy'
						? 'Warp gate uncharted — rent scales with the galaxies you control.'
						: 'This sector flies no colors yet. Claim it before a rival does.'}
				</p>
				<div class="dlg-stats font-mono">
					<span class="stat"><span class="stat-label">PRICE</span>{buySpace.price} CR</span>
					<span class="stat"><span class="stat-label">BASE RENT</span>{computeRent({ ...match.ownership, [buySpace.index]: { ownerId: actor.id, outposts: 0, mortgaged: false } }, buySpace.index, match.round)} CR</span>
				</div>
				<footer class="dlg-actions">
					<Button
						variant="outline"
						class="min-h-11 flex-1 tracking-[0.12em]"
						data-testid="dialog-pass"
						onclick={() => game.pass()}
					>
						ENTER AUCTION
					</Button>
					<Button
						class="min-h-11 flex-1 font-bold tracking-[0.12em] shadow-[0_0_16px_rgba(75,225,255,0.35)]"
						data-testid="dialog-claim"
						onclick={() => game.buy()}
					>
						CLAIM · {buySpace.price} CR
					</Button>
				</footer>
			{/if}

			{#if prompt.kind === 'upgrade' && upgradeSpace}
				{@const nextTier = upgradeSpace.owned.outposts + 1}
				<header class="dlg-head">
					<span class="dlg-kind">OUTPOST COMMAND</span>
					<h2 class="dlg-title" data-testid="dialog-space">{upgradeSpace.space.name}</h2>
					<span class="dlg-accent" style:--accent={upgradeSpace.space.ribbonVar}></span>
				</header>
				<p class="dlg-copy">
					{nextTier === 4
						? 'Full color pair held — raise the Starbase citadel and escalate rent.'
						: `Garrison ${upgradeSpace.space.name}: ${tierLabel(nextTier).toLowerCase()} online raises the rent on this sector.`}
				</p>
				<div class="dlg-stats font-mono">
					<span class="stat">
						<span class="stat-label">CURRENT</span>{tierLabel(upgradeSpace.owned.outposts)}
					</span>
					<span class="stat">
						<span class="stat-label">RENT NOW</span>{computeRent(match.ownership, upgradeSpace.space.index, match.round)} CR
					</span>
					<span class="stat">
						<span class="stat-label">COST</span>{buildCost(upgradeSpace.space)} CR
					</span>
				</div>
				<footer class="dlg-actions">
					<Button
						variant="outline"
						class="min-h-11 flex-1 tracking-[0.12em]"
						data-testid="dialog-pass"
						onclick={() => game.pass()}
					>
						PASS
					</Button>
					<Button
						class="min-h-11 flex-1 font-bold tracking-[0.12em] shadow-[0_0_16px_rgba(75,225,255,0.35)]"
						disabled={!canBuild}
						data-testid="dialog-build"
						onclick={() => game.build()}
					>
						{nextTier === 4 ? 'RAISE STARBASE' : `BUILD ${tierLabel(nextTier).toUpperCase()}`} · {buildCost(upgradeSpace.space)} CR
					</Button>
				</footer>
			{/if}

			{#if prompt.kind === 'liquidation' && liquidation}
				<header class="dlg-head dlg-alert">
					<span class="dlg-kind dlg-kind-alert">DEBT COLLECTION</span>
					<h2 class="dlg-title" data-testid="dialog-space">Liquidation required</h2>
					<span class="dlg-accent" style:--accent="var(--signal-crimson)"></span>
				</header>
				<p class="dlg-copy" data-testid="liquidation-copy">
					{creditor
						? `${creditor.name} is owed rent on the sector you docked at.`
						: 'The bank demands settlement.'}
					Short on credits? Decommission Outposts or mortgage sectors — or surrender the fleet.
				</p>
				<div class="dlg-stats font-mono">
					<span class="stat stat-debt"><span class="stat-label">DEBT</span>{liquidation.debt} CR</span>
					<span class="stat"><span class="stat-label">YOUR CREDITS</span>{actor.credits} CR</span>
				</div>
				{#if holdings.length > 0}
					<ul class="holdings" aria-label="Your holdings">
						{#each holdings as holding (holding.space.index)}
							<li class="holding">
								<span class="holding-name">
									{holding.space.name}
									<Badge variant="secondary" class="flex-none px-1.5 py-0 text-[8px] tracking-[0.1em]">
										{holding.owned.mortgaged ? 'MORTGAGED' : tierLabel(holding.owned.outposts)}
									</Badge>
								</span>
								<span class="holding-actions">
									{#if holding.space.kind === 'property' && holding.owned.outposts > 0}
										<Button
											variant="outline"
											size="sm"
											class="min-h-9 px-2 text-[10px] tracking-[0.08em]"
											data-testid={`dialog-sell-${holding.space.index}`}
											onclick={() => game.sell(holding.space.index)}
										>
											SELL +{liquidationValue(buildCost(holding.space))}
										</Button>
									{/if}
									{#if isPurchasable(holding.space) && !holding.owned.mortgaged && holding.owned.outposts === 0}
										<Button
											variant="outline"
											size="sm"
											class="min-h-9 px-2 text-[10px] tracking-[0.08em]"
											data-testid={`dialog-mortgage-${holding.space.index}`}
											onclick={() => game.mortgage(holding.space.index)}
										>
											MORTGAGE +{liquidationValue(holding.space.price)}
										</Button>
									{/if}
								</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="dlg-copy dlg-muted">No holdings left to liquidate, commander.</p>
				{/if}
				<footer class="dlg-actions">
					<Button
						variant="destructive"
						class="min-h-11 flex-1 tracking-[0.1em]"
						data-testid="dialog-bankrupt"
						onclick={() => game.bankrupt()}
					>
						DECLARE BANKRUPTCY
					</Button>
					<Button
						class="min-h-11 flex-1 font-bold tracking-[0.12em]"
						disabled={!canPay}
						data-testid="dialog-pay"
						onclick={() => game.payDebt()}
					>
						SETTLE {liquidation.debt} CR
					</Button>
				</footer>
			{/if}

			{#if prompt.kind === 'takeover' && takeover && takeoverSpace}
				<header class="dlg-head">
					<span class="dlg-kind">HOSTILE TAKEOVER</span>
					<h2 class="dlg-title" data-testid="dialog-space">{takeoverSpace.name}</h2>
					<span class="dlg-accent" style:--accent="var(--signal-amber)"></span>
				</header>
				<p class="dlg-copy">
					{takeoverOwner?.name ?? 'A rival'} flies an un-upgraded charter here. Buy them out at
					2× list price — or decline and pay the standard rent.
				</p>
				<div class="dlg-stats font-mono">
					<span class="stat"><span class="stat-label">LIST</span>{Math.floor(takeover.price / 2)} CR</span>
					<span class="stat"><span class="stat-label">TAKEOVER</span>{takeover.price} CR</span>
					<span class="stat"><span class="stat-label">YOUR CREDITS</span>{actor.credits} CR</span>
				</div>
				<footer class="dlg-actions">
					<Button
						variant="outline"
						class="min-h-11 flex-1 tracking-[0.12em]"
						data-testid="dialog-takeover-decline"
						onclick={() => game.declineTakeover()}
					>
						DECLINE · PAY RENT
					</Button>
					<Button
						class="min-h-11 flex-1 font-bold tracking-[0.12em] shadow-[0_0_16px_rgba(255,184,77,0.35)]"
						disabled={!canTakeover}
						data-testid="dialog-takeover-accept"
						onclick={() => game.acceptTakeover()}
					>
						SEIZE · {takeover.price} CR
					</Button>
				</footer>
			{/if}
		</DialogContent>
	{/if}
</Dialog>

<style>
	.dlg-head {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-right: 18px;
	}

	.dlg-kind {
		font-family: var(--font-mono);
		font-size: clamp(9px, 2.2vw, 11px);
		letter-spacing: 0.3em;
		color: var(--signal-ion);
	}

	.dlg-kind-alert {
		color: var(--signal-crimson);
	}

	.dlg-title {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(17px, 4.4vw, 24px);
		letter-spacing: 0.05em;
		color: var(--foreground);
		line-height: 1.1;
	}

	.dlg-accent {
		display: block;
		height: 2px;
		margin-top: 6px;
		background: linear-gradient(90deg, var(--accent, var(--signal-ion)), transparent 85%);
	}

	.dlg-copy {
		margin: 0;
		font-size: clamp(11px, 2.8vw, 13px);
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.dlg-muted {
		color: var(--micro-foreground);
		font-style: italic;
	}

	.dlg-stats {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.stat {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.7);
		font-size: clamp(10px, 2.5vw, 12px);
		font-weight: 600;
		color: var(--foreground);
	}

	.stat-label {
		font-size: 0.82em;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.stat-debt {
		border-color: color-mix(in srgb, var(--signal-crimson) 55%, var(--border));
		color: var(--signal-crimson);
	}

	.holdings {
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-height: 148px;
		overflow-y: auto;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.holding {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 4px 6px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.55);
	}

	.holding-name {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		font-size: clamp(10px, 2.5vw, 12px);
		color: var(--foreground);
		overflow-wrap: anywhere;
	}

	.holding-actions {
		display: inline-flex;
		gap: 4px;
		flex: none;
	}

	.dlg-actions {
		display: flex;
		gap: 8px;
		margin-top: 2px;
	}
</style>