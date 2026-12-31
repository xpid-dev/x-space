<script lang="ts">
	import Board from '$lib/components/board/Board.svelte';
	import FleetSetup from '$lib/components/setup/FleetSetup.svelte';
	import { game } from '$lib/stores/game.svelte';
</script>

	{#if game.state}
	<Board />
{:else}
	<FleetSetup />
{/if}
