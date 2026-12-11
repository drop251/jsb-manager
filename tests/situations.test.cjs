'use strict';
// Situations pédagogiques combinées (niveau 2) : sécurité des combinaisons, traçabilité, fiches écrites, retours terrain.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const S = require('../modules/situations.js');

const mk = (id, props = {}) => ({ id, ref: 'R-' + id, nom: 'Exercice ' + id, public: ['Taïso'], sousGroupes: ['Gym douce', 'Training'], categorie: 'Renforcement', dosage: '3 × 12 répétitions', moment: 'Corps de séance', equipement: 'Poids du corps', ...props });
const POOL = [
  mk(1, { nom: 'Planche ventrale', categorie: 'Gainage', dosage: '3 × 30 s', isometrique: true, vigilance: 'Dos neutre' }),
  mk(2, { nom: 'Quadrupédie avant', categorie: 'Cardio', dosage: '4 × 10 m' }),
  mk(3, { nom: 'Squat', muscles: 'quadriceps' }),
  mk(4, { nom: 'Équilibre unipodal', categorie: 'Équilibre et coordination', dosage: '2 × 20 s par côté' }),
  mk(5, { nom: 'Pompes', muscles: 'pectoraux' }),
  mk(6, { nom: 'Pas chassés', categorie: 'Cardio', dosage: '30 s' }),
  mk(7, { nom: 'Gainage latéral', categorie: 'Gainage', dosage: '2 × 20 s par côté', isometrique: true }),
  mk(8, { nom: 'Rowing élastique', equipement: 'Élastique', muscles: 'dorsaux' }),
  mk(9, { nom: 'Marche du crabe', categorie: 'Cardio', dosage: '3 × 8 m' }),
  mk(10, { nom: 'Pont fessier', muscles: 'fessiers' }),
  mk(11, { nom: 'Fente alternée', muscles: 'quadriceps fessiers', dosage: '3 × 10 répétitions par côté' }),
  mk(12, { nom: 'Montées de genoux', categorie: 'Cardio', dosage: '30 s' })
];
function preneur() { const pris = {}; return { pris, choisirUn: l => { const e = l.find(x => !pris[x.id]); if (e) pris[e.id] = 1; return e || null; } }; }

test('Chaque public a ses formes de situation privilégiées (exemple du gainage)', () => {
  assert.equal(S.profilDe('Judo', 'Éveils (4-5 ans)').types[0], 'Jeu');
  assert.equal(S.profilDe('Judo', 'Poussins').types[0], 'Parcours');
  assert.equal(S.profilDe('Judo', 'Benjamins').types[0], 'Relais');
  assert.equal(S.profilDe('Judo', 'Minimes').types[0], 'Coopération');
  assert.equal(S.profilDe('Taïso', 'Gym douce').types[0], 'Coopération');
  assert.equal(S.profilDe('Taïso', 'Training').types[0], 'Circuit');
  assert.equal(S.profilDe('Judo', 'Adultes').types[0], 'Atelier');
  assert.ok(S.profilDe('Judo', 'Adultes').competiteur);
  assert.deepEqual(S.TYPES, ['Atelier', 'Circuit', 'Relais', 'Jeu', 'Parcours', 'Coopération']);
  assert.deepEqual(S.ORGANISATIONS, ['Solo', 'Binôme', 'Trio', 'Équipe']);
});

test('Sécurité des combinaisons : opposition, supervision, impacts, chutes et charges', () => {
  const training = S.profilDe('Taïso', 'Training'), doux = S.profilDe('Taïso', 'Gym douce'), eveil = S.profilDe('Judo', 'Éveils (4-5 ans)'), benj = S.profilDe('Judo', 'Benjamins');
  assert.equal(S.admis('Atelier', mk(20, { rolePedagogique: 'Opposition' }), benj), false);
  assert.equal(S.admis('Atelier', mk(21, { niveauOpposition: 'Opposition dirigée' }), benj), false);
  assert.equal(S.admis('Atelier', mk(22, { nom: 'Randori à thème' }), benj), false);
  assert.equal(S.admis('Circuit', mk(23, { supervisionRequise: 'Oui' }), training), false);
  assert.equal(S.admis('Circuit', mk(24, { categorie: 'Pliométrie' }), doux), false);
  assert.equal(S.admis('Jeu', mk(25, { categorie: 'Pliométrie' }), eveil), false);
  assert.equal(S.admis('Circuit', mk(26, { categorie: 'Pliométrie' }), training), true);
  assert.equal(S.admis('Relais', mk(27, { nom: 'Ukemi arrière' }), benj), false);
  assert.equal(S.admis('Relais', mk(28, { equipement: 'Kettlebell' }), training), false);
  assert.equal(S.admis('Circuit', mk(29, { equipement: 'Kettlebell' }), training), true);
  assert.equal(S.admis('Atelier', mk(30, { categorie: 'Mobilité articulaire (routine)' }), training), false);
  assert.equal(S.admis('Atelier', mk(31, { typeFiche: 'Technique' }), training), false);
});

test('Composition : situations traçables, durées justes, au plus un impact, formes variées', () => {
  const pool = POOL.concat([mk(13, { nom: 'Squat sauté', categorie: 'Pliométrie' }), mk(14, { nom: 'Burpee', categorie: 'Pliométrie' })]);
  for (let g = 1; g < 30; g++) {
    const p = preneur(), r = S.composer({ espace: 'Taïso', groupe: 'Training', pool, minutes: 32, choisirUn: p.choisirUn, participants: 16, graine: g });
    assert.ok(r.blocs.length >= 3, 'au moins 3 situations sur 32 min (graine ' + g + ')');
    const total = r.blocs.reduce((t, b) => t + b.minutes, 0);
    assert.ok(total <= 32, 'jamais plus que le temps prévu');
    const ids = new Set();
    for (const b of r.blocs) {
      assert.ok(S.TYPES.includes(b.situation.type));
      assert.ok(b.items.length >= 2 && b.items.length <= 4);
      assert.ok(b.items.filter(it => /^Pliom/.test(it.e.categorie)).length <= 1, 'un seul impact par situation');
      assert.ok(Math.abs(b.items.reduce((t, it) => t + it.duree, 0) - b.minutes) < 0.05, 'durées des exercices = durée de la situation');
      for (const it of b.items) { assert.ok(!ids.has(it.e.id), 'un exercice ne sert qu’une fois dans la séance'); ids.add(it.e.id); assert.equal(it.bloc, b.nom); assert.ok(it.role && it.dosage.startsWith(it.role)); }
      const d = S.decrire(b.situation, b.items);
      assert.deepEqual(d.sources.map(s => s.ref), b.items.map(it => it.e.ref), 'exercices sources cités');
      assert.equal(d.niveau, 'Situation pédagogique combinée');
      assert.ok(d.consigne.length > 40 && d.securite.length >= 2 && d.progression.facile && d.progression.avancee);
      if (b.situation.type === 'Relais' || b.situation.type === 'Circuit') assert.ok(b.items.some(it => S._interne.estLocomotion(it.e)), 'déplacement présent');
    }
    for (let k = 1; k < r.blocs.length; k++) assert.notEqual(r.blocs[k].situation.type, r.blocs[k - 1].situation.type, 'deux formes identiques ne se suivent pas');
  }
});

test('Relais : dosage court pendant la course, organisation en équipes', () => {
  const p = preneur(), r = S.composer({ espace: 'Judo', groupe: 'Benjamins', pool: POOL, minutes: 8, types: ['Relais'], choisirUn: p.choisirUn, participants: 16, graine: 2 });
  assert.equal(r.blocs.length, 1);
  const b = r.blocs[0], d = S.decrire(b.situation, b.items);
  assert.equal(d.organisation, 'Équipe');
  assert.equal(d.effectif, '4 équipes de 4');
  assert.match(b.items.find(it => S._interne.estLocomotion(it.e)).dosage, /aller-retour/);
  const action = b.items.find(it => !S._interne.estLocomotion(it.e));
  assert.match(action.dosage, /^Action au plot · (\d+) (répétitions|s)/);
  assert.ok(parseInt(/· (\d+)/.exec(action.dosage)[1], 10) <= 10, 'charge réduite chez les jeunes');
  assert.match(d.consigne, /sans pénalité/);
});

test('Fiches situations écrites : prioritaires si le public et les sources correspondent', () => {
  const fiche = { ref: 'SIT-1', nom: 'Relais maison', type: 'Relais', publics: ['Training'], organisation: 'Équipe', sources: ['R-1', 'R-2'], consigne: 'Ma consigne terrain', origine: 'Fiche JSB' };
  const autrePublic = Object.assign({}, fiche, { ref: 'SIT-2', publics: ['Gym douce'] });
  const sourceAbsente = Object.assign({}, fiche, { ref: 'SIT-3', sources: ['R-1', 'INCONNUE'] });
  let p = preneur(), r = S.composer({ espace: 'Taïso', groupe: 'Training', pool: POOL, minutes: 16, choisirUn: p.choisirUn, fiches: [autrePublic, sourceAbsente, fiche], graine: 5 });
  assert.equal(r.blocs[0].situation.fiche.ref, 'SIT-1');
  assert.deepEqual(r.blocs[0].items.map(it => it.e.id), [1, 2]);
  const d = S.decrire(r.blocs[0].situation, r.blocs[0].items);
  assert.equal(d.consigne, 'Ma consigne terrain');
  assert.equal(d.origine, 'Fiche situation JSB');
  assert.ok(r.blocs.slice(1).every(b => !b.situation.fiche), 'les autres fiches ne conviennent pas');
  // Écartée après un essai : plus proposée
  p = preneur(); r = S.composer({ espace: 'Taïso', groupe: 'Training', pool: POOL, minutes: 16, choisirUn: p.choisirUn, fiches: [fiche], retours: { 'SIT-1': -1 }, graine: 5 });
  assert.ok(r.blocs.every(b => !b.situation.fiche));
  // Une source incompatible avec la forme (opposition dans un relais) : fiche ignorée
  const opp = POOL.concat([mk(40, { ref: 'R-OPP', rolePedagogique: 'Opposition' })]);
  p = preneur(); r = S.composer({ espace: 'Taïso', groupe: 'Training', pool: opp, minutes: 8, choisirUn: p.choisirUn, fiches: [Object.assign({}, fiche, { sources: ['R-1', 'R-OPP'] })], graine: 5 });
  assert.ok(r.blocs.every(b => !b.situation.fiche));
});

test('Retours terrain : combinaison écartée jamais reformée, situations récentes évitées', () => {
  const pool = [POOL[0], POOL[1], POOL[2], POOL[5]];   // planche, quadrupédie, squat, pas chassés
  let p = preneur(), r = S.composer({ espace: 'Taïso', groupe: 'Training', pool, minutes: 8, types: ['Relais'], choisirUn: p.choisirUn, graine: 1 });
  const sig = S.decrire(r.blocs[0].situation, r.blocs[0].items).signature;
  for (let g = 1; g < 15; g++) {
    p = preneur(); r = S.composer({ espace: 'Taïso', groupe: 'Training', pool, minutes: 8, types: ['Relais'], choisirUn: p.choisirUn, graine: g, retours: { [sig]: -1 } });
    assert.ok(r.blocs.every(b => S.decrire(b.situation, b.items).signature !== sig));
    p = preneur(); r = S.composer({ espace: 'Taïso', groupe: 'Training', pool, minutes: 8, types: ['Relais'], choisirUn: p.choisirUn, graine: g, recentes: [{ sig, t: Date.now() }] });
    assert.ok(r.blocs.every(b => S.decrire(b.situation, b.items).signature !== sig), 'une alternative existe : la situation récente n’est pas répétée');
  }
  const st = S.noterUtilisees({ recentes: [{ sig: 'vieux', t: Date.now() - 40 * 864e5 }, { sig: 'a', t: 1 }] }, ['a', 'b'], Date.now());
  assert.deepEqual(st.recentes.map(x => x.sig).sort(), ['a', 'b']);
});

test('Classeur de fiches situations : lecture, normalisation et refus motivés', () => {
  const r = S.lireLignesFiches(S.modeleLignes().concat([
    { 'Nom': 'Défi', 'Type': 'défi collectif', 'Organisation': 'équipes', 'Exercices sources': 'A, B; C', 'Public': 'Minimes / Cadets', 'Durée (min)': '10 min' },
    { 'Nom': '', 'Type': 'Relais', 'Exercices sources': 'A' },
    { 'Nom': 'X', 'Type': 'Danse', 'Organisation': 'Quatuor', 'Exercices sources': '' },
    { 'Nom': '', 'Type': '', 'Exercices sources': '' }
  ]));
  assert.equal(r.fiches.length, 3);
  assert.deepEqual(r.fiches.map(f => f.type), ['Relais', 'Coopération', 'Coopération']);
  const defi = r.fiches[2];
  assert.equal(defi.organisation, 'Équipe');
  assert.deepEqual(defi.sources, ['A', 'B', 'C']);
  assert.deepEqual(defi.publics, ['Minimes', 'Cadets']);
  assert.equal(defi.minutes, 10);
  assert.equal(r.refus.length, 2, 'la ligne vide est ignorée');
  assert.ok(r.refus[0].raisons.some(x => /nom/.test(x)));
  assert.ok(r.refus[1].raisons.some(x => /type/.test(x)) && r.refus[1].raisons.some(x => /organisation/.test(x)) && r.refus[1].raisons.some(x => /source/.test(x)));
  const st = S.normaliserStore({ fiches: [r.fiches[0], { nom: 'cassée' }], retours: null });
  assert.equal(st.fiches.length, 1); assert.deepEqual(st.retours, {}); assert.deepEqual(st.recentes, []);
});

test('Situation gardée après un essai : fiche réutilisable avec ses sources', () => {
  const p = preneur(), r = S.composer({ espace: 'Taïso', groupe: 'Gym douce', pool: POOL, minutes: 8, types: ['Coopération'], choisirUn: p.choisirUn, graine: 3 });
  const b = r.blocs[0], f = S.ficheDepuisSituation(b.situation, b.items);
  assert.equal(f.type, 'Coopération'); assert.equal(f.organisation, 'Trio'); assert.deepEqual(f.publics, ['Gym douce']); assert.equal(f.origine, 'Terrain');
  assert.deepEqual(f.sources, b.items.map(it => it.e.ref));
  const p2 = preneur(), r2 = S.composer({ espace: 'Taïso', groupe: 'Gym douce', pool: POOL, minutes: 8, choisirUn: p2.choisirUn, fiches: [f], graine: 9 });
  assert.equal(r2.blocs[0].situation.fiche.ref, f.ref);
  assert.match(S.texteSituation(r2.blocs[0].situation, r2.blocs[0].items), /^Coopération · Trio .* Sources : R-/);
});

test('Judo : échauffement en situations, corps en ateliers, opposition toujours à part', () => {
  const sa = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const ages = ['Poussins', 'Benjamins', 'Minimes', 'Adultes'];
  const j = (id, nom, props = {}) => ({ id, ref: 'J-' + id, nom, public: ['Judo'], sousGroupes: ages, categorie: 'Préparation judo', thematique: '', dosage: '3 × 10 répétitions', moment: 'Échauffement, Corps de séance', equipement: 'Tatami', ...props });
  const cat = [j(1, 'Quadrupédie'), j(2, 'Pas chassés tsugi-ashi'), j(3, 'Gainage planche', { isometrique: true }), j(4, 'Uchi-komi o-soto-gari', { moment: 'Corps de séance', format: 'Binôme', equipement: 'Tatami + Partenaire' }),
    j(5, 'Kuzushi en déplacement', { moment: 'Corps de séance' }), j(6, 'Équilibre unipodal'), j(7, 'Course arrière'), j(8, 'Squat'), j(9, 'Retournement au sol', { moment: 'Corps de séance' }),
    j(10, 'Randori à thème', { moment: 'Corps de séance', rolePedagogique: 'Opposition', niveauOpposition: 'Opposition dirigée', format: 'Binôme', equipement: 'Tatami + Partenaire' }),
    j(11, 'Étirements', { moment: 'Fin de séance' }), j(12, 'Respiration calme', { moment: 'Fin de séance' }), j(13, 'Sauts de grenouille'), j(14, 'Ramper'), j(15, 'Pompes')];
  const ctx = {
    hasard: g => { let x = g || 1; return () => ((x = (x * 16807) % 2147483647) / 2147483647); }, melanger: (l) => l.slice(), MATERIEL_JUDO: [], sg: e => e.sousGroupes || [],
    estMobilite: () => false, scoreObjectifJudo: () => 0, momentsDe: e => String(e.moment).split(', '), sa, techniqueDe: s => String(s).split(' : ')[0], bonusPedagogiqueJudo: () => 0,
    modeDosageJudoDe: () => '', illustre: () => false, compatibleDosageJudo: () => true, roleCompatibleJudo: () => true, MOTS_CALME: /calme|respir/, MOTS_RANDORI: /randori/,
    repartirDurees: (m, n) => Array.from({ length: n }, () => m / n), phasesDe: () => ['Mobilité', 'Échauffement', 'Corps de séance', 'Randori', 'Étirement'],
    estEveilJudo: () => false, estJeuneJudo: () => false, estExerciceJeuneAdapte: () => true, convientPhaseJeune: () => true, scoreObjectifJeune: () => 0, situations: S
  };
  const moteur = require('../modules/judo.js').creerMoteur(ctx);
  for (const groupe of ['Benjamins', 'Adultes']) {
    const res = moteur.genererSeanceJudo({ groupe, duree: '60 min', routine: [], situations: true, objectif: '', calme: 'Les deux' }, cat, cat, 7);
    const echauf = res.phases[1], corps = res.phases[2], randori = res.phases[3];
    assert.ok(Array.isArray(echauf.blocs) && echauf.blocs.length >= 1, groupe + ' : échauffement en situations');
    assert.ok(Array.isArray(corps.blocs) && corps.blocs.every(b => b.situation.type === 'Atelier'), groupe + ' : corps en ateliers');
    assert.ok(!randori.blocs, 'le randori reste une phase à part');
    const enSituation = [echauf, corps].flatMap(ph => ph.exercices.map(x => x.e.id));
    assert.ok(!enSituation.includes(10), 'pas d’opposition dans une situation combinée');
    assert.deepEqual(corps.exercices, corps.blocs.flatMap(b => b.items), 'exercices = sources des situations (Ma séance, PDF)');
    assert.equal(res.phases.reduce((t, p) => t + p.minutes, 0), 60);
  }
  // Sans l'option, le générateur historique est inchangé
  const classique = moteur.genererSeanceJudo({ groupe: 'Benjamins', duree: '60 min', routine: [], objectif: '', calme: 'Les deux' }, cat, cat, 7);
  assert.ok(classique.phases.every(p => !p.blocs));
});

test('Intégration : module chargé, précaché, format Taïso et sauvegarde des fiches', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'), sw = fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8');
  assert.ok(html.indexOf('<script src="./modules/situations.js"></script>') > html.indexOf('<script src="./modules/taiso.js"></script>'));
  assert.ok(sw.includes("'./modules/situations.js'"));
  assert.match(html, /var FORMATS_TAISO = \[[^\]]*'Situations pédagogiques'\]/);
  assert.match(html, /var FORMATS_DOUX = \[[^\]]*'Situations pédagogiques'\]/);
  assert.match(html, /'jsb-brouillon-taiso' \+ suffixeProfil\(\), cleSituationsLocales\(\)\]; \}/, 'clé ajoutée en fin de liste (anciennes sauvegardes indexées par position)');
  assert.match(html, /situations: window\.JSBSituations \}\)\.genererSeanceJudo/);
  assert.match(fs.readFileSync(path.join(__dirname, '../ui/session-pdf.js'), 'utf8'), /p\.situation/);
});

test('Contrat Excel Taïso : le dosage structuré passe dans les situations', () => {
  const c = (mode, effortSeconds, repetitions) => ({ version: 'JSB-EXCEL-1', mode, effortSeconds, repetitions });
  const reps = mk(50, { dosage: '3 × 45 s', _jsbTaisoContract: c('Répétitions', null, 15) });
  const duree = mk(51, { dosage: '3 × 10 répétitions', _jsbTaisoContract: c('Durée', 40, null) });
  const mixte = mk(52, { dosage: 'libre', _jsbTaisoContract: c('Durée et répétitions', 30, 8) });
  assert.equal(S.dosageItem(reps, 'Action au plot', 'Relais', false), 'Action au plot · 8 répétitions', 'plafonné dans un relais');
  assert.equal(S.dosageItem(duree, 'Action au plot', 'Relais', true), 'Action au plot · 10 s');
  assert.equal(S.dosageItem(mixte, 'Atelier 1', 'Atelier', false), 'Atelier 1 · 8 répétitions en 30 s');
  assert.equal(S.dosageItem(duree, 'Station 1', 'Circuit', false), 'Station 1 · 40 s');
  assert.equal(S.dosageItem(mk(53, { dosage: '3 × 12 répétitions' }), 'Atelier 2', 'Atelier', false), 'Atelier 2 · 3 × 12 répétitions');
});
