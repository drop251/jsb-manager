# Protocole de validation scientifique — Taïso V1

## Périmètre et état
La bibliothèque core/science-sources-v1.json est un premier repérage bibliographique, effectué le 1 décembre 2026. Les notices et résumés ont été vérifiés ; la lecture critique intégrale et la recherche exhaustive ne sont pas achevées. Aucune fiche réelle n'est déclarée validée. Les sources consacrées aux jeunes sont documentaires, hors validation initiale adulte.

## Méthode de recherche
Pour chaque famille d'exercices et chaque question : documenter population, intervention (variante, dosage, supervision), comparateur et résultat (PICO). Chercher dans PubMed, Cochrane, recommandations des organismes compétents ; dater et conserver les requêtes, critères d'inclusion, exclusions justifiées, doublons et éventuels correctifs/rétractations. Prioriser synthèses pertinentes puis essais spécifiques ; distinguer mécanismes, efficacité à long terme et sécurité. Les avis techniques ne remplacent pas une étude.

## Qualification par affirmation
Une référence est identifiée par DOI, PMID ou URL officielle. Un lien thématique est seulement un candidat. Chaque affirmation doit recevoir une justification précise, localisation dans la source, population, conditions et limites. Distinguer preuve directe, indirecte, contradictoire et absente. La lecture critique examine biais, imprécision, incohérence, indirectness et biais de publication (Core GRADE). Ne pas attribuer automatiquement un niveau GRADE à un article ou à un exercice. Pour une évaluation formelle, documenter l'ensemble des preuves pour chaque résultat, les raisons et le réviseur.

## Contrôle pédagogique
- Description reproductible, position initiale, trajectoire, consignes et critère observable ; utiliser CERT comme guide documentaire.
- Dosage réel, séries, récupération, progression et régression cohérents avec l'objectif, la variante et le public.
- Risques, adaptations, restrictions et conditions d'arrêt explicites. Un doute critique bloque la recommandation même si d'autres critères sont satisfaits.
- Distinguer Gym douce et Training ; ni l'âge ni la capacité ne doivent être déduits d'un simple niveau déclaré.
- Un retour terrain documente une observation, pas une preuve de causalité. Distinguer non évalué et absence de signalement ; ne pas agréger des versions distinctes ni des groupes incomparables.
- Ne pas inférer de diagnostic ni de recommandation thérapeutique personnalisée.

## Workflow et droits
1. Catalogue et version immuables pendant l'audit.
2. Préparer une analyse par affirmation et des propositions de correction avec sources et limites.
3. Signaler les données manquantes et l'incertitude ; une preuve indirecte ne devient pas directe par répétition.
4. Retour Coach volontaire par exercice, sans transfert du contenu de séance.
5. Décision documentée de l'Admin qualifié, avec revue critique préalable et justification. Aucune publication automatique.
6. Nouvelle version traçable et conservation de l'ancienne ; tests de permissions et de non-régression.

## Prochain raccordement
Construire le modèle d'évaluation par exercice/version, le moteur d'orientation non publiant, puis le service et la vue de lecture. Compléter la recherche par famille (cardio, pliométrie, gainage, coordination, mobilité et variantes particulières). Les règles de confidentialité et de conservation des observations restent un prérequis d'activation.

## Vérification bibliographique du 1er décembre 2026
Les neuf références initiales ont été retrouvées dans PubMed, sur le site de l'OMS ou sur BMJ. Vérification des notices et des résumés disponibles, pas de revue systématique exhaustive ni de nouvelle cotation GRADE. Certains accès au texte intégral n'ont pas été obtenus. Trois pistes complémentaires sont ajoutées :
- Gainage : Rodríguez-Perea et al., 2023, PMID 37867742, DOI 10.5114/biolsport.2023.123319. Revue systématique et méta-analyse ; population saine >12 ans, programmes >=4 semaines. Résultats de performance, non extrapolables à la prévention des lombalgies.
- Cardio : Poon et al., 2024, PMID 38760916, DOI 10.1111/sms.14652. Synthèse de revues ; bénéfices cardiorespiratoires du HIIT chez les adultes, mais qualité méthodologique des revues souvent limitée. Pas de dosage universel ni de recommandation individuelle d'intensité.
- Pliométrie : Oxfeldt et al., 2019, PMID 31136014, DOI 10.1111/sms.13487. Revue systématique des programmes de 4 à 12 semaines chez les adultes sains ; résultats favorables sur des mesures de performance, hétérogénéité et absence de preuve de sécurité de chaque mouvement.
Ces références sont des pistes à examiner par résultat, population, protocole et exercice ; elles n'autorisent ni publication ni levée d'une restriction. Les 12 notices restent en attente de lecture critique.

## Réévaluation d'un blocage de sécurité — contrat préparatoire
Le moteur prepareSafetyReassessment reconstruit le catalogue candidat à partir des corrections approuvées, vérifie son empreinte et la révision du blocage. Une correction doit concerner directement un champ de sécurité ou de réalisation de la fiche signalée. Le dossier couvre tous les sous-groupes déclarés sur la fiche candidate, sans extrapolation de Training à Gym douce. Il comprend une analyse des risques, les mesures d'adaptation, cinq domaines techniques (exécution, dosage, progressivité, accessibilité et critères d'arrêt), les références, les passages examinés, la population concernée et les limites, ainsi que l'incertitude restante.
Une observation contradictoire, un domaine technique non résolu ou l'absence de preuve déclarée directe examinée en texte intégral pour un sous-groupe bloque le passage à la revue indépendante. Cette règle est une précaution interne provisoire, pas une règle universelle de médecine fondée sur les preuves. Une déclaration de lecture intégrale ou d'applicabilité directe reste une affirmation du réviseur ; elle ne constitue pas une preuve indépendante. Tous les résultats du moteur restent non publiables, sans validation scientifique ni autorisation de levée.
Le service n'est pas encore raccordé à une route ni à une persistance. Avant raccordement, charger le blocage, sa révision, la génération active et les corrections depuis PostgreSQL, et ne jamais accepter ces objets comme des preuves fournies par le client. Une nouvelle observation ou modification du candidat impose une nouvelle revue. La levée éventuelle nécessite un protocole distinct, l'examen critique réel et une décision explicite ; aucun ancien blocage n'est effacé. La qualification de l'auteur et le mode de revue indépendante restent à approuver avec le responsable de JSB.
