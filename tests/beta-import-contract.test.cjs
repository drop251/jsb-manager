'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const XLSX=require('../vendor/xlsx.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const start=html.indexOf('  var ENTETES_TAISO_V1 = ');
const end=html.indexOf('  // --- Images collées dans un classeur Excel',start);
assert.ok(start>=0&&end>start,'Le lecteur réel doit être présent');
const ctx={XLSX,window:{XLSX},imagesDuClasseur:()=>({})};
vm.createContext(ctx);
vm.runInContext(html.slice(start,end),ctx);
const headers=['Référence','Nom (exercice)','Exécution','Discipline','Type de fiche','Point de sécurité','Dosage de base','Critère de réussite','Famille principale','Sous-famille','Niveau','Sous-groupe','Matériel','Muscles cibles','Moment de la séance','Variante plus facile','Variante plus difficile','Accessibilité','Inspiration','Format','Catégorie','Tags','Objectif','Mode de dosage','Durée d’effort (s)','Répétitions','Restrictions d’utilisation'];
const row=['JSB-TAISO-FIXTURE-1','Exercice fictif de recette','Description fictive','Taïso','Exercice','Sécurité fictive','8 répétitions','Critère fictif','Renforcement','Sous-famille fictive','Débutant','Training','Aucun','Muscles fictifs','Corps de séance','Facile','Difficile','Adaptation fictive','Source fictive','Solo','Renforcement','','Objectif fictif','Répétitions','',8,'Restriction fictive'];
function file(rows,name='recette.xlsx',sheetName='Exercices'){
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),sheetName);
 const data=XLSX.write(wb,{type:'array',bookType:'xlsx'});
 return {name,arrayBuffer:async()=>data};
}
test('Bêta : le vrai lecteur XLSX distingue référence, source et restrictions',async()=>{
 const [v]=await ctx.lireFichierExercices(file([headers,row]));
 assert.equal(v.ref,row[0]);assert.equal(v.inspiration,row[18]);
 assert.match(v.vigilance,/Sécurité fictive.*Restriction fictive/);
 assert.equal(v._jsbTaisoContract.version,'JSB-EXCEL-1');
 assert.equal(v._jsbTaisoContract.mode,'Répétitions');
 assert.equal(v._jsbTaisoContract.repetitions,8);
 assert.equal(v._jsbTaisoContract.effortSeconds,null);
 assert.equal(v.__rowNum__,1);
});
test('Bêta : 22 colonnes historiques toujours lisibles',async()=>{
 const omit=new Set([0,23,24,25,26]);
 const [v]=await ctx.lireFichierExercices(file([headers.filter((_,i)=>!omit.has(i)),row.filter((_,i)=>!omit.has(i))]));
 assert.equal(v['Nom (exercice)'],row[1]);assert.equal(v._jsbTaisoContract,undefined);
});
test('Bêta : fichiers de contrôle refusés sans contournement',async()=>{
 await assert.rejects(ctx.lireFichierExercices(file([headers,row],'controle_NON_IMPORT.xlsx')),/NON IMPORT/);
 await assert.rejects(ctx.lireFichierExercices(file([headers,row],'controle.xlsx','00_Pilotage')),/pilotage/);
});
test('Bêta : refus de dosage invalide, doublon et colonnes incomplètes',async()=>{
 const invalid=row.slice();invalid[24]=30;
 await assert.rejects(ctx.lireFichierExercices(file([headers,invalid])),/dosage/);
 await assert.rejects(ctx.lireFichierExercices(file([headers,row,row])),/double/);
 await assert.rejects(ctx.lireFichierExercices(file([headers.slice(0,-1),row.slice(0,-1)])),/27 colonnes/);
});


const judoHeaders=['Référence','Nom (exercice)','Exécution','Discipline','Type de fiche','Point de sécurité','Dosage de base','Critère de réussite','Famille principale','Sous-famille','Niveau','Sous-groupe','Matériel','Moment de la séance','Variante plus facile','Variante plus difficile','Accessibilité','Inspiration','Format','Catégorie','Tags','Objectif','Catégories d’âge','Grade','Compétence ciblée','Rôle pédagogique','Prérequis','Niveau d’opposition','Organisation','dureeBlocMin','modeDosageJudo','Durée d’effort (s)','Répétitions','repetitionsMax','Restrictions d’utilisation'];
const judoRow=['JSB-JUDO-FIXTURE-1','Exercice fictif Judo','Description fictive pour recette','Judo','Exercice','Sécurité fictive pour recette','30 s maximum 5 répétitions','Critère fictif','Famille fictive','Sous-famille fictive','Débutant','Groupe fictif','Tatami','Corps de séance','Variante fictive facile','Variante fictive difficile','Adaptation fictive','Source fictive','Binôme','Équilibre','','Objectif fictif','Benjamins; Minimes','Blanche','Compétence fictive','Acquisition','Aucun','Coopération','Tori et Uke alternent les rôles avec récupération.',10,'Durée + répétitions max',30,'',5,'Restriction fictive'];
test('Bêta Judo : lecture réelle du contrat 35 colonnes avec âge exact et dosage combiné',async()=>{
 const [v]=await ctx.lireFichierExercices(file([judoHeaders,judoRow]));
 assert.equal(v.ref,judoRow[0]);assert.equal(v.inspiration,judoRow[17]);
 assert.equal(v.famille,judoRow[8]);assert.equal(v.duree_s,30);
 assert.deepEqual(Array.from(v.sousGroupes),['Benjamins','Minimes']);
 assert.deepEqual(Array.from(v._jsbJudoContract.ageCategories),['Benjamins','Minimes']);
 assert.equal(v._jsbJudoContract.mode,'Durée + répétitions max');
 assert.equal(v._jsbJudoContract.repetitionsMax,5);assert.match(v.vigilance,/Restriction fictive/);
 assert.equal(v.__rowNum__,1);
});
test('Bêta Judo : répétitions seules et durée seule',async()=>{
 for(const [mode,sec,reps,max] of [['Répétitions','',8,''],['Durée',30,'','']]){
  const r=judoRow.slice();r.splice(30,4,mode,sec,reps,max);
  const [v]=await ctx.lireFichierExercices(file([judoHeaders,r]));
  assert.equal(v._jsbJudoContract.mode,mode);assert.equal(v._jsbJudoContract.effortSeconds,sec||null);assert.equal(v._jsbJudoContract.repetitions,reps||null);
 }
});
test('Bêta Judo : opposition, dosage, prérequis, doublon et colonnes invalides refusés',async()=>{
 for(const [changes,pattern] of [[{22:'Poussins'},/Benjamins/],[{22:'Éveils',27:'Opposition libre'},/Opposition inadaptée/],[{22:'Pré-poussins',27:'Opposition libre'},/Opposition inadaptée/],[{26:''},/Prérequis obligatoire/],[{32:8},/dosage/],[{22:'Minimes; Minimes'},/Catégories d’âge/]]){
  const r=judoRow.slice();for(const [i,v] of Object.entries(changes))r[Number(i)]=v;
  await assert.rejects(ctx.lireFichierExercices(file([judoHeaders,r])),pattern);
 }
 await assert.rejects(ctx.lireFichierExercices(file([judoHeaders,judoRow,judoRow])),/double/);
 await assert.rejects(ctx.lireFichierExercices(file([judoHeaders.slice(0,-1),judoRow.slice(0,-1)])),/35 colonnes/);
});
