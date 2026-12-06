# AI-Agent

## Zweck

Dokumentation des integrierten AI-Assistenten.

## Kontext

Der AI-Agent ermöglicht natürlichsprachliche Interaktion mit ShieldPM — sowohl über die Web-UI als auch über Telegram (ChatOps).

## Wichtige Dateien

| Datei                                               | Beschreibung                                                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `frontend/src/components/AiChat/AiChatLauncher.tsx` | Gemeinsamer Sidebar-Trigger und bedarfsorientierter Loader für genau eine Chat-Instanz                       |
| `frontend/src/components/AiChat/AiChat.tsx`         | Seitlicher KI-Chat-Dialog mit lokalisierten Screenreader-Labels; wird erst nach einer Trigger-Aktion geladen |
| `backend/internal/ai.js`                            | AI-Konfiguration und Chat-Loop                                                                               |
| `backend/internal/ai/executor.js`                   | Ausführung strukturierter Tool-Aufrufe                                                                       |
| `backend/internal/ai/providers.js`                  | Provider-Abstraktion (Gemini, Ollama, OpenAI-kompatibel)                                                     |
| `backend/internal/ai/tools.js`                      | Tool-Definitionen und Vorauswahl privilegierter Funktionen                                                   |
| `backend/internal/ai/prompt.js`                     | System-Prompt                                                                                                |

## Provider

| Provider          | Paket                   | Beschreibung                                 |
| ----------------- | ----------------------- | -------------------------------------------- |
| Google Gemini     | `@google/generative-ai` | Cloud-AI                                     |
| Ollama            | HTTP API (`fetch`)      | Native `/api/chat` bei Port 11434 ohne `/v1` |
| OpenAI-kompatibel | HTTP API (`fetch`)      | Server mit Chat-Completions-Endpunkt         |

## Tools

Der AI-Agent kann Aktionen im System ausführen (Tool-Calling). Die verfügbaren Tools sind in `tools.js` definiert (z. B. Hosts erstellen, Zertifikate erneuern, IP-Ranges aktualisieren, Status abfragen).

### Schemavertrag

Jeder Tool-Call wird vor dem Serviceaufruf gegen das veröffentlichte JSON-Schema validiert; unbekannte
Felder sind abgelehnt (`additionalProperties: false`). Die Proxy-Host-Tools `create_proxy_host` und
`update_proxy_host` deklarieren `adv_limit_req_unit` als `["string", "null"]` mit
`enum: ["s", "m", null]`. Ein Injection-Payload wird deshalb bereits vom Executor mit einem
`ValidationError` abgelehnt, bevor `internalProxyHost` aufgerufen wird. Der Host-Service prüft denselben
Vertrag erneut, sodass auch GitOps- und Revisionspfade nur `s`, `m` oder `null` speichern können.

### Globale Systemaktionen

Die globalen Tools `test_nginx_config`, `force_nginx_reload` und `renew_ip_ranges` werden nur bei erfolgreicher
Prüfung von `settings:update` an das Modell übergeben. Der Executor prüft dieselbe Berechtigung unmittelbar vor der
Ausführung erneut. Damit können eingebettete oder halluzinierte Tool-Calls weder einen Nginx-Test/-Reload noch eine
Aktualisierung der IP-Ranges ohne Berechtigung auslösen.

Das lesende Tool `get_system_status` folgt der Zugriffsgrenze von `/api/analytics/status`: Es benötigt
`analytics:list`, wird ohne diese Capability nicht angeboten und prüft die Berechtigung vor dem Auslesen der
Netzwerkmetriken erneut.

Das Audit-Log-Tool `get_audit_log` benötigt `auditlog:list`. Ohne diese Capability wird es nicht an das Modell
übergeben; der Executor prüft sie nochmals vor dem delegierten Abruf über `internal/audit-log.js`. Damit können
eingebettete oder halluzinierte Tool-Calls keine administrativen Aktionsprotokolle auslesen.

Das Erzeugen eines internen Client-Zertifikats (`create_client_certificate`) benötigt `certificates:create`. Ohne diese
Capability wird das Tool nicht an das Modell übergeben; der Executor prüft sie vor dem Zugriff auf die interne PKI noch
einmal. Dadurch können nicht berechtigte AI-Aufrufe weder eine Root-CA anstoßen noch PKCS#12-Dateien erzeugen.

Die Erneuerung von Let's-Encrypt-Zertifikaten (`renew_certificate`) benötigt `certificates:update` und wird ohne diese
Capability ebenfalls nicht an das Modell übergeben. Der Executor delegiert an `internalCertificate.renew()`, das die
Berechtigung, den Owner-Scope und das Audit-Logging selbst durchsetzt. Damit kann ein eingebetteter Tool-Call keine
Certbot-Erneuerung mit reinen Leserechten auslösen.

### Cloudflared- und Tor-Aktionen

Die Cloudflared- und Tor-Tools werden vor dem Modellaufruf anhand ihrer jeweiligen Capability ausgefiltert. Der
Executor prüft bei jeder Ausführung erneut `cloudflared_tunnels:*` beziehungsweise `tor_onions:*`. Abfragen und
Mutationen werden für eingeschränkte Berechtigungen zusätzlich auf `owner_user_id` begrenzt; nur Sichtbarkeit `all`
erlaubt den Zugriff auf fremde Objekte. Erfolgreiche Erstellungen, Änderungen, Löschungen sowie Start-/Stopp-Aktionen
werden über `internal/audit-log.js` protokolliert.

### DDNS-Löschung

Das Tool `delete_ddns_provider` delegiert ausschließlich an `internal/ddns-provider.js`. Der Service prüft
`ddns_providers:delete` und löst den Provider anschließend über seinen autorisierten Leseweg auf. Dadurch greift bei
eingeschränkter Sichtbarkeit derselbe `owner_user_id`-Scope wie bei Abfragen; fremde Provider werden weder gelöscht noch
protokolliert. Administratoren mit Sichtbarkeit `all` behalten die Möglichkeit, fremde Provider zu verwalten.

## Verhalten

Die Konfigurationsabfrage liefert Standardwerte ausschließlich, wenn `ai-config` mit einem expliziten 404-Fehler fehlt. Berechtigungs- und Datenbanklesefehler werden an die Oberfläche weitergegeben; sie dürfen vorhandene Provider-, Modell- und Zugangsdaten nicht als leere, speicherbare Konfiguration darstellen. Auch Speichern bricht bei einem fehlgeschlagenen Existenzcheck ab, statt vorhandene Metadaten zu ersetzen. `ai-config-read-errors.spec.js` prüft fehlende Einträge, Lesefehler, verweigerte Berechtigungen sowie Lesen und Speichern mit dem tatsächlichen SQLite-Settings-Modell und verschlüsseltem API-Schlüssel.

1. Die Web-UI sendet an `routes/ai.js`; ChatOps ruft `internal/ai.js` direkt auf.
2. `internal/ai.js` startet den Chat-Loop: System-Prompt aus `prompt.js`, vom Aufrufer mitgesendete History und aktueller User-Input. ChatOps übergibt für jede Nachricht eine leere History.
3. Der Provider (`providers.js`) ruft das LLM (Gemini, Ollama oder OpenAI-kompatibel) und liefert ggf. Tool-Calls zurück.
4. Tool-Calls werden anhand der Definitionen in `tools.js` durch `executor.js` gegen die internen ShieldPM-Module ausgeführt; das Ergebnis wandert zurück in den Loop.
5. Final-Antwort wird zurück an Frontend/Telegram geschickt.

### Seitlicher Web-Chat

`Sidebar.tsx` rendert für die mobile und Desktop-Navigation nur die leichten, gemeinsamen Trigger aus
`AiChatLauncher.tsx`. Erst eine Aktivierung lädt den Dialog `AiChat.tsx` dynamisch; damit bleiben auch `AiMessage.tsx`,
`react-markdown` und `remark-gfm` aus der initialen Anwendungshülle. Der Loader bleibt nach dem Schließen gemountet,
sodass es bei responsiven Wechseln nur eine Dialoginstanz gibt und der lokale Nachrichtenverlauf erhalten bleibt.

Der dynamische Chat-Inhalt besitzt eine eigene `RouteErrorBoundary`, da der Sidebar-Loader außerhalb der
Routenansicht liegt. Schlägt das Laden oder Rendern des Chats fehl, bleiben Navigation und aktuelle Seite erhalten;
eine lokalisierte Fehlermeldung mit Neuladen-Aktion erscheint separat. `AiChatLauncher.error.test.tsx` sichert einen
fehlgeschlagenen Chunk-Import und die weiterhin verfügbare Anwendung ab.

## Integration mit ChatOps

Über Telegram kann der AI-Agent gesteuert werden. Dafür synthetisiert `chat.js` temporäre JWT-Tokens (`ctx.shieldAccess`) für authentifizierte Interaktion.

## Abhängigkeiten

- `@google/generative-ai` — Gemini-SDK
- HTTP-Client für Ollama und OpenAI-kompatible APIs
- `internal/setting.js` — speichert Provider-Konfiguration (Provider, Model, API-Key, Base-URL)
- `internal/ai.js` — `GET /api/ai/config` liefert im Feld `api_key` nur die Maske `********` und `api_key_configured`; der entschlüsselte Schlüssel bleibt serverseitig für Provider-Aufrufe. `setConfig` gibt die maskierte Projektion zurück, und ein Modell-Refresh mit der Maske löst den gespeicherten Schlüssel intern auf.
- `internal/chat.js`, `lib/access.js` und `lib/config.js` — kurzlebiges Zugriffsobjekt für berechtigte Telegram-Nachrichten
- `internal/audit-log.js` — Protokollierung durch einzelne Fachservices, sofern die jeweilige Aktion einen Audit-Eintrag schreibt. Die Audit-Tabelle hat keine eigene KI-Kennzeichnung; `access.is_ai` wird dort derzeit nicht gespeichert.
- Aufgerufen von `routes/ai.js` und `internal/chat.js` (ChatOps)

### OpenAI-kompatible Provider und Tool-Folgerunden

`getLocalEndpoint()` bewahrt Pfadpräfixe eines vorgeschalteten Proxys und verhindert doppelte `/v1`-Segmente bei Base-URLs mit abschließendem Slash. OpenAI-kompatible Anfragen enthalten keine ausschließlich für Ollama vorgesehenen `options`- oder `keep_alive`-Felder.

Folgerunden behalten sämtliche bisherigen Assistant-Tool-Calls und Tool-Ergebnisse. Strukturierte Tool-Calls werden auch aus Folgeantworten gelesen, und die Tool-Definitionen werden erneut mitgesendet. Fehlerergebnisse behalten die zugehörige Tool-Call-ID. Netzwerkaufrufe lokaler beziehungsweise OpenAI-kompatibler Provider haben ein Zeitlimit von zwei Minuten.

Das Tool `create_user` verlangt ein explizites Passwort mit mindestens acht Zeichen; ein vorhersehbares Standardpasswort wird nicht eingesetzt.

### Strukturierte Aktionen und Konto-Verträge

Nur strukturierte Tool-Aufrufe des Providers dürfen Aktionen auslösen. JSON-Beispiele, XML-Fragmente oder Funktionsnamen in normalem Antworttext bleiben Text; eine nachträgliche Extraktion und Ausführung entfällt. Tool-Namen sind eindeutig. Fehlt nach Tool-Aufrufen eine finale Antwort, behauptet der Fallback keine erfolgreiche Änderung.

`create_user` übergibt das deklarierte `auth.secret` als lokale Authentifizierung vom Typ `password`. Passwortänderungen übersetzen die Tool-Argumente in den Servicevertrag mit `secret` und gegebenenfalls `current`. Damit greifen Passwort-Hashing und bestehende Berechtigungsprüfungen des Benutzer-Service. Die Browser-Aktionen „als Benutzer anmelden“ und API-Token-Erstellung werden nicht als KI-Tools angeboten, da deren sichere Ausgabe beziehungsweise Sitzungsübernahme eine UI-Interaktion benötigt.

Wartungsmodus-Tools nutzen ausschließlich die Nginx-Konfiguration durch `internalProxyHost.update()` und rendern keine zweite Konfiguration aus einer für öffentliche Antworten bereinigten Host-Kopie. Modelllisten-Anfragen haben zehn Sekunden Zeitlimit. Die Chat-Route protokolliert Nachrichtenlängen statt Nachrichteninhalte. Der Chat-Loop führt höchstens fünf Tool-Runden pro Anfrage aus und speichert selbst keine dauerhafte Chat-History.

### Demo-Grenzen und Tor-Fehler

Der Executor prüft für Stream-Weiterleitungen das tatsächliche Feld `forwarding_host`; Hostnamen und IPv6-Klammern werden vor der Prüfung vereinheitlicht. Auch Updates von Streams, Weiterleitungs- und 404-Hosts durchlaufen die Demo-Prüfung. Sämtliche schreibenden Tor-Tools sind im Demo-Modus gesperrt, einschließlich Start, Stop und Löschen.

Meldet der Tor-Service bei Erstellung oder Start `null` beziehungsweise `false`, erhält das Modell ein Fehlerergebnis. Der Executor erzeugt dafür keinen Audit-Eintrag mit angeblichem Erfolg.

### Strukturierte Fehler und vertrauliche Diagnosen

Fehlende API-Schlüssel, ungültige Provider-URLs und ein deaktivierter Assistent verwenden öffentliche
`ConfigurationError`-Fehler (HTTP 400) mit lokal festgelegten Meldungen. Demo-Sperren verwenden `PermissionError`
(HTTP 403). Explizit behandelte Provider-Ausfälle verwenden private `InternalError`-Fehler (HTTP 500). Die
zugehörigen HTTP-Antworttexte, Transportursachen und weiteren Diagnosen bleiben in `previous` für die interne
Auswertung erhalten und werden nicht als öffentliche API-Meldung ausgegeben.

Der Tool-Executor gibt ausschließlich ausdrücklich öffentliche Fehlermeldungen an das Modell weiter. Interne und
unbekannte Fehler erscheinen als `Internal Error`, einschließlich fehlgeschlagener Nginx-Tests. Die Zuordnung zur
Tool-Call-ID bleibt erhalten, ohne private Prozessausgaben oder Provider-Antworten in die Folgerunde zu übernehmen.

## Offene Fragen

Siehe zentrale Sammelseite [Offene Fragen](../offene-fragen.md).

## Verwandte Seiten

- [ChatOps](./chatops.md)
- [Modulübersicht](./README.md)
