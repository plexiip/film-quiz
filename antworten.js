// Prüft getippte Antworten. Tippfehler, fehlende Artikel und Kurzformen zählen.
// Weitere gültige Antworten pro Film, zusätzlich zum Titel und seinen Teilen vor und nach ":" oder "–".
const AUCH_RICHTIG = {
  "Findet Nemo": "nemo, finding nemo", "Der Herr der Ringe": "lord of the rings, hdr, ringe", "Forrest Gump": "forrest",
  "Kevin – Allein zu Haus": "home alone, kevin allein zuhause", "Der weiße Hai": "jaws",
  "Zurück in die Zukunft": "back to the future", "E.T. – Der Außerirdische": "et, e t",
  "Der König der Löwen": "lion king", "Die Eiskönigin": "frozen, elsa", "Oben": "up", "WALL·E": "walle, wall e",
  "Die Schöne und das Biest": "beauty and the beast", "Arielle, die Meerjungfrau": "arielle, little mermaid",
  "Schindlers Liste": "schindlers list", "Das Schweigen der Lämmer": "silence of the lambs, hannibal lecter",
  "Star Wars: Eine neue Hoffnung": "krieg der sterne, a new hope", "Harry Potter und der Stein der Weisen": "harry potter, potter",
  "Fluch der Karibik": "pirates of the caribbean, jack sparrow", "The Dark Knight": "batman, joker", "Spider-Man": "spiderman",
  "Der Marsianer": "the martian", "The Wolf of Wall Street": "wolf of wallstreet", "Tatsächlich … Liebe": "love actually",
  "Und täglich grüßt das Murmeltier": "murmeltier, groundhog day", "Die Truman Show": "truman",
  "Ziemlich beste Freunde": "intouchables", "Der Schuh des Manitu": "manitu", "Fack ju Göhte": "fuck you goethe, fack ju goete",
  "Der Pate": "the godfather, godfather", "Indiana Jones: Jäger des verlorenen Schatzes": "indy",
  "James Bond 007: Casino Royale": "james bond, bond, 007", "Stirb langsam": "die hard",
  "Die Verurteilten": "shawshank redemption", "The Green Mile": "greenmile", "Der Soldat James Ryan": "saving private ryan, james ryan",
  "Django Unchained": "django", "Sieben": "seven, se7en, 7", "Es": "it", "Der Exorzist": "the exorcist", "Blair Witch Project": "blair witch",
  "Mrs. Doubtfire": "doubtfire, misses doubtfire", "Der Teufel trägt Prada": "devil wears prada",
  "Drei Haselnüsse für Aschenbrödel": "3 haselnusse fur aschenbrodel, aschenbrodel, aschenputtel, cinderella",
  "Die Tribute von Panem": "hunger games, panem", "The Fast and the Furious": "fast and furious, fast furious",
  "Die Monster AG": "monsters inc", "Die Unglaublichen": "the incredibles",
  "Ich – Einfach unverbesserlich": "einfach unverbesserlich, minions, despicable me", "Das Dschungelbuch": "jungle book",
  "Charlie und die Schokoladenfabrik": "schokoladenfabrik, charlie and the chocolate factory, willy wonka, wonka",
  "Nachts im Museum": "night at the museum", "Catch Me If You Can": "catch me", "Pretty Woman": "prettywoman",
  "Vom Winde verweht": "gone with the wind", "Frühstück bei Tiffany": "breakfast at tiffanys, tiffany",
  "Manche mögen’s heiß": "some like it hot", "Im Westen nichts Neues": "all quiet on the western front",
  "(T)Raumschiff Surprise – Periode 1": "traumschiff surprise, raumschiff surprise, traumschiff", "Das Parfum": "parfum, perfume, parfüm",
  "Willkommen bei den Sch’tis": "schtis, sch tis, bienvenue chez les chtis",
  "Die unendliche Geschichte": "neverending story", "Die fabelhafte Welt der Amélie": "amelie",
  "Das Leben ist schön": "life is beautiful", "Slumdog Millionär": "slumdog millionaire, slumdog", "Life of Pi": "schiffbruch mit tiger",
  "The Revenant": "der ruckkehrer", "Der große Gatsby": "gatsby, great gatsby", "Romeo + Julia": "romeo und julia, romeo and juliet",
  "Einer flog über das Kuckucksnest": "kuckucksnest, einer flog ubers kuckucksnest", "Troja": "troy", "Mad Max: Fury Road": "mad max",
  "Planet der Affen": "planet of the apes", "2001: Odyssee im Weltraum": "2001, space odyssey, odyssee im weltraum",
  "Ocean’s Eleven": "oceans 11, oceans", "Im Körper des Feindes": "face off, faceoff", "96 Hours": "taken, 96 stunden",
  "Die Bourne Identität": "bourne, jason bourne, bourne identity", "The Da Vinci Code – Sakrileg": "da vinci code, sakrileg",
  "A Nightmare on Elm Street": "nightmare, freddy krueger, freddy", "Chucky – Die Mörderpuppe": "chucky",
  "The Ring": "ring", "Die Vögel": "the birds", "Edward mit den Scherenhänden": "edward scissorhands", "Die Addams Family": "adams family",
  "Liebling, ich habe die Kinder geschrumpft": "kinder geschrumpft, liebling ich hab die kinder geschrumpft",
  "Ein Schweinchen namens Babe": "babe, schweinchen babe", "Der Zauberer von Oz": "wizard of oz",
  "Die Chroniken von Narnia: Der König von Narnia": "narnia, chroniken von narnia", "Alice im Wunderland": "alice in wonderland",
  "Schneewittchen und die sieben Zwerge": "schneewittchen, snow white, schneewittchen und die 7 zwerge",
  "Susi und Strolch": "lady and the tramp", "101 Dalmatiner": "dalmatiner, hundertundein dalmatiner, 101 dalmatians",
  "Rapunzel – Neu verföhnt": "tangled", "Alles steht Kopf": "inside out",
  "Bridget Jones – Schokolade zum Frühstück": "bridget jones", "Harry und Sally": "when harry met sally",
  "Das Leben des Brian": "life of brian, monty python", "Der Club der toten Dichter": "dead poets society", "Der Grinch": "grinch, how the grinch stole christmas"
};

const norm = t => String(t).toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/['’.`´]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const ohneArtikel = t => t.replace(/^(der|die|das|the|ein|eine|a) (?=.)/, "");
// ae, oe, ue wie ä, ö, ü behandeln
const kern = t => ohneArtikel(norm(t)).replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");

function abstand(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

const formen = new Map();
function gueltig(title) {
  if (!formen.has(title)) {
    const teile = title.split(/: | – |, /).filter(t => norm(t).length >= 4 && !/^Periode/.test(t));
    const extra = (AUCH_RICHTIG[title] || "").split(",").filter(Boolean);
    formen.set(title, [...new Set([title, ...teile, ...extra].map(kern))]);
  }
  return formen.get(title);
}
// 0 = genau richtig, höhere Werte = Tippfehler, Infinity = falsch
function fehler(guess, title) {
  let best = Infinity;
  for (const f of gueltig(title)) {
    const erlaubt = f.length <= 4 ? 0 : f.length <= 7 ? 1 : f.length <= 12 ? 2 : 3;
    const d = Math.min(abstand(guess, f), abstand(guess.replace(/ /g, ""), f.replace(/ /g, "")));
    if (d <= erlaubt) best = Math.min(best, d);
    // „Harry Potter 1“ oder „Bond Casino“: gültige Form als ganze Wörter enthalten
    else if (f.length >= 5 && guess.length <= f.length + 25 && ` ${guess} `.includes(` ${f} `)) best = Math.min(best, 1);
  }
  return best;
}
function richtig(guess, title) {
  const g = kern(guess);
  if (!g) return false;
  const d = fehler(g, title);
  // Passt die Eingabe besser zu einem anderen Film, ist sie falsch.
  return d < Infinity && !(d > 0 && FILME.some(f => f[0] !== title && fehler(g, f[0]) < d));
}
