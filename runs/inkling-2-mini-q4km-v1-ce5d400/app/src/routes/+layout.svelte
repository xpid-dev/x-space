<script lang="ts">
	import '../app.css';
	import type { Snippet } from 'svelte';

	const { children }: { children: Snippet } = $props();
</script>

<svelte:head>
	<title>Space Monopoly</title>
	<meta name="description" content="A fast-paced 2–4 player hotseat space board game." />
</svelte:head>

{@render children()}
