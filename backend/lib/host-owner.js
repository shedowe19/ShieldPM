const CACHE_TTL_MS = 60_000;
const cache = new Map();

/**
 * Resolve whether a host owner is an administrator. `null` means the host has
 * no owner information (legacy internal renders); callers may keep their
 * historical permissive behaviour only in that explicit case.
 */
export const hostOwnerIsAdmin = async (host) => {
	if (Array.isArray(host?.owner?.roles)) return host.owner.roles.includes("admin");
	const userId = host?.owner_user_id;
	if (!Number.isSafeInteger(userId) || userId < 1) return null;
	const now = Date.now();
	const cached = cache.get(userId);
	if (cached && cached.expires > now) return cached.value;
	let value;
	try {
		const { default: User } = await import("../models/user.js");
		const owner = await User.query().findById(userId).select("id", "roles");
		value = Array.isArray(owner?.roles) && owner.roles.includes("admin");
	} catch {
		// Fail closed without caching a transient database failure.
		return false;
	}
	cache.set(userId, { value, expires: now + CACHE_TTL_MS });
	if (cache.size > 1000) cache.delete(cache.keys().next().value);
	return value;
};

export const resetHostOwnerCache = () => cache.clear();
