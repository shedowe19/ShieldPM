import { describe, expect, it } from "vitest";
import de from "./de.json";
import en from "./en.json";

describe("core locale coverage", () => {
	it("keeps the German core locale at full parity with English", () => {
		const englishKeys = Object.keys(en).sort();
		const germanKeys = Object.keys(de).sort();

		expect(germanKeys).toEqual(englishKeys);
	});

	it("ships German setup-token guidance instead of falling back to English", () => {
		expect(de["setup.token.label"]).toBe("Setup-Token");
		expect(de["setup.token.hint"]).toContain("SETUP_TOKEN");
		expect(de["setup.token.placeholder"]).toContain("DATA_PATH");
		expect(de["setup.token.label"]).not.toBe(en["setup.token.label"]);
		expect(de["setup.token.hint"]).not.toBe(en["setup.token.hint"]);
		expect(de["setup.token.placeholder"]).not.toBe(en["setup.token.placeholder"]);
	});
});
