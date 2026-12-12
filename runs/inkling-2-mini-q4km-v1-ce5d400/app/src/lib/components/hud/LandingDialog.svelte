<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogHeader,
		DialogTitle,
		DialogFooter,
	} from '$lib/components/ui/dialog';
	import { getSpace } from '$lib/engine/board';
	import { HOSTILE_TAKEOVER_MULTIPLIER } from '$lib/engine/game';
	import {
		upgradeCost,
		upgradeLabel,
		getActivePlayer,
		mortgageRefund,
		totalUpgradeRefund,
	} from '$lib/engine/game';
	import { isGalaxy, isProperty, type GameState, type PropertySpace } from '$lib/engine/types';
	import { Coins, Hammer, House, Landmark, PiggyBank, AlertTriangle, Vault, Swords } from '@lucide/svelte';
	import { cn } from '$lib/utils';

	let {
		game,
		onBuy,
		onPass,
		onBuild,
		onSkip,
		onSellAll,
		onMortgage,
		onBankrupt,
	onTakeover,
	onPassTakeover,
	}: {
		game: GameState;
		onBuy: () => void;
		onPass: () => void;
		onBuild: () => void;
		onSkip: () => void;
		onSellAll: () => void;
		onMortgage: (spaceIndex: number) => void;
		onBankrupt: () => void;
		onTakeover: () => void;
		onPassTakeover: () => void;
	} = $props();

	const pending = $derived(game.pendingInteraction);
	const active = $derived(getActivePlayer(game));
	const isOpen = $derived(pending !== null && pending.kind !== 'card');
	const space = $derived(
		pending && pending.kind !== 'card' ? getSpace(pending.spaceIndex) : null,
	);

	/* Buy view */
	const buySpace = $derived(pending?.kind === 'buy' && space && (isProperty(space) || isGalaxy(space)) ? space : null);
	const buyPrice = $derived(buySpace ? buySpace.price : 0);
	const buyAffordable = $derived(buySpace ? active.credits >= buyPrice : false);

	/* Upgrade view */
	const upgradeSpace = $derived(pending?.kind === 'upgrade' && space && isProperty(space) ? space : null);
	const upgradeOwnership = $derived(upgradeSpace ? game.properties[upgradeSpace.index] : null);
	const nextTier = $derived(upgradeOwnership ? upgradeOwnership.upgrades + 1 : 1);
	const nextCost = $derived(upgradeCost(nextTier));
	const buildEnabled = $derived(!!upgradeSpace && active.credits >= nextCost);
	const starbaseRequiresPair = $derived(nextTier === 4);

	/* Hostile takeover view */
	const hostile = $derived(pending?.kind === 'hostile-takeover' ? pending : null);
	const hostileSpace = $derived(hostile ? getSpace(hostile.spaceIndex) : null);
	const hostileSeller = $derived(
		hostile ? game.players.find((p) => p.id === hostile.sellerId) : null,
	);
	const hostileAmount = $derived(hostile ? hostile.amount : 0);
	const hostileAffordable = $derived(hostile ? active.credits >= hostileAmount : false);

	/* Liquidation view */
	const liquidate = $derived(pending?.kind === 'liquidate' ? pending : null);
	const liquidateSpace = $derived(liquidate?.kind === 'liquidate' && space ? space : null);
	const creditor = $derived(
		liquidate ? game.players.find((p) => p.id === liquidate.creditorId) : null,
	);
	const shortfall = $derived(liquidate ? Math.max(0, liquidate.rent - active.credits) : 0);
	const refundableUpgrades = $derived.by(() => {
		let count = 0;
		for (const own of Object.values(game.properties)) {
			if (own.ownerId !== active.id) continue;
			count += own.upgrades;
		}
		return { total: totalUpgradeRefund(game, active.id), count };
	});
	const mortgageable = $derived.by(() => {
		const list: { spaceIndex: number; name: string; refund: number }[] = [];
		for (const [keyStr, own] of Object.entries(game.properties)) {
			if (own.ownerId !== active.id || own.mortgaged) continue;
			const spaceIndex = Number(keyStr);
			const s = getSpace(spaceIndex);
			if (!isProperty(s) && !isGalaxy(s)) continue;
			list.push({ spaceIndex, name: s.name, refund: mortgageRefund(s) });
		}
		return list;
	});
</script>

<Dialog open={isOpen}>
	<DialogContent showClose={false} class="sm:max-w-md" data-testid="landing-dialog">
		{#if buySpace}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2">
					{#if isProperty(buySpace)}
						<House class="size-5 text-primary" aria-hidden="true" />
					{:else}
						<Vault class="size-5 text-amber-300" aria-hidden="true" />
					{/if}
					{buySpace.name}
				</DialogTitle>
				<DialogDescription>
					{#if isProperty(buySpace)}
						{buySpace.groupName} · {buyPrice} CR
					{:else}
						Warp Gate · {buyPrice} CR
					{/if}
				</DialogDescription>
			</DialogHeader>

			<div class="flex flex-col gap-3 py-2">
				<div class="flex items-center justify-between rounded-lg border border-border/60 bg-secondary/40 px-3 py-2 text-sm">
					<span class="inline-flex items-center gap-1.5 text-muted-foreground">
						<Coins class="size-4 text-primary" aria-hidden="true" /> Your credits
					</span>
					<span class="font-semibold text-foreground" data-testid="buy-credits">{active.credits} CR</span>
				</div>
				{#if !buyAffordable}
					<p class="flex items-center gap-1.5 text-xs text-destructive">
						<AlertTriangle class="size-3.5" aria-hidden="true" />
						Not enough credits to buy this space.
					</p>
				{:else}
					<p class="text-xs text-muted-foreground">
						{#if isGalaxy(buySpace)}
							Galaxy rents double with every additional Galaxy owned.
						{:else}
							Holding both spaces in the {buySpace.groupName} pair doubles the base rent.
						{/if}
					</p>
				{/if}
			</div>

			<DialogFooter class="flex-col gap-2 sm:flex-row sm:justify-end">
				<Button type="button" variant="outline" onclick={onPass} data-testid="pass-property-button">
					Pass
				</Button>
				<Button
					type="button"
					disabled={!buyAffordable}
					onclick={onBuy}
					data-testid="buy-property-button"
				>
					<Coins class="size-4" aria-hidden="true" />
					Buy · {buyPrice} CR
				</Button>
			</DialogFooter>
		{:else if upgradeSpace}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2">
					<Hammer class="size-5 text-primary" aria-hidden="true" />
					Build {upgradeLabel(nextTier)}
				</DialogTitle>
				<DialogDescription>
					{upgradeSpace.name} · current tier {upgradeOwnership?.upgrades ?? 0} → {nextTier}
				</DialogDescription>
			</DialogHeader>

			<div class="flex flex-col gap-3 py-2">
				<div class="flex items-center justify-between rounded-lg border border-border/60 bg-secondary/40 px-3 py-2 text-sm">
					<span class="inline-flex items-center gap-1.5 text-muted-foreground">
						<PiggyBank class="size-4 text-primary" aria-hidden="true" /> Cost
					</span>
					<span class="font-semibold text-foreground">{nextCost} CR</span>
				</div>
				<div class="flex items-center justify-between rounded-lg border border-border/60 bg-secondary/40 px-3 py-2 text-sm">
					<span class="inline-flex items-center gap-1.5 text-muted-foreground">
						<Coins class="size-4 text-primary" aria-hidden="true" /> Your credits
					</span>
					<span class={cn('font-semibold', active.credits >= nextCost ? 'text-foreground' : 'text-destructive')}>
						{active.credits} CR
					</span>
				</div>
				{#if starbaseRequiresPair}
					<p class="flex items-center gap-1.5 text-xs text-emerald-300">
						<span class="inline-block size-1.5 rounded-full bg-emerald-400"></span>
						Full {upgradeSpace.groupName} pair owned — Starbase unlocked.
					</p>
				{:else}
					<p class="text-xs text-muted-foreground">
						Outpost tier — no color pair required.
					</p>
				{/if}
				{#if !buildEnabled && active.credits < nextCost}
					<p class="flex items-center gap-1.5 text-xs text-destructive">
						<AlertTriangle class="size-3.5" aria-hidden="true" />
						Not enough credits for the next build.
					</p>
				{/if}
			</div>

			<DialogFooter class="flex-col gap-2 sm:flex-row sm:justify-end">
				<Button type="button" variant="outline" onclick={onSkip} data-testid="skip-upgrade-button">
					Skip
				</Button>
				<Button
					type="button"
					disabled={!buildEnabled}
					onclick={onBuild}
					data-testid="build-upgrade-button"
				>
					<Hammer class="size-4" aria-hidden="true" />
					Build · {nextCost} CR
				</Button>
			</DialogFooter>
		{:else if hostileSpace && hostile}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-rose-300">
					<Swords class="size-5" aria-hidden="true" />
					Hostile Takeover
				</DialogTitle>
				<DialogDescription>
					Buy <strong>{hostileSpace.name}</strong> from {hostileSeller?.name ?? 'the owner'} at
					{HOSTILE_TAKEOVER_MULTIPLIER}× base price ({hostileAmount} CR).
				</DialogDescription>
			</DialogHeader>

			<div class="flex flex-col gap-2 py-1">
				<div class="grid grid-cols-3 gap-2 text-center">
					<div class="rounded-lg border border-border/60 bg-secondary/40 p-2">
						<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Price</p>
						<p class="font-bold text-rose-300">{hostileAmount} CR</p>
					</div>
					<div class="rounded-lg border border-border/60 bg-secondary/40 p-2">
						<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Rent</p>
						<p class="font-bold text-foreground">{hostile.rent} CR</p>
					</div>
					<div class="rounded-lg border border-border/60 bg-secondary/40 p-2">
						<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Credits</p>
						<p class={cn('font-bold', hostileAffordable ? 'text-foreground' : 'text-destructive')}>
							{active.credits} CR
						</p>
					</div>
				</div>
				{#if !hostileAffordable}
					<p class="flex items-center gap-1.5 text-xs text-destructive">
						<AlertTriangle class="size-3.5" aria-hidden="true" />
						Not enough credits to take over — pass and pay rent instead.
					</p>
				{:else}
					<p class="text-xs text-muted-foreground">
						{hostileSeller?.name ?? 'The owner'} receives the payment; the space changes hands
						with no upgrades. Passing instead means paying the normal rent each landing.
					</p>
				{/if}
			</div>

			<DialogFooter class="flex-col gap-2 sm:flex-row sm:justify-end">
				<Button type="button" variant="outline" onclick={onPassTakeover} data-testid="pass-takeover-button">
					Pass — pay {hostile.rent} CR rent
				</Button>
				<Button
					type="button"
					variant="destructive"
					disabled={!hostileAffordable}
					onclick={onTakeover}
					data-testid="takeover-property-button"
				>
					<Swords class="size-4" aria-hidden="true" />
					Take over · {hostileAmount} CR
				</Button>
			</DialogFooter>
		{:else if liquidateSpace && liquidate}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-destructive">
					<AlertTriangle class="size-5" aria-hidden="true" />
					Liquidation required
				</DialogTitle>
				<DialogDescription>
					{active.name} cannot cover {liquidate.rent} CR rent on {liquidateSpace.name}
					(owed to {creditor?.name ?? 'the owner'}).
				</DialogDescription>
			</DialogHeader>

			<div class="flex flex-col gap-2 py-1">
				<div class="grid grid-cols-3 gap-2 text-center">
					<div class="rounded-lg border border-border/60 bg-secondary/40 p-2">
						<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Rent</p>
						<p class="font-bold text-foreground">{liquidate.rent} CR</p>
					</div>
					<div class="rounded-lg border border-border/60 bg-secondary/40 p-2">
						<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Credits</p>
						<p class="font-bold text-foreground">{active.credits} CR</p>
					</div>
					<div class="rounded-lg border border-border/60 bg-secondary/40 p-2">
						<p class="text-[10px] uppercase tracking-widest text-muted-foreground">Short</p>
						<p class="font-bold text-destructive">{shortfall} CR</p>
					</div>
				</div>

				<Button
					type="button"
					variant="outline"
					disabled={refundableUpgrades.count === 0}
					onclick={onSellAll}
					class="w-full"
					data-testid="sell-upgrades-button"
				>
					<Hammer class="size-4" aria-hidden="true" />
					Sell all upgrades (+{refundableUpgrades.total} CR)
				</Button>

				{#if mortgageable.length > 0}
					<div class="overflow-y-auto rounded-lg border border-border/60 bg-secondary/20 p-2" style="max-height: 110px;">
						<p class="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
							Mortgage a space (50% of price)
						</p>
						<div class="flex flex-col gap-1">
							{#each mortgageable as item (item.spaceIndex)}
								<button
									type="button"
									class="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-card/60 px-2.5 py-1.5 text-left text-xs transition-colors hover:border-primary/60 hover:bg-accent"
									onclick={() => onMortgage(item.spaceIndex)}
									data-testid={`mortgage-${item.spaceIndex}`}
								>
									<span class="inline-flex items-center gap-1.5 font-medium text-foreground">
										<Landmark class="size-3.5 text-amber-300" aria-hidden="true" />
										{item.name}
									</span>
									<span class="font-semibold text-emerald-300">+{item.refund} CR</span>
								</button>
							{/each}
						</div>
					</div>
				{:else}
					<p class="text-xs text-muted-foreground">No spaces to mortgage.</p>
				{/if}

				<Button
					type="button"
					variant="destructive"
					class="w-full"
					onclick={onBankrupt}
					data-testid="bankrupt-button"
				>
					<AlertTriangle class="size-4" aria-hidden="true" />
					Go bankrupt — transfer {active.credits} CR and release all spaces
				</Button>
			</div>
		{/if}
	</DialogContent>
</Dialog>
