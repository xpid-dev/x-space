<script lang="ts">
	/** HUD corner-bracket reticle decoration (DESIGN-BRIEF §1 anodized precision). */
	let { class: className = '' }: { class?: string } = $props();
</script>

<div class="corner-ticks {className}" aria-hidden="true">
	<span class="corner-tick corner-tick-tl"></span>
	<span class="corner-tick corner-tick-tr"></span>
	<span class="corner-tick corner-tick-bl"></span>
	<span class="corner-tick corner-tick-br"></span>
</div>

<style>
	.corner-ticks {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.corner-tick {
		position: absolute;
		width: 10px;
		height: 10px;
		border-color: color-mix(in srgb, var(--signal-ion) 55%, transparent);
		border-style: solid;
		border-width: 0;
	}
	.corner-tick-tl {
		top: 0;
		left: 0;
		border-top-width: 1px;
		border-left-width: 1px;
	}
	.corner-tick-tr {
		top: 0;
		right: 0;
		border-top-width: 1px;
		border-right-width: 1px;
	}
	.corner-tick-bl {
		bottom: 0;
		left: 0;
		border-bottom-width: 1px;
		border-left-width: 1px;
	}
	.corner-tick-br {
		bottom: 0;
		right: 0;
		border-bottom-width: 1px;
		border-right-width: 1px;
	}
</style>