// Verbindung zum eigenen Firebase-Projekt. Beide Werte stehen in der Firebase-Konsole unter
// Projekteinstellungen → Allgemein → "Meine Apps" → Web-App. Sie sind nicht geheim.
window.FIREBASE = {
  apiKey: 'AIzaSyBuY4t7W6HUI7PLZ8dO2SfzEc-3Gdyofq4',
  projectId: 'rechnungenxxl',
  // Nur nach einem Umzug ausfüllen: Unter jeder anderen Adresse erscheint dann nur noch der Hinweis auf diese.
  neueAdresse: 'https://rechnungenxxl.web.app/',
  // Wer die Seite betreibt. Erst wenn Name, Anschrift und E-Mail ausgefüllt sind, erscheinen Impressum und Datenschutzerklärung.
  // Die Angaben sind dann für jeden sichtbar, auch ohne Anmeldung.
  betreiber: { name: '', strasse: '', ort: '', email: '', telefon: '', zusatz: '' },
};
