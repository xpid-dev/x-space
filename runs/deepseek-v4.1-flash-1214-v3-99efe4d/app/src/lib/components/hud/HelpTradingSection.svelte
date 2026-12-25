<script lang="ts">
	import { Gavel, Handshake } from "@lucide/svelte";
</script>

<div class="space-y-3" data-testid="help-trading">
	<h4 class="flex items-center gap-1.5 font-mono text-[0.68rem] uppercase tracking-[0.14em] text-cyan-200">
		<Gavel class="size-3.5" />
		Orbital Auctions & Direct Asset Trading
	</h4>
	<div class="help-grid">
		<div class="help-card">
			<p class="help-card-title">Orbital Auctions</p>
			<p class="help-card-body">
				Passing on an unclaimed Planet or Galaxy — or landing on one you cannot afford — opens a
				fast Orbital Auction among the remaining solvent commanders (the passer does not bid).
				Opening bid is 10% of list price (minimum 1 CR) and each raise is at least 5% of list price
				(rounded, minimum 1 CR). On your turn you may bid the next minimum, quick-increment, enter a
				custom integer bid up to your treasury, or Drop Out. The last bidder standing wins and pays
				their bid atomically; if nobody bids or everyone drops, the sector stays unclaimed.
			</p>
		</div>
		<div class="help-card">
			<p class="help-card-title">Direct Asset Trading</p>
			<p class="help-card-body">
				Before rolling or before ending your turn, the active human commander may open a Trade Offer
				with any other active, solvent commander (Human or AI Pilot). Offers can combine credits
				from either side, un-upgraded (level 0) Planets and Galaxies, and held Escape Thrusters.
				Empty offers, self-trades, offers above a commander's credits, and upgraded planets or
				Starbases are rejected. Mortgaged bare assets may transfer with their mortgage flag intact.
			</p>
		</div>
		<div class="help-card">
			<p class="help-card-title">Settlement & Synergy</p>
			<p class="help-card-body">
				Accepted trades settle atomically: credits, titles, and held Thrusters transfer together,
				System Bonus pair flags, Galaxy rent scaling, Starbase eligibility, net worth, and the Comms
				Log update from the new ownership immediately. Human recipients review every offer and can
				Accept or Decline. Declining returns the match to the prior turn stage with no assets moved.
			</p>
		</div>
		<div class="help-card">
			<p class="help-card-title">AI Valuation & Bidding</p>
			<p class="help-card-body">
				AI Pilots bid deterministically from list price, profile, cash reserve, and color-pair or
				Galaxy synergy — never above available credits, and they Drop Out when the next bid exceeds
				their valuation. As trade recipients, AI Pilots value incoming credits, assets, pair
				synergy, and Escape Thrusters against what they give up, accepting fair or useful offers and
				declining lopsided ones without stalling.
			</p>
		</div>
	</div>
	<p class="flex items-center gap-1.5 pt-1 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-slate-400">
		<Handshake class="size-3.5" />
		Trading is optional; every offer can be declined.
	</p>
</div>
