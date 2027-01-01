import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: { runes: true },
	preprocess: vitePreprocess(),
	vitePlugin: {
		dynamicCompileOptions({ filename }) {
			if (!filename.includes("node_modules")) return { runes: true };
		},
	},
	kit: {
		adapter: adapter({
			pages: "build",
			assets: "build",
			fallback: "404.html",
			precompress: false,
			strict: true,
		}),
		paths: {
			base: process.env.BASE_PATH || "",
		},
	},
};

export default config;
