import type { SpaceMonopolyTestApi } from "./lib/test-api";

declare global {
	interface Window {
		__spaceMonopolyTest?: SpaceMonopolyTestApi;
	}
}
