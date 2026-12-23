<script lang="ts">
	import BuyDialog from "./BuyDialog.svelte";
	import UpgradeDialog from "./UpgradeDialog.svelte";
	import LiquidationDialog from "./LiquidationDialog.svelte";
	import VictoryDialog from "./VictoryDialog.svelte";
	import CardDialog from "./CardDialog.svelte";
	import TakeoverDialog from "./TakeoverDialog.svelte";
	import AuctionDialog from "./AuctionDialog.svelte";
	import TradeDialog from "./TradeDialog.svelte";
</script>

<!--
	The action dialogs, mounted once on the board screen (M3 adds Card and
	Takeover). Each reads the store directly and is driven by settled engine
	state; the shared ActionDialog wrapper owns the motion language (overlay
	fade + panel rise, instant under prefers-reduced-motion).
-->
<BuyDialog />
<UpgradeDialog />
<LiquidationDialog />
<VictoryDialog />
<CardDialog />
<TakeoverDialog />
<AuctionDialog />
<TradeDialog />