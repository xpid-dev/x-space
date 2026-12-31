<script lang="ts">
	import type { DiceRoll } from "$lib/engine/types";

	let { roll, tumbling = false }: { roll: DiceRoll | null; tumbling?: boolean } = $props();
	const values = $derived(roll ? [roll.first, roll.second] : [0, 0]);
	const faces = [1, 2, 3, 4, 5, 6] as const;
</script>

<div
	class="dice-tray"
	class:is-tumbling={tumbling}
	data-dice-total={roll?.total ?? ""}
	role="img"
	aria-label={roll ? `Dice total ${roll.total}: ${roll.first} and ${roll.second}` : "Dice not rolled"}
>
	<div class="dice-cubes" aria-hidden="true">
		{#each values as value, index (index)}
			<div class="die-cube" data-value={value}>
				{#each faces as face (face)}
					<span class={`die-face die-face-${face}`}>{roll ? face : "–"}</span>
				{/each}
			</div>
		{/each}
	</div>
	<div class="dice-total" aria-hidden="true">
		<span>2D6</span>
		<strong>{roll ? roll.total : "—"}</strong>
	</div>
</div>
