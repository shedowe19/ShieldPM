# ADR: Ein Vertrag für `adv_limit_req_unit` über API, AI, GitOps und Templates

Status: active
Last verified: 2026-12-06
Confidence: high

## Zweck

Dokumentiert die Härtung des AI-Tool-Schemas und der Lua-Ausgabe für die
Request-Rate-Limit-Einheit (Audit SEC-04).

## Titel

`2026-12-06-ai-rate-limit-contract`

## Status

Seitenstatus: `active`
ADR-Zustand: accepted (Branch `fix/security-ai-schema`, gestapelt auf
`fix/security-hotfix-integration`, nicht gepusht/gemergt)

## Kontext

Das HTTP-Schema für Proxy-Hosts erlaubte für `adv_limit_req_unit` bereits
`enum: ["s", "m", null]`. Die AI-Tool-Definitionen in
`backend/internal/ai/tools.js` deklarierten dagegen nur `type: "string"`, und
`validateProxyHostFields` prüfte den Wert nicht. Dadurch konnte ein
strukturierter AI-Tool-Call den Payload `"; os.execute("id"); --` an den
Host-Service geben. Das Anubis-Frontend-Template in `proxy_host.conf` setzte
den Wert zusätzlich roh in `local unit = "{{ adv_limit_req_unit }}"`. Die
Ausnutzung ist bedingt: aktives AI-Feature, `anubis_enabled`, eine bestätigte
Tool-Ausführung und ein Rate-Limit > 0 sind nötig; ohne diese Kombination bleibt
der Pfad unerreichbar. Defense in Depth ist trotzdem erforderlich, weil GitOps
und Revisionen `validateProxyHostFields` umgehen.

## Entscheidung

1. **Ein Enum an allen Schreibgrenzen.** `create_proxy_host` und
   `update_proxy_host` deklarieren `adv_limit_req_unit` als
   `type: ["string", "null"]` mit `enum: ["s", "m", null]`. Der AI-Executor
   validiert jeden Tool-Call gegen dieses Schema.
2. **Serverseitige Prüfung im Host-Vertrag.** `validateAdvLimitReqUnit` in
   `lib/host-input.js` akzeptiert nur `s`, `m` und `null` (sowie `undefined`
   für partielle interne Updates) und wird von `validateProxyHostFields`
   aufgerufen.
3. **GitOps und Revisionen mitversorgen.** `validateHostTrafficPolicy` ruft
   denselben Validator auf. Beide Pfade erreichen diese Funktion über
   `prepareProxyHostPolicies` beziehungsweise `validateTrustedHostPolicies`.
4. **Lua-Ausgabe als Daten.** `proxy_host.conf` verwendet
   `{{ adv_limit_req_unit | luaString }}` und serialisiert Rate/Burst mit
   `plus: 0`. Die bereits gehärtete `_proxy_logic.conf` bleibt unverändert.
   Damit bleibt der Payload auch bei einer alten Row innerhalb eines
   Lua-String-Literals.
5. **Keine stillen Defaults.** Ungültige Werte werden abgelehnt, nicht auf `s`
   oder `null` korrigiert. Ein fehlender Wert bleibt `null`/abwesend.

## Alternativen

- **Nur das HTTP-Schema verschärfen:** verworfen; AI, GitOps und Revisionen
  schreiben über andere Pfade.
- **Nur im Template escapen:** verworfen; ein escaped Payload bleibt ein
  ungültiger Rate-Limit-Wert und die Semantik wäre undefiniert.
- **Werte still auf `s` normalisieren:** verworfen; verdeckt Fehler und ändert
  das Laufzeitverhalten still.
- **AI-Tool ganz entfernen:** verworfen; das Feld ist ein legitimes
  Host-Feature und wird von der UI genutzt.

## Konsequenzen

- AI-Tool-Calls mit einem anderen Unit-Wert enden mit einem
  `ValidationError`-Ergebnis, bevor `internalProxyHost` aufgerufen wird.
- Ein API-Request mit einem anderen Wert liefert 400; gültige `s`, `m` und
  `null` bleiben unverändert.
- GitOps-Importe und Revision-Restores mit einem Alt-/Fremdwert werden
  abgelehnt, statt eine potenziell gefährliche Konfiguration zu rendern.
- Eine bereits gespeicherte feindliche Row kann weiterhin gerendert werden,
  bleibt aber durch `luaString` ein harmloses String-Literal; der nächste
  Schreibvorgang repariert oder blockiert sie.
- Der bedingte Ausnutzungspfad (AI + Anubis + bestätigter Tool-Call) ist
  geschlossen; die allgemeine AI-Berechtigungsgrenze bleibt bestehen.

## Offene Fragen

- TODO: Ein zentraler Schema-Generator aus den API-Komponenten würde
  Drift zwischen REST- und AI-Schemas künftig strukturell verhindern.
- TODO: Weitere numerische Lua-Sinks (Rate/Burst) auch im HTTP-Schema auf
  sichere Ganzzahlen begrenzen; aktuell prüft `plus: 0` nur die Ausgabe.

## Verwandte Seiten

- [Entscheidungen](./README.md)
- [AI-Agent](../reference/module/ai-agent.md)
- [Proxy-Host](../reference/module/proxy-host.md)
- [Rate Limiting (öffentlich)](../../../docs/wiki/Request-Rate-Limiting.md)
- [Index](../index.md)
