/* ==========================================================================
   UNE officine d'EXEMPLE (fictive) pour voir à quoi ressemble une fiche
   complète. Marquée « demo », elle se supprime en un geste dans Réglages.
   ========================================================================== */

export function buildDemoData() {
  const day = 864e5;
  const now = Date.now();
  const inDays = (n) => new Date(now + n * day).toISOString().slice(0, 10);
  const pharmacy = {
    id: 'demo-1', demo: true,
    name: 'Pharmacie du Beffroi (exemple)',
    address: 'Grand-Place 1', zip: '7000', city: 'Mons',
    lat: 50.45418, lng: 3.95205, zone: null,
    phone: '+32 65 00 00 00', email: '', website: '',
    hours: {
      week: {
        1: [['08:30', '12:30'], ['13:30', '18:30']],
        2: [['08:30', '12:30'], ['13:30', '18:30']],
        3: [['08:30', '12:30'], ['13:30', '18:30']],
        4: [['08:30', '12:30'], ['13:30', '18:30']],
        5: [['08:30', '12:30'], ['13:30', '18:30']],
        6: [['09:00', '12:30']],
        0: [],
      },
      source: 'manuel', checkedAt: new Date().toISOString(),
    },
    segment: 'A', potential: 60000, frequencyDays: null,
    lastVisit: new Date(now - 26 * day).toISOString(),
    staff: [
      { id: 'demo-1-s1', name: 'Marc Lambert', role: 'Pharmacien titulaire', notes: 'Grand supporter du FC Barcelone — parler de la Liga. Préfère les rendez-vous avant 10 h.' },
      { id: 'demo-1-s2', name: 'Julie Dubois', role: 'Responsable parapharmacie', notes: 'Passionnée de randonnée. Très orientée chiffres : venir avec des données.' },
    ],
    products: [
      { id: 'demo-1-p1', name: 'Gamme anti-âge', range: 'Dermocosmétique', level: 5 },
      { id: 'demo-1-p2', name: 'Magnésium + B6', range: 'Compléments alimentaires', level: 4 },
      { id: 'demo-1-p3', name: 'SPF 50+ visage', range: 'Solaires', level: 3 },
    ],
    notes: 'Fiche d\'exemple — tu peux la supprimer dans Réglages › Données.',
    visits: [], photo: null, tags: ['Exemple'],
  };
  const base = { pharmacyId: 'demo-1', demo: true, status: 'open', notes: '', createdAt: new Date().toISOString() };
  const missions = [
    { ...base, id: 'demo-1-m1', type: 'service', title: 'Proposer l\'accompagnement marketing officine', priority: 3, durationMin: 25, value: 1200, due: inDays(5) },
    { ...base, id: 'demo-1-m2', type: 'order', title: 'Commande d\'implantation gamme hiver', priority: 2, durationMin: 15, value: 450, due: null },
  ];
  return { pharmacies: [pharmacy], missions };
}
