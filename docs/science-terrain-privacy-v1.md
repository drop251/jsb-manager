# Science & Terrain — confidentialité et conservation (projet à approuver)

## État
Ce document décrit les mesures techniques et les décisions encore ouvertes, non une politique juridique approuvée. Aucun retour réel ne doit être collecté tant que ces décisions et la recette complète n'ont pas été validées. Les options Terrain et Corrections restent désactivées par défaut.

## Séparation des données
- La séance, son titre, son déroulé, les notes et les licenciés restent dans l'espace privé. Les retours volontaires par exercice ne contiennent ni identifiant de séance ni identité de pratiquant.
- Le propriétaire technique du retour sert à l'authentification, à l'idempotence et à l'exercice des droits. Il n'est pas exposé dans la projection Admin. Les petits groupes ont leurs données détaillées masquées ; ce masquage ne garantit pas l'anonymat.
- L'administrateur dispose d'un journal de corrections distinct, avec l'identité technique de l'auteur et du décideur, la justification et les sources. Ces textes ne doivent contenir aucune information personnelle de pratiquant.
- Les accès d'exploitation de l'infrastructure doivent être traités séparément des permissions de l'application ; aucun accès SQL externe ne doit être ouvert pour cette recette.

## Accès et clôture
L'export personnel existant, réauthentifié par mot de passe, inclut les retours du seul titulaire et leurs champs transmis. La clôture opérateur d'un compte de test, après demande traitée et confirmation distincte, inclut les retours de ce compte ; aucune suppression des retours d'un autre coach. Ce mécanisme de recette n'autorise pas une clôture de compte réel. L'effacement des sauvegardes, copies locales et journaux externes n'est pas démontré. Les demandes d'effacement partiel et les preuves administratives nécessitent un traitement distinct.

## Conservation : simulation, pas purge
Le service previewTerrainRetention exige une durée explicite de simulation (1 à 3650 jours) et ne réalise que des lectures. Il retourne les nombres de retours concernés et de signalements de sécurité parmi eux, sans identité ni détails individuels. Le test utilise 30 jours à titre de fixture, pas comme durée recommandée ni approuvée. Il n'existe ni planification de purge Terrain ni commande d'application de cette simulation. La purge technique des sessions et des jetons reste indépendante.

## Décisions avant activation
- Définir avec le responsable de traitement les finalités, base juridique, information des coachs, durées par type de donnée, gestion des signalements critiques et demandes individuelles.
- Définir la durée de conservation des décisions, preuves de publication, sauvegardes et journaux d'exploitation, la procédure d'effacement et les éventuelles exceptions documentées.
- Tester l'accès et l'effacement partiel ; prévoir la propagation aux sauvegardes et la prévention de la réapparition de données après restauration.
- Vérifier les risques de réidentification, les comptes suspendus et les droits des administrateurs, la limitation des accès d'exploitation et l'absence de corps de requête dans les logs.
- Vérifier la recette HTTP réelle et le navigateur Coach vers Admin, puis demander une validation explicite avant toute activation réelle.

## Effacement individuel : recette isolée
Le service eraseTestTerrainReport est limité à la base jsb_ci, sans route HTTP. Il exige un compte coach éligible, une demande d'effacement en cours de traitement avec révision exacte, un identifiant de transmission appartenant à ce compte et une approbation explicite pour l'application. La suppression d'un seul retour et l'inscription d'un marqueur anti-rejeu sont atomiques. Le marqueur contient uniquement le propriétaire technique, l'UUID de transmission et la date d'effacement. Il reste une donnée personnelle pseudonymisée : exportable par le titulaire, non exposée dans les vues Admin, retirée lors de la clôture de recette. Sa durée de conservation et les modalités de traitement des demandes réelles restent à approuver. Le rejet du même UUID ne détecte pas un nouvel envoi volontaire sous un UUID différent. Les sauvegardes, journaux externes et éventuelles corrections déjà décidées ne sont pas effacés par ce service. Aucun droit n'est déclaré traité automatiquement. Une procédure de restauration et de réapplication des effacements approuvés est nécessaire avant activation réelle.

## Restauration après effacement : recette dédiée
La recette terrain-restore.integration.cjs produit un dump PostgreSQL exclusivement synthétique avant un effacement, puis restaure ce dump dans jsb_restore_terrain_ci. Le service reconcileTestTerrainRestore vérifie un manifeste minimal d'effacements obtenu séparément du dump et une empreinte attendue fournie par l'opérateur. Il simule d'abord le périmètre, puis peut réappliquer les effacements approuvés uniquement sur cette base CI isolée. La suppression et le rétablissement du marqueur anti-rejeu sont transactionnels et la réapplication est idempotente. La recette vérifie notamment la conservation du retour d'un autre coach portant le même UUID et d'un autre retour du titulaire, ainsi que l'annulation en cas de panne. Les dumps temporaires et la base de restauration sont supprimés après la recette.
Une empreinte seule ne prouve ni l'authenticité ni l'exhaustivité du registre. Avant une procédure opérationnelle, définir le stockage indépendant et protégé des marqueurs, la vérification d'intégrité et de complétude, le traitement des comptes clôturés, l'ensemble des droits d'effacement, les durées de rétention des sauvegardes et une autorisation de remise en service. Ce test ne couvre pas l'effacement des sauvegardes historiques elles-mêmes et n'autorise aucune restauration Render réelle.
