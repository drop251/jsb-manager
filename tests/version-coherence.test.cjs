'use strict';
// Le bouton « Vérifier les mises à jour » compare le numéro inscrit dans index.html
// (data-jsb-version) avec celui publié. Ce numéro doit suivre le nom du cache du
// service worker : sinon un iPhone en retard s'entend dire « Version à jour ».
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const racine = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(racine, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(racine, 'sw.js'), 'utf8');

const cache = sw.match(/var CACHE = 'jsb-manager-([^']+)'/);
const versions = [...html.matchAll(/setAttribute\('data-jsb-version',\s*'([^']+)'\)/g)].map(m => m[1]);
const secours = [...html.matchAll(/getAttribute\('data-jsb-version'\)\|\|'([^']+)'/g)].map(m => m[1]);

test('Le service worker déclare un nom de cache versionné', () => {
  assert.ok(cache, 'CACHE introuvable dans sw.js');
});

test('index.html déclare une seule version, lisible par ui/update.js', () => {
  assert.equal(versions.length, 1, 'il faut exactement un setAttribute(\'data-jsb-version\', …)');
});

test('La version affichée suit le nom du cache du service worker', () => {
  assert.equal(versions[0], cache[1],
    'Changer la version dans index.html et le CACHE de sw.js ensemble : data-jsb-version = CACHE sans « jsb-manager- »');
});

test('La version de secours affichée dans les réglages est la même', () => {
  for (const v of secours) assert.equal(v, cache[1]);
});
