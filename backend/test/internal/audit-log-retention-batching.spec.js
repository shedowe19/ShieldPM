import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	cutoff: null,
	deletedBatches: [],
	remaining: [],
}));

vi.mock("../../models/audit-log.js", () => {
	const query = () => {
		const builder = {
			select: () => builder,
			where: (column, operator, value) => {
				if (column === "created_on" && operator === "<") state.cutoff = value;
				return builder;
			},
			whereIn: (_column, ids) => ({
				delete: async () => {
					state.deletedBatches.push(ids.length);
					return ids.length;
				},
			}),
			whereRaw: () => builder,
			limit: async (size) => state.remaining.splice(0, size).map((_, index) => ({ id: index + 1 })),
		};
		return builder;
	};
	return { default: { knex: () => undefined, query } };
});

vi.mock("../../lib/config.js", () => ({ isSqlite: () => true, isPostgres: () => false }));

import auditLog, { AUDIT_RETENTION_BATCH_SIZE } from "../../internal/audit-log.js";

describe("audit retention batching", () => {
	it("uses a string cutoff and deletes in bounded batches", async () => {
		state.cutoff = null;
		state.deletedBatches = [];
		state.remaining = Array.from({ length: 12_000 }, () => ({}));

		const deleted = await auditLog.cleanup(30);

		expect(deleted).toBe(12_000);
		expect(state.cutoff).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
		const cutoff = new Date(state.cutoff.replace(" ", "T"));
		const ageDays = (Date.now() - cutoff.getTime()) / 86_400_000;
		expect(ageDays).toBeGreaterThan(29.9);
		expect(ageDays).toBeLessThan(30.1);
		expect(state.deletedBatches).toEqual([
			AUDIT_RETENTION_BATCH_SIZE,
			AUDIT_RETENTION_BATCH_SIZE,
			12_000 - AUDIT_RETENTION_BATCH_SIZE * 2,
		]);
	});
});
