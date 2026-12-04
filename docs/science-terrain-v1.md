# JSB Science & Terrain — V1 Taïso

Statut : implémentation en recette sur la PR #167 ; mise en préproduction privée et activation réelle distinctes.

## Décision de produit
- Les séances préparées/réalisées, leur ordre, leur titre, leur planning, les notes et les licenciés restent dans l'espace privé de leur propriétaire. JSB Admin ne dispose d'aucune vue de ces données.
- Le coach transmet volontairement un retour structuré par exercice après aperçu et confirmation. Pas d'export automatique de séance, même partiel. Le compte Particulier ne transmet pas dans cette première version.
- Admin consulte uniquement les retours transmis et les agrégats. Seul Admin peut décider d'une correction ou d'une suspension et publier une version du référentiel ; aucune mutation automatique du catalogue.
- Les références scientifiques doivent être vérifiables (DOI/PMID/URL officielle, population, type de preuve, limites, date et justification). Une conformité Excel ou un retour favorable ne constitue pas une validation scientifique.

## Contrat initial
Le module core/terrain-report-contract.cjs accepte un seul exercice Taïso référencé par version et référence normalisée, un identifiant UUID v4 de transmission sans lien avec une séance, un groupe générique, un niveau générique, un effectif agrégé, éventuellement un nombre de réussites, un dosage observé uniforme (séries et durée/répétitions), une qualité, une difficulté, une adaptation globale au public (`suitability`), un signalement et une suggestion catégorielle. Les observations non évaluées restent distinctes des observations favorables. Pas de texte libre en V1 pour limiter les fuites involontaires. Les dosages variables ou interrompus qui ne peuvent pas être décrits fidèlement nécessiteront un schéma complémentaire avant mise en production.

## Adaptation globale au public
Le coach choisit explicitement Oui (`yes`), Partiellement (`partial`), Non (`no`) ou Non évalué (`not-assessed`). Cette observation est indépendante de la difficulté, de la qualité et de la sécurité. Les anciens retours sans ce champ sont traités comme non évalués, jamais comme favorables. Le dossier Admin présente les quatre catégories par public et niveau, pour la version concernée, avec le nombre évalué et le total exploitable ; les petits groupes masqués restent exclus. Ces nombres décrivent des retours, non une certification scientifique ni une mesure individuelle des participants. La recherche documentaire se déroule hors application ; le registre bibliographique interne assure uniquement la traçabilité. Aucune publication ou levée de blocage automatique.

## Exigences avant raccordement
1. Vérifier l'identité, le statut, le rôle et la protection anti-CSRF sur le serveur, sans accepter ces attributs du client. Vérifier que la référence et sa version existent dans le catalogue historique autorisé et que le contrat de retour est compatible. Ne pas traiter les fixtures comme observations réelles.
2. Persister seulement les champs explicitement autorisés ; utiliser une table séparée sans relation vers une séance ou un licencié. Définir une identité technique de propriétaire interne strictement nécessaire, séparée des projections Admin. Ne pas inclure le corps de la requête dans les logs. Limiter les tailles et fréquences des requêtes.
3. Idempotence par compte et identifiant de transmission : une répétition identique ne crée pas de doublon ; une répétition différente avec le même identifiant est refusée. Hors ligne, aucune synchronisation avant confirmation explicite ; afficher les états en attente, transmis et refusé.
4. Aucun détail nominatif ni identifiant de séance dans les projections Admin. Restreindre les petits effectifs et les croisements de filtres qui permettraient une réidentification ; établir les règles de conservation, suppression et information des coachs avant collecte réelle. Ne pas qualifier les retours d'anonymes par défaut.
5. Tester en intégration les droits Coach A/Coach B/Particulier/Admin, les accès directs aux API, l'impossibilité de consulter une séance privée via les retours, les doublons, les versions retirées, les échecs réseau et les erreurs de stockage. Tester également sur Safari/iPhone.
6. Ajouter les interfaces de transmission et de consultation seulement après validation du service et des permissions. Prévoir un examen prioritaire des signalements critiques et un journal de décisions Admin, sans remplacement automatique d'une fiche.

## Hors périmètre initial
Judo, Tora, données individuelles de santé, texte libre, import/publication du catalogue réel, analyse scientifique automatique et modification d'exercices. Les données existantes et les mécanismes de sécurité restent inchangés.
