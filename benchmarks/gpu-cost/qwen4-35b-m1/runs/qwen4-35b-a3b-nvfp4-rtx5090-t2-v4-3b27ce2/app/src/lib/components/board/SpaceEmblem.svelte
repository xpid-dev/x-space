<script lang="ts">
	import type { Space } from '../../engine/types';

	let { space }: { space: Space } = $props();

	/** Stroke-consistent 24×24 celestial glyphs — no emoji, no stock icons. */
	function emblem(): string {
		switch (space.kind) {
			case 'corner':
				switch (space.corner) {
					case 'earth':
						return 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm0 0c-2.4 2-2.4 12 0 14m0-14c2.4 2 2.4 12 0 14M5 12h14M3.5 12a8.5 3.2 0 0 0 17 0 8.5 3.2 0 0 0-17 0Z';
					case 'wormhole-alpha':
					case 'wormhole-beta':
						return 'M12 4c4.4 0 8 1.8 8 4s-3.6 4-8 4-8-1.8-8-4 3.6-4 8-4Zm0 5.5c2.8 0 5-1 5-2.2M12 12v8m0-8-3 3m3-3 3 3';
					case 'blackhole':
						return 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm-8.5 3.5c0-2 3.8-3.6 8.5-3.6s8.5 1.6 8.5 3.6-3.8 3.6-8.5 3.6S3.5 14 3.5 12Zm2.6-4.4L4.6 6.2m14.8 0 1.5-1.4M12 3.2V1.8';
				}
				break;
			case 'galaxy':
				return 'M12 12c0-3.3 2.7-6 6-6-1 4.9-3.4 7.4-6 8.4m0-2.4c0 3.3-2.7 6-6 6 1-4.9 3.4-7.4 6-8.4m0 0a.9.9 0 1 0 .001 0Z';
			case 'card':
				return space.deck === 'anomaly'
					? 'M12 4 5.5 18h13L12 4Zm0 0v14m-6.5-2.6L12 18l6.5-2.6M12 1.8v1.4M4.4 6.6 3.2 5.4m16.4 1.2 1.2-1.2'
					: 'M5 13a7 7 0 0 1 10-6.4L6.6 15A7 7 0 0 1 5 13Zm10-6.4L19 4m-4.6 6.2 3-1M8 19l2.4-4m-4 4 1.6-2.6M15.5 18.5h4';
			case 'property':
				switch (space.group) {
					case 'inner-rock':
						return 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm-3 4.6a1.2 1.2 0 1 0 0 .001Zm5.4 3.4a1.6 1.6 0 1 0 0 .001Zm-4 3a1 1 0 1 0 0 .001Z';
					case 'red-frontier':
						return 'M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Zm0 3.2a2.3 2.3 0 1 0 0 .001ZM3.4 17.6c3-1.4 5.8-2.1 8.6-2.1';
					case 'asteroid-belt':
						return 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM3.8 15.2a9.6 9.6 0 0 1 0-6.4m1.8 8.4a9.6 9.6 0 0 1-1.4-1.2m14.4-8.4a9.6 9.6 0 0 1 1.6 1.6m-1.8-2.8a9.6 9.6 0 0 0-1.6-1.2';
					case 'jovian-system':
						return 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm-6.6 4.4h13.2M5.6 12h12.8m-11.6 3.6h10.4';
					case 'ringed-sector':
						return 'M12 6.8a5.2 5.2 0 1 0 0 10.4 5.2 5.2 0 0 0 0-10.4ZM4.2 15.6c-1.4-.8-2-1.7-1.6-2.6.6-1.4 4-1.8 8-1s7 2.4 7.4 3.9m-1.6 1.5c1.2-.6 1.8-1.3 1.6-2.1';
					case 'ice-giants':
						return 'M12 3.6 18 12l-6 8.4L6 12l6-8.4Zm0 0v16.8M6 12h12';
					case 'kuiper-edge':
						return 'M9.6 12a2.6 2.6 0 1 0 5.2 0 2.6 2.6 0 0 0-5.2 0Zm-5.4 3.4a8.8 8.8 0 0 1 2-9.8m1.6-1.2a8.8 8.8 0 0 1 9.6 1.4m1.4 1.8a8.8 8.8 0 0 1 .2 6.4m-14 4.4a8.8 8.8 0 0 0 3.4 2.6';
					case 'home-orbit':
						return 'M14.8 4.2a8 8 0 1 0 5 12.6 6.4 6.4 0 0 1-5-12.6Zm-1.4 4.4a1.3 1.3 0 1 0 0 .001Zm-2.6 4.8a1 1 0 1 0 0 .001Z';
				}
				break;
		}
		return 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z';
	}
</script>

<svg
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.4"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	class="h-full w-full"
>
	<path d={emblem()} />
</svg>
