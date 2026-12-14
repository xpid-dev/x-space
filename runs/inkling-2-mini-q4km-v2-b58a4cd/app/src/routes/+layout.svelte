<script lang="ts">
	import '../app.css';
	import type { Snippet } from 'svelte';

	const { children }: { children: Snippet } = $props();
</script>

<main id="app">
	{@render children()}
</main>
