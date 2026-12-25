<script lang="ts">
	import { Rocket, Sparkles } from "@lucide/svelte";
	import { BLACK_HOLE_FUEL_COST } from "$lib/engine/game";
</script>

<section class="help-section" id="help-controls">
	<h3 class="help-heading">
		<Sparkles class="size-4" />
		Controls & Interface
	</h3>
	<ul class="help-list list-disc">
		<li>
			<strong class="text-white">Setup</strong>: choose 2–4 seats, edit names, pick ship colors
			and icons, assign each seat as Human or AI Pilot (Conservative or Aggressive profile),
			and toggle modifiers. Start Mission launches the board.
		</li>
		<li>
			<strong class="text-white">Board HUD</strong>: Roll Dice starts your turn; End Turn passes
			to the next active commander. Action dialogs (Buy, Upgrade, Card, Hostile Takeover,
			Orbital Auction, Trade Review, Liquidation, Victory) share the same enter/exit motion and can
			be operated by touch or mouse. Use Trade Offer before rolling or ending a turn to barter
			credits, bare assets, and Escape Thrusters with any solvent commander. Manual HUD and dialog
			controls lock while an AI Pilot is acting.
		</li>
		<li>
			<strong class="text-white">Graphics Mode</strong>: the header toggle switches between{" "}
			<strong class="text-white">Classic HUD</strong> and{" "}
			<strong class="text-white">Enhanced Visuals</strong> mid-game without resetting the match.
			Enhanced adds a canvas starfield backdrop, glowing tile-by-tile ship motion, Wormhole Warp
			streaks, an Event Horizon vortex, and a floating Earth +200 CR badge. Capable devices start
			in Enhanced; explicit choices are remembered locally.
		</li>
		<li>
			<strong class="text-white">Reduced Motion</strong>: when your system requests reduced motion,
			the game defaults to Classic HUD, disables the Enhanced toggle, renders movement, dialogs,
			and banners with instant equivalents, and steps AI turns instantly.
		</li>
		<li>
			<strong class="text-white">Black Hole</strong>: choose Pay {BLACK_HOLE_FUEL_COST} CR,
			Use Thruster when one is held, or Stay.
		</li>
		<li>
			<strong class="text-white">Help</strong>: this manual opens from the Setup screen and the
			board header without interrupting the active turn. Close with the × button, Escape, or by
			tapping outside.
		</li>
		<li>
			<strong class="text-white">Sector Inspector</strong>: click or tap any tile (or focus it
			and press Enter/Space) to inspect its owner, upgrade cost, and full rent table without
			changing the active turn. Close with ×, Escape, or the backdrop.
		</li>
		<li>
			<strong class="text-white">Sound & Auto-Save</strong>: synthesized Web Audio cues announce
			dice, steps, warps, Black Hole gravity, credits, builds, auction bids and wins, and trade
			accepts/declines; the Mute/Unmute button in the board header remembers your choice. Every
			action auto-saves locally, including mid-auction and mid-trade-review dialogs; reload to
			Resume Game or Start New Game.
		</li>
		<li>
			<strong class="text-white">New Game / Rematch</strong>: New Game returns to setup and
			clears the auto-save; Rematch reuses the previous roster (including AI seats and profiles)
			and modifier selections.
		</li>
	</ul>
	<p class="flex items-center gap-1.5 pt-1 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-slate-400">
		<Rocket class="size-3.5" />
		All motion respects your reduced-motion preference.
	</p>
</section>
