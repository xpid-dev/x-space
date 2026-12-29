<script lang="ts">
	import { AlertTriangle, Building2, Star } from '@lucide/svelte';
	import { getSpace } from '$lib/engine/board';
	import { mortgageValue, sellRefund } from '$lib/engine/economy';
	import type { GameState, Ownership } from '$lib/engine/types';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from '$lib/components/ui/dialog';

	interface Props {
		game: GameState;
		onSell: (index: number) => void;
		onMortgage: (index: number) => void;
		onBankrupt: () => void;
		isAiTurn?: boolean;
	}

	let { game, onSell, onMortgage, onBankrupt, isAiTurn = false }: Props = $props();

	let pending = $derived(game.pendingAction?.type === 'liquidation' ? game.pendingAction : null);
	let debtor = $derived(pending ? game.players.find((p) => p.id === pending.playerId) : undefined);
	let creditor = $derived(pending ? game.players.find((p) => p.id === pending.creditorId) : undefined);
	let assets = $derived(
		pending
			? Object.entries(game.ownership)
					.filter((entry): entry is [string, Ownership] => entry[1] !== undefined && entry[1].ownerId === pending.playerId)
					.map(([index, ownership]) => ({ index: Number(index), ownership }))
					.sort((a, b) => a.index - b.index)
			: [],
	);
</script>

<Dialog open={pending !== null} onOpenChange={() => {}}>
	<DialogContent
		showClose={false}
		data-testid="liquidation-dialog"
		class="max-h-[90dvh] overflow-y-auto"
		onEscapeKeydown={(e) => e.preventDefault()}
		onInteractOutside={(e) => e.preventDefault()}
	>
		{#if pending && debtor && creditor}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-xl text-red-300">
					<AlertTriangle class="h-5 w-5" /> Liquidation
				</DialogTitle>
				<DialogDescription>
					{debtor.name} landed on {getSpace(pending.index).name} and owes <strong class="text-red-200">{pending.amount} CR</strong> to {creditor.name},
					but only has {debtor.credits} CR. Sell upgrades for 50% of build cost or mortgage
					unbuilt property for half its price. The debt settles automatically once covered.
				</DialogDescription>
			</DialogHeader>
			{#if assets.length === 0}
				<p class="text-sm text-slate-300">No assets to liquidate.</p>
			{:else}
				<ul class="flex flex-col gap-2">
					{#each assets as asset (asset.index)}
						{@const space = getSpace(asset.index)}
						<li class="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-sm">
							<span class="font-semibold">{space.name}</span>
							{#if asset.ownership.mortgaged}
								<Badge variant="secondary">Mortgaged</Badge>
							{:else if asset.ownership.starbase}
								<Badge class="gap-1"><Star class="h-3 w-3" /> Starbase</Badge>
							{:else if asset.ownership.outposts > 0}
								<Badge class="gap-1"><Building2 class="h-3 w-3" /> {asset.ownership.outposts} Outpost{asset.ownership.outposts === 1 ? '' : 's'}</Badge>
							{/if}
							<span class="ml-auto flex flex-wrap gap-2">
								{#if space.kind === 'property' && !asset.ownership.mortgaged && (asset.ownership.starbase || asset.ownership.outposts > 0)}
									<Button size="sm" variant="secondary" class="min-h-11" disabled={isAiTurn} data-testid="sell-upgrade-{asset.index}" onclick={() => onSell(asset.index)}>
										Sell upgrade +{sellRefund(space)} CR
									</Button>
								{/if}
								{#if (space.kind === 'property' || space.kind === 'galaxy') && !asset.ownership.mortgaged && !asset.ownership.starbase && asset.ownership.outposts === 0}
									<Button size="sm" variant="outline" class="min-h-11" disabled={isAiTurn} data-testid="mortgage-{asset.index}" onclick={() => onMortgage(asset.index)}>
										Mortgage +{mortgageValue(space)} CR
									</Button>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			<DialogFooter>
				<Button variant="destructive" class="min-h-11 w-full" disabled={isAiTurn} data-testid="declare-bankruptcy" onclick={onBankrupt}>
					Declare Bankruptcy — give {creditor.name} my remaining {debtor.credits} CR
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>
