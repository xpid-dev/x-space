// Minimal ambient declaration for the one node:fs call in dice.test.ts —
// @types/node is not installed in this project.
declare module "node:fs" {
	export function readFileSync(path: URL, encoding: "utf8"): string;
}
