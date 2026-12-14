<script lang="ts">
	import '@fontsource-variable/jetbrains-mono';
	import '@fontsource/space-mono';
	import '../app.css';
	import type { Snippet } from 'svelte';

	const { children }: { children: Snippet } = $props();
</script>

{@render children()}
