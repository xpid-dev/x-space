import { LEGACY_V1_SAVE } from "./legacyV1Save";

/**
 * Concrete legacy v2 save fixture: includes seat controller/AI profile fields
 * but predates the v3 pendingAuction/pendingTrade fields.
 */
export const LEGACY_V2_SAVE = {
	...LEGACY_V1_SAVE,
	schemaVersion: 2,
	state: {
		...LEGACY_V1_SAVE.state,
		players: LEGACY_V1_SAVE.state.players.map((player, index) =>
			index === 1
				? { ...player, controller: "ai" as const, aiProfile: "aggressive" as const }
				: { ...player, controller: "human" as const, aiProfile: null },
		),
	},
	lastConfig: {
		...LEGACY_V1_SAVE.lastConfig,
		players: LEGACY_V1_SAVE.lastConfig.players.map((player, index) =>
			index === 1
				? { ...player, controller: "ai" as const, aiProfile: "aggressive" as const }
				: { ...player, controller: "human" as const, aiProfile: null },
		),
	},
};
