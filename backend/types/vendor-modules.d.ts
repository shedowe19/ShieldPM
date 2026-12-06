/**
 * Minimal ambient declarations for runtime dependencies that ship no types.
 *
 * Only the surface actually used by the strict-checked backend modules is
 * declared here. The declarations deliberately avoid `any` so the strict gate
 * keeps its value for the call sites in `lib/config.js`, `lib/host-response.js`
 * and `logger.js`.
 */

declare module "lodash" {
	interface LodashStatic {
		get(object: object, path: string): unknown;
		has(object: object, path: string): boolean;
		omit<T extends object>(object: T, paths: string[]): Partial<T>;
	}

	const lodash: LodashStatic;
	export default lodash;
}

declare module "signale" {
	export interface SignaleOptions {
		scope?: string;
		logLevel?: string;
	}

	export class Signale {
		constructor(options?: SignaleOptions);
		debug(...args: unknown[]): void;
		error(...args: unknown[]): void;
		info(...args: unknown[]): void;
		success(...args: unknown[]): void;
		warn(...args: unknown[]): void;
		complete(...args: unknown[]): void;
		pending(...args: unknown[]): void;
		fatal(...args: unknown[]): void;
		await(...args: unknown[]): void;
		note(...args: unknown[]): void;
		pause(...args: unknown[]): void;
		start(...args: unknown[]): void;
		watch(...args: unknown[]): void;
	}

	const signale: { Signale: typeof Signale };
	export default signale;
}
