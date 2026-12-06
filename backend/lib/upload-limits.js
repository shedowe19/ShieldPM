import errs from "./error.js";

/**
 * Multipart ceilings are deliberately one file above the business limit. Busboy
 * silently drops files beyond `limits.files`, so the extra slot lets the route
 * detect and reject the attempt instead of accepting a truncated upload.
 */
export const CERTIFICATE_UPLOAD_LIMITS = Object.freeze({
	fileSize: 10 * 1024 * 1024,
	files: 4,
	fields: 8,
	parts: 12,
	fieldSize: 64 * 1024,
});

export const AVATAR_UPLOAD_LIMITS = Object.freeze({
	fileSize: 2 * 1024 * 1024,
	files: 2,
	fields: 4,
	parts: 6,
	fieldSize: 16 * 1024,
});

/**
 * Count every uploaded file, including a repeated field.
 * @param {unknown} files
 * @returns {number}
 */
export const uploadedFileCount = (files) => {
	let total = 0;
	for (const file of Object.values(/** @type {Record<string, unknown>} */ (files || {}))) {
		total += Array.isArray(file) ? file.length : 1;
	}
	return total;
};

/**
 * Reject a request that exceeded the form's file cardinality.
 * @param {unknown} files
 * @param {number} maximum
 * @param {string} label
 * @returns {void}
 */
export const assertUploadedFileCount = (files, maximum, label) => {
	if (uploadedFileCount(files) > maximum) {
		throw new errs.ValidationError(`${label} accepts at most ${maximum} file${maximum === 1 ? "" : "s"}`);
	}
};
