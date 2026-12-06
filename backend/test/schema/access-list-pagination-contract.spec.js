import Ajv from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { getCompiledSchema } from "../../schema/index.js";

const schema = await getCompiledSchema();
const ajv = new Ajv({ strict: false, validateFormats: false });
const contract = schema.paths["/nginx/access-lists"].get.responses[200].content["application/json"].schema;
const accepts = (payload) => {
	const validate = ajv.compile(contract);
	expect(validate(payload), JSON.stringify(validate.errors)).toBe(true);
};

describe("access list pagination contract", () => {
	it("accepts both the legacy array and the paginated collection modes", () => {
		accepts([]);
		accepts({
			items: [],
			pagination: { limit: 50, page: 1, totalItems: 0, totalPages: 0 },
		});
	});

	it("publishes bounded page, limit and search parameters", () => {
		const parameters = schema.paths["/nginx/access-lists"].get.parameters;
		expect(parameters.map((parameter) => parameter.name)).toEqual(
			expect.arrayContaining(["query", "page", "limit"]),
		);
		const limit = ajv.compile(parameters.find((parameter) => parameter.name === "limit").schema);
		expect(limit(100)).toBe(true);
		expect(limit(101)).toBe(false);
		const page = ajv.compile(parameters.find((parameter) => parameter.name === "page").schema);
		expect(page(1)).toBe(true);
		expect(page(0)).toBe(false);
	});

	it("publishes the count fields returned without relation expansions", () => {
		const list = schema.paths["/nginx/access-lists"].get.responses[200].content["application/json"].example[0];
		accepts([{ ...list, auth_count: 4, client_count: 12 }]);
	});
});
