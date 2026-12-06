import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		setupFiles: ["./test/helpers/setup-data-path.js"],
		// The embedded PostgreSQL engine starts and runs the full migration
		// chain inside hooks. Under CI CPU contention the 10s default aborted
		// otherwise healthy files, so give hooks and long migrations room while
		// keeping test failures bounded.
		hookTimeout: 30_000,
		testTimeout: 15_000,
		// A deterministic file-level cap keeps PGlite startup from starving every
		// worker on a 4-vCPU runner and gives the same parallelism locally.
		maxWorkers: 4,
		coverage: {
			provider: "v8",
			reporter: ["text-summary"],
			include: ["app.js", "lib/**/*.js", "internal/**/*.js", "models/**/*.js", "routes/**/*.js"],
			exclude: ["**/*.test.js", "**/*.spec.js"],
			thresholds: {
				branches: 30,
				functions: 30,
				lines: 40,
				statements: 40,
			},
		},
	},
});
