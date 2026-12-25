<script lang="ts">
	import { Bot, Flame, Shield, User } from "@lucide/svelte";
	import {
		AI_PROFILE_DESCRIPTIONS,
		AI_PROFILE_LABELS,
		AI_PROFILES,
		DEFAULT_AI_PROFILE,
	} from "$lib/engine/setup";
	import type { AiProfile, PlayerSetup, SeatController } from "$lib/engine/types";

	let {
		id,
		setup,
		onController,
		onProfile,
	}: {
		id: number;
		setup: PlayerSetup;
		onController: (id: number, controller: SeatController) => void;
		onProfile: (id: number, profile: AiProfile) => void;
	} = $props();

	const isAi = $derived(setup.controller === "ai");
	const activeProfile = $derived(setup.aiProfile ?? DEFAULT_AI_PROFILE);
	const profileDescription = $derived(AI_PROFILE_DESCRIPTIONS[activeProfile]);
</script>

<div
	class="seat-controller"
	class:is-ai={isAi}
	data-testid={`seat-controller-${id}`}
	data-controller={setup.controller}
	data-ai-profile={setup.aiProfile ?? ""}
>
	<div class="seat-mode-row" role="group" aria-label={`Seat ${id + 1} controller`}>
		<button
			type="button"
			class="seat-mode-button"
			class:is-selected={setup.controller === "human"}
			aria-pressed={setup.controller === "human"}
			aria-label={`Seat ${id + 1} Human`}
			onclick={() => onController(id, "human")}
			data-testid={`seat-controller-human-${id}`}
		>
			<User class="size-3.5" aria-hidden="true" />
			Human
		</button>
		<button
			type="button"
			class="seat-mode-button"
			class:is-selected={setup.controller === "ai"}
			aria-pressed={setup.controller === "ai"}
			aria-label={`Seat ${id + 1} AI Pilot`}
			onclick={() => onController(id, "ai")}
			data-testid={`seat-controller-ai-${id}`}
		>
			<Bot class="size-3.5" aria-hidden="true" />
			AI Pilot
		</button>
	</div>

	{#if isAi}
		<div class="seat-profile-block">
			<p class="seat-profile-label">AI strategy</p>
			<div class="seat-profile-row" role="group" aria-label={`Seat ${id + 1} AI strategy profile`}>
				{#each AI_PROFILES as profile (profile)}
					{@const ProfileIcon = profile === "conservative" ? Shield : Flame}
					<button
						type="button"
						class="profile-button"
						class:is-selected={activeProfile === profile}
						aria-pressed={activeProfile === profile}
						aria-label={`Seat ${id + 1} ${AI_PROFILE_LABELS[profile]} AI profile`}
						title={AI_PROFILE_DESCRIPTIONS[profile]}
						onclick={() => onProfile(id, profile)}
						data-testid={`ai-profile-${profile}-${id}`}
					>
						<ProfileIcon class="size-3.5" aria-hidden="true" />
						{AI_PROFILE_LABELS[profile]}
					</button>
				{/each}
			</div>
			<p
				class="seat-profile-desc"
				data-testid={`ai-profile-description-${id}`}
				title={profileDescription}
			>
				{AI_PROFILE_DESCRIPTIONS[activeProfile]}
			</p>
		</div>
	{/if}
</div>
