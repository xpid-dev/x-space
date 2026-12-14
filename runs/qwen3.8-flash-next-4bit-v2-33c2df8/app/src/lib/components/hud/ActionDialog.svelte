<script lang="ts">
	import { boardAt } from '$lib/engine/board';
	import {
		buildTierLabel,
		mortgageValue,
		nextBuildCost,
		rentDue,
		takeoverPrice,
		topBuildingLabel,
		topBuildingValue,
	} from '$lib/engine/economy';
	import { Button } from '$lib/components/ui/button';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import * as Dialog from '$lib/components/ui/dialog';
	import { CARD_BY_ID, deckLabel } from '$lib/engine/cards';
	import type { GameSession } from '$lib/stores/session.svelte';
	import type { GameState, Prompt } from '$lib/engine/types';

	let { session, game }: { session: GameSession; game: GameState } = $props();

	/**
	 * `shown` keeps the answered prompt's snapshot alive through the outro
	 * animation (the engine clears `game.prompt` the moment a button is
	 * clicked) while `pending` drives the Root's open state — so the panel
	 * animates IN *and* OUT instead of popping in and vanishing.
	 */
	let shown = $state<Prompt | null>(null);
	$effect(() => {
		const p = game.prompt;
		if (p) shown = p;
	});
	const pending = $derived(game.prompt !== null);

	/** Hotseat rule: Esc/click-outside never answers for the pilot. */
	const block = (e: Event): void => e.preventDefault();

	const money = (n: number): string => n.toLocaleString('en-US');

	/* Narrowed view models — all union math stays in the script layer. */

	const buy = $derived.by(() => {
		const p = shown;
		if (p?.kind !== 'buy') return null;
		const space = boardAt(p.spaceIndex);
		const tiers = 'rentTiers' in space ? space.rentTiers : [];
		const members = 'members' in space ? space.members : [];
		return {
			name: space.name,
			flavor: space.flavor,
			price: 'price' in space ? space.price : 0,
			hint:
				space.type === 'galaxy'
					? "gate rent scales 25–200 ₡ with the owner's warp-gate count."
					: tiers.length > 0
						? `rent tiers ${tiers[0] ?? 0} → ${tiers[tiers.length - 1] ?? 0} ₡${
								members.length > 0 ? ', doubled for a full colour pair.' : '.'
							}`
						: 'sector rules apply.',
		};
	});

	const build = $derived.by(() => {
		const p = shown;
		if (p?.kind !== 'build') return null;
		const space = boardAt(p.spaceIndex);
		const rec = game.properties[p.spaceIndex];
		const pair =
			space.type === 'property' &&
			space.members.length > 0 &&
			space.members.every((m) => game.properties[m]?.ownerId === p.playerId);
		const tierNow = rec?.buildings ?? 0;
		return {
			name: space.name,
			tier: buildTierLabel(game, p.spaceIndex),
			cost: nextBuildCost(game, p.spaceIndex),
			rentNow: rentDue(game, p.spaceIndex),
			preview:
				space.type === 'property'
					? (space.rentTiers[Math.min(tierNow + 1, 4)] ?? 0) * (pair ? 2 : 1)
					: 0,
			pair,
		};
	});

	const takeover = $derived.by(() => {
		const p = shown;
		if (p?.kind !== 'takeover') return null;
		const rec = game.properties[p.spaceIndex];
		const owner = game.players.find((x) => x.id === rec?.ownerId);
		return {
			name: boardAt(p.spaceIndex).name,
			owner: owner?.name ?? 'a rival crew',
			cost: takeoverPrice(game, p.spaceIndex),
			rent: rentDue(game, p.spaceIndex),
		};
	});

	const card = $derived.by(() => {
		const p = shown;
		if (p?.kind !== 'card') return null;
		const def = CARD_BY_ID[p.cardId];
		return def ? { label: deckLabel(def.deck), name: def.name, icon: def.icon, text: def.text } : null;
	});

	const liq = $derived.by(() => {
		const p = shown;
		if (p?.kind !== 'liquidate') return null;
		const debtor = game.players.find((x) => x.id === p.playerId);
		const creditor =
			p.creditorId === null ? undefined : game.players.find((x) => x.id === p.creditorId);
		const holdings = Object.entries(game.properties)
			.filter(([, rec]) => rec.ownerId === p.playerId)
			.map(([idx, rec]) => {
				const i = Number(idx);
				return {
					index: i,
					name: boardAt(i).name,
					sellLabel:
						rec.buildings > 0
							? `Scrap ${topBuildingLabel(game, i)} +${money(topBuildingValue(game, i))} ₡`
							: null,
					mortgageLabel: rec.mortgaged
						? null
						: `Mortgage +${money(mortgageValue(game, i))} ₡${
								rec.buildings > 0 ? ' (scraps towers)' : ''
							}`,
				};
			});
		return {
			debt: p.debt,
			debtorName: debtor?.name ?? 'A crew',
			creditorName: creditor?.name ?? 'the bank',
			credits: debtor?.credits ?? 0,
			holdings,
			canPay: (debtor?.credits ?? 0) >= p.debt,
		};
	});
</script>

<Dialog.Root open={pending}>
	<Dialog.Content
		class="dlg-panel z-[60] w-[min(92vw,26rem)] gap-3"
		showClose={false}
		onEscapeKeydown={block}
		onInteractOutside={block}
		data-testid="action-dialog"
	>
		{#if buy}
			<Dialog.Header>
				<Dialog.Title>Claim {buy.name}</Dialog.Title>
				<Dialog.Description>
					{buy.flavor} Deed price {money(buy.price)} ₡ — {buy.hint}
				</Dialog.Description>
			</Dialog.Header>
			<p class="fine">Passing keeps the deed on the open market — it can be bought later.</p>
			<Dialog.Footer>
				<Button variant="secondary" size="sm" data-testid="dialog-pass" onclick={() => session.pass()}>
					Pass
				</Button>
				<Button size="sm" data-testid="dialog-buy" onclick={() => session.buy()}>
					Buy — {money(buy.price)} ₡
				</Button>
			</Dialog.Footer>
		{:else if build}
			<Dialog.Header>
				<Dialog.Title>Develop {build.name}</Dialog.Title>
				<Dialog.Description>
					Your estate — on-landing bonus: build now or skip. {build.tier} costs
					{money(build.cost)} ₡ and raises the rent this tile would charge from
					{money(build.rentNow)} ₡ to {money(build.preview)} ₡{build.pair
						? ' (×2 — full pair pays double)'
						: ''}.
				</Dialog.Description>
			</Dialog.Header>
			<Dialog.Footer>
				<Button
					variant="secondary"
					size="sm"
					data-testid="dialog-skip"
					onclick={() => session.declineBuild()}
				>
					Skip
				</Button>
				<Button size="sm" data-testid="dialog-build" onclick={() => session.build()}>
					Build {build.tier} — {money(build.cost)} ₡
				</Button>
			</Dialog.Footer>
		{:else if takeover}
			<Dialog.Header>
			<Dialog.Title>Hostile Takeover — {takeover.name}</Dialog.Title>
			<Dialog.Description>
				{takeover.owner} holds {takeover.name} unguarded (no towers). Annex the deed outright for
				{money(takeover.cost)} ₡ — double base price, paid straight to {takeover.owner} — or pay
				the usual {money(takeover.rent)} ₡ rent and leave the deed in enemy hands.
			</Dialog.Description>
		</Dialog.Header>
		<p class="fine">Hostile Takeover is off unless toggled at Setup. Fortified estates are never takeable — they just charge rent.</p>
		<Dialog.Footer>
			<Button variant="secondary" size="sm" data-testid="dialog-rent" onclick={() => session.payRent()}>
				Pay rent {money(takeover.rent)} ₡
			</Button>
			<Button size="sm" data-testid="dialog-takeover" onclick={() => session.takeover()}>
				Annex deed — {money(takeover.cost)} ₡
			</Button>
		</Dialog.Footer>
		{:else if card}
			<Dialog.Header>
			<Dialog.Title>{card.label} · {card.name}</Dialog.Title>
			<Dialog.Description>
				<span class="glyph" aria-hidden="true">{card.icon}</span>
				{card.text} Effect applied — the dialog only keeps the memory.
			</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button size="sm" data-testid="dialog-continue" onclick={() => session.continueCard()}>
				Continue ▶
			</Button>
		</Dialog.Footer>
		{:else if liq}
			<Dialog.Header>
				<Dialog.Title>Insolvent — liquidate or surrender</Dialog.Title>
				<Dialog.Description>
					{liq.debtorName} owes {money(liq.debt)} ₡ rent to {liq.creditorName} but holds only
					{money(liq.credits)} ₡. Sell towers or mortgage deeds (50 % of value), or strike the
					colours.
				</Dialog.Description>
			</Dialog.Header>
			{#if liq.holdings.length > 0}
				<ScrollArea class="max-h-[34vh] rounded-md border border-border/60">
					<ul class="holdings">
						{#each liq.holdings as holding (holding.index)}
							<li>
								<span class="deed">{holding.name}</span>
								{#if holding.sellLabel !== null}
									<Button
										variant="ghost"
										size="sm"
										data-testid={`sell-${holding.index}`}
										onclick={() => session.sellBuilding(holding.index)}
									>
										{holding.sellLabel}
									</Button>
								{/if}
								{#if holding.mortgageLabel !== null}
									<Button
										variant="ghost"
										size="sm"
										data-testid={`mortgage-${holding.index}`}
										onclick={() => session.mortgage(holding.index)}
									>
										{holding.mortgageLabel}
									</Button>
								{/if}
							</li>
						{/each}
					</ul>
				</ScrollArea>
			{/if}
			<Dialog.Footer>
				<Button
					variant="destructive"
					size="sm"
					data-testid="dialog-bust"
					onclick={() => session.declareBankruptcy()}
				>
					Declare bankruptcy
				</Button>
				<Button size="sm" data-testid="dialog-pay" disabled={!liq.canPay} onclick={() => session.payDebt()}>
					Pay rent {money(liq.debt)} ₡
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<style>
	.fine {
		font-family: var(--font-data);
		font-size: 0.68rem;
		line-height: 1.5;
		color: var(--muted-foreground);
	}
	.glyph {
		color: var(--primary);
	}
	.holdings {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.45rem 0.55rem;
		font-family: var(--font-data);
		font-size: 0.68rem;
	}
	.holdings li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.3rem 0.45rem;
		padding-block: 0.16rem;
	}
	.deed {
		font-weight: 700;
		letter-spacing: 0.06em;
		color: color-mix(in oklab, var(--foreground) 85%, transparent);
	}
</style>
