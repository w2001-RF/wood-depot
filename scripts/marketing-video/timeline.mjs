// The edit. Times in seconds; the music runs at 120 beats a minute, so a bar is 2 s
// and every cut falls on a beat. `zoom`: [seconds into the shot, scale, focus x, focus y].
const quoteZoom = [[0, 1, 0.5, 0.5], [0.7, 1.45, 1, 0.5], [1.4, 1.35, 0.5, 0.45], [3.6, 1.35, 0.5, 0.5], [4.2, 1.42, 0.5, 0.55]];

export const TIMELINES = {
  long: {
    width: 1920,
    height: 1080,
    seconds: 60,
    drop: 8,
    calm: [50, 54],
    hits: [6, 8, 54],
    planks: [6, 8, 12, 24, 30, 36, 44, 50, 54],
    shots: [
      { at: 0, len: 6, kind: 'full', clip: 'arrival', speed: 1.16, lines: [{ in: 0.5, out: 2.8, text: ['Et si vous visitiez', 'un dépôt de bois…'] }, { in: 3.1, out: 5.8, text: ['…sans vous', 'déplacer ?'] }] },
      { at: 6, len: 2, kind: 'logo', text: 'Le dépôt de bois en 3D' },
      { at: 8, len: 4, kind: 'screen', clip: 'home', speed: 1.32, kicker: 'Le site', title: ['Tout le dépôt,', 'en ligne'], sub: 'Visite 3D, catalogue, calcul et devis au même endroit.' },
      { at: 12, len: 2, kind: 'full', clip: 'racks', zone: ['A', 'Construction'] },
      { at: 14, len: 2, kind: 'full', clip: 'orchard', zone: ['B', 'Agriculture'] },
      { at: 16, len: 2, kind: 'full', clip: 'greenhouse', zone: ['C', 'Serres'] },
      { at: 18, len: 2, kind: 'full', clip: 'charcoal', zone: ['D', 'Charbon'] },
      { at: 20, len: 4, kind: 'full', clip: 'truck', zone: ['E', 'Chargement sur place'] },
      { at: 24, len: 6, kind: 'full', clip: 'visit', speed: 0.98, words: [[0.3, 'Approchez'], [2.5, 'Examinez'], [4.3, 'Ajoutez']] },
      { at: 30, len: 2, kind: 'screen', clip: 'solutions', speed: 1.3, kicker: 'Solutions', title: ['Le bois', 'de votre métier'] },
      { at: 32, len: 4, kind: 'screen', clip: 'catalogue', speed: 1.15, kicker: 'Catalogue', title: ['La bonne pièce', 'en deux clics'], sub: 'Par métier, usage, essence ou section.', zoom: [[0, 1, 0.5, 0.5], [0.9, 1.25, 0.15, 0.45], [3.9, 1.3, 0.3, 0.5]] },
      { at: 36, len: 4, kind: 'screen', clip: 'product', speed: 1.35, kicker: 'Fiche produit', title: ['Chaque pièce', 'en 3D'], sub: 'Longueur, largeur, épaisseur : tout est affiché.', zoom: [[0, 1, 0.5, 0.5], [1, 1.5, 0.12, 0.32], [3.9, 1.6, 0.12, 0.34]] },
      { at: 40, len: 4, kind: 'screen', clip: 'project', speed: 1.55, kicker: 'Configurateur', title: ['Combien', 'de bois pour', 'votre serre ?'], sub: 'Une première liste, à confirmer avec le dépôt.', zoom: [[0, 1, 0.5, 0.5], [0.6, 1.2, 0.3, 0.4], [2.7, 1.25, 0.2, 0.5], [3.9, 1.35, 0.2, 0.75]] },
      { at: 44, len: 6, kind: 'screen', clip: 'quote', speed: 1.05, kicker: 'Devis', title: ['Votre demande', 'est prête', 'pour WhatsApp'], sub: 'Sans paiement en ligne.', zoom: quoteZoom },
      { at: 50, len: 4, kind: 'phones', clips: ['visit-v', 'home-v', 'arabic'], title: ['Sur votre téléphone'], sub: 'En français et en arabe' },
      { at: 54, len: 6, kind: 'end', clip: 'truck' },
    ],
  },
  short: {
    width: 1080,
    height: 1920,
    seconds: 30,
    drop: 6,
    calm: [99, 99],
    hits: [4, 6, 26],
    planks: [4, 6, 11, 14, 22, 26],
    shots: [
      { at: 0, len: 4, kind: 'full', clip: 'arrival-v', speed: 1.7, lines: [{ in: 0.3, out: 2, text: ['Et si vous', 'visitiez un', 'dépôt de bois…'] }, { in: 2.15, out: 3.9, text: ['…sans vous', 'déplacer ?'] }] },
      { at: 4, len: 2, kind: 'logo', text: 'Le dépôt de bois en 3D' },
      { at: 6, len: 1, kind: 'full', clip: 'racks-v', zone: ['A', 'Construction'] },
      { at: 7, len: 1, kind: 'full', clip: 'orchard-v', zone: ['B', 'Agriculture'] },
      { at: 8, len: 1, kind: 'full', clip: 'greenhouse-v', zone: ['C', 'Serres'] },
      { at: 9, len: 2, kind: 'full', clip: 'truck-v', from: 1, zone: ['E', 'Chargement sur place'] },
      { at: 11, len: 3, kind: 'screen', clip: 'visit-v', from: 1, speed: 1.5, kicker: 'Visite 3D', title: ['Approchez,', 'examinez'] },
      { at: 14, len: 2, kind: 'screen', clip: 'catalogue-v', from: 0.4, speed: 1.4, kicker: 'Catalogue', title: ['Trouvez', 'la bonne pièce'] },
      { at: 16, len: 3, kind: 'screen', clip: 'product-v', from: 0.2, speed: 1.7, kicker: 'Fiche produit', title: ['Chaque pièce', 'en 3D'] },
      { at: 19, len: 3, kind: 'screen', clip: 'project-v', from: 0.5, speed: 1.85, kicker: 'Configurateur', title: ['Calculez', 'votre bois'] },
      { at: 22, len: 4, kind: 'screen', clip: 'quote-v', speed: 1.55, kicker: 'Devis', title: ['Demandez', 'sur WhatsApp'] },
      { at: 26, len: 4, kind: 'end', clip: 'truck-v' },
    ],
  },
};
for (const t of Object.values(TIMELINES)) t.whooshes = t.planks;
