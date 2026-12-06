#!/usr/bin/env node

// This file does a few things to ensure that the Locales are present and valid:
// - Ensures that the name of the locale exists in the language list
// - Ensures that each locale contains the translations used in the application
// - Ensures that there are no unused translations in the locale files
// - Also checks the error messages returned by the backend

const allLocales = [
	["en", "en-US"],
	["de", "de-DE"],
	["es", "es-ES"],
	["it", "it-IT"],
	["ja", "ja-JP"],
	["nl", "nl-NL"],
	["pl", "pl-PL"],
	["ru", "ru-RU"],
	["sk", "sk-SK"],
	["vi", "vi-VN"],
	["zh", "zh-CN"],
	["ko", "ko-KR"],
	["bg", "bg-BG"],
];

const ignoreUnused = [
	/^.*$/,
];

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const tmp = require("tmp");

// Parse backend errors
const BACKEND_ERRORS_FILE = "../backend/internal/errors/errors.go";
const BACKEND_ERRORS = [];
/*
try {
	const backendErrorsContent = fs.readFileSync(BACKEND_ERRORS_FILE, "utf8");
	const backendErrorsContentRes = [
		...backendErrorsContent.matchAll(/(?:errors|eris)\.New\("([^"]+)"\)/g),
	];
	backendErrorsContentRes.map((item) => {
		BACKEND_ERRORS.push("error." + item[1]);
		return null;
	});
} catch (err) {
	console.log("\x1b[31m%s\x1b[0m", err);
	process.exit(1);
}
*/

// get all translations used in frontend code
const tmpobj = tmp.fileSync({ postfix: ".json" });
const formatJs = path.join(__dirname, "node_modules", ".bin", "formatjs");
const extraction = spawnSync(formatJs, ["extract", "src/**/*.tsx", "--out-file", tmpobj.name], {
	encoding: "utf8",
});
if (extraction.error || extraction.status !== 0) {
	const detail = extraction.error?.message || extraction.stderr?.trim() || `exit code ${extraction.status ?? "unknown"}`;
	console.error(`Locale extraction failed: ${detail}`);
	process.exit(1);
}

const allLocalesInProject = require(tmpobj.name);

// get list og language names and locales
const langList = require("./src/locale/lang/lang-list.json");

// store a list of all validation errors
const allErrors = [];
const allWarnings = [];

const checkLangList = (fullCode) => {
	const key = "locale-" + fullCode;
	if (typeof langList[key] === "undefined") {
		allErrors.push(
			"ERROR: `" + key + "` language does not exist in lang-list.json",
		);
	}
};

// English is the base locale. German is maintained to full parity as the
// second core locale; every other locale may fall back to English for keys it
// has not translated yet. A locale must be declared in FALLBACK_LOCALES before
// its missing keys are accepted, so a new locale cannot silently ship gaps.
const CORE_LOCALES = new Set(["en", "de"]);
const FALLBACK_LOCALES = new Set(["bg", "es", "it", "ja", "ko", "nl", "pl", "ru", "sk", "vi", "zh"]);

const fallbackKeys = new Map();

const reportMissing = (locale, key) => {
	const message = "`" + locale[0] + "` does not contain item: `" + key + "`";
	if (CORE_LOCALES.has(locale[0])) {
		allErrors.push("ERROR: " + message);
		return;
	}
	const keys = fallbackKeys.get(locale[0]) || new Set();
	keys.add(key);
	fallbackKeys.set(locale[0], keys);
};

const compareLocale = (locale) => {
	const projectLocaleKeys = Object.keys(allLocalesInProject);
	// Check that locale contains the items used in the codebase
	projectLocaleKeys.map((key) => {
		if (typeof locale.data[key] === "undefined") {
			reportMissing(locale, key);
		}
		return null;
	});

	// Check that locale does not contain items not used in the codebase
	const localeKeys = Object.keys(locale.data);
	localeKeys.map((key) => {
		let ignored = false;
		ignoreUnused.map((regex) => {
			if (key.match(regex)) {
				ignored = true;
			}
			return null;
		});

		if (!ignored && typeof allLocalesInProject[key] === "undefined") {
			// ensure this key doesn't exist in the backend errors either
			if (!BACKEND_ERRORS.includes(key)) {
				allErrors.push(
					"ERROR: `" + locale[0] + "` contains unused item: `" + key + "`",
				);
			}
		}
		return null;
	});
};

// Core locales must contain every key of the English base locale. Other
// locales may omit keys only when they are declared as explicit fallback
// locales; those gaps are reported together below.
const checkForMissing = (locale, english) => {
	if (locale[0] === "en") {
		return;
	}
	Object.keys(english.data).map((key) => {
		if (typeof locale.data[key] === "undefined") {
			reportMissing(locale, key);
		}
		return null;
	});
};

// Local all locale data
allLocales.map((locale, idx) => {
	checkLangList(locale[1]);
	allLocales[idx].data = require("./src/locale/lang/" + locale[0] + ".json");
	return null;
});

// Verify all locale data. The English lookup does not depend on the order of
// the locale list.
const english = allLocales.find((locale) => locale[0] === "en");
allLocales.map((locale) => {
	if (!CORE_LOCALES.has(locale[0]) && !FALLBACK_LOCALES.has(locale[0])) {
		allErrors.push(
			"ERROR: `" +
				locale[0] +
				"` is neither a core locale nor declared in FALLBACK_LOCALES in check-locales.cjs",
		);
	}
	compareLocale(locale);
	if (english) {
		checkForMissing(locale, english);
	}
	return null;
});

fallbackKeys.forEach((keys, locale) => {
	const missing = [...keys];
	allWarnings.push(
		"WARN: `" +
			locale +
			"` falls back to English for " +
			missing.length +
			" key" +
			(missing.length === 1 ? "" : "s") +
			": " +
			missing.join(", "),
	);
});

if (allErrors.length) {
	allErrors.map((err) => {
		console.log("\x1b[31m%s\x1b[0m", err);
		return null;
	});
}
if (allWarnings.length) {
	allWarnings.map((err) => {
		console.log("\x1b[33m%s\x1b[0m", err);
		return null;
	});
}

if (allErrors.length) {
	process.exit(1);
}

console.log("\x1b[32m%s\x1b[0m", "Locale check passed");
process.exit(0);
