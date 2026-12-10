# Situations pédagogiques combinées — 10 décembre 2026

## Philosophie du catalogue JSB

Le catalogue d'exercices est la matière première pédagogique. Les exercices se combinent (association, coopération, créativité) en ateliers, circuits, relais, jeux, parcours et situations de coopération, adaptés au public (âge, capacités, objectifs, matériel, sécurité), pour aboutir à une séance personnalisée, puis améliorée par l'expérimentation et les retours terrain.

Un même exercice donne naissance à plusieurs situations sans multiplier les fiches élémentaires. Exemple du gainage :

| Public | Exploitation pédagogique | Forme dans l'application |
|---|---|---|
| Éveil Judo 4–5 ans | Jeu du pont et des animaux | Jeu (histoire, signaux, sans élimination) |
| Poussins | Parcours moteur avec obstacles | Parcours |
| Benjamins | Relais de gainage et locomotion | Relais en équipes |
| Adolescents | Défi collectif de coordination | Coopération en équipe (défi) |
| Taïso Gym douce | Gainage adapté et coopération par trois | Coopération en trio |
| Taïso Training | Circuit combiné avec déplacements | Circuit combiné |
| Compétiteurs | Gainage dynamique avec contraintes spécifiques | Atelier avec contrainte spécifique |

Le catalogue alimente la créativité de l'éducateur, il ne la limite jamais.

## Critères de construction et leur traduction

| Critère | Exigence JSB | Dans l'application |
|---|---|---|
| Créativité | Renouveler les situations | Six formes, variées d'une situation à l'autre ; « Autre proposition » |
| Ludique | Susciter le plaisir de pratiquer | Jeux et relais pour les jeunes, sans élimination |
| Coopération | Créer de véritables interactions | Binôme, Trio, Équipe ; rôles tournants (exécutant, partenaire, observateur) |
| Adaptabilité | Différencier selon le public | Forme privilégiée par public ; dosage réduit dans les relais et jeux des jeunes |
| Progressivité | Faire évoluer la difficulté | Variante plus facile et plus difficile pour chaque situation |
| Science | Principes physiologiques et biomécaniques | Zones variées, un impact au plus, impacts exclus en Gym douce et en Éveil |
| Terrain | Exploiter les retours des éducateurs | « Garder cette situation », « Ne plus proposer », fiches écrites prioritaires |
| Sécurité | Vérifier les risques des combinaisons | Ni opposition, ni supervision obligatoire, ni chute ou charge dans un relais |
| Traçabilité | Identifier les exercices sources | Références et rôles cités à l'écran, dans « Ma séance » et le PDF |

## Trois niveaux de construction

1. **Exercice élémentaire** : une fiche du catalogue (inchangée).
2. **Situation pédagogique combinée** : `modules/situations.js`, moteur sans DOM ni stockage, testé par `tests/situations.test.cjs`.
3. **Séance complète** : générateurs Taïso (`modules/taiso.js`, format « Situations pédagogiques ») et Judo (`modules/judo.js`, option `situations`).

## Fiches situations (classeur)

Colonnes reconnues : Référence, Nom de la situation, Type (Atelier, Circuit, Relais, Jeu, Parcours, Coopération), Public, Organisation (Solo, Binôme, Trio, Équipe), Exercices sources (références séparées par +), Durée (min), Consigne, Variante facilitée, Variante avancée, Sécurité. Les lignes incomplètes sont refusées avec leur motif. Une fiche dont une source manque ou n'est pas compatible avec la forme n'est pas proposée.

## Limites connues

- Le temps de chaque exercice dans une situation est indicatif (rotations, explications et transitions comprises).
- Les fiches situations et les retours terrain restent sur l'appareil (profil actif) ; ils sont inclus dans les nouvelles sauvegardes complètes chiffrées.
- Recette physique sur iPhone à faire avec le catalogue réel.
