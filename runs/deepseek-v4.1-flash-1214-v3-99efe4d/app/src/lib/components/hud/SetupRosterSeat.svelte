<script lang="ts">
	import { STARTING_CREDITS } from "$lib/engine/game";
	import {
		AI_PROFILE_LABELS,
		DEFAULT_AI_PROFILE,
		MAX_PLAYER_NAME,
		SHIP_COLOR_LABELS,
		SHIP_COLORS,
		SHIP_ICON_LABELS,
		SHIP_ICONS,
	} from "$lib/engine/setup";
	import type { AiProfile, PlayerSetup, SeatController, ShipColor, ShipIcon } from "$lib/engine/types";
	import { SHIP_COLOR_HEX } from "$lib/theme/colors";
	import { shipIconComponent } from "$lib/theme/shipIcons";
	import SeatControllerPicker from "./SeatControllerPicker.svelte";

	let {
		id,
		setup,
		onNameInput,
		onColor,
		onIcon,
		onController,
		onProfile,
	}: {
		id: number;
		setup: PlayerSetup;
		onNameInput: (id: number, value: string) => void;
		onColor: (id: number, color: ShipColor) => void;
		onIcon: (id: number, icon: ShipIcon) => void;
		onController: (id: number, controller: SeatController) => void;
		onProfile: (id: number, aiProfile: AiProfile) => void;
	} = $props();

	const displayName = $derived.by(() => {
		const trimmed = setup.name.trim();
		return trimmed.length > 0 ? trimmed : `Commander ${id + 1}`;
	});
	const colorHex = $derived(SHIP_COLOR_HEX[setup.color] ?? "#38bdf8");
	const PreviewShipIcon = $derived(shipIconComponent(setup.icon));
</script>

<div
	class="roster-preview-item"
	class:is-ai={setup.controller === "ai"}
	style:--player-color={colorHex}
	data-controller={setup.controller}
	data-ai-profile={setup.aiProfile ?? ""}
>
	<div class="roster-identity">
		<span class="preview-token" aria-hidden="true">
			<PreviewShipIcon class="size-3.5" />
		</span>
		<span class="min-w-0 flex-1 leading-tight">
			<span class="preview-name block whitespace-nowrap text-xs font-semibold text-slate-100">
				{displayName}
			</span>
			<span class="block truncate font-mono text-[0.62rem] uppercase tracking-wider text-slate-400">
				{setup.controller === "ai"
					? `AI Pilot · ${AI_PROFILE_LABELS[setup.aiProfile ?? DEFAULT_AI_PROFILE]}`
					: `Human · Seat ${id + 1}`} · {STARTING_CREDITS.toLocaleString("en-US")} CR
			</span>
		</span>
	</div>
	<SeatControllerPicker {id} {setup} {onController} {onProfile} />
	<label class="sr-only" for={`player-name-${id}`}>
		Commander {id + 1} name
	</label>
	<input
		id={`player-name-${id}`}
		type="text"
		class="name-input"
		value={setup.name}
		maxlength={MAX_PLAYER_NAME}
		placeholder={`Commander ${id + 1}`}
		autocomplete="off"
		spellcheck="false"
		data-testid={`player-name-${id}`}
		oninput={(event) => onNameInput(id, event.currentTarget.value)}
	/>
	<div class="picker-row" role="group" aria-label={`Commander ${id + 1} ship color`}>
		{#each SHIP_COLORS as color (color)}
			<button
				type="button"
				class="swatch-button"
				class:is-selected={setup.color === color}
				aria-pressed={setup.color === color}
				aria-label={`${SHIP_COLOR_LABELS[color]} color`}
				title={SHIP_COLOR_LABELS[color]}
				style:--swatch-color={SHIP_COLOR_HEX[color]}
				onclick={() => onColor(id, color)}
				data-testid={`player-${id}-color-${color}`}
			>
				<span class="swatch-dot" aria-hidden="true"></span>
			</button>
		{/each}
	</div>
	<div class="picker-row" role="group" aria-label={`Commander ${id + 1} ship icon`}>
		{#each SHIP_ICONS as icon (icon)}
			{@const OptionIcon = shipIconComponent(icon)}
			<button
				type="button"
				class="icon-button"
				class:is-selected={setup.icon === icon}
				aria-pressed={setup.icon === icon}
				aria-label={`${SHIP_ICON_LABELS[icon]} ship icon`}
				title={SHIP_ICON_LABELS[icon]}
				onclick={() => onIcon(id, icon)}
				data-testid={`player-${id}-icon-${icon}`}
			>
				<OptionIcon class="size-4" />
			</button>
		{/each}
	</div>
</div>
