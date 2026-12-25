<script lang="ts">
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import type { LogEntry } from "$lib/stores/game.svelte";

	let { entries }: { entries: readonly LogEntry[] } = $props();

	const logEntries = $derived([...entries].reverse());
</script>

<div class="min-w-0">
	<div class="mb-1 flex items-center justify-between gap-2">
		<p class="font-mono text-[0.5rem] uppercase tracking-[0.18em] text-slate-400 sm:text-[0.55rem]">
			Comms Log
		</p>
		<span class="font-mono text-[0.48rem] uppercase tracking-[0.12em] text-slate-500 sm:text-[0.52rem]">
			{entries.length} {entries.length === 1 ? "entry" : "entries"}
		</span>
	</div>
	<ScrollArea
		class="hud-log h-[4.2rem] w-full rounded-lg border border-white/[0.05] bg-black/15"
		type="auto"
		aria-label="Mission log"
		data-testid="activity-log"
	>
		<div class="space-y-1 px-1 py-0.5">
			{#if logEntries.length === 0}
				<p class="text-[0.62rem] text-slate-500">No transmissions yet.</p>
			{:else}
				{#each logEntries as entry (entry.id)}
					<p class="log-line" data-tone={entry.tone} data-log-id={entry.id}>{entry.text}</p>
				{/each}
			{/if}
		</div>
	</ScrollArea>
</div>

<style>
	.log-line {
		position: relative;
		padding-left: 0.55rem;
		font-size: 0.62rem;
		line-height: 1.35;
		color: rgb(148, 163, 184);
		overflow-wrap: break-word;
	}

	.log-line::before {
		content: "";
		position: absolute;
		top: 0.34em;
		left: 0;
		width: 0.26rem;
		height: 0.26rem;
		border-radius: 999px;
		background: rgb(100, 116, 139);
	}

	.log-line[data-tone="warp"] {
		color: rgb(216 180 254);
	}
	.log-line[data-tone="warp"]::before {
		background: rgb(192 132 252);
	}
	.log-line[data-tone="trap"],
	.log-line[data-tone="debt"] {
		color: rgb(253 164 175);
	}
	.log-line[data-tone="trap"]::before,
	.log-line[data-tone="debt"]::before {
		background: rgb(251 113 133);
	}
	.log-line[data-tone="credit"] {
		color: rgb(110 231 183);
	}
	.log-line[data-tone="credit"]::before {
		background: rgb(52 211 153);
	}
	.log-line[data-tone="turn"] {
		color: rgb(125 211 252);
	}
	.log-line[data-tone="turn"]::before {
		background: rgb(56 189 248);
	}
	.log-line[data-tone="buy"] {
		color: rgb(103 232 249);
	}
	.log-line[data-tone="buy"]::before {
		background: rgb(34 211 238);
	}
	.log-line[data-tone="rent"] {
		color: rgb(253 224 71);
	}
	.log-line[data-tone="rent"]::before {
		background: rgb(250 204 21);
	}
	.log-line[data-tone="upgrade"] {
		color: rgb(196 181 253);
	}
	.log-line[data-tone="upgrade"]::before {
		background: rgb(167 139 250);
	}
	.log-line[data-tone="auction"] {
		color: rgb(253 186 116);
	}
	.log-line[data-tone="auction"]::before {
		background: rgb(251 146 60);
	}
	.log-line[data-tone="trade"] {
		color: rgb(165 243 252);
	}
	.log-line[data-tone="trade"]::before {
		background: rgb(34 211 238);
	}
	.log-line[data-tone="victory"] {
		color: rgb(254 240 138);
		font-weight: 700;
	}
	.log-line[data-tone="victory"]::before {
		background: rgb(253 224 71);
		box-shadow: 0 0 8px rgb(253 224 71);
	}
	.log-line[data-tone="move"],
	.log-line[data-tone="info"] {
		color: rgb(203 213 225);
	}
	.log-line[data-tone="move"]::before,
	.log-line[data-tone="info"]::before {
		background: rgb(148 163 184);
	}

	@media (max-width: 400px) {
		.log-line {
			font-size: 0.58rem;
		}
	}
</style>
