# Rechnungsprogramm: Einrichten und Warten

Für Marcel. Der Stukateur braucht diese Anleitung nicht.

## So ist es aufgebaut

- Eine Webseite ohne Server und ohne Datenbank, zusammen etwa 165 KB. Sie läuft auf Handy, Tablet und PC und nach dem ersten Öffnen auch ohne Internet.
- Kundendaten und Rechnungen liegen auf dem Gerät. Nach jeder Änderung werden sie zusätzlich in ein **privates** GitHub-Repository gesichert: jede Rechnung als PDF, dazu `daten.json` mit allem anderen.
- Benutzt wird nur der kostenlose Tarif „GitHub Free“. Es muss keine Zahlungsart hinterlegt werden.

Es gibt zwei Repositorys, die nicht verwechselt werden dürfen:

| Name | Sichtbarkeit | Inhalt |
| --- | --- | --- |
| `rechnungen` | öffentlich (für die kostenlose Webseite nötig) | nur das Programm, keine Kundendaten |
| `rechnungen-backup` | **privat** | Rechnungen und Kundendaten |

## Einrichten (einmalig)

### 1. Programm online stellen
1. Auf github.com anmelden oder ein kostenloses Konto anlegen.
2. „New repository“, Name `rechnungen`, **Public**, anlegen.
3. „uploading an existing file“ anklicken und alle Dateien aus dem ZIP hineinziehen (die Dateien selbst, nicht den Ordner). „Commit changes“.
4. Settings → Pages → Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, „Save“.
5. Nach ein paar Minuten läuft das Programm unter `https://DEINNAME.github.io/rechnungen/`.

### 2. Backup vorbereiten
1. „New repository“, Name `rechnungen-backup`, **Private**, anlegen. Es darf leer bleiben.
2. Profilbild → Settings → Developer settings → Personal access tokens → Fine-grained tokens → „Generate new token“.
3. Expiration: „No expiration“. Sonst fällt das Backup aus, sobald der Schlüssel abläuft (das Programm zeigt dann eine rote Meldung).
4. Repository access: „Only select repositories“ und nur `rechnungen-backup` auswählen.
5. Permissions → Repository permissions → **Contents: Read and write**. Sonst nichts.
6. Schlüssel erzeugen und kopieren. Er wird nur einmal angezeigt.

### 3. Gerät des Stukateurs
1. Die Adresse im Browser öffnen und zum Startbildschirm hinzufügen (iPhone: Teilen → „Zum Home-Bildschirm“, Android/PC: Browser-Menü → „App installieren“). Ab dann **nur über dieses Symbol** öffnen, denn auf dem iPhone sind die Daten von Safari und Symbol getrennt.
2. „Neu anfangen“ und die Firmendaten eintragen. Wenn es dieses Jahr schon Rechnungen gab, die nächste freie Nummer angeben.
3. Mehr → Online-Backup: GitHub-Name, `rechnungen-backup` und den Schlüssel eintragen, „Verbinden“. Das Programm verweigert das Hochladen, wenn das Repository öffentlich ist.
4. Eine Kontrolle auf github.com: In `rechnungen-backup` muss `daten.json` liegen.

## Passwort

- Einschalten unter Mehr → Passwort. Es verschlüsselt alles, was auf dem Gerät liegt: Kunden, Rechnungen, PDFs und den Backup-Schlüssel. Gefragt wird bei jedem Öffnen und nach 15 Minuten Pause.
- **Den Wiederherstellungscode aufschreiben und bei dir aufheben.** Damit lässt sich ein neues Passwort festlegen. Sind Passwort und Code weg, bleibt nur „Gerät leeren“ und alles aus dem Online-Backup holen.
- Das Passwort gilt je Gerät. Die Internetadresse selbst kann jeder öffnen, sieht dort aber nur ein leeres Programm.
- Nicht vom Passwort geschützt sind heruntergeladene PDFs, die Sicherungsdatei und das Backup auf GitHub. Das Backup schützt die GitHub-Anmeldung, dort am besten die Zwei-Faktor-Anmeldung einschalten.

## Mit dem Steuerberater klären

- Ist er **Kleinunternehmer** (§ 19)? Schalter unter Mehr → Meine Firma.
- Ist der Hauptkunde eine Baufirma? Dann beim Kunden „Baufirma“ wählen (**§ 13b**, Rechnung ohne MwSt.) und die USt-IdNr. eintragen.
- Reicht ihm die Ablage so? Das Programm sperrt fertige Rechnungen, vergibt fortlaufende Nummern und führt Stornos als eigene Rechnung. Es ist aber nicht nach GoBD geprüft oder zertifiziert.

## E-Rechnung

Jedes PDF enthält automatisch eine E-Rechnung im Format ZUGFeRD (Profil EN 16931). Ausstellen müssen Betriebe sie an andere Firmen in Deutschland ab 2027, wenn der Vorjahresumsatz über 800.000 € lag, sonst ab 2028. Kleinunternehmer und Rechnungen an Privatleute sind ausgenommen.
Ausnahme im Programm: Fehlt bei einer Baufirma die USt-IdNr., entsteht ein normales PDF. Das Programm warnt vorher.

## Warten

- **Ändern:** Datei im Repository `rechnungen` bearbeiten oder neu hochladen. Das Gerät holt die neue Fassung beim nächsten Öffnen mit Internet. Vorhandene Rechnungen bleiben, wie sie sind.
- **Neues oder verlorenes Gerät:** Adresse öffnen, „Daten aus dem Online-Backup holen“, Zugangsdaten eintragen, wieder ein Passwort einschalten. Den alten Schlüssel auf GitHub löschen, wenn das Gerät weg ist.
- **Aufbewahren:** Ausgangsrechnungen acht Jahre ab Jahresende. Das Backup-Repository so lange nicht löschen. Einmal im Jahr zusätzlich Mehr → Sicherungsdatei auf einen USB-Stick speichern, darin steckt alles samt PDFs.
- **Zwei Geräte** gehen auch, die Daten werden zusammengeführt. Neue Rechnungen dann möglichst mit Internet schreiben, sonst kann eine Nummer doppelt vergeben werden (das Programm meldet das).

## Grenzen

- Keine Abschlags- und Schlussrechnungen, Angebote oder Mahnungen.
- GitHub Pages ist laut GitHub nicht für Online-Shops und ähnliche Geschäftsseiten gedacht. Ein kleines internes Werkzeug ist etwas anderes, ausdrücklich geregelt ist dieser Fall aber nicht. Das Programm läuft unverändert auf jedem anderen Webspace mit HTTPS.
- GitHub ist ein US-Anbieter. Die Kundendaten im Backup sind nicht öffentlich, aber auch nicht zusätzlich verschlüsselt.

## Dateien

`app.js` Oberfläche · `rechnung.js` Rechenregeln und E-Rechnung · `pdf.js` PDF-Aufbau · `daten.js` Speichern und Backup · `fonts.js` Schrift Liberation Sans (SIL Open Font License 1.1) · `sw.js` Offline-Betrieb
