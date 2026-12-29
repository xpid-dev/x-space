<script lang="ts">
	import { ScrollArea as ScrollAreaPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { cn } from '$lib/utils';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: ScrollAreaPrimitive.RootProps & { children?: Snippet } = $props();
</script>

<ScrollAreaPrimitive.Root bind:ref class={cn('relative overflow-hidden', className)} {...restProps}>
	<!-- tabindex="0": the viewport is the scrollable region — making it a tab
		 stop keeps it keyboard-scrollable and satisfies axe
		 scrollable-region-focusable once content overflows. -->
	<ScrollAreaPrimitive.Viewport class="size-full rounded-[inherit]" tabindex={0}>
		{@render children?.()}
	</ScrollAreaPrimitive.Viewport>
	<ScrollAreaPrimitive.Scrollbar
		orientation="vertical"
		class="flex w-2 touch-none select-none p-px transition-colors"
	>
		<ScrollAreaPrimitive.Thumb class="relative flex-1 rounded-full bg-border" />
	</ScrollAreaPrimitive.Scrollbar>
	<ScrollAreaPrimitive.Corner />
</ScrollAreaPrimitive.Root>
