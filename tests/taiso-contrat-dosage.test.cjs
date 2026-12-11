'use strict';
// Générateur Taïso : les trois modes de dosage du contrat Excel JSB-EXCEL-1 (Répétitions, Durée, Durée et répétitions)
// priment sur le texte « Dosage de base » dans tous les formats.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
function fn(n) { const i = html.indexOf('  function ' + n + '('), j = html.indexOf('\n  }', i); assert.ok(i >= 0 && j > i, n); return html.slice(i, j + 4); }
const ctx = {
  formatsDe: () => ['Circuit', 'EMOM', 'Tabata', 'AMRAP', 'Pilates / yoga', 'Séries classiques', 'Mixte', 'Situations pédagogiques'],
  niveauOk: () => true, window: {},
  sansA: x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), estImpact: e => /^Pliom/.test(e.categorie || ''), zoneDe: e => e.zone || 'haut', materielBlocs: () => []
};
vm.createContext(ctx);
// fonctions d'une ligne recopiées à l'identique (l'extraction s'arrête à la fin d'une fonction sur plusieurs lignes)
ctx.estUnilateral = e => { const d = ctx.lireDosage(e.dosage); return !!(e.unilateral || (d && d.cote)); };
assert.match(html, /function estUnilateral\(e\) \{ var d = lireDosage\(e\.dosage\); return !!\(e\.unilateral \|\| \(d && d\.cote\)\); \}/);
for (const n of ['lireDosage', 'dosageTaiso', 'texteDose', 'convient', 'chargeDe', 'repsPour', 'travailSeries', 'enReps', 'intervalle', 'itemRemplacant', 'texteTravail', 'construireBlocs']) vm.runInContext(fn(n), ctx);

const contrat = (mode, effortSeconds, repetitions) => ({ version: 'JSB-EXCEL-1', mode, effortSeconds: effortSeconds || null, repetitions: repetitions || null, restrictions: '' });
// Texte de fiche volontairement différent du contrat : c'est le contrat qui doit gagner
const REPS = { id: 1, nom: 'Squat', categorie: 'Renforcement', dosage: '3 × 45 s', zone: 'bas', _jsbTaisoContract: contrat('Répétitions', null, 12) };
const DUREE = { id: 2, nom: 'Planche', categorie: 'Gainage', dosage: '3 × 10 répétitions', zone: 'tronc', _jsbTaisoContract: contrat('Durée', 25, null) };
const MIXTE = { id: 3, nom: 'Burpees', categorie: 'Cardio', dosage: 'à allure régulière', zone: 'cardio', _jsbTaisoContract: contrat('Durée et répétitions', 30, 8) };
const COTE = { id: 4, nom: 'Fente', categorie: 'Renforcement', dosage: '3 × 10 répétitions par côté', zone: 'bas', _jsbTaisoContract: contrat('Répétitions', null, 8) };
const ANCIEN = { id: 5, nom: 'Pompes', categorie: 'Renforcement', dosage: '3 × 30 s', zone: 'haut' };

test('Lecture du contrat : le mode structuré prime, séries et « par côté » restent lus dans le texte', () => {
  const r = ctx.dosageTaiso(REPS), d = ctx.dosageTaiso(DUREE), m = ctx.dosageTaiso(MIXTE), c = ctx.dosageTaiso(COTE);
  assert.equal(r.mode, 'reps'); assert.equal(r.reps, '12 répétitions'); assert.equal(r.series, 3); assert.equal(r.contrat, 'Répétitions');
  assert.equal(d.mode, 'temps'); assert.equal(d.sec, 25); assert.equal(d.series, 3);
  assert.equal(m.mode, 'reps'); assert.equal(m.reps, '8 répétitions en 30 s'); assert.equal(m.sec, 30); assert.equal(m.n, 8);
  assert.equal(c.cote, true); assert.equal(c.reps, '8 répétitions');
  assert.equal(ctx.dosageTaiso(ANCIEN).mode, 'temps', 'fiche sans contrat : lecture historique du texte');
  assert.equal(ctx.dosageTaiso({ dosage: '3 × 10', _jsbTaisoContract: { version: 'autre', mode: 'Durée', effortSeconds: 20 } }).mode, 'reps', 'autre version de contrat ignorée');
  assert.equal(ctx.texteDose(m), '8 répétitions en 30 s');
  assert.equal(ctx.texteDose(c), '3 × 8 répétitions par côté');
});

test('EMOM et AMRAP : nombre de la fiche, temps de la fiche jamais converti en répétitions inventées', () => {
  assert.equal(ctx.repsPour(REPS, 35), '12 répétitions');
  assert.equal(ctx.repsPour(DUREE, 35), '25 s');
  assert.equal(ctx.repsPour(MIXTE, 35), '8 répétitions en 30 s');
  assert.equal(ctx.repsPour(COTE, 35), '8 répétitions par côté');
  assert.match(ctx.repsPour(ANCIEN, 35), /^\d+ répétitions$/, 'sans contrat : conversion historique conservée');
  assert.equal(ctx.enReps(REPS), true); assert.equal(ctx.enReps(MIXTE), true); assert.equal(ctx.enReps(DUREE), false);
  const long = { ...DUREE, categorie: 'Renforcement', nom: 'Chaise dynamique', _jsbTaisoContract: contrat('Durée', 50) };
  assert.equal(ctx.convient(long, 'EMOM'), false, 'effort de 50 s : pas de récupération possible dans la minute');
  assert.equal(ctx.convient(MIXTE, 'Tabata'), false, 'un quota chronométré n’est pas un effort maximal Tabata');
  assert.equal(ctx.convient(MIXTE, 'EMOM'), true);
});

test('Circuit : temps de fiche plus court respecté sans décaler la station, objectif de répétitions affiché', () => {
  const d = ctx.intervalle(DUREE, 40, 20, 3);
  assert.equal(d.travail.sec, 25); assert.equal(d.travail.recupApres, 35); assert.equal(d.duree, 3);
  assert.match(d.dosage, /^25 s \/ 35 s × 3 tours$/);
  const r = ctx.intervalle(REPS, 40, 20, 3);
  assert.equal(r.travail.sec, 40); assert.equal(r.travail.reps, '12 répétitions'); assert.match(r.dosage, /objectif 12 répétitions$/);
  const m = ctx.intervalle(MIXTE, 40, 20, 2);
  assert.equal(m.travail.reps, '8 répétitions'); assert.equal(m.travail.sec, 30); assert.equal(m.travail.recupApres, 30, '8 répétitions en 30 s : le quota garde son temps');
  const u = ctx.intervalle(COTE, 45, 15, 2);
  assert.equal(u.travail.cote, true); assert.ok(u.travail.sec * 2 + 5 <= 45); assert.match(u.dosage, /objectif 8 répétitions par côté/);
  const longue = ctx.intervalle({ ...DUREE, _jsbTaisoContract: contrat('Durée', 60) }, 40, 20, 2);
  assert.equal(longue.travail.sec, 40, 'une fiche plus longue que la station est ramenée à la station');
  assert.equal(ctx.texteTravail(r.travail, 3), '40 s / 20 s × 3 tours · objectif 12 répétitions');
  assert.equal(ctx.intervalle(ANCIEN, 40, 20, 2).travail.reps, undefined);
});

test('Séries classiques et Pilates : dosage structuré, chronomètre et nombre pour le mode combiné', () => {
  const pris = new Set(), choisir = (l, n) => { const out = []; for (const e of l) { if (out.length >= n) break; if (!pris.has(e.id)) { pris.add(e.id); out.push(e); } } return out; };
  const blocs = ctx.construireBlocs('Séries classiques', [REPS, DUREE, MIXTE, COTE], 20, false, choisir, 'Débutant', {});
  const items = Object.fromEntries(JSON.parse(JSON.stringify(blocs.flatMap(b => b.items))).map(it => [it.e.id, it]));   // objets du contexte vm → objets simples
  assert.deepEqual(items[1].travail, { reps: '12 répétitions', series: 3, recup: 45 }); assert.equal(items[1].dosage, '3 × 12 répétitions, récup 45 s');
  assert.deepEqual(items[2].travail, { sec: 25, series: 3, recup: 45, cote: false }); assert.equal(items[2].dosage, '3 × 25 s, récup 45 s');
  assert.deepEqual(items[3].travail, { reps: '8 répétitions en 30 s', series: 1, recup: 45, sec: 30 });
  assert.equal(items[4].travail.reps, '8 répétitions par côté');
  // Remplacement dans un bloc de séries : même règle
  const it = ctx.itemRemplacant({ travail: { recup: 60 }, duree: 4, bloc: 'Bloc A' }, MIXTE, 'Séries classiques', false);
  assert.equal(it.dosage, '8 répétitions en 30 s, récup 60 s'); assert.equal(it.travail.sec, 30);
  // Pilates : temps de maintien de la fiche
  const p = ctx.itemRemplacant({ travail: { sec: 45, series: 3, recup: 15 }, duree: 4 }, DUREE, 'Pilates / yoga', false);
  assert.equal(p.travail.sec, 25); assert.match(p.dosage, /^3 × 25 s/);
  const e = ctx.itemRemplacant({ travail: { sec: 60, reps: '10', emom: true }, duree: 4 }, DUREE, 'EMOM', false);
  assert.equal(e.dosage, 'EMOM : 25 s au début de chaque minute');
});
