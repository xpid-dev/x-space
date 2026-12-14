<script lang="ts">
	import {
		Antenna,
		CircleDot,
		CloudLightning,
		Coins,
		Fuel,
		Gauge,
		Layers,
		Orbit,
		Package,
		Radar,
		Radio,
		Rocket,
		Signal,
		Sparkles,
		Star,
		Sun,
		Telescope,
		Tornado,
		TrendingUp,
		Wrench,
		Zap,
	} from "@lucide/svelte";
	import type { CardIconKey } from "$lib/engine/types";

	let {
		icon,
		size = 24,
		strokeWidth = 1.9,
		class: className = "",
	}: {
		icon: CardIconKey;
		size?: number;
		strokeWidth?: number;
		class?: string;
	} = $props();
</script>

{#if icon === "black-hole"}
	<CircleDot {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "sun"}
	<Sun {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "rocket" || icon === "thruster"}
	<Rocket {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "cloud-lightning"}
	<CloudLightning {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "orbit"}
	<Orbit {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "meteor"}
	<Tornado {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "sparkles"}
	<Sparkles {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "star"}
	<Star {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "wrench"}
	<Wrench {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "radar"}
	<Radar {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "zap"}
	<Zap {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "radio"}
	<Radio {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "telescope"}
	<Telescope {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "package"}
	<Package {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "layers"}
	<Layers {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "fuel"}
	<Fuel {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "coins"}
	<Coins {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "gauge"}
	<Gauge {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "trending-up"}
	<TrendingUp {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "signal"}
	<Signal {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "antenna"}
	<Antenna {size} {strokeWidth} class={className} aria-hidden="true" />
{:else}
	<Sparkles {size} {strokeWidth} class={className} aria-hidden="true" />
{/if}
