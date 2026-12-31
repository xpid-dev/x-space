<script lang="ts">
	import type { HullClass } from '../../engine/types';

	let { hull, class: className = '' }: { hull: HullClass; class?: string } = $props();

	/** Bespoke fleet silhouettes — filled hull plate + specular edge, no emoji. */
	const paths: Record<HullClass, { plate: string; spec: string }> = {
		vanguard: {
			plate: 'M12 2.6 20.4 20l-8.4-4.4L3.6 20 12 2.6Z',
			spec: 'M12 6.4 12 15.2'
		},
		cassini: {
			plate: 'M12 3.2a8.8 8.8 0 0 1 8.8 8.8h-4.2a4.6 4.6 0 0 0-4.6-4.6V3.2Zm0 8.8h8.8a8.8 8.8 0 0 1-4.4 7.6l-2.1-3.7a4.6 4.6 0 0 0 2.3-3.9H12ZM8.4 20.4 6 16.2m4.6-8.8L8 4.6',
			spec: 'M14.6 6.6a5.4 5.4 0 0 1 2.8 2.8'
		},
		helios: {
			plate: 'M7.2 4.4h3v15.2h-3a1.4 1.4 0 0 1-1.4-1.4V5.8a1.4 1.4 0 0 1 1.4-1.4Zm6.6 0h3a1.4 1.4 0 0 1 1.4 1.4v12.4a1.4 1.4 0 0 1-1.4 1.4h-3V4.4ZM10.2 9.6h3.6v4.8h-3.6V9.6Z',
			spec: 'M12 6.2v1.6m0 8.4v1.6'
		},
		aegis: {
			plate: 'M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4l8-4.6Zm0 4.4L8.2 9.4v5.2l3.8 2.2 3.8-2.2V9.4L12 7.2Z',
			spec: 'M12 9.6v4.8'
		}
	};

	const art = $derived(paths[hull]);
</script>

<svg viewBox="0 0 24 24" aria-hidden="true" class={className}>
	<path d={art.plate} fill="currentColor" />
	<path d={art.spec} fill="none" stroke="rgba(6, 10, 19, 0.55)" stroke-width="1.1" stroke-linecap="round" />
</svg>
