<script lang="ts">
	import '../app.css';
	import type { Snippet } from 'svelte';

	const { children }: { children: Snippet } = $props();
</script>

<svelte:head>
	<title>Space Monopoly — Orbital Flight Deck</title>
	<meta name="theme-color" content="#060a12" />
	<link
		rel="icon"
		href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='13' fill='none' stroke='%234be1ff' stroke-width='2' stroke-dasharray='4 3'/%3E%3Ccircle cx='16' cy='16' r='5' fill='%234be1ff'/%3E%3C/svg%3E"
	/>
</svelte:head>

{@render children()}
