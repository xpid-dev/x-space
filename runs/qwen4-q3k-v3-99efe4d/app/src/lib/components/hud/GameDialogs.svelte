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

<!--
  All decision dialogs stay mounted for the whole match so bits-ui's presence
  layer owns each enter/exit transition: a dialog whose `open` flips to false
  animates out before its content unmounts (no abrupt pop), while a closed
  dialog renders nothing at all. The store keeps victory / debt / buy / upgrade
  / card / takeover mutually exclusive, so the six never contend for the screen.
  Milestone 7 adds the auction and trade dialogs — an open auction or pending
  offer blocks the turn verbs, so they never contend with the landing dialogs.
-->
<BuyDialog />
<UpgradeDialog />
<CardDialog />
<TakeoverDialog />
<LiquidationDialog />
<AuctionDialog />
<TradeDialog />
<VictoryModal />