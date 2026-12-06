# Theme & Styling

## Zweck

Beschreibung des Styling-Systems.

## Technologie

- **Tailwind CSS** v4.3 — Utility-first CSS (`frontend/package.json`)
- **shadcn/ui** (Radix UI) — Accessible UI-Primitives
- **Framer Motion** — Animationen
- **CSS Modules** — Für spezifische Styles (`.module.css`)

## Konfiguration

- Tailwind: `frontend/tailwind.config.js`
- PostCSS: `frontend/postcss.config.js`
- Basis-CSS: `frontend/src/index.css`
- shadcn/ui Config: `frontend/components.json`

## Theme-Wechsel

- `ThemeSwitcher.tsx` ermöglicht Dark/Light-Mode
- Theme-Präferenz wird im Browser gespeichert
- `useReducedMotion` und die globale `prefers-reduced-motion`-Regel in
  `index.css` stoppen Seitenübergänge, Puls und lange Transitions.

## Kontrast und semantische Farben

- Füll- und Textfarben sind getrennt: `--success`/`--warning`/
  `--destructive` sind Flächen, `--success-text`/`--warning-text`/
  `--destructive-text` sind Text. Jede Kombination erreicht mindestens 4,5:1.
- `--muted-foreground` steht auf 44 % Helligkeit, damit auch Tabs auf
  `--muted` 4,5:1 erreichen.
- Badges verwenden `variant="success"`/`"warning"`, primäre Lime-Aktionen die
  Button-Variante `brand` (`lime-700`, Hover `lime-800`). Rohe Statusklassen wie
  `text-green-500` sind für Text nicht mehr zulässig.
- `src/index.css.contrast.test.ts` prüft die Token-Paare in Light und Dark;
  `e2e/a11y-gate.spec.ts` prüft die gerenderten Seiten mit aktivem
  `color-contrast`.

## Icons

- **Lucide React** (`lucide-react`) — Primäre Icon-Bibliothek
- **Tabler Icons** (`@tabler/icons-react`) — Zusätzliche Icons

## Verwandte Seiten

- [Screens & Pages](./screens.md)
- [Komponenten](./komponenten.md)
