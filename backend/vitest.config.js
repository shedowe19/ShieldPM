import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		setupFiles: ["./test/helpers/setup-data-path.js"],
		coverage: {
			provider: "v8",
			reporter: ["text-summary"],
			reportOnFailure: true,
			include: ["app.js", "lib/**/*.js", "internal/**/*.js", "models/**/*.js", "routes/**/*.js"],
			exclude: ["**/*.test.js", "**/*.spec.js"],
			thresholds: {
				branches: 73,
				functions: 79,
				lines: 80,
				statements: 78,
				"internal/**": {
					branches: 71,
					functions: 82,
					lines: 79,
					statements: 77,
				},
				"lib/**": {
					branches: 80,
					functions: 91,
					lines: 90,
					statements: 86,
				},
				"models/**": {
					branches: 69,
					functions: 75,
					lines: 75,
					statements: 75,
				},
				"routes/**": {
					branches: 59,
					functions: 46,
					lines: 61,
					statements: 61,
				},
			},
		},
	},
});
