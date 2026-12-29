<script lang="ts">
	import '../app.css';
	import '../lib/components/setup/setup.css';
	import '../lib/components/player.css';
	import '../lib/components/twists.css';
	import type { Snippet } from 'svelte';

	const { children }: { children: Snippet } = $props();
</script>

{@render children()}
