import rateLimit from "express-rate-limit";

/**
 * The API has two very different traffic profiles. Interactive reads come from
 * polling dashboards and must not lock the UI out, while writes are rare user
 * actions and remain tightly bounded. A single bucket made an open Analytics
 * tab exceed the write budget with read-only requests and locked login too.
 */
export const API_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const API_READ_LIMIT = 5000;
export const API_WRITE_LIMIT = 400;

// OPTIONS is read-only and cheap. Counting it with reads keeps it inside a
// bucket instead of bypassing both limiters.
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const isReadMethod = (method) => READ_METHODS.has(method);

const createLimiter = (max, message, skip) =>
	rateLimit({
		windowMs: API_RATE_LIMIT_WINDOW_MS,
		max,
		message: {
			error: {
				code: 429,
				message,
			},
		},
		standardHeaders: true,
		legacyHeaders: false,
		skip,
		validate: {
			trustProxy: false,
			xForwardedForHeader: false,
		},
	});

export const apiReadLimiter = createLimiter(
	API_READ_LIMIT,
	"Too many read requests from this IP, please try again after 15 minutes",
	(req) => !isReadMethod(req.method),
);

export const apiWriteLimiter = createLimiter(
	API_WRITE_LIMIT,
	"Too many write requests from this IP, please try again after 15 minutes",
	(req) => isReadMethod(req.method),
);
