# Frontend

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Seite erklärt Aufbau und Konventionen der React-SPA: Routing, Datenabruf,
Berechtigungen, Formulare, Internationalisierung und Styling.

## Was existiert

```
frontend/src/
├── Router.tsx        Routen, Lazy-Loading, Berechtigungsschutz
├── App.tsx           Provider und Layout
├── api/              React-Query-Client und Hooks (137 Dateien)
├── components/       Wiederverwendbare UI (130 Dateien)
├── modals/           Dialoge (113 Dateien)
├── pages/            Seiten (163 Dateien)
├── hooks/            eigene Hooks (60 Dateien)
├── context/          Auth-, Theme-, Locale-Kontext
├── locale/           i18n-Ressourcen und Sprachliste
├── modules/          AuthStore, Permissions, Validations
├── notifications/    Toast-Ausgabe
└── types/            gemeinsame Typen
```

## Wie es funktioniert

- **Routing:** `Router.tsx` lädt jede Seite per `React.lazy()`. Einzelne Routen
  sind mit `HasPermission` geschützt; ein zentraler `RouteErrorBoundary` um den
  Routenbaum fängt Fehler (`Router.tsx:20-120,233`).
- **Berechtigungen:** `src/modules/Permissions.ts` definiert Bereiche und Aktionen;
  `HasPermission` ersetzt Routen ohne Recht durch einen Fehler-Alert und blendet
  Aktionen mit `hideError` still aus.
- **Datenabruf:** ausschließlich über React-Query-Hooks in `src/api/`. Einzige
  Ausnahme: statische Hilfe-Markdown-Dateien lädt `modals/HelpContent.tsx:23`
  direkt per `fetch`.
- **Formulare:** Mischung aus Formik und React Hook Form + Zod; neue Formulare
  sollen React Hook Form + Zod nutzen (`.cursorrules:175`).
- **Animation:** `framer-motion`; `AnimatedPage` blendet die neue Route sofort
  ein. Es gibt keine `AnimatePresence mode="wait"`-Exit-Blockade mehr.
  `AnimatedPage` und die Dashboard-Karten respektieren `useReducedMotion`; eine
  globale `prefers-reduced-motion`-Regel beendet zusätzlich CSS-Puls und
  Übergänge.

## UI und Styling

- Tailwind CSS 4.3 mit shadcn/ui-Komponenten auf Radix-Basis.
- Kontrast: `--success`, `--warning`, `--success-text`, `--warning-text` und
  `--destructive-text` trennen Füll- und Textfarben; Badges nutzen die
  `success`/`warning`-Varianten, primäre Lime-Aktionen die `brand`-Button-
  Variante. `--muted-foreground` bleibt auch auf `--muted` bei mindestens
  4,5:1. Details: [Theme & Styling](../reference/ui/theme.md).
- Icons aus `@tabler/icons-react` und `lucide-react`; keine weiteren Icon-Pakete.
- Theme-Umschalter und Farben: `frontend/src/components/ThemeSwitcher.tsx`,
  `frontend/src/index.css`.

## Internationalisierung

- 13 Sprachen: `bg, de, en, es, it, ja, ko, nl, pl, ru, sk, vi, zh`
  (`frontend/src/locale/lang/`).
- `lang-list.json` beschreibt die auswählbaren Sprachen.
- Neue UI-Texte brauchen mindestens einen Eintrag in `en.json`
  (`.cursorrules:190`). `en` ist die Basis, `de` wird auf voller Parität
  gehalten; die übrigen Sprachen dürfen explizit auf Englisch zurückfallen.
- `frontend/check-locales.cjs` macht fehlende Schlüssel in `en`/`de` zum Fehler
  und listet für jede andere Locale die konkret englisch bleibenden Schlüssel.
  Jede Fallback-Locale muss in `FALLBACK_LOCALES` deklariert sein; ein
  `check-locales.test.ts` sichert Fail-Closed-Verhalten und Glob-Übergabe.
- API-Fehler normalisiert `src/api/backend/base.ts` zu `ApiError` und liest
  `message_i18n` sowie `messageI18n`; `message` trägt den Übersetzungsschlüssel,
  sodass Login, Setup und Modale ihn über `<T>` in der aktiven Sprache rendern.

## Tests

- Vitest mit Testing Library, DOM-Umgebung `happy-dom`
  (`frontend/package.json:101,112,123`).
- Playwright für Browser-Smoke-Tests unter `frontend/e2e/`.
- A11y-Gate: `frontend/e2e/a11y-gate.spec.ts` scannt das ganze Dokument mit
  aktivem `color-contrast` auf Login, Setup, Dashboard und im Proxy-Host-Dialog
  (inkl. Tabs/Toast, Light/Dark/Mobile). Lokal:
  `yarn test:e2e:a11y`.
- Build-Prüfung: `yarn build` führt `tsc` und `vite build` aus
  (`frontend/package.json:21`). `frontend/performance-budget.json` begrenzt den
  größten JS-Chunk (126.000 B), alle JS-Chunks (1.250.000 B) und CSS
  (17.500 B); Baseline 2026-12-06: 119.897/1.209.131/16.837 B.
- `Router.navigation.test.tsx` prüft, dass die nächste Route ohne Timer und
  ohne Exit-Animation gemountet wird; `framer-motion-features.test.ts` hält
  `AnimatePresence` aus der Anwendungshülle.

## Risiken und Stolperfallen

- **Lazy-Loading:** Eine Seite ohne `React.lazy()` vergrößert das Startbundle und
  bricht die Bundle-Budget-Prüfung.
- **Direkter `fetch`:** umgeht Fehlerbehandlung, CSRF-Header und Query-Cache.
- **Fehlende Übersetzung:** `en.json` ist Pflicht, sonst zeigt die UI den Schlüssel.
- **Neue UI-Bibliothek:** nicht erlaubt; shadcn/ui und Radix erweitern.
- **Modal-Reste:** Dialoge müssen beim Schließen ihren Zustand zurücksetzen, sonst
  erscheint ein alter Entwurf erneut.

## Offene Fragen

- Unklar: Ob die Formik-Bestände mittelfristig vollständig auf React Hook Form
  migriert werden. `confidence: low`.

## Verwandte Seiten

- [Architektur](../architecture/overview.md)
- [API-Überblick](../api/overview.md)
- [Screens (Tiefe)](../reference/ui/screens.md)
- [Frontend-Internas (Tiefe)](../reference/ui/frontend-internas.md)
- [i18n (Tiefe)](../reference/ui/i18n.md)
