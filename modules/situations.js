/* JSB Manager — situations pédagogiques combinées (niveau 2), sans DOM ni stockage.
 *
 * Trois niveaux de construction :
 *   1. Exercice élémentaire : une fiche du catalogue.
 *   2. Situation pédagogique combinée : plusieurs exercices associés dans un atelier, un circuit, un relais,
 *      un jeu, un parcours ou une situation de coopération (fiche situation écrite par l'éducateur,
 *      ou assemblée par l'application à partir du catalogue).
 *   3. Séance complète : les situations organisées selon l'objectif, le public et la durée (générateurs Taïso et Judo).
 *
 * Le catalogue alimente la créativité de l'éducateur : une même fiche peut servir dans plusieurs situations,
 * sans multiplier les fiches élémentaires. Chaque situation garde la trace de ses exercices sources.
 */
(function (root) {
  'use strict';
  var TYPES = ['Atelier', 'Circuit', 'Relais', 'Jeu', 'Parcours', 'Coopération'];
  var ORGANISATIONS = ['Solo', 'Binôme', 'Trio', 'Équipe'];
  var NIVEAUX = ['Exercice élémentaire', 'Situation pédagogique combinée', 'Séance complète'];
  var FORMAT_TAISO = 'Situations pédagogiques';

  function sa(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function cle(s) { return sa(s).replace(/[^a-z0-9]/g, ''); }
  function hasard(graine) { var x = Math.abs(Math.floor(Number(graine) || 1)) % 2147483646 + 1; return function () { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; }

  // ===== Publics : types de situations privilégiés (exemple du gainage, philosophie du catalogue JSB) =====
  // Éveil : jeu du pont et des animaux · Poussins : parcours moteur avec obstacles · Benjamins : relais gainage et locomotion
  // Adolescents : défi collectif de coordination · Gym douce : coopération par trois · Training : circuit combiné avec déplacements
  // Compétiteurs : ateliers avec contraintes spécifiques.
  var PREFERENCES = {
    'Éveils (4-5 ans)': ['Jeu', 'Parcours', 'Coopération'],
    'Pré-poussins': ['Jeu', 'Parcours', 'Relais', 'Coopération'],
    'Poussins': ['Parcours', 'Jeu', 'Relais'],
    'Benjamins': ['Relais', 'Parcours', 'Atelier'],
    'Minimes': ['Coopération', 'Relais', 'Atelier'],
    'Cadets': ['Coopération', 'Atelier', 'Relais'],
    'Juniors': ['Atelier', 'Circuit', 'Coopération'],
    'Adultes': ['Atelier', 'Circuit', 'Coopération'],
    'Gym douce': ['Coopération', 'Atelier', 'Parcours'],
    'Training': ['Circuit', 'Relais', 'Coopération', 'Atelier']
  };
  var JEUNES = ['Éveils (4-5 ans)', 'Pré-poussins', 'Poussins', 'Benjamins'];
  function profilDe(espace, groupe) {
    var eveil = groupe === 'Éveils (4-5 ans)', jeune = JEUNES.indexOf(groupe) >= 0;
    return {
      espace: espace === 'Judo' ? 'Judo' : 'Taïso', groupe: groupe || '', eveil: eveil, jeune: jeune,
      doux: groupe === 'Gym douce', ado: groupe === 'Minimes' || groupe === 'Cadets',
      competiteur: espace === 'Judo' && (groupe === 'Juniors' || groupe === 'Adultes'),
      types: (PREFERENCES[groupe] || (espace === 'Judo' ? ['Atelier', 'Relais'] : ['Circuit', 'Atelier'])).slice(),
      cible: eveil ? 5 : groupe === 'Pré-poussins' ? 6 : jeune ? 7 : 8
    };
  }

  // ===== Lecture des fiches élémentaires =====
  function txt(e) { return sa([e.nom, e.categorie, e.thematique].join(' ')); }
  function estLocomotion(e) {
    return /deplac|marche|course|courir|quadrup|ramper|pas chass|sautill|cloche.?pied|crabe|\bours\b|animal|shintai|tsugi.?ashi|ayumi.?ashi|traversee|aller.?retour|fentes? marchee|lapin|kangourou|grenouille|crocodile|araignee|chenille|serpent/.test(txt(e));
  }
  function estEquilibre(e) { return /^equilibre/.test(sa(e.categorie)) || /equilibr|unipodal|cloche.?pied|flamant|poutre|statue/.test(sa(e.nom)); }
  function estStatique(e) { return !!e.isometrique || /^gainage/.test(sa(e.categorie)) || /planche|gainage|chaise|tenue|\bpont\b|maintien|statue|gaine/.test(sa(e.nom)); }
  function avecPartenaire(e) { return e.format === 'Binôme' || e.format === 'Trio' || e.format === 'Collectif' || /partenaire/i.test(e.equipement || ''); }
  function estOpposition(e) {
    var o = sa(e.niveauOpposition);
    return e.rolePedagogique === 'Opposition' || /opposition (dirigee|libre)/.test(o) || /randori|combat|shiai|kakari.?geiko/.test(sa([e.nom, e.thematique].join(' ')));
  }
  function estChute(e) { return /ukemi|chute|projection|nage.?komi|sutemi/.test(sa([e.nom, e.thematique].join(' '))); }
  function chargeLourde(e) { return /kettlebell|haltere|barre|medecine|lest|gilet|sac de sable/.test(sa(e.equipement)); }
  function supervision(e) { return e.supervisionRequise === true || e.supervisionRequise === 1 || /^(oui|true|1)$/i.test(String(e.supervisionRequise || '')); }
  function impact(e, aides) { return aides && aides.estImpact ? !!aides.estImpact(e) : /^pliom/.test(sa(e.categorie)); }
  function zone(e, aides) {
    if (aides && aides.zoneDe) return aides.zoneDe(e);
    if (estLocomotion(e)) return 'cardio';
    if (estStatique(e)) return 'tronc';
    return 'global';
  }

  // Sécurité des combinaisons : ce qui est sûr seul ne l'est pas forcément dans un relais ou un jeu.
  function admis(type, e, profil, aides) {
    if (!e || e.typeFiche === 'Technique') return false;
    var c = sa(e.categorie), n = sa(e.nom);
    if (/^mobilit/.test(c)) return false;
    if (estOpposition(e)) return false;            // l'opposition garde sa propre phase, jamais mélangée à la vitesse
    if (supervision(e)) return false;              // montage encadré : exercice isolé uniquement
    if ((profil.doux || profil.eveil) && impact(e, aides)) return false;
    if (type === 'Relais' || type === 'Jeu') {
      if (chargeLourde(e)) return false;           // pas de charge dans une situation où l'on se presse
      if (/respiration|relax|etirement|massage/.test(n)) return false;
    }
    if (type === 'Relais' && estChute(e)) return false;   // chutes et projections : jamais sous la pression du chrono
    if (type === 'Parcours' && estChute(e) && !profil.jeune && profil.espace === 'Taïso') return false;
    return true;
  }

  var ROLES = {
    loco: { test: estLocomotion, strict: true },
    statique: { test: function (e) { return estStatique(e) || estEquilibre(e); } },
    equilibre: { test: estEquilibre },
    renfo: { test: function (e) { return !estLocomotion(e); } },
    partenaire: { test: avecPartenaire },
    libre: { test: function () { return true; } }
  };
  var RECETTES = {
    'Relais': [{ r: 'renfo', l: 'Action au plot' }, { r: 'loco', l: 'Déplacement' }],
    'Jeu': [{ r: 'loco', l: 'Déplacement libre' }, { r: 'statique', l: 'Posture au signal' }, { r: 'statique', l: 'Second signal', opt: true }],
    'Parcours': [{ r: 'equilibre', l: 'Poste 1', soft: true }, { r: 'loco', l: 'Poste 2' }, { r: 'renfo', l: 'Poste 3' }, { r: 'libre', l: 'Poste 4', opt: true }],
    'Coopération': [{ r: 'partenaire', l: 'Exercice partagé', soft: true }, { r: 'statique', l: 'Maintien collectif', soft: true }, { r: 'libre', l: 'Défi bonus', opt: true }],
    'Atelier': [{ r: 'libre', l: 'Atelier 1' }, { r: 'libre', l: 'Atelier 2' }, { r: 'libre', l: 'Atelier 3' }, { r: 'libre', l: 'Atelier 4', opt: true }],
    'Circuit': [{ r: 'renfo', l: 'Station 1' }, { r: 'loco', l: 'Liaison en déplacement' }, { r: 'statique', l: 'Station 2', soft: true }, { r: 'libre', l: 'Station 3', opt: true }]
  };

  function signature(type, sources) {
    return type + ':' + sources.map(function (e) { return cle(e.ref || e.id || e.nom); }).sort().join('+');
  }

  // Dosage d'un exercice dans la situation : court quand on se presse (relais, jeu), celui de la fiche sinon
  function lireDose(texte) {
    var t = sa(texte), r = /(\d+)\s*(?:repetitions?|rep\b|reps?\b|fois)/.exec(t), s = /(\d+)\s*(?:s\b|sec|secondes?)/.exec(t);
    return { reps: r ? +r[1] : 0, sec: s ? +s[1] : 0, cote: /cote/.test(t) };
  }
  // Contrat Excel Taïso (JSB-EXCEL-1) : le nombre et le temps structurés priment sur le texte de la fiche
  function doseDe(e) {
    var d = lireDose(e.dosage), c = e._jsbTaisoContract;
    if (!c || c.version !== 'JSB-EXCEL-1') return d;
    var n = Number(c.repetitions) || 0, s = Number(c.effortSeconds) || 0;
    if (c.mode === 'Répétitions' && n) return { reps: n, sec: 0, cote: d.cote, contrat: n + (n === 1 ? ' répétition' : ' répétitions') };
    if (c.mode === 'Durée' && s) return { reps: 0, sec: s, cote: d.cote, contrat: s + ' s' };
    if (c.mode === 'Durée et répétitions' && n && s) return { reps: n, sec: 0, cote: d.cote, contrat: n + ' répétitions en ' + s + ' s' };
    return d;
  }
  function dosageItem(e, role, type, jeune) {
    var d = doseDe(e), cote = d.cote ? ' par côté' : '', dose;
    if (/D[ée]placement|Liaison|Poste 2/.test(role) && estLocomotion(e)) dose = type === 'Relais' ? 'aller-retour de 8 à 10 m' : type === 'Parcours' ? 'traversée du poste' : type === 'Circuit' ? 'jusqu\'à la station suivante' : 'pendant le jeu';
    else if (type === 'Relais' || type === 'Jeu') dose = d.reps ? Math.min(d.reps, jeune ? 5 : 8) + ' répétitions' + cote : d.sec ? Math.min(d.sec, jeune ? 10 : 20) + ' s' + cote : 'une fois, exécution propre';
    else if (type === 'Parcours') dose = d.reps ? Math.min(d.reps, jeune ? 5 : 6) + ' répétitions' + cote : d.sec ? Math.min(d.sec, 15) + ' s' + cote : 'un passage';
    else dose = d.contrat ? d.contrat + (d.cote && !/côté/.test(d.contrat) ? cote : '') : String(e.dosage || '').trim() || 'selon la fiche';
    return role + ' · ' + dose;
  }

  function theme(e) {
    var c = sa(e.categorie);
    if (estLocomotion(e)) return 'déplacement';
    if (/^gainage/.test(c) || estStatique(e)) return 'gainage';
    if (estEquilibre(e)) return 'équilibre';
    if (/^cardio/.test(c)) return 'cardio';
    if (/^pliom/.test(c)) return 'pliométrie';
    if (/coordin/.test(c + ' ' + sa(e.thematique))) return 'coordination';
    if (e.thematique) return String(e.thematique).split(/[,;·/]/)[0].trim().toLowerCase();
    return 'renforcement';
  }
  function titreAuto(type, items, organisation, profil) {
    var th = [];
    items.forEach(function (it) { var t = theme(it.e); if (t && th.indexOf(t) < 0) th.push(t); });
    th = th.slice(0, 2);
    var et = th.length > 1 ? th[0] + ' et ' + th[1] : (th[0] || '');
    if (type === 'Coopération') return (organisation === 'Trio' ? 'Coopération par trois' : organisation === 'Équipe' ? 'Défi collectif' : 'Coopération à deux') + (et ? ' : ' + et : '');
    if (type === 'Jeu' && profil.eveil) return 'Jeu d\'histoire : ' + (et || 'animaux et statues');
    if (type === 'Circuit') return 'Circuit combiné : ' + (et || 'renforcement');
    if (type === 'Parcours') return 'Parcours ' + (profil.jeune ? 'moteur' : 'combiné') + (et ? ' : ' + et : '');
    return type + (et ? ' : ' + et : '');
  }

  function organisationPour(type, profil) {
    if (type === 'Relais' || type === 'Jeu') return 'Équipe';
    if (type === 'Parcours') return 'Solo';
    if (type === 'Coopération') return profil.doux ? 'Trio' : profil.ado || (profil.espace === 'Taïso' && !profil.doux) ? 'Équipe' : profil.jeune ? 'Binôme' : 'Trio';
    if (type === 'Atelier') return profil.jeune ? 'Trio' : 'Binôme';
    return 'Binôme';
  }
  function effectif(organisation, participants) {
    var p = Number(participants) || 0;
    if (organisation === 'Équipe') { if (!p) return 'équipes de 3 à 5'; var n = Math.max(2, Math.round(p / 4)); return n + ' équipes de ' + Math.ceil(p / n) + (p % n ? ' au plus' : ''); }
    if (organisation === 'Trio') return p ? Math.ceil(p / 3) + ' groupes de 3' : 'groupes de 3';
    if (organisation === 'Binôme') return p ? Math.ceil(p / 2) + ' binômes' : 'par deux';
    return 'chacun à son rythme, départs échelonnés';
  }

  // ===== Description d'une situation (recalculée à l'affichage : reste juste après un remplacement d'exercice) =====
  function decrire(sit, items) {
    items = items || [];
    var profil = profilDe(sit.espace, sit.groupe), noms = items.map(function (it) { return '« ' + it.e.nom + ' »'; });
    var k = items.length, mins = Math.max(1, Math.round(Number(sit.minutes) || 0)), rot = Math.max(1, Math.round(mins / Math.max(1, k)));
    var org = sit.organisation || organisationPour(sit.type, profil), eff = effectif(org, sit.participants), f = sit.fiche || null, consigne;
    function liste(sep) { return noms.map(function (n, i) { return (i + 1) + '. ' + n; }).join(sep || ' → '); }
    if (f && f.consigne) consigne = f.consigne;
    else if (sit.type === 'Relais') consigne = 'Colonnes derrière une ligne, un plot à 8–10 m. Au départ : ' + (noms[0] || 'l\'action prévue') + ', puis ' + (noms[1] || 'le déplacement') + ' jusqu\'au plot et retour ; on tape dans la main du suivant. ' + (profil.jeune ? 3 : 4) + ' passages chacun : l\'équipe valide quand chaque passage est exécuté proprement.' + (profil.jeune ? ' Une action mal faite se refait sur place, sans pénalité.' : '');
    else if (sit.type === 'Jeu') consigne = (profil.eveil ? 'L\'éducateur raconte une histoire (forêt, rivière, animaux). Les enfants se déplacent en ' : 'Déplacement libre sur la surface en ') + (noms[0] || 'marchant') + '. Au signal, ' + (noms[1] || 'on s\'immobilise') + (noms[2] ? ' ; au second signal, ' + noms[2] : '') + '. Personne n\'est éliminé : le dernier en place devient meneur.';
    else if (sit.type === 'Parcours') consigne = 'Parcours en ' + k + ' postes enchaînés : ' + liste() + '. ' + (profil.jeune ? 'Obstacles entre les postes (cerceaux, plots, haies basses). ' : '') + 'Départ toutes les 15 à 20 s, retour en marchant sur le côté ; le plus de passages réussis possible en ' + mins + ' min.';
    else if (sit.type === 'Coopération') consigne = org === 'Trio' ? 'Par trois, rôles tournants toutes les ' + Math.max(1, Math.min(3, rot)) + ' min : un exécutant, un partenaire qui guide ou facilite, un observateur qui compte et corrige. Enchaîner ' + noms.join(' puis ') + '. Objectif commun : atteindre ensemble le total annoncé sans dégrader la qualité.'
      : org === 'Équipe' ? 'Défi collectif : l\'équipe cumule ' + noms.join(' puis ') + ' en se relayant. Le défi est réussi quand toute l\'équipe atteint le total fixé au départ (par exemple 3 min cumulées ou 60 répétitions) ; on s\'organise pour aider les autres, sans classement individuel.'
      : 'À deux : l\'un réalise ' + (noms[0] || 'l\'exercice') + ' pendant que l\'autre ' + (noms[1] ? 'enchaîne ' + noms[1] : 'compte et donne un retour') + ' ; on inverse au signal.';
    else if (sit.type === 'Circuit') consigne = 'Circuit combiné : ' + liste() + '. Le déplacement relie les stations et sert de récupération active ; ' + (profil.doux ? 2 : 3) + ' tours, 30 s d\'effort par station.';
    else consigne = k + ' ateliers tournants : ' + liste(' · ') + '. ' + (org === 'Trio' ? 'Groupes de 3' : 'Binômes') + ' par atelier, rotation toutes les ' + rot + ' min au signal.' + (sit.theme ? ' Fil conducteur : ' + sit.theme + '.' : '');
    if (!(f && f.consigne) && profil.competiteur && (sit.type === 'Atelier' || sit.type === 'Circuit')) consigne += ' Contrainte spécifique : enchaîner sur le signal du partenaire, en gardant la saisie et la posture de combat.';
    var leviers = {
      'Relais': ['raccourcir la distance, réduire les répétitions au plot', 'ajouter un obstacle ou une contrainte (arrêt sur un pied, transport d\'un objet)'],
      'Jeu': ['signal annoncé à l\'avance, posture sur deux appuis', 'signaux plus rapprochés, postures sur un appui ou à deux'],
      'Parcours': ['supprimer un obstacle, autoriser une aide', 'ajouter un obstacle ou un objet à transporter, passage en binôme'],
      'Coopération': ['objectif commun plus bas, rôles fixes', 'total plus élevé, consigne sans parler'],
      'Atelier': ['variante facilitée de chaque atelier', 'variante avancée, travail allongé de 10 s'],
      'Circuit': ['déplacement en marchant, un tour de moins', 'déplacement plus dynamique, un tour de plus']
    }[sit.type] || ['réduire la difficulté', 'augmenter la difficulté'];
    var vf = items.filter(function (it) { return it.e.varianteFacile; })[0], vd = items.filter(function (it) { return it.e.varianteDifficile; })[0];
    var progression = {
      facile: (f && f.varianteFacile) || (leviers[0] + (vf ? ' ; « ' + vf.e.nom + ' » : ' + vf.e.varianteFacile : '')),
      avancee: (f && f.varianteAvancee) || (leviers[1] + (vd ? ' ; « ' + vd.e.nom + ' » : ' + vd.e.varianteDifficile : ''))
    };
    var securite = [];
    if (f && f.securite) securite.push(f.securite);
    securite.push('Espace de 2 m entre les groupes, surface sèche et obstacles stables.');
    if (sit.type === 'Relais') securite.push('La vitesse ne doit jamais dégrader l\'exécution : on s\'arrête et on reprend si la posture se dégrade. Retour par l\'extérieur, sans croiser les colonnes.');
    if (sit.type === 'Jeu') securite.push('Pas d\'élimination, consignes courtes, arrêt immédiat au signal ; pas de contact pendant les déplacements rapides.');
    if (sit.type === 'Parcours') securite.push('Départs espacés pour éviter les rattrapages ; l\'éducateur se place au poste le plus exigeant.');
    if (sit.type === 'Atelier' || sit.type === 'Circuit') securite.push('Rotation au signal, sans se presser : on termine la répétition en cours avant de changer de poste.');
    if (sit.type === 'Coopération') securite.push('Le partenaire facilite sans tirer ni pousser brusquement ; on s\'arrête dès que l\'un des deux le demande.');
    if (items.some(function (it) { return impact(it.e); })) securite.push('Un seul exercice d\'impact, placé en début de rotation.');
    if (profil.jeune) securite.push('Pause boisson entre deux rotations.');
    items.filter(function (it) { return it.e.vigilance; }).slice(0, 2).forEach(function (it) { securite.push(it.e.nom + ' : ' + it.e.vigilance); });
    return {
      niveau: NIVEAUX[1], type: sit.type, titre: (f && f.nom) || sit.titre || titreAuto(sit.type, items, org, profil),
      organisation: org, effectif: eff, minutes: mins, consigne: consigne, progression: progression, securite: securite,
      origine: f ? (f.origine === 'Terrain' ? 'Situation gardée après un essai terrain' : 'Fiche situation JSB') : 'Assemblée par l\'application',
      sources: items.map(function (it) { return { ref: it.e.ref || it.e.id, nom: it.e.nom, role: it.role || '' }; }),
      signature: signature(sit.type, items.map(function (it) { return it.e; }))
    };
  }
  // Texte d'une ligne pour « Ma séance » et le PDF
  function texteSituation(sit, items) {
    var d = decrire(sit, items);
    return d.type + ' · ' + d.organisation + ' (' + d.effectif + ') — ' + d.consigne + ' Sécurité : ' + d.securite.slice(0, 2).join(' ') + ' Sources : ' + d.sources.map(function (s) { return s.ref; }).join(', ') + '.';
  }

  // ===== Fiches situations écrites par l'éducateur =====
  var ALIAS = {
    ref: ['reference', 'ref', 'code', 'numero', 'n'],
    nom: ['nom', 'nomdelasituation', 'titre', 'situation', 'intitule'],
    type: ['type', 'typedesituation', 'forme', 'formepedagogique'],
    publics: ['public', 'publics', 'groupe', 'groupes', 'categorie', 'categories', 'categoriedage', 'categoriesdage'],
    organisation: ['organisation', 'format', 'effectif'],
    sources: ['exercicessources', 'sources', 'exercices', 'referencessources', 'fichessources'],
    minutes: ['duree', 'dureemin', 'minutes', 'temps', 'dureeminutes'],
    consigne: ['consigne', 'deroulement', 'description', 'regles'],
    varianteFacile: ['variantefacilitee', 'variantefacile', 'simplification'],
    varianteAvancee: ['varianteavancee', 'variantedifficile', 'complexification'],
    securite: ['securite', 'pointsdesecurite', 'pointdesecurite', 'vigilance']
  };
  function typeNormalise(v) {
    var t = cle(v);
    if (/^atelier/.test(t)) return 'Atelier';
    if (/^circuit/.test(t)) return 'Circuit';
    if (/^relais/.test(t)) return 'Relais';
    if (/^jeu/.test(t)) return 'Jeu';
    if (/^parcours/.test(t)) return 'Parcours';
    if (/^coop|^defi/.test(t)) return 'Coopération';
    return '';
  }
  function organisationNormalisee(v) {
    var t = cle(v);
    if (!t) return '';
    if (/^solo|^indiv|^seul/.test(t)) return 'Solo';
    if (/^binom|^paire|^deux|^duo/.test(t)) return 'Binôme';
    if (/^tri|^trinom|^trois/.test(t)) return 'Trio';
    if (/^equip|^collect|^groupe/.test(t)) return 'Équipe';
    return null;
  }
  function lireLignesFiches(lignes) {
    var fiches = [], refus = [], vus = {};
    (Array.isArray(lignes) ? lignes : []).forEach(function (brut, i) {
      if (!brut || typeof brut !== 'object') return;
      var v = {};
      Object.keys(brut).forEach(function (k) {
        var c = cle(k);
        Object.keys(ALIAS).forEach(function (champ) { if (v[champ] === undefined && ALIAS[champ].indexOf(c) >= 0) v[champ] = brut[k]; });
      });
      var vide = Object.keys(v).every(function (k) { return String(v[k] == null ? '' : v[k]).trim() === ''; });
      if (vide) return;
      var raisons = [], nom = String(v.nom || '').trim(), type = typeNormalise(v.type), org = organisationNormalisee(v.organisation);
      var sources = String(v.sources || '').split(/[+,;\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
      var publics = String(v.publics || '').split(/[,;\n/]/).map(function (s) { return s.trim(); }).filter(Boolean);
      var minutes = Math.round(Number(String(v.minutes || '').replace(',', '.').replace(/[^\d.]/g, '')) || 8);
      if (!nom) raisons.push('nom de la situation manquant');
      if (!type) raisons.push('type à choisir : ' + TYPES.join(', '));
      if (org === null) raisons.push('organisation à choisir : ' + ORGANISATIONS.join(', '));
      if (!sources.length) raisons.push('au moins une référence d\'exercice source');
      if (sources.length > 6) raisons.push('6 exercices sources au plus');
      if (minutes < 2 || minutes > 40) raisons.push('durée entre 2 et 40 min');
      var ref = String(v.ref || '').trim() || ('SIT-' + (i + 1));
      if (vus[cle(ref)]) raisons.push('référence en double : ' + ref);
      if (raisons.length) { refus.push({ ligne: i + 2, nom: nom || ref, raisons: raisons }); return; }
      vus[cle(ref)] = 1;
      fiches.push({ ref: ref, nom: nom, type: type, publics: publics, organisation: org || '', sources: sources, minutes: minutes,
        consigne: String(v.consigne || '').trim(), varianteFacile: String(v.varianteFacile || '').trim(), varianteAvancee: String(v.varianteAvancee || '').trim(),
        securite: String(v.securite || '').trim(), origine: 'Fiche JSB' });
    });
    return { fiches: fiches, refus: refus };
  }
  // Lignes du classeur modèle : en-têtes attendus et deux exemples (à remplacer par vos références)
  function modeleLignes() {
    return [
      { 'Référence': 'SIT-001', 'Nom de la situation': 'Relais gainage et locomotion', 'Type': 'Relais', 'Public': 'Benjamins', 'Organisation': 'Équipe',
        'Exercices sources': 'REF-GAINAGE + REF-DEPLACEMENT', 'Durée (min)': 8, 'Consigne': 'Colonnes de 4. Planche 10 s au départ, quadrupédie jusqu\'au plot, retour en courant, on tape la main du suivant.',
        'Variante facilitée': 'Planche sur les genoux, distance réduite', 'Variante avancée': 'Planche avec appui alterné, obstacle à franchir', 'Sécurité': 'Retour par l\'extérieur des colonnes' },
      { 'Référence': 'SIT-002', 'Nom de la situation': 'Gainage adapté par trois', 'Type': 'Coopération', 'Public': 'Gym douce', 'Organisation': 'Trio',
        'Exercices sources': 'REF-GAINAGE', 'Durée (min)': 8, 'Consigne': 'Un exécutant, un partenaire qui guide l\'alignement, un observateur qui compte ; rôles tournants toutes les 2 min.',
        'Variante facilitée': 'Gainage contre le mur', 'Variante avancée': 'Gainage avec lever de bras alterné', 'Sécurité': 'Arrêt si douleur lombaire' }
    ];
  }
  function publicConvient(f, profil) {
    if (!f.publics || !f.publics.length) return true;
    return f.publics.some(function (p) {
      var c = cle(p);
      return c === 'tous' || c === cle(profil.groupe) || c === cle(profil.espace) || (c === 'taiso' && profil.espace === 'Taïso') || (profil.eveil && /^eveil/.test(c));
    });
  }
  function resoudreSources(f, pool) {
    var parRef = {}, parId = {}, parNom = {};
    pool.forEach(function (e) { if (e.ref) parRef[cle(e.ref)] = e; parId[String(e.id)] = e; parNom[cle(e.nom)] = e; });
    var out = [];
    for (var i = 0; i < f.sources.length; i++) {
      var s = f.sources[i], e = parRef[cle(s)] || parId[String(s)] || parNom[cle(s)];
      if (!e) return null;
      if (out.indexOf(e) < 0) out.push(e);
    }
    return out;
  }
  function ficheDepuisSituation(sit, items) {
    var d = decrire(sit, items);
    return { ref: 'TER-' + Date.now().toString(36).toUpperCase(), nom: d.titre, type: d.type, publics: [sit.groupe].filter(Boolean), organisation: d.organisation,
      sources: items.map(function (it) { return String(it.e.ref || it.e.id); }), minutes: d.minutes, consigne: d.consigne,
      varianteFacile: d.progression.facile, varianteAvancee: d.progression.avancee, securite: '', origine: 'Terrain' };
  }
  // Mémoire locale : fiches situations, retours terrain (« ne plus proposer »), situations récemment utilisées
  function normaliserStore(o) {
    o = o && typeof o === 'object' ? o : {};
    return { fiches: Array.isArray(o.fiches) ? o.fiches.filter(function (f) { return f && f.nom && TYPES.indexOf(f.type) >= 0 && Array.isArray(f.sources); }) : [],
      retours: o.retours && typeof o.retours === 'object' ? o.retours : {}, recentes: Array.isArray(o.recentes) ? o.recentes.filter(function (r) { return r && r.sig; }) : [] };
  }
  function noterUtilisees(store, signatures, quand) {
    var s = normaliserStore(store), t = Number(quand) || Date.now(), limite = t - 30 * 864e5;
    var recentes = signatures.filter(Boolean).map(function (sig) { return { sig: sig, t: t }; }).concat(s.recentes.filter(function (r) { return (r.t || 0) >= limite && signatures.indexOf(r.sig) < 0; }));
    return Object.assign({}, s, { recentes: recentes.slice(0, 80) });
  }

  // ===== Composition des situations d'une phase =====
  function decouper(minutes, n) {
    var base = Math.floor(minutes / n), reste = minutes - base * n, out = [];
    for (var i = 0; i < n; i++) out.push(base + (i < reste ? 1 : 0));
    return out;
  }
  function repartir(minutes, n) {
    var out = [], somme = 0;
    for (var i = 0; i < n; i++) { var v = i === n - 1 ? Math.round((minutes - somme) * 10) / 10 : Math.round(minutes / n * 10) / 10; out.push(v); somme += v; }
    return out;
  }
  function composer(ctx) {
    var profil = profilDe(ctx.espace, ctx.groupe), aides = ctx.aides || {}, r = hasard(ctx.graine);
    var M = Math.floor(Number(ctx.minutes) || 0), pool = (ctx.pool || []).filter(Boolean), manques = [], blocs = [];
    var retours = ctx.retours || {}, recentes = {}, choisirUn = ctx.choisirUn || function (l) { return l[0] || null; };
    (ctx.recentes || []).forEach(function (x) { if (x && x.sig) recentes[x.sig] = 1; });
    if (M < 4 || !pool.length) return { blocs: blocs, manques: M < 4 ? manques : ['situations pédagogiques : aucun exercice compatible'] };
    var types = (ctx.types && ctx.types.length ? ctx.types : profil.types).filter(function (t) { return TYPES.indexOf(t) >= 0; });
    var n = Math.max(1, Math.min(ctx.max || 4, Math.round(M / profil.cible)));
    while (n > 1 && M / n < 4) n--;
    var durees = decouper(M, n), depart = r() < 0.6 ? 0 : Math.floor(r() * types.length),   // la forme phare du public en tête, le plus souvent
         zonesVues = {}, lettre = ctx.lettre || 0;
    // Fiches écrites applicables : public, type autorisé, sources toutes présentes et compatibles, pas écartées après un essai
    var fiches = (ctx.fiches || []).filter(function (f) {
      return f && types.indexOf(f.type) >= 0 && publicConvient(f, profil) && retours[f.ref] !== -1;
    }).map(function (f) { var s = resoudreSources(f, pool); return s && s.every(function (e) { return admis(f.type, e, profil, aides); }) ? { f: f, sources: s } : null; })
      .filter(Boolean).sort(function (a, b) { return (recentes[signature(a.f.type, a.sources)] ? 1 : 0) - (recentes[signature(b.f.type, b.sources)] ? 1 : 0) || r() - 0.5; });
    var dernierType = '', utilises = [];
    function ajouter(sit, items) {
      var nomB = 'Situation ' + 'ABCDEFGHIJKL'[lettre + blocs.length] + ' · ' + decrire(sit, items).titre;
      var d = repartir(sit.minutes, items.length);
      items.forEach(function (it, j) { it.duree = d[j]; it.bloc = nomB; it.typeSituation = sit.type; it.jeune = profil.jeune; });
      var desc = decrire(sit, items);
      blocs.push({ nom: nomB, detail: desc.organisation + ' · ' + desc.effectif + ' · ' + desc.origine, minutes: sit.minutes, items: items, situation: sit });
      items.forEach(function (it) { var z = zone(it.e, aides); zonesVues[z] = (zonesVues[z] || 0) + 1; });
      dernierType = sit.type; if (utilises.indexOf(sit.type) < 0) utilises.push(sit.type);
    }
    function assembler(type, minutes) {
      var recette = RECETTES[type], avecOpt = minutes >= (profil.jeune ? 7 : 9), choix = [], impacts = 0;
      var etapes = recette.filter(function (x) { return !x.opt || avecOpt; });
      // Les rôles stricts (déplacement) d'abord : on ne consomme pas d'exercices pour une situation impossible
      var ordre = etapes.map(function (x, i) { return i; }).sort(function (a, b) { return (ROLES[etapes[b].r].strict ? 1 : 0) - (ROLES[etapes[a].r].strict ? 1 : 0) || a - b; });
      if (etapes.some(function (x) { return ROLES[x.r].strict && !pool.some(function (e) { return admis(type, e, profil, aides) && ROLES[x.r].test(e); }); })) return null;
      var places = [];
      for (var o = 0; o < ordre.length; o++) {
        var et = etapes[ordre[o]], role = ROLES[et.r], dejaPris = places.map(function (p) { return p.e; });
        var base = pool.filter(function (e) { return dejaPris.indexOf(e) < 0 && admis(type, e, profil, aides) && (impacts < 1 || !impact(e, aides)); });
        var cand = base.filter(role.test);
        if (!cand.length && (et.soft || et.r === 'libre')) cand = base;
        if (!cand.length) { if (et.opt) continue; return null; }
        // Paliers du plus précis au plus large : l'hôte peut refuser un exercice déjà pris ailleurs dans la séance
        var paliers = [cand];
        // Science : varier les zones dans la situation et sur la séance
        if (type !== 'Jeu' && dejaPris.length) { var dz = dejaPris.map(function (e) { return zone(e, aides); }), c2 = cand.filter(function (e) { return dz.indexOf(zone(e, aides)) < 0; }); if (c2.length) paliers.unshift(c2); }
        var tete = paliers[0];
        if (tete.length > 3) { var mn = Math.min.apply(null, tete.map(function (e) { return zonesVues[zone(e, aides)] || 0; })), c3 = tete.filter(function (e) { return (zonesVues[zone(e, aides)] || 0) === mn; }); if (c3.length) paliers.unshift(c3); }
        // Terrain : ne pas reformer une combinaison écartée ; éviter de répéter une combinaison récente si possible
        if (o === ordre.length - 1 || (o === ordre.length - 2 && etapes[ordre[ordre.length - 1]].opt)) {
          var sigDe = function (e) { return signature(type, dejaPris.concat([e])); };
          paliers = paliers.map(function (l) { return l.filter(function (e) { return retours[sigDe(e)] !== -1; }); });
          paliers = paliers.map(function (l) { return l.filter(function (e) { return !recentes[sigDe(e)]; }); }).concat(paliers);
        }
        var e = null;
        for (var pl = 0; !e && pl < paliers.length; pl++) if (paliers[pl].length) e = choisirUn(paliers[pl]);
        if (!e) { if (et.opt) continue; return null; }
        if (impact(e, aides)) impacts++;
        places.push({ i: ordre[o], e: e, l: et.l });
      }
      places.sort(function (a, b) { return a.i - b.i; });
      if (places.length < 2 && type !== 'Coopération') return null;
      return places.map(function (p) { return { e: p.e, role: p.l, dosage: dosageItem(p.e, p.l, type, profil.jeune) }; });
    }
    for (var k = 0; k < n; k++) {
      var mins = durees[k], fait = false;
      if (fiches.length) {
        var fx = fiches.shift(), prises = [];
        for (var s = 0; s < fx.sources.length; s++) { var e0 = choisirUn([fx.sources[s]]); if (e0) prises.push(e0); }
        if (prises.length === fx.sources.length) {
          var org = fx.f.organisation || organisationPour(fx.f.type, profil);
          ajouter({ type: fx.f.type, organisation: org, minutes: mins, espace: profil.espace, groupe: profil.groupe, participants: ctx.participants || 0, theme: ctx.theme || '', fiche: fx.f },
            prises.map(function (e, j) { return { e: e, role: 'Exercice ' + (j + 1), dosage: dosageItem(e, 'Exercice ' + (j + 1), fx.f.type, profil.jeune) }; }));
          fait = true;
        }
      }
      // Varier les formes : d'abord les types pas encore utilisés dans cette phase, jamais deux fois de suite le même si possible
      var ordreTypes = types.map(function (x, t) { return types[(depart + k + t) % types.length]; });
      ordreTypes = ordreTypes.filter(function (x) { return utilises.indexOf(x) < 0; })
        .concat(ordreTypes.filter(function (x) { return utilises.indexOf(x) >= 0 && x !== dernierType; }), ordreTypes.filter(function (x) { return x === dernierType && utilises.indexOf(x) >= 0; }));
      for (var t = 0; !fait && t < ordreTypes.length; t++) {
        var type = ordreTypes[t];
        var items = assembler(type, mins);
        if (items) {
          ajouter({ type: type, organisation: organisationPour(type, profil), minutes: mins, espace: profil.espace, groupe: profil.groupe, participants: ctx.participants || 0, theme: ctx.theme || '' }, items);
          fait = true;
        }
      }
      if (!fait) { if (!blocs.length) manques.push('situations pédagogiques : aucune situation assemblable sans risque avec le catalogue disponible'); break; }
    }
    // Moins de situations que prévu : le temps de la phase est réparti sur celles qui existent
    if (blocs.length && blocs.length < n) {
      var nouv = decouper(M, blocs.length);
      blocs.forEach(function (b, i) { b.minutes = nouv[i]; b.situation.minutes = nouv[i]; var d2 = repartir(nouv[i], b.items.length); b.items.forEach(function (it, j) { it.duree = d2[j]; }); });
    }
    // Les minutes non attribuées (situation manquante) restent visibles comme transitions
    return { blocs: blocs, manques: manques };
  }

  var api = {
    TYPES: TYPES, ORGANISATIONS: ORGANISATIONS, NIVEAUX: NIVEAUX, FORMAT_TAISO: FORMAT_TAISO, PREFERENCES: PREFERENCES,
    profilDe: profilDe, admis: admis, signature: signature, dosageItem: dosageItem, decrire: decrire, texteSituation: texteSituation,
    composer: composer, lireLignesFiches: lireLignesFiches, modeleLignes: modeleLignes, ficheDepuisSituation: ficheDepuisSituation,
    normaliserStore: normaliserStore, noterUtilisees: noterUtilisees,
    _interne: { estLocomotion: estLocomotion, estStatique: estStatique, estEquilibre: estEquilibre, estOpposition: estOpposition, resoudreSources: resoudreSources, publicConvient: publicConvient }
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JSBSituations = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
