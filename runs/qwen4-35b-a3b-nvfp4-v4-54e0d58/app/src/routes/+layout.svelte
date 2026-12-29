<script lang="ts">
	import "@fontsource/orbitron/500.css";
	import "@fontsource/orbitron/700.css";
	import "@fontsource/orbitron/900.css";
	import "../app.css";
	import type { Snippet } from "svelte";

	const { children }: { children: Snippet } = $props();
</script>

{@render children()}