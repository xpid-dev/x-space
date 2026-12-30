// See https://svelte.dev/docs/kit/types#app-d
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

/** Vite `?raw` imports (used by the ai.ts architectural-boundary test to scan source). */
declare module "*?raw" {
	const content: string;
	export default content;
}

export {};
