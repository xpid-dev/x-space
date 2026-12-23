<script lang="ts">
	import '../app.css';
	import '../styles/shell.css';
	import '../styles/tiles.css';
	import '../styles/hud.css';
	import '../styles/setup.css';
	import '../styles/reduced-motion.css';
	import '../m2.css';
	import '../m3.css';
	import '../m4.css';
	import '../m5.css';
	import '../m6.css';
	import '../m7.css';
	import type { Snippet } from 'svelte';

	const { children }: { children: Snippet } = $props();
</script>

{@render children()}
