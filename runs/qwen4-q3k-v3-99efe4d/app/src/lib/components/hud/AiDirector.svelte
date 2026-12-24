<script lang="ts">
	import { ai } from "$lib/stores/ai.svelte";
	import { game } from "$lib/stores/game.svelte";

	/**
	 * The AI turn driver — invisible chrome, pure orchestration. The `$effect`
	 * re-runs on every observable game change (state, prompt, animation gate,
	 * match generation, AI speed) and `ai.follow` schedules at most one pacing
	 * timer per run; its cleanup cancels that timer, so quitting, resetting,
	 * switching screens, or unmounting mid-AI-turn never leaks a loop.
	 */
	$effect(() => ai.follow(game));
</script>