import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, searchForWorkspaceRoot } from "vite";
import checker from "vite-plugin-checker";
import { configDefaults } from "vitest/config";

const ipBlockedTemplate = resolve(process.cwd(), "../backend/templates/ip-blocked.html");

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [
		react(),
		checker({
			typescript: true,
		}),
	],
	resolve: {
		alias: {
			src: resolve(process.cwd(), "src"),
			"@": resolve(process.cwd(), "src"),
			test: resolve(process.cwd(), "test"),
		},
		tsconfigPaths: true,
	},
	server: {
		fs: {
			// Vite verifies raw imports both with and without the query suffix.
			allow: [searchForWorkspaceRoot(process.cwd()), ipBlockedTemplate, `${ipBlockedTemplate}?raw`],
		},
		host: true,
		port: 5173,
		strictPort: true,
		proxy: {
			"/api": {
				target: "http://localhost:3000",
				changeOrigin: true,
				rewrite: (path) => path.replace(/^\/api/, ""),
			},
		},
	},
	build: {
		rollupOptions: {
			output: {
				manualChunks(id) {
					if (id.includes("node_modules")) {
						if (
							["react/", "react-dom/", "react-router-dom/"].some((pkg) =>
								id.includes(`node_modules/${pkg}`),
							)
						) {
							return "vendor-react";
						}

						if (
							["@tanstack/react-query/", "@tanstack/query-core/"].some((pkg) =>
								id.includes(`node_modules/${pkg}`),
							)
						) {
							return "vendor-query";
						}

						if (id.includes("node_modules/@tanstack/react-table/")) {
							return "vendor-table";
						}

						if (["date-fns/", "dayjs/", "react-intl/"].some((pkg) => id.includes(`node_modules/${pkg}`))) {
							return "vendor-utils";
						}
					}
				},
			},
		},
	},

	test: {
		environment: "happy-dom",
		exclude: [...configDefaults.exclude, "e2e/**", "e2e-real/**"],
		setupFiles: ["./vitest-setup.js"],
		coverage: {
			provider: "v8",
			reporter: ["text-summary"],
			reportOnFailure: true,
			include: ["src/**/*.{ts,tsx}"],
			exclude: ["src/**/*.test.{ts,tsx}", "src/**/*.spec.{ts,tsx}", "src/test/**", "src/vite-env.d.ts"],
			thresholds: {
				branches: 69,
				functions: 64,
				lines: 75,
				statements: 74,
				"src/pages/**": {
					branches: 71,
					functions: 71,
					lines: 79,
					statements: 78,
				},
				"src/modals/**": {
					branches: 73,
					functions: 77,
					lines: 77,
					statements: 75,
				},
				"src/pages/Dashboard/**": {
					branches: 84,
					functions: 88,
					lines: 95,
					statements: 94,
				},
			},
		},
	},
	assetsInclude: ["**/*.md", "**/*.png", "**/*.svg"],
});
