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
