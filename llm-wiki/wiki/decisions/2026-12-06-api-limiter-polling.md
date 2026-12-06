# ADR: Getrennte API-Limiter und gedrosseltes Analytics-Polling

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Dokumentiert die Aufteilung des globalen API-Limiters und die reduzierten
Polling-Intervalle der Analytics-Seite gegen die Selbstsperre der Admin-UI.

## Titel

`2026-12-06-api-limiter-polling`

## Status

Seitenstatus: `active`
ADR-Zustand: accepted (Branch `fix/api-limiter-polling`, nicht gemergt)

## Kontext

Ein einziger globaler Limiter zählte Reads und Writes gemeinsam und erlaubte
500 Anfragen je IP in 15 Minuten. Ein sichtbarer Analytics-Tab erzeugte mit
Status (2 s), Summary/Series (10 s), Health (15 s) und DB-Stats (30 s) bis zu
720 Requests im selben Fenster. Nach etwa 11 Minuten antwortete die API mit 429,
auch für den Login. Zusätzlich formatierte `app.set("json spaces", 2)` jede
Produktionsantwort mit Einrückung.

## Entscheidung

Reads (`GET`/`HEAD`/`OPTIONS`) und Writes (`POST`/`PUT`/`PATCH`/`DELETE` und
sonstige Methoden) verwenden getrennte `express-rate-limit`-Instanzen mit
eigenem MemoryStore: 5.000 Reads beziehungsweise 400 Writes je IP und 15
Minuten. Beide bleiben vor Authentifizierung, CSRF und Body-Parsing. Der
Login-Limiter in `backend/routes/tokens.js` bleibt unverändert.

Die Analytics-Seite pollt den Netzwerkstatus nur noch alle 5 Sekunden,
Summary/Series für Live-Zeiträume alle 30 Sekunden (7d/30d weiterhin 60
Sekunden) und DB-Stats weiterhin alle 30 Sekunden. Das ergibt rund 330
Requests/15 min pro Tab statt 720.

JSON wird nur außerhalb von `NODE_ENV=production` mit zwei Leerzeichen
formatiert; Produktionsantworten bleiben kompakt.

## Alternativen

- **Nur den bestehenden Limiter erhöhen:** verworfen; ein einzelner hoher Wert
  schwächt den Write-Schutz oder lässt das Polling weiter am selben Budget
  nagen.
- **Polling ganz abschalten:** verworfen; die Live-Kennzahlen sollen sichtbar
  bleiben.
- **Teure Analytics-Reads separat limitieren:** für diesen Branch nicht nötig;
  die Endpunkte sind authentifiziert, und ein zweiter enger Bucket würde bei
  mehreren offenen Tabs erneut eine Selbstsperre erzeugen. Ein separater
  Missbrauchsschutz bleibt eine mögliche spätere Ergänzung.
- **JSON-Ausgabe ganz entfernen:** verworfen; das eingerückte Format ist lokal
  beim Debuggen nützlich.

## Konsequenzen

- Ein offener Analytics-Tab verbraucht nur noch einen kleinen Teil des
  Read-Budgets; Login und Writes bleiben erreichbar.
- Write-Floods werden weiterhin nach 400 Anfragen je IP und 15 Minuten
  blockiert.
- Produktionsantworten sind kleiner; lokale Entwicklung bleibt lesbar.
- Der MemoryStore zählt pro Prozess; Multi-Instanz-Betrieb braucht weiterhin
  einen gemeinsamen Store.

## Offene Fragen

- TODO: Gemeinsamen Rate-Limit-Store für Multi-Instanz-Deployments prüfen.
- TODO: Separat limitierten, aber ausreichend hohen Bucket für besonders teure
  Analytics-Reads bewerten, falls Missbrauch trotz Authentifizierung auftritt.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [Request-Lebenszyklus](../architecture/request-lifecycle.md)
- [Sicherheit](../security/overview.md)
- [Analytics](../reference/module/analytics.md)
- [Frontend-Internas](../reference/ui/frontend-internas.md)
- [Index](../index.md)
