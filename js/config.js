/* ==========================================================================
   OFFICINE — Fichier de configuration
   --------------------------------------------------------------------------
   C'est ICI que tu modifies le comportement de l'application sans toucher
   au reste du code : zones du secteur, types de missions, gammes produits,
   modèles de véhicules, règles de calcul des tournées, etc.
   Après modification : incrémente APP_VERSION pour forcer la mise à jour
   sur l'iPhone (le cache hors-ligne est renouvelé).
   ========================================================================== */

export const APP_VERSION = '1.1.0';

export const APP = {
  name: 'Officine',
  tagline: "L'art de la tournée",
};

/* --------------------------------------------------------------------------
   SECTEUR : 5 parcelles (polygones approximatifs [latitude, longitude]).
   Tu peux redessiner une zone en changeant ses points, la renommer,
   ou changer sa couleur. Les pharmacies sont rangées automatiquement dans
   la zone qui les contient (modifiable aussi à la main sur chaque fiche).
   -------------------------------------------------------------------------- */
export const ZONES = [
  {
    id: 'z1', name: 'Wallonie picarde', short: 'Picardie',
    color: '#7DBF4E',
    hint: 'Tournai · Mouscron · Ath · Péruwelz · Lessines',
    polygon: [[50.81,2.84],[50.80,3.40],[50.76,3.80],[50.73,4.00],[50.60,3.95],[50.52,3.78],[50.46,3.62],[50.48,3.45],[50.58,3.22],[50.68,3.05],[50.72,2.88]],
  },
  {
    id: 'z2', name: 'Mons · Borinage', short: 'Mons',
    color: '#C2A565',
    hint: 'Mons · Saint-Ghislain · Boussu · Frameries · Quévy',
    polygon: [[50.60,3.95],[50.52,3.78],[50.46,3.62],[50.38,3.62],[50.32,3.78],[50.30,3.98],[50.36,4.08],[50.50,4.08],[50.62,4.02]],
  },
  {
    id: 'z3', name: 'Centre · Soignies', short: 'Centre',
    color: '#5F8FA6',
    hint: 'La Louvière · Soignies · Binche · Braine-le-Comte · Enghien',
    polygon: [[50.73,4.00],[50.72,4.20],[50.62,4.32],[50.52,4.33],[50.42,4.30],[50.33,4.22],[50.30,4.10],[50.36,4.08],[50.50,4.08],[50.62,4.02],[50.60,3.95]],
  },
  {
    id: 'z4', name: 'Charleroi · Thudinie', short: 'Charleroi',
    color: '#2F6B54',
    hint: 'Charleroi · Fleurus · Châtelet · Thuin · Chimay',
    polygon: [[50.62,4.32],[50.60,4.50],[50.52,4.60],[50.42,4.60],[50.33,4.56],[50.28,4.45],[50.20,4.38],[50.00,4.38],[49.97,4.15],[50.10,4.05],[50.22,4.05],[50.30,4.10],[50.33,4.22],[50.42,4.30],[50.52,4.33]],
  },
  {
    id: 'z5', name: 'Namur Ouest', short: 'Namur O.',
    color: '#9C7BA8',
    hint: 'Sambreville · Gembloux · Fosses · Philippeville · Couvin',
    polygon: [[50.62,4.60],[50.60,4.82],[50.42,4.85],[50.25,4.75],[50.10,4.72],[49.96,4.65],[50.00,4.38],[50.20,4.38],[50.28,4.45],[50.33,4.56],[50.42,4.60],[50.52,4.60],[50.60,4.50]],
  },
];

/* Planning par défaut : jour de la semaine (1 = lundi … 5 = vendredi) → zone */
export const DEFAULT_SCHEDULE = { 1: 'z1', 2: 'z2', 3: 'z3', 4: 'z4', 5: 'z5' };

/* Rectangle englobant le secteur (sert à l'import OpenStreetMap) */
export const SECTOR_BBOX = { south: 49.95, west: 2.84, north: 50.82, east: 4.86 };

/* --------------------------------------------------------------------------
   MISSIONS : types proposés quand tu crées une mission.
   duration = durée par défaut (minutes), value = valeur par défaut (€).
   À adapter après ton onboarding avec les vrais services Redpharma.
   -------------------------------------------------------------------------- */
export const MISSION_TYPES = [
  { id: 'order',    label: 'Prise de commande',          icon: 'cart',   duration: 15, value: 400 },
  { id: 'launch',   label: 'Lancement produit',          icon: 'spark',  duration: 15, value: 300 },
  { id: 'service',  label: 'Proposition service payant', icon: 'star',   duration: 25, value: 900 },
  { id: 'growth',   label: 'Plan de développement',      icon: 'chart',  duration: 30, value: 600 },
  { id: 'merch',    label: 'Merchandising / vitrine',    icon: 'grid',   duration: 25, value: 200 },
  { id: 'training', label: 'Formation équipe',           icon: 'users',  duration: 30, value: 250 },
  { id: 'promo',    label: 'Action promo / saisonnière', icon: 'tag',    duration: 10, value: 250 },
  { id: 'followup', label: 'Suivi / relation',           icon: 'chat',   duration: 10, value: 100 },
  { id: 'audit',    label: 'Audit de linéaire',          icon: 'search', duration: 20, value: 150 },
];

export const PRIORITIES = [
  { id: 1, label: 'Normale',  weight: 1.0 },
  { id: 2, label: 'Haute',    weight: 1.7 },
  { id: 3, label: 'Urgente',  weight: 2.6 },
];

/* Gammes de produits (catégories pour les « top ventes » de chaque officine) */
export const PRODUCT_RANGES = [
  'Dermocosmétique', 'Compléments alimentaires', 'Soins bébé', 'Bucco-dentaire',
  'Solaires', 'Phyto / Aromathérapie', 'OTC douleur & rhume', 'Minceur / Nutrition',
  'Orthopédie / Contention', 'Matériel médical', 'Hygiène intime', 'Vétérinaire', 'Autre',
];

/* Segmentation des officines (A = clé, B = standard, C = occasionnelle) */
export const SEGMENTS = {
  A: { label: 'A · Clé',          weight: 1.35, frequencyDays: 21 },
  B: { label: 'B · Standard',     weight: 1.0,  frequencyDays: 35 },
  C: { label: 'C · Occasionnelle', weight: 0.75, frequencyDays: 60 },
};

/* --------------------------------------------------------------------------
   VÉHICULES : modèles pré-remplis (capacité batterie UTILE en kWh,
   consommation moyenne réaliste en kWh/100 km, puissance de charge DC max).
   -------------------------------------------------------------------------- */
export const EV_PRESETS = [
  { model: 'Tesla Model 3',            battery: 57, consumption: 15.5, dc: 170 },
  { model: 'Tesla Model 3 Long Range', battery: 75, consumption: 16,   dc: 250 },
  { model: 'Tesla Model Y',            battery: 60, consumption: 17,   dc: 170 },
  { model: 'Volkswagen ID.3',          battery: 58, consumption: 16.5, dc: 120 },
  { model: 'Volkswagen ID.4',          battery: 77, consumption: 18.5, dc: 135 },
  { model: 'Škoda Enyaq',              battery: 77, consumption: 18,   dc: 135 },
  { model: 'Škoda Elroq',              battery: 63, consumption: 16.5, dc: 165 },
  { model: 'Cupra Born',               battery: 58, consumption: 16.5, dc: 120 },
  { model: 'Audi Q4 e-tron',           battery: 77, consumption: 19,   dc: 135 },
  { model: 'BMW i4 eDrive40',          battery: 81, consumption: 17,   dc: 205 },
  { model: 'BMW iX1',                  battery: 65, consumption: 18,   dc: 130 },
  { model: 'Mercedes EQA',             battery: 67, consumption: 18,   dc: 100 },
  { model: 'Volvo EX30',               battery: 64, consumption: 17,   dc: 153 },
  { model: 'Volvo EX40 / XC40',        battery: 79, consumption: 19,   dc: 200 },
  { model: 'Polestar 2',               battery: 79, consumption: 18,   dc: 205 },
  { model: 'Kia EV3',                  battery: 78, consumption: 15.5, dc: 128 },
  { model: 'Kia Niro EV',              battery: 64, consumption: 16,   dc: 80  },
  { model: 'Kia EV6',                  battery: 77, consumption: 18,   dc: 240 },
  { model: 'Hyundai Ioniq 5',          battery: 84, consumption: 18,   dc: 240 },
  { model: 'Hyundai Kona Electric',    battery: 65, consumption: 15.5, dc: 100 },
  { model: 'Peugeot e-208',            battery: 48, consumption: 15,   dc: 100 },
  { model: 'Peugeot e-2008 / e-308',   battery: 51, consumption: 16,   dc: 100 },
  { model: 'Renault Mégane E-Tech',    battery: 60, consumption: 16.5, dc: 130 },
  { model: 'Renault Scenic E-Tech',    battery: 87, consumption: 17.5, dc: 150 },
  { model: 'MG4 Electric',             battery: 61, consumption: 16.5, dc: 135 },
  { model: 'BYD Atto 3',               battery: 60, consumption: 17,   dc: 88  },
  { model: 'Ford Explorer EV',         battery: 77, consumption: 17.5, dc: 135 },
  { model: 'Autre (personnalisé)',     battery: 60, consumption: 17,   dc: 100 },
];

export const VEHICLE_TYPES = [
  { id: 'ev',   label: 'Électrique',          sub: 'Optimisation des recharges' },
  { id: 'phev', label: 'Hybride rechargeable', sub: 'Électrique d\'abord, essence ensuite' },
  { id: 'ice',  label: 'Essence / Diesel',     sub: 'Itinéraire au plus court' },
];

/* --------------------------------------------------------------------------
   RÈGLES DU PLANIFICATEUR DE TOURNÉE
   -------------------------------------------------------------------------- */
export const PLANNER = {
  minStops: 7,               // visites minimum visées par jour
  maxStops: 10,              // visites maximum
  baseVisitMin: 15,          // temps de base d'une visite (accueil, échange)
  maxVisitMin: 90,           // une visite ne dépasse pas ce temps
  parkingMin: 4,             // stationnement + marche par arrêt
  lunchMin: 30,              // pause déjeuner
  lunchWindow: ['12:00', '14:00'],
  overtimeToleranceMin: 15,  // dépassement accepté de l'heure de fin
  winterConsumptionBoost: 0.18, // +18 % de consommation de novembre à mars
  chargeTargetPct: 80,       // on recharge jusqu'à 80 %
  chargeDuringVisitRadiusM: 350, // borne à moins de X m : « branche-toi pendant la visite »
  acPowerKw: 11,             // puissance des bornes lentes (AC)
  pricePublicKwh: 0.55,      // € / kWh borne rapide
  priceHomeKwh: 0.30,        // € / kWh à la maison
  fuelPriceL: 1.75,          // € / litre
  fuelConsumption: 6.2,      // l / 100 km (thermique)
  fallbackSpeedKmh: 52,      // vitesse moyenne si le calcul routier est hors-ligne
  roadFactor: 1.32,          // distance route ≈ vol d'oiseau × facteur
};

/* Trafic estimé : multiplicateurs selon l'heure + zones urbaines chargées.
   (Pour le trafic en temps réel, l'app ouvre Waze / Google Maps.) */
export const TRAFFIC = {
  slots: [
    { from: '07:00', to: '09:30', factor: 1.30, label: 'Pointe du matin' },
    { from: '11:45', to: '13:45', factor: 1.08, label: 'Midi' },
    { from: '15:45', to: '18:45', factor: 1.28, label: 'Pointe du soir' },
  ],
  fridayEveningExtra: 0.06,
  hotspots: [ // centres urbains : +X % quand un trajet y passe
    { name: 'Charleroi (R3/R9)', lat: 50.411, lng: 4.444, radiusKm: 7, extra: 0.16 },
    { name: 'Mons',              lat: 50.454, lng: 3.952, radiusKm: 5, extra: 0.10 },
    { name: 'La Louvière',       lat: 50.480, lng: 4.187, radiusKm: 5, extra: 0.08 },
    { name: 'Tournai',           lat: 50.606, lng: 3.389, radiusKm: 4, extra: 0.07 },
    { name: 'Mouscron',          lat: 50.744, lng: 3.214, radiusKm: 4, extra: 0.06 },
    { name: 'E411 / Namur',      lat: 50.467, lng: 4.867, radiusKm: 6, extra: 0.10 },
  ],
};

/* Services en ligne gratuits utilisés (remplaçables) */
export const SERVICES = {
  osrm: 'https://router.project-osrm.org',          // calcul routier
  nominatim: 'https://nominatim.openstreetmap.org', // recherche d'adresse
  overpass: [ // import pharmacies / bornes (essayés dans l'ordre)
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ],
  // Fond de carte clair et sobre (Esri, gratuit, sans clé)
  tiles: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  tilesLabels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  tilesMaxZoom: 16,
  tilesAttribution: 'Fond © Esri · © OpenStreetMap',
};

/* Heures d'ouverture par défaut d'une officine (modifiable sur chaque fiche) */
export const DEFAULT_HOURS = {
  open: '09:00', close: '18:30', lunchStart: '12:30', lunchEnd: '13:30',
  closedDays: [0], // 0 = dimanche, 6 = samedi
};

/* Mise à jour automatique des horaires depuis OpenStreetMap
   (les horaires que tu as modifiés à la main ne sont jamais écrasés). */
export const HOURS_SYNC = {
  everyDays: 14,      // vérifie les nouveaux horaires OSM toutes les 2 semaines
  recheckAfterDays: 90, // badge « horaires à vérifier » sur la fiche après 90 jours
};

/* --------------------------------------------------------------------------
   LIEUX FIXES
   home : adresse proposée à la première ouverture (localisée sur ton iPhone).
   work : bureau IQVIA / Redpharma — Corporate Village, bâtiment Davos.
   -------------------------------------------------------------------------- */
export const PLACES = {
  homeQuery: 'Avenue Emile Verhaeren 16',
  work: {
    label: 'Bureau · Zaventem',
    address: 'Corporate Village, Davos, Da Vincilaan 7, 1930 Zaventem',
    lat: 50.88887, lng: 4.45847,
  },
};

/* --------------------------------------------------------------------------
   ASSISTANT IA (Claude, d'Anthropic)
   Nécessite ta propre clé API (console.anthropic.com), saisie dans Réglages.
   La clé reste sur ton iPhone ; les questions partent directement chez
   Anthropic, sans autre serveur.
   -------------------------------------------------------------------------- */
export const AI = {
  model: 'claude-opus-5-5',
  effort: 'medium',      // low = plus rapide et moins cher, high = plus approfondi
  maxTokens: 4000,
  sdkUrl: 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.8.0/+esm',
};
