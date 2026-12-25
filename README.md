# Jarvis auf einem weiteren Windows-PC

Diese Einrichtung verändert den bisherigen PC nicht. Notizen, Termine und
Einstellungen bleiben im jeweiligen Browser gespeichert und werden nicht
zwischen den Geräten synchronisiert.

1. Zuerst die neuen Dateien dieses Projekts auf GitHub veröffentlichen oder den
   gesamten Jarvis-Ordner direkt auf den zweiten PC kopieren. Für den Download
   auf dem zweiten Windows-PC das Repository über
   [GitHub](https://github.com/Matte0-sec/Jarvis) mit **Code > Download ZIP**
   herunterladen und vollständig entpacken. Der Ordner muss `Jarvis-starten.ps1`,
   `desktop-server.ps1` und `parts` enthalten.
2. Für KI-Antworten auf diesem PC einen Groq-API-Schlüssel als
   **Benutzerumgebungsvariable** mit dem Namen `JARVIS_GROQ_API_KEY` einrichten
   (Windows-Suche: „Umgebungsvariablen für dieses Konto bearbeiten“).
   Den Schlüssel nicht in Dateien, GitHub oder den Chat kopieren.
   Für die KI-Bildanalyse ist zusätzlich `JARVIS_OPENROUTER_API_KEY` nötig.
   Die Nutzung dieser Dienste kann Kosten verursachen.
3. PowerShell im entpackten Ordner öffnen und ausführen:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Jarvis-starten.ps1
   ```

   Der Starter öffnet den lokalen Dienst in einem separaten Fenster und danach
   die Jarvis-Webseite im Standardbrowser. Das Dienstfenster geöffnet lassen.
   Falls der Dienst bereits läuft, wird er nicht erneut gestartet. Zum Beenden
   das Dienstfenster schließen. Die Ausführungsrichtlinie wird nur für die
   gestarteten PowerShell-Prozesse umgangen, nicht dauerhaft geändert.
4. Mikrofon- und Kameraberechtigungen im Browser erlauben. Die Webseite benötigt
   Internet und eine erfolgreiche GitHub-Pages-Veröffentlichung; unterstützte
   Sprachfunktionen und Stimmen hängen vom Browser und Windows ab.
5. In Jarvis unten prüfen, ob bei **Desktop** „lokal bereit“ und bei **KI**
   „Groq bereit“ steht. Ein gesetzter Schlüssel allein bestätigt noch nicht, dass
   er gültig ist oder der Dienst verfügbar ist; eine KI-Frage ausprobieren.

Für den Programmiermodus wird zusätzlich Ollama mit dem Modell
`qwen2.5-coder:3b` benötigt. Apps wie VS Code oder Teams müssen auf dem
jeweiligen PC installiert sein. Ohne optionale Komponenten sind nur die
entsprechenden Funktionen nicht verfügbar.
Der Programmiermodus priorisiert standardmäßig HTML, CSS und JavaScript, wenn
keine Programmiersprache ausdrücklich angegeben wird.

Wenn der Dienst nicht startet, das separate PowerShell-Fenster auf Fehler prüfen
und sicherstellen, dass Port 51827 auf dem zweiten PC nicht anderweitig belegt
ist. Bei Browser- oder Mikrofonproblemen die Berechtigungen prüfen.
