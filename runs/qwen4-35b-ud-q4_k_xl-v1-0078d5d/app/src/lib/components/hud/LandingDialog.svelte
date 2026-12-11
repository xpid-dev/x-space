<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import {
		Content,
		Description,
		Footer,
		Header,
		Root as Dialog,
		Title,
	} from '$lib/components/ui/dialog';
	import { getSpace } from '$lib/engine/board';
	import {
		computeRent,
		getBuyableSpace,
		HOSTILE_TAKEOVER_MULTIPLIER,
		MAX_OUTPOSTS,
		nextUpgradeOffer,
	} from '$lib/engine/game';
	import {
		acceptTakeoverAction,
		buildUpgradeAction,
		buyPropertyAction,
		declineTakeoverAction,
		gameState,
		passPurchaseAction,
		skipUpgradeAction,
	} from '$lib/stores/game.svelte';

	const state = $derived(gameState());
	const pending = $derived(state.pending);
	const active = $derived(state.players[state.currentPlayerIndex]);
	const open = $derived(pending !== null && pending.kind !== 'liquidation');

	const buySpace = $derived(
		pending?.kind === 'buy' ? getBuyableSpace(pending.spaceIndex) : null
	);
	const upgradeSpace = $derived(
		pending?.kind === 'upgrade' ? getSpace(pending.spaceIndex) : null
	);
	const takeover = $derived(pending?.kind === 'takeover' ? pending : null);
	const takeoverSpace = $derived(takeover ? getBuyableSpace(takeover.spaceIndex) : null);
	const takeoverOwner = $derived(
		takeover ? state.players[state.ownership[takeover.spaceIndex].owner] : null
	);
	const takeoverRent = $derived(takeover ? computeRent(state, takeover.spaceIndex) : 0);
	const offer = $derived(
		pending?.kind === 'upgrade' ? nextUpgradeOffer(state, pending.spaceIndex) : null
	);
	const upgradeRecord = $derived(
		pending?.kind === 'upgrade' ? state.ownership[pending.spaceIndex] : undefined
	);

	const canBuy = $derived(buySpace !== null && active.credits >= buySpace.price);
	const canBuild = $derived(offer !== null && active.credits >= offer.cost);
	const canTakeover = $derived(takeover !== null && active.credits >= takeover.price);
</script>

<!-- Modal purchase / upgrade prompt — cannot be dismissed without deciding. -->
<Dialog {open} onOpenChange={() => {}}>
	{#if buySpace}
		<Content showClose={false} class="max-w-sm" data-testid="purchase-dialog">
			<Header>
				<Title>Claim {buySpace.name}?</Title>
				<Description>
					{buySpace.kind === 'galaxy' ? 'An unclaimed Galaxy' : 'An unclaimed world'} —
					price {buySpace.price}¢. Your balance: {active.credits}¢.
				</Description>
			</Header>
			<Footer>
				<Button variant="outline" onclick={passPurchaseAction} data-testid="pass-button">
					Pass
				</Button>
				<Button onclick={buyPropertyAction} disabled={!canBuy} data-testid="buy-button">
					Buy — {buySpace.price}¢
				</Button>
			</Footer>
		</Content>
	{:else if upgradeSpace && offer}
		<Content showClose={false} class="max-w-sm" data-testid="upgrade-dialog">
			<Header>
				<Title>
					Build on {upgradeSpace.name}
				</Title>
				<Description>
					{#if offer.kind === 'outpost'}
						Outpost {String((upgradeRecord?.outposts ?? 0) + 1)}/{MAX_OUTPOSTS} — cost
						{offer.cost}¢. Your balance: {active.credits}¢.
					{:else}
						Starbase (tier {MAX_OUTPOSTS + 1}) — cost {offer.cost}¢. Your balance:
						{active.credits}¢.
					{/if}
				</Description>
			</Header>
			<Footer>
				<Button variant="outline" onclick={skipUpgradeAction} data-testid="skip-upgrade-button">
					Skip
				</Button>
				<Button onclick={buildUpgradeAction} disabled={!canBuild} data-testid="build-button">
					Build {offer.kind === 'starbase' ? 'Starbase' : 'Outpost'} — {offer.cost}¢
				</Button>
			</Footer>
		</Content>
	{:else if takeoverSpace && takeover && takeoverOwner}
		<Content showClose={false} class="max-w-sm" data-testid="takeover-dialog">
			<Header>
				<Title>Hostile Takeover — {takeoverSpace.name}</Title>
				<Description>
					{takeoverOwner.name} controls the un-upgraded world. Seize it for
					{takeover.price}¢ ({HOSTILE_TAKEOVER_MULTIPLIER}× base price), or pay
					{takeoverRent}¢ rent instead. Your balance: {active.credits}¢.
				</Description>
			</Header>
			<Footer>
				<Button
					variant="outline"
					onclick={declineTakeoverAction}
					data-testid="decline-takeover-button"
				>
					Pay Rent — {takeoverRent}¢
				</Button>
				<Button
					onclick={acceptTakeoverAction}
					disabled={!canTakeover}
					data-testid="takeover-button"
				>
					Take Over — {takeover.price}¢
				</Button>
			</Footer>
		</Content>
	{/if}
</Dialog>