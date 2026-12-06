# ADR: WCAG-2.2-AA-Release-Gate (A11Y-01 bis A11Y-06)

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Entscheidung hält den A11y-Release-Vertrag aus Paket 7 fest: semantische
Kontrast-Tokens, ein vollständiger Axe-Dokumentlauf, programmatisch verknüpfte
Formfehler und reduzierte Bewegung.

## Kontext

- **A11Y-01:** Der Axe-Lauf gegen den echten Proxy-Host-Dialog fand
  `color-contrast` mit 2,71:1 für Save/Add, 2,21:1 für das Available-Badge,
  4,34:1 für inaktive Tabs und 2,63:1 für die Icon-Settings-Überschrift. Die
  Ursachen waren verstreute Tailwind-Farbklassen (`bg-lime-600/90`,
  `bg-green-500`, `text-blue-400`) und ein zu heller `--muted-foreground`.
- **A11Y-02:** Der icon-only Toast-Close-Button hatte keinen zugänglichen Namen;
  Axe meldete `button-name` als `critical`.
- **A11Y-03:** `frontend/e2e/app-smoke.spec.ts` scannte nur `#app-content` und
  deaktivierte `color-contrast`. Portale, Dialoge, Toasts, Sidebar und Header
  lagen außerhalb des Scans.
- **A11Y-04:** Login und Setup renderten ohne `<main>`; der Card-Titel war als
  erste Überschrift ein `h3`.
- **A11Y-05:** Login-, Setup- und Proxy-Host-Fehler waren nur visuell neben dem
  Feld, nicht über `aria-invalid`/`aria-describedby` verknüpft; Required fehlte.
- **A11Y-06:** Der Endlos-Puls `animate-breathing` und Seitenanimationen liefen
  auch bei `prefers-reduced-motion: reduce` weiter.

## Entscheidung

1. **Kontrast über Tokens:** `--success`, `--warning`, `--success-text`,
   `--warning-text` und der bestehende `--destructive-text` bilden Füll- und
   Textfarben getrennt ab. `--muted-foreground` wird auf 44 % Helligkeit
   abgesenkt. Badges nutzen `success`/`warning`-Varianten; primäre
   Lime-Aktionen nutzen die `brand`-Button-Variante (`lime-700`/`lime-800`).
2. **Eine vollständige Browser-Gate:** `frontend/e2e/a11y-gate.spec.ts` scannt
   `document` mit aktivem `color-contrast` auf Login, Setup, Dashboard und im
   Proxy-Host-Dialog inklusive aller Tabs sowie im Toast-Zustand. Der Gate
   blockiert `serious`/`critical`, läuft ohne Retries und prüft zusätzlich
   Light/Dark und Mobile.
3. **Struktur und Formulare:** Login/Setup haben je ein `<main>` und ein `h1`;
   `CardTitle` akzeptiert eine Überschriftenebene. Fehler-IDs,
   `aria-invalid`, `aria-describedby`, `role="alert"` und native
   `required`-Attribute verbinden die zentralen Felder. Der React-Select der
   Domain-Namen nutzt das ARIA-äquivalente `aria-errormessage`.
4. **Reduzierte Bewegung:** Eine globale `prefers-reduced-motion`-Regel beendet
   Endlos- und Übergangsanimationen; `useReducedMotion` schaltet Framer-Motion
   für Seiten und Dashboard-Karten ab.

## Alternativen

- **Einzelne Farbklassen pro Fundstelle überschreiben:** hätte die nächste
  Statusanzeige wieder brechen lassen; verworfen zugunsten semantischer Tokens.
- **Nur den Dialog scannen:** hätte Login, Setup, Toasts, Sidebar und Header
  weiterhin ungeprüft gelassen; verworfen.
- **`aria-describedby` am React-Select erzwingen:** React Select setzt den
  Attributwert intern für Placeholder/Live-Region und überschreibt ihn. Das
  unterstützte `aria-errormessage` ist für Fehler das passendere ARIA-1.2-
  Attribut; native Felder nutzen weiterhin `aria-describedby`.
- **Animationen nur per CSS stoppen:** Framer-Motion nutzt JavaScript-Timing und
  würde weiterlaufen; deshalb zusätzlich `useReducedMotion`.

## Konsequenzen

- Neue Statusfarben müssen die Text-Tokens verwenden; rohe
  `text-green-500`/`text-yellow-500`/`text-red-500` sind für Text tabu.
- Der E2E-Gate läuft in der bestehenden CI-Stufe `test:e2e:ci` mit. Lokal:
  `cd frontend && yarn test:e2e:a11y`.
- `color-contrast` bleibt im Dokumentlauf aktiv; Ausnahmen brauchen einen
  dokumentierten Grund und dürfen `serious`/`critical` nicht verdecken.
- Transluzente und gradientenbasierte Flächen kann Axe nicht abschließend
  bewerten. Login-Karte und Dashboard-Statusflächen wurden deshalb zusätzlich
  manuell auf ihre worst-case-Hintergründe geprüft.

## Belege

- Vorher: Save 2,71:1, Available 2,21:1, Tabs 4,34:1, Icon Settings 2,63:1;
  Toast-Close ohne Namen.
- Nachher: `lime-700`/Weiß 4,69:1, Success-Füllung 5,04:1, Warning-Füllung
  5,01:1, `--muted-foreground` auf `--muted` 4,81:1, Icon-Settings
  `blue-800`/Weiß 8,72:1; Axe-Dokumentlauf ohne `serious`/`critical`.
- Tests: `frontend/e2e/a11y-gate.spec.ts` (3/3 Läufe grün),
  `frontend/src/index.css.contrast.test.ts`, `toast.test.tsx`,
  Login-/Setup-/Proxy-Host-Formulartests.
- Branch `fix/a11y-gate`, Basis `eea24abe`; nicht gepusht/gemergt.

## Offene Fragen

- TODO: Screenreader-Matrix (NVDA/VoiceOver), 200-%-Zoom und Firefox/WebKit
  stehen noch aus; der Gate deckt Chromium und Axe ab.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Frontend](../frontend/overview.md)
- [Tests](../testing/overview.md)
- [Theme & Styling (Tiefe)](../reference/ui/theme.md)
- [Index](../index.md)
