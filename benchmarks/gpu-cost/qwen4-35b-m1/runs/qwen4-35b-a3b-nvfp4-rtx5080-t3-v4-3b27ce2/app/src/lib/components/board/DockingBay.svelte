<script lang="ts">
	/**
	 * 2×2 ship docking-bay sub-grid rendered inside every tile. The actual ship
	 * tokens live in the board-level overlay (ShipTokens) and align to these
	 * cells via the shared DOCK fractions in geometry.ts.
	 */
</script>

<div class="dock" aria-hidden="true">
	<div class="dock-cell"></div>
	<div class="dock-cell"></div>
	<div class="dock-cell"></div>
	<div class="dock-cell"></div>
</div>

<style>
	.dock {
		position: absolute;
		left: 7%;
		right: 7%;
		top: 60%;
		height: 33%;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 1px;
		pointer-events: none;
	}

	.dock-cell {
		border: 1px solid color-mix(in srgb, var(--border-strong) 55%, transparent);
		border-radius: 2px;
		background: rgba(6, 10, 19, 0.4);
		box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.5);
	}
</style>