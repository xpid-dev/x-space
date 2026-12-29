<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "$lib/components/ui/dialog";
	import { auctionMinimumBid } from "$lib/engine/auction-rules";
	import { BOARD } from "$lib/engine/board";
	import { tradeSideEmpty } from "$lib/engine/trading";
	import type { GameState, TradeOffer, TradeSide } from "$lib/engine/types";

	interface DraftSide {
		credits: number;
		spaceIndexes: number[];
		escapeThrusters: number;
	}

	let {
		game,
		locked,
		composer = false,
		onBid,
		onDrop,
		onPropose,
		onAccept,
		onDecline,
		onCloseComposer,
	}: {
		game: GameState;
		locked: boolean;
		composer?: boolean;
		onBid: (amount: number) => void;
		onDrop: () => void;
		onPropose: (offer: TradeOffer) => void;
		onAccept: () => void;
		onDecline: () => void;
		onCloseComposer: () => void;
	} = $props();

	let customBid = $state<number | null>(null);
	let recipientId = $state<number | null>(null);
	let proposerSide = $state<DraftSide>({ credits: 0, spaceIndexes: [], escapeThrusters: 0 });
	let recipientSide = $state<DraftSide>({ credits: 0, spaceIndexes: [], escapeThrusters: 0 });
	const offerEmpty = $derived(tradeSideEmpty(proposerSide) && tradeSideEmpty(recipientSide));
	const recipientOptions = $derived(
		game.players.filter(
			(player) =>
				player.id !== game.players[game.currentPlayerIndex]?.id && !player.bankrupt,
		),
	);
	const selectedRecipientId = $derived(
		recipientId !== null && recipientOptions.some((player) => player.id === recipientId)
			? recipientId
			: (recipientOptions[0]?.id ?? null),
	);

	function selectRecipient(id: number): void {
		recipientId = id;
		recipientSide = { credits: 0, spaceIndexes: [], escapeThrusters: 0 };
	}

	function toggleAsset(side: "proposer" | "recipient", spaceIndex: number, checked: boolean): void {
		const current = side === "proposer" ? proposerSide : recipientSide;
		const spaceIndexes = checked
			? [...current.spaceIndexes, spaceIndex]
			: current.spaceIndexes.filter((index) => index !== spaceIndex);
		if (side === "proposer") proposerSide = { ...current, spaceIndexes };
		else recipientSide = { ...current, spaceIndexes };
	}

	function makeOffer(): TradeOffer {
		if (selectedRecipientId === null) throw new RangeError("Choose a solvent recipient");
		return {
			proposerId: game.players[game.currentPlayerIndex].id,
			recipientId: selectedRecipientId,
			proposerSide: {
				credits: proposerSide.credits,
				spaceIndexes: [...proposerSide.spaceIndexes],
				escapeThrusters: proposerSide.escapeThrusters,
			},
			recipientSide: {
				credits: recipientSide.credits,
				spaceIndexes: [...recipientSide.spaceIndexes],
				escapeThrusters: recipientSide.escapeThrusters,
			},
		};
	}

	function sideSummary(side: TradeSide): string {
		const assets = side.spaceIndexes.map((index) => BOARD[index]?.name ?? `Space ${index}`);
		return [
			`${side.credits} CR`,
			assets.length > 0 ? assets.join(", ") : null,
			side.escapeThrusters > 0 ? `${side.escapeThrusters} Escape Thruster card` : null,
		]
			.filter((part): part is string => part !== null)
			.join(" · ");
	}
</script>

{#if game.phase.status === "auction"}
	{@const phase = game.phase}
	{@const space = BOARD[phase.spaceIndex]}
	{@const actor = game.players.find((player) => player.id === phase.actorId)}
	{@const highest = phase.bidderId === null ? null : game.players.find((player) => player.id === phase.bidderId)}
	<div class="auction-dialog" data-testid="auction-dialog">
		<DialogHeader>
			<DialogTitle>Orbital Auction · {space.name}</DialogTitle>
			<DialogDescription>
				{actor?.name ?? "Player"} must bid or drop out. The landing player keeps the original roll; the highest bidder pays atomically.
			</DialogDescription>
		</DialogHeader>
		<div class="dialog-facts">
			<span>Opening / next bid <strong>{auctionMinimumBid(game)} CR</strong></span>
			<span>Highest bid <strong>{phase.highestBid > 0 ? `${phase.highestBid} CR · ${highest?.name ?? "Player"}` : "None yet"}</strong></span>
			<span>Bidders <strong>{phase.bidders.length - phase.dropped.length} active</strong></span>
		</div>
		<div class="auction-entry">
			<label for="auction-amount">Custom bid (CR)</label>
			<input
				id="auction-amount"
				data-testid="auction-amount"
				type="number"
				min={auctionMinimumBid(game)}
				max={actor?.credits ?? 0}
				step="1"
				value={customBid ?? auctionMinimumBid(game)}
				oninput={(event) => (customBid = event.currentTarget.valueAsNumber)}
				disabled={locked}
			/>
		</div>
		<DialogFooter>
			<Button data-testid="auction-drop" variant="outline" onclick={onDrop} disabled={locked}>Drop Out</Button>
			<Button data-testid="auction-quick-bid" variant="secondary" onclick={() => onBid(auctionMinimumBid(game))} disabled={locked}>
				Quick Bid · {auctionMinimumBid(game)} CR
			</Button>
			<Button data-testid="auction-bid" onclick={() => onBid(customBid ?? auctionMinimumBid(game))} disabled={locked}>
				Place Bid
			</Button>
		</DialogFooter>
	</div>
{:else if game.phase.status === "trade"}
	{@const offer = game.phase.offer}
	{@const proposer = game.players.find((player) => player.id === offer.proposerId)}
	{@const recipient = game.players.find((player) => player.id === offer.recipientId)}
	<div class="trade-review" data-testid="trade-review">
		<DialogHeader>
			<DialogTitle>Trade Offer Review</DialogTitle>
			<DialogDescription>{proposer?.name ?? "Player"} proposes this exchange to {recipient?.name ?? "Player"}.</DialogDescription>
		</DialogHeader>
		<div class="trade-review-grid">
			<div><h3>{proposer?.name ?? "Proposer"} gives</h3><p>{sideSummary(offer.proposerSide)}</p></div>
			<div><h3>{recipient?.name ?? "Recipient"} gives</h3><p>{sideSummary(offer.recipientSide)}</p></div>
		</div>
		<p class="dialog-continuation">Accepting transfers every listed asset, credit, and card in one atomic transition. Upgraded assets and Starbase-breaking exchanges are not allowed.</p>
		<DialogFooter>
			<Button data-testid="decline-trade" variant="outline" onclick={onDecline} disabled={locked}>Decline</Button>
			<Button data-testid="accept-trade" onclick={onAccept} disabled={locked}>Accept Trade</Button>
		</DialogFooter>
	</div>
{:else if composer && game.phase.status === "awaiting-roll"}
	{@const proposer = game.players[game.currentPlayerIndex]}
	<div class="trade-composer" data-testid="trade-composer">
		<DialogHeader>
			<DialogTitle>Propose a Direct Trade</DialogTitle>
			<DialogDescription>{proposer.name} can exchange credits, un-upgraded Planets/Galaxies, and kept Escape Thrusters before rolling.</DialogDescription>
		</DialogHeader>
		<label class="trade-recipient-label" for="trade-recipient">Recipient</label>
		<select
			id="trade-recipient"
			data-testid="trade-recipient"
			value={selectedRecipientId}
			onchange={(event) => selectRecipient(Number(event.currentTarget.value))}
			disabled={locked}
		>
			{#each recipientOptions as player (player.id)}
				<option value={player.id}>{player.name}{player.controller === "ai" ? " · AI Pilot" : ""}</option>
			{/each}
		</select>
		<div class="trade-composer-grid">
			{#each [{ key: "proposer", title: `${proposer.name} gives`, side: proposerSide, ownerId: proposer.id }, { key: "recipient", title: "Recipient gives", side: recipientSide, ownerId: selectedRecipientId }] as row (row.key)}
				<fieldset disabled={locked}>
					<legend>{row.title}</legend>
					<label>Credits <input data-testid={`trade-${row.key}-credits`} type="number" min="0" max={game.players.find((player) => player.id === row.ownerId)?.credits ?? 0} step="1" bind:value={row.side.credits} /></label>
					<label>Escape Thrusters <input data-testid={`trade-${row.key}-thrusters`} type="number" min="0" max={game.players.find((player) => player.id === row.ownerId)?.heldCards.filter((card) => card === "escape-thrusters").length ?? 0} step="1" bind:value={row.side.escapeThrusters} /></label>
					<div class="trade-asset-list">
						{#each game.assets.filter((asset) => asset.ownerId === row.ownerId) as asset (asset.spaceIndex)}
							{@const space = BOARD[asset.spaceIndex]}
							<label class="trade-asset-option" title={asset.tier > 0 ? "Upgraded assets cannot be traded directly" : undefined}>
								<input
									type="checkbox"
									data-testid={`trade-asset-${row.key}-${asset.spaceIndex}`}
									checked={row.side.spaceIndexes.includes(asset.spaceIndex)}
									disabled={locked || asset.tier !== 0}
									onchange={(event) => toggleAsset(row.key as "proposer" | "recipient", asset.spaceIndex, event.currentTarget.checked)}
								/>
								<span>{space.name}<small>{asset.tier > 0 ? "Upgraded · not tradable" : asset.mortgaged ? "Mortgaged · transfer allowed" : "Un-upgraded"}</small></span>
							</label>
						{:else}
							<p class="dialog-empty">No assets held.</p>
						{/each}
					</div>
				</fieldset>
			{/each}
		</div>
		<p class="dialog-continuation">Upgraded planets and Starbases cannot be traded. AI Pilots evaluate the complete exchange using cash, assets, pair/Galaxy synergy, and card value.</p>
		<DialogFooter>
			<Button data-testid="cancel-trade" variant="outline" onclick={onCloseComposer} disabled={locked}>Cancel</Button>
			<Button data-testid="propose-trade" onclick={() => onPropose(makeOffer())} disabled={locked || offerEmpty || selectedRecipientId === null}>Send Offer</Button>
		</DialogFooter>
	</div>
{/if}
