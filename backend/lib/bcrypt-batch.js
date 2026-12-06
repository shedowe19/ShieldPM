import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import bcrypt from "bcryptjs";

/**
 * bcrypt is deliberately CPU-bound. Hash in a bounded worker pool during
 * upgrades so a large access-list import does not serialize hundreds of
 * ~400 ms hashes on the main thread. The bcrypt cost is passed through
 * unchanged (the migration uses 13), so batching does not weaken the hash.
 */
const WORKER_URL = new URL("./bcrypt-hash-worker.js", import.meta.url);
const MAX_WORKERS = 8;

export const bcryptConcurrency = (count) => {
	const configured = Number.parseInt(process.env.SHIELDPM_BCRYPT_WORKERS || "", 10);
	const requested = Number.isInteger(configured) && configured > 0 ? configured : availableParallelism();
	return Math.max(1, Math.min(count, requested, MAX_WORKERS));
};

const hashSequentially = async (passwords, cost, onProgress) => {
	const hashes = [];
	for (const [index, password] of passwords.entries()) {
		hashes.push(await bcrypt.hash(password, cost));
		onProgress?.(index + 1, passwords.length);
	}
	return hashes;
};

/**
 * @param {string[]} passwords
 * @param {{cost?: number, onProgress?: (completed: number, total: number) => void}} [options]
 * @returns {Promise<string[]>}
 */
export const hashPasswords = async (passwords, options = {}) => {
	const { cost = 13, onProgress } = options;
	if (!Array.isArray(passwords) || passwords.length === 0) return [];
	if (!Number.isInteger(cost) || cost < 4 || cost > 31) {
		throw new Error("bcrypt cost must be an integer between 4 and 31");
	}

	const concurrency = bcryptConcurrency(passwords.length);
	if (concurrency === 1) return hashSequentially(passwords, cost, onProgress);

	const hashes = new Array(passwords.length);
	const workers = Array.from({ length: concurrency }, () => new Worker(WORKER_URL, { workerData: { cost } }));

	return await new Promise((resolve, reject) => {
		let settled = false;
		let next = 0;
		let completed = 0;

		const stop = async (error) => {
			if (settled) return;
			settled = true;
			await Promise.allSettled(workers.map((worker) => worker.terminate()));
			if (error) reject(error);
		};

		const assign = (worker) => {
			if (settled) return;
			const index = next++;
			if (index >= passwords.length) return;
			worker.postMessage({ id: index, password: passwords[index] });
		};

		for (const worker of workers) {
			worker.on("message", (message) => {
				if (settled) return;
				if (message?.error) {
					void stop(new Error(`bcrypt worker failed: ${message.error}`));
					return;
				}
				if (!Number.isInteger(message?.id) || typeof message.hash !== "string") {
					void stop(new Error("bcrypt worker returned an invalid result"));
					return;
				}
				hashes[message.id] = message.hash;
				completed++;
				onProgress?.(completed, passwords.length);
				if (completed === passwords.length) {
					settled = true;
					void Promise.allSettled(workers.map((item) => item.terminate()));
					resolve(hashes);
					return;
				}
				assign(worker);
			});
			worker.on("error", (error) => {
				void stop(error);
			});
			worker.on("exit", (code) => {
				if (!settled && code !== 0) {
					void stop(new Error(`bcrypt worker exited with code ${code}`));
				}
			});
			assign(worker);
		}
	});
};
