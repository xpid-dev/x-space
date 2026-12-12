<script lang="ts">
	import {
		Rocket,
		Satellite,
		Orbit,
		Ship,
		Radar,
		Shield,
		Galaxy,
		Telescope,
		type LucideProps,
	} from "@lucide/svelte";

	const ICONS = {
		rocket: Rocket,
		satellite: Satellite,
		orbit: Orbit,
		ship: Ship,
		radar: Radar,
		shield: Shield,
		galaxy: Galaxy,
		telescope: Telescope,
	} as const;

	let { icon = "rocket", ...rest }: { icon?: string } & LucideProps = $props();

	const Icon = $derived(ICONS[icon as keyof typeof ICONS] ?? Rocket);
</script>

<Icon {...rest} />
