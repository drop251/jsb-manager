# JSB Manager V36 — clôture technique Taïso et préparation du catalogue définitif

## 1. Décision de recette (29 novembre 2026)
**GO technique pour la préproduction privée ; NO GO publication commerciale et catalogue réel non validé.**
Manager actif : `d4e84b27b207d8cea98a6721f4e5471ac5283c8c`, Render live à 22:04:43 Europe/Paris.
Admin reste à `5fb2bf43c752ca901b25249185c6aeb4d39ae614`.
Aucune fixture ni donnée réelle n'a été publiée lors de cette clôture.

| Preuve | Résultat |
|---|---|
| PR #152, tête 6b81896a — générateur [46309749909](https://github.com/drop251/jsb-manager/actions/runs/46309749909) | Réussie |
| PDF [46309749901](https://github.com/drop251/jsb-manager/actions/runs/46309749901) | Réussie |
| PostgreSQL et navigateurs [46309749931](https://github.com/drop251/jsb-manager/actions/runs/46309749931) | Réussie |
| PR #153 QA isolée — HTTPS externe [46310136222](https://github.com/drop251/jsb-manager/actions/runs/46310136222) | Réussie |
| Recettes complémentaires #153 : générateur 46310136237, PDF 46310136238, PostgreSQL 46310136185 | Réussies |
| Catalogue définitif et recette iPhone physique | Non réalisés |

PR #153 : ne pas fusionner (workflow de QA externe temporaire). Les captures de recette du run 46309749931 sont des données synthétiques, pas une preuve d'une utilisation réelle sur iPhone.

## 2. Périmètre livré
Bibliothèque filtrable, génération automatique ou construction manuelle des cinq phases, édition compatible, sauvegarde et historique privés, PDF détaillé/synthétique, coffre AES-GCM, création locale à partir d'une trame préparée en ligne, reprise serveur après vérification, refus des conflits et copie distincte avec consentement. Protection anti-doublon de création locale sur la révision 1, sans écrasement si le serveur a changé.
Limites : une copie chiffrée par origine/appareil, au plus trois alternatives détaillées par phase ou bloc, jusqu'à 60 opérations incluant celles déjà enregistrées ; création à partir de réglages et d'un référentiel préparés en ligne, pas de générateur général ni de catalogue entier hors ligne. Les restrictions et allocations locales doivent être recalculées en ligne. La synchronisation est déclenchée et confirmée par le coach, non automatique. Aucune fusion automatique des divergences. La clé anti-doublon ne couvre pas rétroactivement les créations antérieures à #152 ; suppression explicite permet une recréation. Le coffre n'est pas effacé automatiquement. Toute modification du catalogue peut bloquer la reprise.
Les durées actuellement exposées sont 45, 60, 75, 90 min ; les formats Séries classiques, Circuit, EMOM, Tabata, AMRAP, Pilates / yoga, Mixte. Les autres durées/formats ne sont pas déclarés livrés.

## 3. Cahier des charges du classeur Taïso
Source normative : `core/catalogue-workbook-contract.cjs` (JSB-EXCEL-1), `core/catalogue-details.cjs`, `core/catalogue-generator-adapter.cjs`, `core/taiso-versioned-planner.cjs`, `modules/taiso.js`. Complète le contrat Excel historique, sans changer ses règles. Un seul onglet Exercices, exactement 27 colonnes dans cet ordre. Une ligne par exercice, références uniques pérennes, aucune formule/macro/ligne vide interne, aucun contenu provisoire. XLSX <= 4 Mio, 2 000 fiches au maximum ; limites complémentaires du lecteur applicables. Les 27 exclusions historiques restent hors publication jusqu'à résolution individuelle ; le nombre final de lignes n'est pas imposé ici.

| N° | En-tête exact | Exigence |
|---:|---|---|
| 1 | Référence | JSB-TAISO- suivi d'un suffixe ASCII alphanumérique/tiret/underscore de 1 à 60 caractères, début alphanumérique, majuscules |
| 2 | Nom (exercice) | Nom stable et précis, 250 caractères max |
| 3 | Exécution | Consignes observables, posture et mouvement |
| 4 | Discipline | Taïso |
| 5 | Type de fiche | Exercice |
| 6 | Point de sécurité | Vigilance réelle, adaptations et arrêt si nécessaire |
| 7 | Dosage de base | Séries, temps/répétitions, récupération et modalités réelles ; cohérence avec champs 24–26 |
| 8 | Critère de réussite | Critère observable |
| 9 | Famille principale | Classification stable, 120 caractères max |
| 10 | Sous-famille | Classement précis |
| 11 | Niveau | Débutant, Intermédiaire, Expert |
| 12 | Sous-groupe | Gym douce ; Training ; ou valeur exacte Gym douce, Training |
| 13 | Matériel | Matériel réellement nécessaire ; Aucun est reconnu comme Poids du corps. Séparer plusieurs équipements par « + » entouré d'espaces |
| 14 | Muscles cibles | Groupes réellement sollicités |
| 15 | Moment de la séance | Échauffement, Corps de séance, Fin de séance ; mobilité et retour au calme selon règles ci-dessous |
| 16 | Variante plus facile | Adaptation concrète |
| 17 | Variante plus difficile | Progression appropriée |
| 18 | Accessibilité | Conditions d'accès, supervision et limitations explicites |
| 19 | Inspiration | Provenance connue ou absence d'inspiration spécifique justifiée |
| 20 | Format | Organisation réelle ; Binôme si nécessaire, Partenaire dans le matériel si applicable |
| 21 | Catégorie | Classification opérationnelle exacte, voir sélection |
| 22 | Tags | Facultatif, recherche |
| 23 | Objectif | Finalité pédagogique |
| 24 | Mode de dosage | Répétitions / Durée / Durée et répétitions |
| 25 | Durée d’effort (s) | Entier positif 1–7200, seulement si le mode prévoit une durée |
| 26 | Répétitions | Entier positif 1–10000, seulement si le mode prévoit des répétitions |
| 27 | Restrictions d’utilisation | Facultatif ; restrictions réelles conservées, jamais effacées pour forcer une sélection |

Les bornes chiffrées sont des limites techniques et non des prescriptions sportives. Autres champs textuels : 1800 caractères max. Pour « Durée et répétitions », renseigner les deux valeurs alternatives ; ne pas convertir ni interpréter arbitrairement un texte. Vérifier également l'unicité normalisée des références, la cohérence des dosages et l'absence de caractères invalides.

### Sélection automatique : valeurs ayant un effet réel dans V36
- Gym douce : niveau effectif Débutant, exclusion de la pliométrie et des fiches « Publics entraînés uniquement » ; supervision et matériel doivent être compatibles.
- Restrictions non résolues exclues du générateur : seules l'absence de restriction et les mentions exactes normalisées « aucun », « aucune », « néant », « sans restriction » passent le premier filtre. Ne jamais modifier les restrictions pédagogiques pour satisfaire ce contrôle.
- Mobilité : catégorie commençant par Mobilit et moment contenant échauffement ou mobilité articulaire. Échauffement : moment échauffement sans catégorie mobilité dans l'édition manuelle.
- Corps : moment contenant corps ; compatibilité par format. Tabata requiert effort source 20 s et exclut notamment iso/unilatéral/équilibre ; EMOM/AMRAP requièrent répétitions structurées. Pilates / yoga privilégie gainage/équilibre ou inspiration explicite Pilates/yoga, sans impact/cardio/déplacement.
- Retour au calme : moment Fin de séance ou Retour au calme et marqueurs textuels de respiration/relaxation ; étirements : même moment, catégorie/nom/sous-famille indiquant étirement/stretch/assouplissement, sans marqueurs de relaxation pour les ajouts manuels.
- Les heuristiques de sécurité (genoux, dos, épaules, poignets, sauts, passage au sol) sont des filtres textuels, pas un diagnostic ni une garantie. Ne pas édulcorer le point de sécurité pour obtenir une compatibilité. Validation coach obligatoire.
- Familles et catégories encore textuelles au contrat d'import : conserver la nomenclature du classeur validé ; contrôler les candidats et les phases réels, pas uniquement la conformité des en-têtes.

## 4. Import et verrou de préproduction
Le code Admin déployé propose Catalogue > Contrôle d'un fichier > discipline Taïso > version définitive > XLSX > Analyser sans importer. L'analyse est distincte de la publication ; elle peut être indisponible si le lecteur Python n'est pas configuré. Le lanceur déployé Admin (5fb2bf43) appelle createAuthRuntime sans enableCataloguePublication, dont la valeur par défaut est false. Cela explique l'absence de confirmation de publication, indépendamment de la validité du classeur. Il ne prouve pas la cause d'un éventuel échec de sélection/analyse de fichier. Aucun changement de configuration n'est effectué ici. N'activer le parcours qu'après validation du classeur, autorisation explicite, sauvegarde/restauration vérifiée et recette du service Admin exact. La confirmation doit rester distincte de l'analyse ; ne jamais contourner la passerelle ou publier des fixtures.
Procédure : conserver fichier source immuable et empreinte SHA-256 ; analyser le classeur définitif sans écriture ; noter nombre de lignes, erreurs, familles, cinq fiches d'aperçu ; corriger les écarts ; valider pédagogiquement toutes les lignes ; vérifier couverture des cinq phases et formats réellement voulus ; vérifier la sauvegarde et la possibilité de restauration du catalogue ; autoriser la publication séparément, puis contrôler la nouvelle version active et la stabilité des anciennes séances.

## 5. Recette terrain à réaliser après publication autorisée
| ID | Action | Critère de réussite |
|---|---|---|
| T01 | Ouvrir Manager et installer/actualiser sur iPhone | Version attendue, navigation et thème, pas de zoom pincement |
| T02 | Bibliothèque, recherche, familles, filtres | Comptages et fiches conformes au fichier validé |
| T03 | Gym douce, Training, répétitions/durée, contraintes | Pas de fiche inadmissible ; manque explicite si couverture insuffisante |
| T04 | Générer/éditer cinq phases, organiser un circuit | Dosages exacts, durée et budget cohérents, pas de doublon |
| T05 | Sauver, renommer, modifier, annuler, historique | Aucune perte ; avertissement si non enregistré |
| T06 | PDF détaillé/synthétique et brouillon incomplet | Statut, révision, durées et sécurité lisibles |
| T07 | Préparer coffre, fermer, mode avion, rouvrir | Chiffrement, accès avec phrase, aucune API nécessaire |
| T08 | Créer une séance locale et ajouter/remplacer/retirer/annuler | Fiches compatibles, données conservées après fermeture |
| T09 | Reconnexion, reprise et confirmation | Rejeu exact, création distincte, pas de doublon au retry |
| T10 | Modifier le serveur sur un autre appareil avant reprise/enregistrement | Conflit explicite ; deux versions conservées, aucun écrasement |
| T11 | Catalogue changé, compte différent, coffre verrouillé | Refus ou demande de revue ; aucune fuite |
| T12 | Retour au catalogue précédent (si restauration autorisée) | Historique intact, révisions et catalogue visibles |

PV : SHA Manager/Admin, iOS/Safari, mode PWA/web, version et empreinte du classeur, lignes acceptées/refusées, résultat OK/KO/NON TESTÉ par scénario, anomalies, signature coach et décision GO/NO GO. Pas de test physique ni de validation pédagogique déclarés réussis avant exécution.

## 6. Suite
Priorité : classeur définitif Taïso et recette d'analyse sans écriture, puis activation de la publication autorisée sur Admin, test physique. Judo et Tora restent hors de ce périmètre. La finalisation de Taïso ne vaut pas validation de l'application entière. Les domaines, obligations légales, sauvegardes, sécurité et déploiement commercial requièrent leurs propres contrôles.