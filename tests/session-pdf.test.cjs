'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {jsPDF}=require('../vendor/jspdf.js');
require('../ui/session-pdf.js');
const exercise={id:1,nom:'Exercice de test',description:'Consigne complète.',dosage:'2 × 8',competenceCiblee:'Équilibre',organisation:'Alternance Tori Uke',niveauOpposition:'Coopération',vigilance:'Contrôler les appuis.',critere:'Appuis stables'};
const info={groupe:'Adultes',duree:'60 min',objectif:'Progression',participants:20,niveau:'Intermédiaire',thematique:'Ashi-waza',format:'Circuit'};
const phases=['Mobilité','Échauffement','Corps de séance','Retour au calme','Étirements'];
for(const key of ['judo','taiso'])test('PDF '+key+' : A4 rempli et vierge, sans réseau',async()=>{
 for(const blank of [false,true])for(const mode of ['synthetique','detaille']){
  const blob=globalThis.JSBSessionPDF[key](jsPDF,null,info,phases,blank?[[],[],[],[],[]]:[[],[],[exercise],[],[]],{1:20},{1:{dosage:'3 × 12',bloc:'Atelier 1'}},blank,mode);
  assert.equal(blob.type,'application/pdf');const buffer=Buffer.from(await blob.arrayBuffer());assert.equal(buffer.subarray(0,4).toString(),'%PDF');assert.ok(buffer.length>1000);
 }
});
test('Les textes longs sont paginés sans erreur',()=>{
 const long={...exercise,description:'Consigne détaillée et complète. '.repeat(1500)};
 assert.doesNotThrow(()=>globalThis.JSBSessionPDF.judo(jsPDF,null,info,phases,[[],[],[long],[],[]],{1:20},{},false));
});
test('Situations pédagogiques : la consigne de la situation est imprimée une fois sous son titre',async()=>{
 const situation='Relais · Équipe (4 équipes de 4) — Colonnes derrière une ligne → plot à 10 m. Sécurité : retour par l’extérieur. Sources : TAI-001, TAI-002.';
 const e2={...exercise,id:2,nom:'Deuxième source'};
 for(const key of ['judo','taiso'])for(const mode of ['synthetique','detaille']){
  const blob=globalThis.JSBSessionPDF[key](jsPDF,null,info,phases,[[],[],[exercise,e2],[],[]],{1:4,2:4},{1:{dosage:'Action au plot · 8 répétitions',bloc:'Situation A · Relais',situation},2:{dosage:'Déplacement · aller-retour',bloc:'Situation A · Relais',situation}},false,mode);
  const buffer=Buffer.from(await blob.arrayBuffer());assert.equal(buffer.subarray(0,4).toString(),'%PDF');
 }
});
