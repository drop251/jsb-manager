'use strict';
// Gestes tactiles : calculs du glisser-déposer et du balayage, branchements dans l'application.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const G = require('../ui/interactions.js');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

const lignes = [{ top: 0, height: 50 }, { top: 60, height: 50 }, { top: 120, height: 80 }, { top: 210, height: 50 }];

test('Glisser-déposer : position d’arrivée selon le centre de la ligne déplacée', () => {
  assert.equal(G.indexCible(lignes, 0, 0), 0);
  assert.equal(G.indexCible(lignes, 0, 30), 0, 'pas encore passé le centre de la suivante');
  assert.equal(G.indexCible(lignes, 0, 65), 1);
  assert.equal(G.indexCible(lignes, 0, 150), 2);
  assert.equal(G.indexCible(lignes, 0, 500), 3, 'borné à la dernière place');
  assert.equal(G.indexCible(lignes, 3, -100), 2);
  assert.equal(G.indexCible(lignes, 3, -160), 1);
  assert.equal(G.indexCible(lignes, 3, -500), 0);
});

test('Glisser-déposer : les autres lignes libèrent la place (hauteur + écart)', () => {
  assert.deepEqual(G.decalages(lignes, 0, 2), [0, -60, -60, 0]);
  assert.deepEqual(G.decalages(lignes, 3, 1), [0, 60, 60, 0]);
  assert.deepEqual(G.decalages(lignes, 1, 1), [0, 0, 0, 0]);
});

test('Nouvel ordre d’une liste, sans modifier l’original', () => {
  const l = ['a', 'b', 'c', 'd'];
  assert.deepEqual(G.deplacer(l, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(G.deplacer(l, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(G.deplacer(l, 1, 9), l, 'hors limites : inchangé');
  assert.deepEqual(l, ['a', 'b', 'c', 'd']);
});

test('Balayage : distance ou geste vif, les petits mouvements ne déclenchent rien', () => {
  assert.equal(G.decisionBalayage(-60, 360, 0), '');
  assert.equal(G.decisionBalayage(-130, 360, 0), 'gauche');
  assert.equal(G.decisionBalayage(130, 360, 0), 'droite');
  assert.equal(G.decisionBalayage(50, 360, 0.9), 'droite', 'geste vif');
  assert.equal(G.decisionBalayage(30, 360, 2), '', 'trop court même rapide');
  assert.equal(G.decisionBalayage(-75, 180, 0), 'gauche', 'petite carte : seuil minimal de 70 px');
  assert.equal(G.decisionBalayage(-150, 900, 0), '', 'grand écran : seuil plafonné à 160 px');
});

test('Branchements : listes, poignées accessibles, hooks avant tout retour anticipé, hors ligne', () => {
  assert.ok(html.indexOf('<script src="./ui/interactions.js"></script>') > 0);
  assert.ok(fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8').includes("'./ui/interactions.js'"));
  for (const r of [/'data-ordre': 'ph-' \+ i, 'data-balayage': String\(e\.id\)/, /'data-ordre': groupe \|\| \('gp-' \+ i\), 'data-balayage': cle/, /'data-balayage': 'page'/, /className: 'carte-w', 'data-balayage': String\(e\.id\)/])
    assert.match(html, r);
  assert.equal((html.match(/className: 'geste-poignee', 'data-poignee': [^,]+, 'aria-label': 'Déplacer ' \+ [a-z.]+nom \+ ' : flèches haut et bas'/g) || []).length, 2);
  // Générateur : le hook est appelé avant l'écran de préparation Taïso (retour anticipé)
  assert.ok(html.indexOf('var gestesGen = JSBInteractions.useGestes(') < html.indexOf('    if (!judo && !res) {'));
  assert.match(html, /JSBInteractions\.vibreur = function \(t\) \{ vibrer\(t\); \}/, 'retour haptique de l’application (réglage vibrations)');
});
