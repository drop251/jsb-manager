#!/usr/bin/env node
'use strict';
// Usage : node scripts/verifier-version-cache.cjs <commit-de-base>
// Échoue si un fichier mis en cache par sw.js a changé depuis la base
// sans que le nom du CACHE (et donc la version affichée) ait changé.
const { execFileSync } = require('node:child_process');
const base = process.argv[2];
if (!base) { console.error('Commit de base manquant.'); process.exit(2); }
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' });
const cacheDe = src => (src.match(/var CACHE = 'jsb-manager-([^']+)'/) || [])[1];

const swActuel = require('node:fs').readFileSync('sw.js', 'utf8');
let swBase = '';
try { swBase = git('show', base + ':sw.js'); } catch (_) { process.exit(0); }

const fichiers = new Set((swActuel.match(/var FICHIERS = \[([^\]]+)\]/) || [, ''])[1]
  .match(/'[^']+'/g).map(f => f.slice(1, -1).replace(/^\.\//, ''))
  .filter(f => f));
fichiers.add('index.html'); fichiers.add('sw.js');

const modifies = git('diff', '--name-only', base, 'HEAD').split('\n').filter(f => fichiers.has(f));
if (!modifies.length) { console.log('Aucun fichier de l’application modifié.'); process.exit(0); }
if (cacheDe(swActuel) === cacheDe(swBase)) {
  console.error('Fichiers de l’application modifiés : ' + modifies.join(', '));
  console.error('Mais la version n’a pas changé (' + cacheDe(swActuel) + ').');
  console.error('Change le CACHE de sw.js et data-jsb-version dans index.html, avec la même valeur.');
  process.exit(1);
}
console.log('Version modifiée : ' + cacheDe(swBase) + ' → ' + cacheDe(swActuel));
