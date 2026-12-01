# Officine — l'art de la tournée (v1.1)

Ton application personnelle de tournées en pharmacie (Hainaut + Namur Ouest), installée sur iPhone
comme une vraie app : icône, plein écran, hors-ligne. Pas d'App Store, pas de compte, pas d'achat intégré.
**Tes données restent sur ton iPhone.**

---

## Ce que fait l'app

Le menu s'ouvre avec les **trois points ⋯ en haut à droite** (il glisse depuis la droite).

| Écran | Rôle |
|---|---|
| **Tournée du jour** | Zone du jour, 2 à 3 tournées proposées (la plus rentable, la plus fluide, urgences d'abord, relances), déroulé minute par minute, batterie au fil de la journée, recharges, pause de midi. Raccourcis **Boulot** (itinéraire vers le bureau de Zaventem), **Charge** et **Brief IA** de la journée. |
| **Carte du secteur** | Les 5 parcelles, les officines, ton domicile, le **bureau** (Corporate Village, Da Vincilaan 7, Zaventem), la tournée du jour, les bornes rapides. |
| **Officines** | Fiche complète : photo, horaires jour par jour (ouvert / ferme bientôt / fermé en direct), équipe avec note perso privée, meilleures ventes, missions, notes, historique. Gros boutons **+** pour tout ajouter. |
| **Missions** | Toutes les missions (en retard, cette semaine, urgentes), potentiel en €, réalisé du mois. |
| **Assistant IA** | Claude : brief avant une visite, résumé de la journée, priorités de la semaine, e-mail de suivi, mise en forme d'un compte-rendu… |
| **Réglages** | Domicile, bureau, véhicule, charge, horaires de travail, planning des zones, clé IA, code PIN, import et sauvegarde. |

**Le matin**, l'app te demande le % de charge de ta voiture : la tournée est calculée (ou recalculée) avec.

**Les horaires des officines** sont importés depuis OpenStreetMap, revérifiés automatiquement toutes les
2 semaines, et utilisés dans les tournées (l'app ne te fait pas arriver pendant une fermeture).
Ceux que tu modifies à la main ne sont jamais écrasés. Après 90 jours, la fiche propose « Confirmer »,
et le compte-rendu de visite a un interrupteur « Horaires vérifiés sur place ».

---

## Installer sur ton iPhone 14

**1. Mettre l'app en ligne (une seule fois, sur ton ordinateur)** — au choix :

- **GitHub Pages (recommandé pour les mises à jour)** : crée un compte gratuit sur github.com, crée un
  dépôt « officine », dépose-y le contenu du dossier `officine`, puis *Settings → Pages → Branch : main →
  Save*. Ton adresse : `https://ton-pseudo.github.io/officine/`.
- **Netlify Drop (le plus rapide)** : app.netlify.com/drop, glisse le dossier `officine`.
  Ton adresse : `https://…netlify.app`.

**2. Sur l'iPhone** : ouvre cette adresse **dans Safari** → bouton **Partager** (carré avec flèche) →
**Sur l'écran d'accueil** → **Ajouter**. Ouvre toujours l'app depuis cette icône.

**3. Premier lancement** : prénom, domicile, véhicule, journée type, zones par jour, puis
« Importer les vraies pharmacies ». Autorise la localisation quand iOS le demande.

**4. Assistant IA (facultatif)** : sur console.anthropic.com, crée un compte, ajoute un petit crédit
(ex. 5 $), crée une clé API, puis colle-la dans Réglages › Assistant IA. Compte environ 2 à 5 centimes par
question. Fixe une limite de dépense mensuelle dans la console.

---

## Les mises à jour

L'app vérifie à chaque ouverture s'il existe une nouvelle version **à son adresse** et se met à jour toute
seule. **Tes données ne sont pas touchées** (elles sont stockées sur le téléphone, séparément du code).

Pour publier une nouvelle version :
1. Modifie le code (ou demande-le à Claude).
2. Change le numéro dans `sw.js` (`const CACHE = 'officine-1.1.0'` → `1.1.1`) et `APP_VERSION` dans `js/config.js`.
3. Republie : nouveau dépôt des fichiers sur GitHub (ou nouveau glisser-déposer sur Netlify).
4. Ferme puis rouvre l'app sur l'iPhone.

⚠️ Garde **toujours la même adresse** : une nouvelle adresse = une nouvelle app vide.
⚠️ Si tu supprimes l'icône de l'écran d'accueil, les données sont effacées → fais une **sauvegarde**
chaque semaine (Réglages › Sauvegarder → Fichiers / iCloud).

---

## Modifier l'application

L'essentiel des réglages métier est dans **`js/config.js`**, entièrement commenté :

| Je veux changer… | Où |
|---|---|
| Les 5 zones, le planning par jour | `ZONES`, `DEFAULT_SCHEDULE` |
| Les types de missions / services Redpharma | `MISSION_TYPES` |
| Les gammes de produits | `PRODUCT_RANGES` |
| Segments A/B/C et fréquence de visite | `SEGMENTS` |
| Voitures électriques | `EV_PRESETS` |
| Règles des tournées (7–10 visites, pause, recharge, prix…) | `PLANNER` |
| Heures de pointe, bouchons | `TRAFFIC` |
| Adresse du bureau, adresse de domicile proposée | `PLACES` |
| Fréquence de mise à jour des horaires | `HOURS_SYNC` |
| Modèle et niveau de l'IA | `AI` |
| Couleurs, polices | `css/app.css` → bloc `:root` |

Tester sur ordinateur, depuis le dossier `officine` :
```bash
python3 -m http.server 8000
```
puis ouvre `http://localhost:8000`.

### Structure
```
officine/
├── index.html, manifest.webmanifest, sw.js   page, icône, hors-ligne/mises à jour
├── icons/            icône (SVG source + PNG)
├── css/app.css       tout le style
└── js/
    ├── config.js     ← RÉGLAGES MÉTIER
    ├── app.js        navigation, menu ⋯, verrouillage, démarrage
    ├── store.js      stockage local, photos, sauvegarde
    ├── planner.js    moteur de tournées
    ├── hours.js      horaires d'ouverture (lecture OSM, statut ouvert/fermé)
    ├── ai.js         assistant Claude
    ├── geo.js        zones, adresses, itinéraires, import OSM
    ├── seed.js       l'officine d'exemple
    ├── ui.js         icônes et composants
    └── views/        un fichier par écran
```

---

## Bon à savoir
- **Trafic** : estimé selon l'heure et les villes chargées ; pour le temps réel, « Y aller » ouvre Waze / Google Maps / Plans.
- **Code PIN** : masque l'app à l'ouverture et après 5 min en arrière-plan (ce n'est pas un chiffrement).
- **Notes personnelles et IA** : ce sont des données personnelles (RGPD). Elles ne sont envoyées à l'IA
  que si l'option est activée (Réglages › Assistant IA). Vérifie à ton onboarding ce que Redpharma / IQVIA autorise.
- **Services gratuits utilisés** : OSRM (trajets), Nominatim (adresses), OpenStreetMap (pharmacies, horaires,
  bornes), Esri (fond de carte) ; payant à l'usage : Claude (IA). Adresses modifiables dans `config.js` → `SERVICES`.
