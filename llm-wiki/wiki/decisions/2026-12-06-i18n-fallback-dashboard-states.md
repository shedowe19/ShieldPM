# ADR: Lokalisierte API-Fehler, Locale-Fallback und Dashboard-Zustände

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Diese Entscheidung hält die Regeln aus Paket 8 fest: API-Fehler werden vor der
Anzeige normalisiert und lokalisiert, Kern-Locales bleiben vollständig, andere
Sprachen fallen nur deklariert auf Englisch zurück, und Dashboard-Widgets
unterscheiden Laden, Fehler, Leerzustand und Daten.

## Kontext

- **I18N-01:** Das Backend sendet `message_i18n`, der Client las nur
  `messageI18n`; Fehlerpayloads wurden vor der Auswertung nicht camelisisiert.
  Die deutsche UI zeigte deshalb den englischen Backend-Text, obwohl
  `error.invalid-auth` in allen Sprachdateien vorhanden war.
- **I18N-02:** `check-locales.cjs` meldete fehlende Schlüssel nur als Warnung,
  verglich sie außerdem nur gegen bereits geladene Locales. Die Setup-Texte
  für das Pflicht-Setup-Token waren hart englisch.
- **UX-01:** Dashboard-Zähler rendeten während des Ladens und bei Fehlern `0`;
  Zertifikats- und Top-Hosts-Widget gaben `null` zurück oder zeigten einen
  Leerzustand, obwohl die Abfrage fehlgeschlagen war.
- **DOC-01..05/OPS-01:** README, Backup-Doku, SECURITY.md, Configuration.md,
  Development.md und Demo-Compose wichen vom Code ab (Setup-Token, 64 GiB,
  4.5.x, Proxy-/Backup-Variablen, Build-Arg, `443/udp`).

## Entscheidung

1. **Ein normalisierter Client-Fehler:** `ApiError` trägt `status`, `code`,
   `message` und `messageId`. Der Client liest `message_i18n` und
   `messageI18n` sowie die jeweilige Root-Variante, bevorzugt den
   Übersetzungsschlüssel und nutzt `message` als Schlüssel für `<T>`. Damit
   erscheint `error.invalid-auth` in der aktiven Locale, ohne dass jede
   Fehlerstelle eine eigene Übersetzungslogik braucht.
2. **Kern-Locales und deklarierter Fallback:** `en` bleibt Basis, `de` muss
   volle Schlüsselparität halten. Alle anderen Locales dürfen fehlende
   Schlüssel über `mergeMessages` aus dem Englischen beziehen, müssen aber in
   `FALLBACK_LOCALES` in `check-locales.cjs` stehen. Fehlende Schlüssel in
   `en`/`de` sind Fehler; Fallback-Lücken werden pro Locale mit den konkreten
   Schlüsseln ausgegeben. Eine nicht deklarierte Locale lässt den Check
   fehlschlagen.
3. **Vier Widget-Zustände:** Dashboard-Zähler zeigen Skeletons beim Laden,
   `—` plus Fehler-Alert mit Retry bei Fehlern und echte Werte nur mit Daten;
   `0` bleibt ein gültiger Datenwert. Zertifikats-, Notizen- und
   Top-Hosts-Widget rendern `loading | error | empty | data`, wobei der
   Fehlerzustand nie als Leerzustand erscheint.
4. **Doku folgt dem Code:** Setup-Token in der README, 64 GiB und
   `BACKUP_MAX_BYTES` in der Backup-Doku, `4.5.x` in SECURITY.md,
   `TRUST_PROXY`/`TRUST_PROXY_CIDRS`/`BACKUP_MAX_BYTES` in der
   Konfigurationsreferenz, `SHIELDPM_NGINX_IMAGE` im Build-Befehl und
   `443/udp` im Demo-Compose.

## Alternativen

- **Fehlerpayload komplett camelisieren:** hätte auch Nutzdatenfelder
  verändert und die Fehlerform nicht typisiert; verworfen zugunsten einer
  expliziten `ApiError`-Normalisierung.
- **Alle 13 Locales auf volle Parität zwingen:** hätte erfundene
  Maschinenübersetzungen oder dauerhaft rote Checks erzeugt; verworfen.
- **Warnungen im Locale-Check beibehalten:** hätte neue Lücken weiterhin
  stillschweigend durchgelassen; verworfen zugunsten von Fehlern für Kern-
  Locales und einer deklarierten Fallback-Liste.
- **Nullwerte mit Spinner überdecken:** hätte bei Fehlern weiterhin `0`
  suggeriert; verworfen zugunsten getrennter Zustände.

## Konsequenzen

- Neue Fehler mit Übersetzung brauchen `message_i18n` im Backend und einen
  Schlüssel in `en.json`/`de.json`; andere Locales dürfen ihn auslassen.
- Neue Locales müssen im Check registriert werden, sonst schlägt er fehl.
- Neue Dashboard-Widgets müssen `isLoading`, `error` und den echten
  Leerzustand getrennt behandeln; `data ?? 0` ist für Zähler nur im
  Datenzustand zulässig.
- Doku-Änderungen an diesen Betriebswerten gehören in denselben Commit wie
  die Codeänderung.

## Belege

- Branch `fix/i18n-ux-docs` auf `fix/a11y-gate` @ `7d2fe708`; nicht gepusht,
  nicht gemergt.
- Tests: `frontend/src/api/backend/base.test.ts` (beide Schreibweisen,
  `ApiError`, Fallback), `frontend/src/pages/Login/localized-error.test.tsx`
  (deutsche Login-Meldung), `frontend/src/pages/Dashboard/*.test.tsx`
  (Laden/Fehler/Leer/Daten, Retry), `frontend/src/locale/lang/coverage.test.ts`
  (EN/DE-Parität, Setup-Schlüssel), `check-locales.cjs`.
- Verifikation: Frontend-Suite 229 Dateien/1088 Tests, Typecheck, Build,
  Bundle-Budget, E2E 14/14, Compose-Config und Locale-Check grün.

## Offene Fragen

- TODO: Die übrigen zehn Sprachen bleiben für die neuen Setup-Schlüssel auf
  Englisch; eine native Übersetzung braucht sprachkundige Review, keine
  Maschinenübersetzung.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Frontend](../frontend/overview.md)
- [Screens (Tiefe)](../reference/ui/screens.md)
- [i18n (Tiefe)](../reference/ui/i18n.md)
- [Index](../index.md)
