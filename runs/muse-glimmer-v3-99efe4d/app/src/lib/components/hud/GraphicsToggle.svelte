<script lang="ts">
	import type { GraphicsMode } from "$lib/view/graphics";
	import { cn } from "$lib/utils";
	import { Sparkles, Square } from "@lucide/svelte";

	interface Props {
		mode: GraphicsMode;
		onModeChange: (mode: GraphicsMode) => void;
		/** Reduced motion: Classic HUD is forced, so the toggle is inert. */
		disabled?: boolean;
	}

	let { mode, onModeChange, disabled = false }: Props = $props();

	const options: { value: GraphicsMode; label: string }[] = [
		{ value: "classic", label: "Classic HUD" },
		{ value: "enhanced", label: "Enhanced Visuals" },
	];
</script>

<div
	class="flex items-center gap-1 rounded-lg border border-border bg-background p-1"
	role="group"
	aria-label="Graphics mode"
	data-testid="graphics-mode"
	data-mode={mode}
>
	{#each options as option (option.value)}
		<button
			type="button"
			class={cn(
				"flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[11px] font-semibold whitespace-nowrap transition-colors sm:text-xs",
				mode === option.value
					? "bg-primary text-primary-foreground shadow"
					: "text-muted-foreground hover:text-foreground",
			)}
			aria-pressed={mode === option.value}
			disabled={disabled}
			onclick={() => onModeChange(option.value)}
		>
			{#if option.value === "enhanced"}
				<Sparkles class="h-3.5 w-3.5 shrink-0" />
			{:else}
				<Square class="h-3.5 w-3.5 shrink-0" />
			{/if}
			{option.label}
		</button>
	{/each}
</div>
