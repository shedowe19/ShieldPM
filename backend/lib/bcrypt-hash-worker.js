import { parentPort, workerData } from "node:worker_threads";
import bcrypt from "bcryptjs";

const cost = Number(workerData?.cost ?? 13);

parentPort?.on("message", async ({ id, password }) => {
	try {
		const hash = await bcrypt.hash(password, cost);
		parentPort?.postMessage({ id, hash });
	} catch (error) {
		parentPort?.postMessage({ error: error instanceof Error ? error.message : String(error), id });
	}
});
