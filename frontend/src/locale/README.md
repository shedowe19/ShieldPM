# Internationalisation support

## Adding new translations

Modify the files in the `lang` folder directly.

## After making changes

Since we use the `lang` folder as the source of truth, no compilation step is needed.
Simply edit the JSON files in `frontend/src/locale/lang/`.

## Adding a whole new language

There's a fair bit you'll need to touch. Here's a list that may
not be complete by the time you're reading this:

- frontend/src/locale/lang/[yourlang].json
- frontend/src/locale/lang/lang-list.json
- frontend/src/locale/HelpDoc/[yourlang]/*
- frontend/src/locale/HelpDoc/index.ts
- frontend/src/locale/IntlProvider.tsx
- frontend/check-locales.cjs


## Checking for missing translations in languages

Run `node check-locales.cjs` in this frontend folder. The check is a release gate:

- `en` is the base locale and must contain every translation key used in the code.
- `de` is the second fully maintained core locale and must stay at full parity with `en`.
- Other locales may fall back to English for untranslated keys. Every such locale
  must be declared in `FALLBACK_LOCALES` in `check-locales.cjs`; the check prints
  the exact keys that fall back instead of silently accepting gaps.
- A locale that is neither core nor declared as a fallback fails the check, and a
  missing key in `en` or `de` is an error.
