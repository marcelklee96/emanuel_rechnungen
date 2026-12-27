# Rechnungsprogramm: Einrichten und Warten

Für Marcel als Admin. Der Stukateur braucht diese Anleitung nicht.

## So ist es aufgebaut

- **Das Programm** ist eine Webseite ohne eigenen Server, zusammen etwa 170 KB. Sie liegt im GitHub-Repository und wird über GitHub Pages ausgeliefert. Sie läuft auf Handy, Tablet und PC und nach dem ersten Öffnen auch ohne Internet.
- **Konten und Daten** liegen in einem eigenen Firebase-Projekt von Google (kostenloser Spark-Tarif, kein Zahlungsmittel nötig). Jeder Benutzer meldet sich mit E-Mail und Passwort an. Seine Kunden, Rechnungen und PDFs liegen online in seinem Konto und zusätzlich als Kopie auf seinem Gerät.
- **Rollen:** Der Admin legt Benutzer an, sperrt sie und kann zur Hilfe in ihr Konto sehen. Ein Benutzer sieht nur sein eigenes Konto. Das setzen die Zugriffsregeln in Firebase durch, nicht nur die Oberfläche.

Im öffentlichen Repository stehen keine Kundendaten. Die beiden Werte in `config.js` sind nicht geheim.

## Einrichten (einmalig, etwa 10 Minuten)

1. Auf https://console.firebase.google.com mit einem Google-Konto anmelden, **Projekt erstellen** (Name zum Beispiel `rechnungen`), Google Analytics ausschalten.
2. **Build → Authentication → Los gehts → Anmeldemethode**: „E-Mail-Adresse/Passwort“ aktivieren und speichern.
3. **Authentication → Nutzer → Nutzer hinzufügen**: deine E-Mail-Adresse und ein gutes Passwort. Das wird das Admin-Konto. Die **Nutzer-UID** aus der Liste kopieren.
4. **Build → Firestore Database → Datenbank erstellen**: Standort in Europa wählen (zum Beispiel `eur3` oder `europe-west3` Frankfurt), „Im Produktionsmodus starten“. Der Standort lässt sich später nicht mehr ändern.
5. **Firestore → Regeln**: den Inhalt der Datei `firestore.rules` einfügen, darin `HIER_ADMIN_UID` durch deine UID ersetzen, „Veröffentlichen“.
6. **Zahnrad → Projekteinstellungen → Allgemein → Meine Apps → Web-App (`</>`)** hinzufügen (ohne Hosting). Aus dem angezeigten Block `apiKey` und `projectId` in die Datei `config.js` im Repository eintragen.
7. Die Seite öffnen, als Admin anmelden und unter **Mehr → Benutzer → Neuer Benutzer** das Konto für den Stukateur anlegen. Das Startpasswort gibst du ihm persönlich.

## Programm auf Firebase Hosting (statt GitHub Pages)

Das Repository lädt das Programm bei jeder Änderung selbst zu Firebase Hosting hoch (`.github/workflows/hochladen.yml`). Dafür braucht GitHub einmalig einen Zugang, der nur Hosting darf:

1. https://console.cloud.google.com/iam-admin/serviceaccounts?project=rechnungenxxl öffnen, **Dienstkonto erstellen**, Name `github-hochladen`.
2. Im Schritt „Zugriff gewähren“ drei Rollen hinzufügen: **Firebase Hosting Admin**, **Service Usage Consumer**, **API Keys Viewer** (die deutschen Namen lauten ähnlich, einfach in das Suchfeld tippen). Fertig.
3. Das neue Dienstkonto anklicken → **Schlüssel → Schlüssel hinzufügen → Neuen Schlüssel erstellen → JSON**. Eine Datei wird heruntergeladen.
4. Im GitHub-Repository **Settings → Secrets and variables → Actions → New repository secret**: Name `FIREBASE_SERVICE_ACCOUNT`, als Wert den ganzen Inhalt der JSON-Datei. Danach die Datei vom PC löschen.
5. Unter **Actions → Auf Firebase hochladen → Run workflow** einmal starten. Das Programm läuft dann unter `https://rechnungenxxl.web.app/`.

Danach in `config.js` bei `neueAdresse` die neue Adresse eintragen. Die alte Adresse zeigt dann nur noch den Hinweis auf die neue. Wenn alle Geräte umgestellt sind, kann das Repository auf privat gestellt werden. GitHub Pages schaltet sich dabei ab.

## Gerät des Stukateurs

1. Die Adresse im Browser öffnen und zum Startbildschirm hinzufügen (iPhone: Teilen → „Zum Home-Bildschirm“, Android/PC: Browser-Menü → „App installieren“). Ab dann **nur über dieses Symbol** öffnen.
2. Mit seiner E-Mail-Adresse und dem Startpasswort anmelden, Firmendaten eintragen. Wenn es dieses Jahr schon Rechnungen gab, die nächste freie Nummer angeben.
3. Er bleibt auf dem Gerät angemeldet. Das Gerät selbst sollte deshalb eine Bildschirmsperre haben.

## Alltag als Admin

- **Benutzer sperren oder freigeben:** Mehr → Benutzer. Gesperrte kommen nicht mehr an die Online-Daten, gelöscht wird nichts.
- **Passwort vergessen:** Er tippt auf der Anmeldeseite auf „Passwort vergessen?“ und bekommt eine E-Mail mit einem Link. Du kannst die E-Mail auch unter Mehr → Benutzer auslösen.
- **In ein Konto sehen:** Mehr → Benutzer → Name → „Seine Rechnungen ansehen“. Änderungen landen dann bei ihm. Mit „Zurück zu meinem Konto“ wieder verlassen.
- **Konto ganz löschen:** nur in der Firebase-Konsole (Authentication → Nutzer, und Firestore → `konten/<UID>` und `nutzer/<UID>`).
- **Neues oder verlorenes Gerät:** einfach neu anmelden, alles kommt aus dem Online-Speicher. Bei Verlust das Passwort ändern (Mehr → Mein Konto) oder den Benutzer kurz sperren.
- **Programm ändern:** Datei im Repository bearbeiten oder neu hochladen. Die Geräte holen die neue Fassung beim nächsten Öffnen mit Internet.

## Passwörter

- Ein Startpasswort und jedes Passwort, das der Admin unter **Benutzer → Neues Passwort setzen** vergibt, gilt nur für die erste Anmeldung. Der Benutzer muss dann sofort ein eigenes festlegen. Bis dahin sperren die Zugriffsregeln seine Online-Daten.
- Damit das ohne eigenen Server und kostenlos geht, liegt bei Firebase nie das getippte Passwort, sondern ein daraus errechneter Schlüssel. Bei jeder Anmeldung hinterlegt das Programm diesen Schlüssel so, dass nur der Admin ihn lesen kann (`schluessel/<Benutzer>`). Damit setzt der Admin das neue Passwort. Ein lesbares Passwort steht nirgends. Der Admin könnte sich mit dem Schlüssel als der Benutzer anmelden. Er sieht dessen Rechnungen aber ohnehin.
- Hat sich ein Benutzer seit der Umstellung noch nie angemeldet oder sein Passwort per E-Mail geändert und sich danach nicht angemeldet, fehlt der Schlüssel. Dann hilft **E-Mail für neues Passwort schicken**.
- Grenze: Dass wirklich ein neues Passwort gesetzt wurde, kann Firebase ohne Server nicht nachprüfen. Das Programm erzwingt es. Wer die Schnittstelle von Hand bedient und das Ersatzpasswort kennt, könnte die Sperre abhaken, ohne es zu ändern.

## Fertige Rechnungen sind gesperrt

Sobald eine Rechnung fertig gemacht ist, legt das Programm ihren Inhalt zusätzlich im Feld `fest` ab. Die Zugriffsregeln lassen dieses Feld und die PDF-Datei danach nicht mehr ändern, auch nicht für den Admin im Programm. Ändern dürfen sich nur noch „bezahlt“ und der Storno-Vermerk. Löschen kann fertige Rechnungen nur der Admin, im Programm gibt es dafür keinen Knopf. Wer in die Firebase-Konsole kommt, kann technisch alles ändern. Das ist nur der Admin, nicht der Stukateur.

## Mit dem Steuerberater klären

- Ist er **Kleinunternehmer** (§ 19)? Schalter unter Mehr → Meine Firma.
- Ist ein Kunde eine Baufirma? Dann beim Kunden „Baufirma“ wählen (**§ 13b**, Rechnung ohne MwSt.) und die USt-IdNr. eintragen.
- Reicht ihm die Ablage so? Das Programm sperrt fertige Rechnungen, vergibt fortlaufende Nummern und führt Stornos als eigene Rechnung. Es ist aber nicht nach GoBD geprüft oder zertifiziert.

## E-Rechnung

Jedes PDF enthält automatisch eine E-Rechnung im Format ZUGFeRD (Profil EN 16931). Der Kunde bekommt also einfach das PDF. Ausstellen müssen Betriebe sie an andere Firmen in Deutschland ab 2027, wenn der Vorjahresumsatz über 800.000 € lag, sonst ab 2028. Kleinunternehmer und Rechnungen an Privatleute sind ausgenommen.
Ausnahme im Programm: Fehlt bei einer Baufirma die USt-IdNr., entsteht ein normales PDF. Das Programm warnt vorher.

## Aufbewahren

Ausgangsrechnungen acht Jahre ab Jahresende. Das Firebase-Projekt so lange nicht löschen. Einmal im Jahr zusätzlich Mehr → Sicherungsdatei auf einen USB-Stick speichern, darin steckt alles samt PDFs. Diese Datei ist nicht geschützt, also gut aufheben.

## Grenzen

- Kostenlos sind bei Firebase 1 GiB Speicher und täglich 50.000 Lese- und 20.000 Schreibvorgänge. Eine Rechnung braucht etwa 50 bis 100 KB, das reicht für viele tausend Rechnungen. Wird eine Tagesgrenze erreicht, geht es am nächsten Tag weiter, Kosten entstehen nicht.
- Über die offene Firebase-Schnittstelle kann sich jeder ein leeres Konto anlegen. Ohne Freischaltung durch den Admin kommt so ein Konto an keine Daten.
- Die Daten liegen unverschlüsselt bei Google (Standort wie in Schritt 4 gewählt) und als Kopie auf dem angemeldeten Gerät. Wer das entsperrte Gerät in der Hand hat, sieht die Rechnungen.
- Zwei Geräte gleichzeitig gehen. Neue Rechnungen dann möglichst mit Internet schreiben, sonst kann eine Nummer doppelt vergeben werden (das Programm meldet das).
- Keine Abschlags- und Schlussrechnungen, Angebote oder Mahnungen.
- GitHub Pages ist laut GitHub nicht für Online-Shops und ähnliche Geschäftsseiten gedacht. Das Programm läuft unverändert auch auf Firebase Hosting oder jedem anderen Webspace mit HTTPS.

## Dateien

`app.js` Oberfläche · `rechnung.js` Rechenregeln und E-Rechnung · `pdf.js` PDF-Aufbau · `daten.js` Speichern, Anmeldung, Online-Abgleich · `config.js` Firebase-Projekt · `firestore.rules` Zugriffsregeln · `fonts.js` Schrift Liberation Sans (SIL Open Font License 1.1) · `sw.js` Offline-Betrieb

## Ausgaben und Belege

Unter „Ausgaben“ werden Quittungen und Rechnungen für die eigenen Ausgaben abgelegt, als Foto vom Handy oder als PDF-Datei.

- Fotos werden vor dem Speichern automatisch verkleinert (rund 0,3 bis 0,7 MB statt mehrerer MB).
- Die Angaben (Datum, Betrag, von wem, wofür) liegen wie alle Datensätze unter `konten/<Benutzer>/saetze` (Schlüssel `r_…`), die Dateien unter `konten/<Benutzer>/belege`. Ein Dokument fasst knapp 1 MB, größere PDF-Dateien (bis 6 MB) werden in Teile zerlegt.
- Dafür braucht es in Firebase den Regel-Block für `belege` aus `firestore.rules`. Fehlt er, meldet das Programm, dass die Fotos noch nicht online gesichert sind. Alles andere wird trotzdem gesichert.
- Steckt in einer PDF-Datei eine E-Rechnung (ZUGFeRD ab Version 2, Factur-X), werden Datum, Betrag, Absender und Rechnungsnummer automatisch gelesen.
- „An den Steuerberater schicken“ packt die Belege eines Zeitraums samt Liste (CSV) in eine ZIP-Datei und merkt sie danach als verschickt.
- Der kostenlose Speicher von Firebase fasst 1.000 MB, das reicht für mehrere tausend Belege. Der Verbrauch steht unten auf der Seite „Ausgaben“.
- Das Foto ersetzt nicht von selbst den Zettel. Ob Papierbelege nach dem Fotografieren weggeworfen werden dürfen, entscheidet der Steuerberater.

## Belege automatisch lesen (freiwillig)

Ohne weiteres Zutun wird kein Beleg an einen KI-Dienst geschickt. Der Admin kann das Lesen je Benutzer einschalten:

1. Bei [Groq](https://console.groq.com/) ein Konto anlegen (kostenloser Tarif, keine Kreditkarte) und unter „API Keys“ einen Schlüssel erzeugen. Er beginnt mit `gsk_`.
2. Im Programm unter „Mehr“ → „Benutzer“ → Benutzer auswählen → „Belege automatisch lesen“ den Schlüssel eintragen.

Der Schlüssel liegt nur im geschützten Eintrag `nutzer/<Benutzer>` (Feld `ki`), nie im Quelltext. Der Benutzer bekommt ihn beim nächsten Öffnen des Programms. Danach geht jeder neu aufgenommene Beleg als Bild an Groq in den USA. Gelesen werden Datum, Betrag, Händler, Art, Rechnungsnummer und die gekauften Artikel mit Menge. Die Antwort füllt nur Felder, die noch leer sind.

- Aus eingescannten PDF-Dateien wird das Bild der Seite herausgeholt. PDF-Dateien ohne Bild (zum Beispiel Rechnungen aus einem Online-Shop) kann Groq so nicht lesen, dort trägt man von Hand ein. E-Rechnungen liest das Programm selbst, ohne KI.
- Ist das kostenlose Kontingent aufgebraucht oder das Netz weg, bleibt der Beleg vorgemerkt („wird noch gelesen“). Solange das Programm offen ist, versucht es das Lesen alle 5 Minuten erneut, außerdem bei jedem Öffnen.
- Die KI verliest sich manchmal beim Betrag. Er wird deshalb nur eingetragen, wenn die Summenzeile oder die Summe der Artikelpreise ihn bestätigt. Sonst bleibt das Feld leer.
- Nimmt Groq das Modell aus dem Angebot, meldet das Programm einen Fehler. Dann in `belege.js` bei `KI_DIENSTE` den Namen des neuen Modells mit Bilderkennung eintragen ([Liste](https://console.groq.com/docs/vision)).
- Ein Schlüssel von Mistral AI geht auch, dort kostet die Nutzung seit Herbst 2026 aber Geld.
