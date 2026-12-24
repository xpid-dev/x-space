<script lang="ts">
	import '../app.css';
	import '../economy.css';
	import '../cockpit.css';
	import '../graphics.css';
	import '../ai.css';
	import '../negotiation.css';
	import type { Snippet } from 'svelte';

	const { children }: { children: Snippet } = $props();
</script>

{@render children()}
