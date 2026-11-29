# JSB Admin — V37, phase 1 : shell professionnel

Référence : structure latérale et barre supérieure de la capture fournie par le porteur du projet ; identité JSB navy/doré conservée. L'interface Admin uniquement est modifiée. Les pages métier, permissions, contrats Excel, authentification MFA et séparation Manager/Admin sont conservés.

- Desktop : navigation latérale fixe, rétractable, contenu fluide et barre de commandes sticky. Mobile : tiroir escamotable, fermeture Escape ou fond, recherche locale des rubriques. Pas de compteurs/notifications fictifs. Recherche limitée aux rubriques ; recherche de comptes et de documents à raccorder plus tard.
- Réglages : présentation existante en bandeaux conservée ; thème, taille du texte et contraste inchangés. Actions rapides affichage/compte et déconnexion réelle. Les libellés de version UI sont Admin V37 ; le contrat technique partagé de distribution reste V36.
- Tests : connexion, tiroir mobile, rétraction desktop, navigation, recherche, captures clair/sombre et responsive, régression Catalogue, Documents, MFA et isolation. Validation physique iPhone distincte.
- Suite : véritable tableau de bord et indicateurs serveur, comptes, statistiques, centre de recette et maintenance. Aucun accès aux données privées des coachs, aucune publication/restauration activée.
- Le lecteur Excel (#157) est fusionné mais sa configuration Build/Start du service Render Admin reste à effectuer via le tableau de bord Render. Ne pas modifier le service Manager, ni recréer les services.
