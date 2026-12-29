<script lang="ts">
	import AuctionDialog from "./AuctionDialog.svelte";
	import BuyDialog from "./BuyDialog.svelte";
	import CardDialog from "./CardDialog.svelte";
	import LiquidationDialog from "./LiquidationDialog.svelte";
	import TakeoverDialog from "./TakeoverDialog.svelte";
	import TradeDialog from "./TradeDialog.svelte";
	import UpgradeDialog from "./UpgradeDialog.svelte";
	import VictoryModal from "./VictoryModal.svelte";
</script>

<!-- Every action dialog shares one motion language (styles/economy.css).
	Each dialog self-gates on its game phase; the card reveal owns the screen
	first, and landing prompts (buy/upgrade/takeover) + pending debt wait for
	it — only one interactive dialog is ever open at a time. M7 adds the
	Orbital Auction (non-dismissible, gated by state.auction) and the Trade
	composer/review/verdict family (gated by the trade store). -->
<BuyDialog />
<UpgradeDialog />
<TakeoverDialog />
<AuctionDialog />
<CardDialog />
<LiquidationDialog />
<TradeDialog />
<VictoryModal />
