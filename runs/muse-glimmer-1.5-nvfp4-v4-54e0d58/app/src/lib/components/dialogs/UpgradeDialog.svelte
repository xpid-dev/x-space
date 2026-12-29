<script lang="ts">
	import { Building2, Star } from '@lucide/svelte';
	import { getSpace } from '$lib/engine/board';
	import { nextUpgrade, upgradeCost } from '$lib/engine/economy';
	import type { GameState } from '$lib/engine/types';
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
		onBuild: () => void;
		onSkip: () => void;
		isAiTurn?: boolean;
	}

	let { game, onBuild, onSkip, isAiTurn = false }: Props = $props();

	let pending = $derived(game.pendingAction?.type === 'upgrade' ? game.pendingAction : null);
	let space = $derived(pending ? getSpace(pending.index) : null);
	let ownership = $derived(pending ? game.ownership[pending.index] : undefined);
	let player = $derived(pending ? game.players.find((p) => p.id === pending.playerId) : undefined);
	let tier = $derived(space?.kind === 'property' && ownership ? nextUpgrade(game, space, ownership) : null);
	let cost = $derived(space?.kind === 'property' ? upgradeCost(space) : 0);
</script>

<Dialog open={pending !== null} onOpenChange={() => {}}>
	<DialogContent
		showClose={false}
		data-testid="upgrade-dialog"
		onEscapeKeydown={(e) => e.preventDefault()}
		onInteractOutside={(e) => e.preventDefault()}
	>
		{#if pending && space?.kind === 'property' && ownership && player}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-xl">
					{#if tier === 'starbase'}<Star class="h-5 w-5 text-amber-300" />{:else}<Building2 class="h-5 w-5 text-cyan-300" />{/if}
					Upgrade {space.name}
				</DialogTitle>
				<DialogDescription>
					{#if tier === 'starbase'}
						Your full {space.colorGroup} pair unlocks a <strong class="text-amber-200">Starbase</strong> — the final tier. Rent jumps to {space.rentTiers[4]} CR (doubled with the pair bonus).
					{:else if tier === 'outpost'}
						Build Outpost {ownership.outposts + 1} of 3 for <strong class="text-cyan-200">{cost} CR</strong>.
						Rent rises to {space.rentTiers[ownership.outposts + 1]} CR.
					{:else}
						No upgrade is available right now.
					{/if}
				</DialogDescription>
			</DialogHeader>
			<p class="text-sm text-slate-300">{player.name} has {player.credits} CR · current tier: {ownership.starbase ? 'Starbase' : `${ownership.outposts} Outpost${ownership.outposts === 1 ? '' : 's'}`}</p>
			<DialogFooter>
				<Button variant="outline" class="min-h-11 flex-1 sm:flex-none" disabled={isAiTurn} data-testid="skip-upgrade" onclick={onSkip}>Skip</Button>
				<Button class="min-h-11 flex-1 sm:flex-none" disabled={isAiTurn || tier === null || player.credits < cost} data-testid="build-upgrade" onclick={onBuild}>
					Build {tier === 'starbase' ? 'Starbase' : `Outpost ${ownership.outposts + 1}`} · {cost} CR
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>
