<script lang="ts" module>
	import { tv, type VariantProps } from 'tailwind-variants';

	export const dieVariants = tv({
		base: 'grid shrink-0 place-items-center rounded-[0.3rem] border font-semibold leading-none tabular-nums',
		variants: {
			size: {
				sm: 'size-4 text-[0.45rem]',
				md: 'size-6 text-[0.7rem]',
				lg: 'size-9 text-[1.05rem]'
			},
			state: {
				up: 'border-primary/45 bg-primary/15 text-primary',
				down: 'border-border bg-secondary text-muted-foreground'
			}
		},
		defaultVariants: { size: 'md', state: 'up' }
	});

	export type DieSize = VariantProps<typeof dieVariants>['size'];
	export type DieState = VariantProps<typeof dieVariants>['state'];
</script>

<script lang="ts">
	import { cn } from '$lib/utils';
	import type { HTMLAttributes } from 'svelte/elements';

	/**
	 * Pip layouts on a 3×3 sub-grid. A real six-plug face lights all six
	 * sockets; four-plug faces take the four corners, and eight-plug faces fill
	 * the whole ring, which is how a future 20-sided twist stays distinguishable.
	 */
	/** A die resting in its tray shows nothing; a rolled face lights pips. */
	const LAYOUTS: Record<number, readonly (string | null)[]> = {
		4: ['1/1', '1/3', '3/1', '3/3'],
		6: ['1/1', '1/3', '2/1', '2/3', '3/1', '3/3'],
		8: ['1/1', '1/2', '1/3', '2/1', '2/3', '3/1', '3/2', '3/3'],
		20: []
	};

	let {
		class: className,
		value,
		faces = 6,
		size = 'md',
		state = 'up',
		...restProps
	}: HTMLAttributes<HTMLDivElement> & {
		value: number;
		faces?: number;
		size?: DieSize;
		state?: DieState;
	} = $props();

	const layout = $derived(state === 'down' ? [] : (LAYOUTS[faces] ?? []));
</script>

<div
	data-die={value}
	aria-hidden="true"
	data-faces={faces}
	class={cn('die', dieVariants({ size, state }))}
	{...restProps}
>
	<span class="die__pips">
		{#each layout as area, socket (socket)}
			{#if area !== null}
				<i style="grid-area: {area}"></i>
			{/if}
		{/each}
	</span>
</div>
