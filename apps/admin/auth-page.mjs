import {legalView} from '../shared/legal-ui.mjs';
import '../shared/edge-swipe.js';
import {createAuthClient} from '../shared/auth-client.mjs';
// Safari iOS peut ignorer les limites du viewport : annuler uniquement le zoom multipoint.
// Ne pas intercepter le défilement, le retour tactile à un doigt ni la sélection de texte.
for(const type of ['gesturestart','gesturechange','gestureend']){
 document.addEventListener(type,event=>{if(event.cancelable)event.preventDefault();},{passive:false});
}
document.addEventListener('touchmove',event=>{
 if(event.touches.length>1&&event.cancelable)event.preventDefault();
},{passive:false});
const form=document.querySelector('#login'),fields=document.querySelector('#fields'),status=document.querySelector('#status'),logout=document.querySelector('#logout');
let client=null,busy=false,refreshPending=false,session=null,channel=null;
const active=document.createElement('p');
active.id='active-session';active.className='note';active.setAttribute('aria-live','polite');
status.before(active);
const refreshButton=document.createElement('button');
refreshButton.type='button';refreshButton.id='refresh-session';refreshButton.textContent='Vérifier ma session';refreshButton.disabled=true;
logout.after(refreshButton);
const clearSecrets=()=>{document.querySelector('#password').value='';const mfa=document.querySelector('#mfa');if(mfa)mfa.value='';};
const label=role=>({coach:'Coach',individual:'Particulier',admin:'Administrateur'}[role]||'');

const workspace=document.querySelector('#workspace');
const accountTools=document.querySelector('.account-tools');
let settingsOpen=false;
const workspacePages={"common":[["accounts","Comptes plateforme","Coach et Particulier",["Comptes Coach","Comptes Particulier","Gestion administrative"]],["stats","Statistiques","Indicateurs agrégés uniquement",["Comptes actifs","Inscriptions","Usage agrégé"]],["catalogue","Catalogue de référence","Référentiels indépendants",["Judo — base non validée","Taïso — référentiel à raccorder","Historique des versions"]],["legal","Documents légaux","CGU et confidentialité",["CGU","Politique de confidentialité","CGV — désactivées"]],["tests","Tests des générateurs","Recette isolée",["Judo","Taïso"]],["maintenance","Maintenance","Sécurité et messagerie",["État du serveur","Diagnostic e-mail — non raccordé","Journal administratif","Sauvegardes plateforme"]]]};
let workspaceIdentity=null,adminCollapsed=false,adminMenuOpen=false;
const adminNarrow=matchMedia('(max-width:859px)');
function syncAdminNav(){
 const main=document.querySelector('main'),nav=workspace.querySelector('.jsb-nav'),toggle=workspace.querySelector('#admin-menu-toggle'),backdrop=workspace.querySelector('.admin-menu-backdrop');
 main.toggleAttribute('data-admin-collapsed',adminCollapsed);
 if(!nav||!toggle||!backdrop)return;
 nav.hidden=adminNarrow.matches&&!adminMenuOpen;
 backdrop.hidden=!adminNarrow.matches||!adminMenuOpen;
 toggle.setAttribute('aria-expanded',String(adminNarrow.matches?adminMenuOpen:!adminCollapsed));
 toggle.setAttribute('aria-label',adminNarrow.matches?(adminMenuOpen?'Fermer le menu':'Ouvrir le menu'):(adminCollapsed?'Développer le menu':'Réduire le menu'));
}
adminNarrow.addEventListener('change',()=>{adminMenuOpen=false;syncAdminNav();});
window.addEventListener('resize',syncAdminNav,{passive:true});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&adminMenuOpen){adminMenuOpen=false;syncAdminNav();workspace.querySelector('#admin-menu-toggle')?.focus();}});
const element=(tag,txt)=>{const node=document.createElement(tag);if(txt)node.textContent=txt;return node;};

// Préférences visuelles propres à l'appareil et à cette origine; aucune donnée de compte.
const DISPLAY_KEY='jsb-affichage-v36';
const TEXT_SIZES=[0,100,115,130,160,200];
function readDisplay(){
 let stored={};try{stored=JSON.parse(localStorage.getItem(DISPLAY_KEY)||'{}')||{};}catch{}
 return {theme:['system','light','dark'].includes(stored.theme)?stored.theme:'system',texte:TEXT_SIZES.includes(stored.texte)?stored.texte:100,contraste:stored.contraste===true,animations:stored.animations===true};
}
let display=readDisplay();
function applyDisplay(){
 const root=document.documentElement;
 if(display.theme==='system')root.removeAttribute('data-theme');else root.dataset.theme=display.theme;
 root.style.font='';root.style.fontSize=display.texte?display.texte+'%':'';
 if(!display.texte&&CSS.supports('font','-apple-system-body'))root.style.font='-apple-system-body';
 root.toggleAttribute('data-texte-grand',(parseFloat(getComputedStyle(root).fontSize)||16)>=19);
 root.toggleAttribute('data-contraste',display.contraste);
 root.toggleAttribute('data-anim',display.animations);
}
function setDisplay(patch){
 display={...display,...patch};
 applyDisplay();
 try{localStorage.setItem(DISPLAY_KEY,JSON.stringify(display));return true;}catch{return false;}
}
applyDisplay();
function displaySettings(){
 const section=element('section');section.className='display-settings';section.setAttribute('aria-labelledby','display-title');
 const title=element('h3','Affichage et accessibilité');title.id='display-title';
 const feedback=element('p');feedback.className='note';feedback.setAttribute('role','status');
 function update(patch){feedback.textContent=setDisplay(patch)?'Préférence enregistrée sur cet appareil.':'Préférence appliquée pour cette ouverture uniquement.';}
 function choices(id,legend,values,current,key){
  const fieldset=element('fieldset');fieldset.append(element('legend',legend));
  const options=element('div');options.className='display-options';
  for(const [value,name] of values){
   const label=element('label'),input=element('input');input.type='radio';input.name=id;input.value=String(value);input.checked=value===current;
   input.addEventListener('change',()=>{if(input.checked)update({[key]:value});});
   label.append(input,element('span',name));options.append(label);
  }
  fieldset.append(options);return fieldset;
 }
 function toggle(key,name,description){
  const label=element('label');label.className='display-toggle';
  const text=element('span');text.append(element('strong',name),element('small',description));
  const input=element('input');input.type='checkbox';input.id='display-'+key;input.checked=display[key];input.addEventListener('change',()=>update({[key]:input.checked}));
  label.append(text,input);return label;
 }
 section.append(title,choices('display-theme','Thème',[['light','Clair'],['dark','Sombre'],['system','Système']],display.theme,'theme'),choices('display-text','Taille du texte',[[0,'Système'],[100,'Standard'],[115,'Grand'],[130,'Très grand'],[160,'Énorme'],[200,'Maximal']],display.texte,'texte'),toggle('contraste','Contraste renforcé','Accentue les textes et les bordures.'),toggle('animations','Réduire les animations','Limite les transitions et les effets visuels.'),element('p','Ces préférences sont locales à cet appareil, indépendantes de votre compte.'),feedback);
 return section;
}


function versionSettings(){
 const section=element('section');section.className='display-settings';section.setAttribute('aria-labelledby','version-title');
 const title=element('h3','Version et mises à jour');title.id='version-title';
 const installed=document.querySelector('meta[name="jsb-release"]')?.content;
 const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
 const current=element('p',valid(installed)?'Version chargée : Admin V37 · '+installed.slice(0,12):'Version chargée : Admin V37 (empreinte indisponible)');
 const status=element('p');status.id='version-status';status.setAttribute('role','status');
 const check=element('button','Rechercher une mise à jour');check.type='button';check.id='version-check';check.disabled=!valid(installed);
 const reload=element('button','Actualiser l’application');reload.type='button';reload.id='version-reload';reload.hidden=true;
 reload.addEventListener('click',()=>{if(!busy&&section.isConnected)location.reload();});
 check.addEventListener('click',async()=>{
  if(check.disabled||busy||!section.isConnected)return;
  check.disabled=true;reload.hidden=true;status.textContent='Vérification en cours…';
  try{
   const response=await fetch(location.pathname,{method:'HEAD',credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'text/html'}});
   const remote=response.headers.get('X-JSB-Release');
   if(!response.ok||!valid(remote))throw Error('version');
   if(!section.isConnected)return;
   if(remote===installed)status.textContent='Votre version est à jour.';
   else{status.textContent='Nouvelle version disponible : '+remote.slice(0,12)+'. Actualisez lorsque vous êtes prêt.';reload.hidden=false;}
  }catch{if(section.isConnected)status.textContent='Vérification indisponible. Vérifiez votre connexion ou votre accès privé et réessayez.';}
  finally{check.disabled=false;}
 });
 section.append(title,current,check,status,reload,element('p','Aucune actualisation automatique pendant une opération administrative.'));
 return section;
}

const ICONES = {
    suivi: 'M3 12h4l2.5-6 5 12 2.5-6H21',
    accueil: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z',
    taiso: 'M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12',
    judo: 'M3 10h18v4H3zM10 14l-3 6M14 14l3 6M10 10h4v4h-4z',
    seance: 'M8 4h8v3H8zM6 5.5H5a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-1M8 12h8M8 16h5',
    presences: 'M9 11.5 11 13.5 15 9.5M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
    retour: 'M15 5l-7 7 7 7'
  };
const NAV_ICONS={home:'accueil',club:'presences',personal:'suivi',catalogue:'seance',legal:'seance',tests:'presences',stats:'suivi',accounts:'accounts',maintenance:'settings',settings:'settings'};
const EXTRA_ICONS={menu:'M4 5h16M4 12h16M4 19h16',search:'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M16 16l5 5',logout:'M10 4H5v16h5M9 12h12m-5-5 5 5-5 5',accounts:'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M2 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6M22 20v-2a6 6 0 0 0-5-6',settings:'M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4'};
function navIcon(key){
 const name=NAV_ICONS[key]||key,ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);
 path.setAttribute('d',ICONES[name]||EXTRA_ICONS[name]||ICONES.seance);svg.append(path);return svg;
}
function workspaceTile(key,title,description){
 const icon=element('span');icon.className='bloc-ico';icon.append(navIcon(key));
 const name=element('strong',title);name.className='bloc-nom';
 const desc=element('small',description);desc.className='bloc-txt';
 return [icon,name,desc];
}


let disposeSwipe=null;
function resetSwipe(){
 workspace.removeAttribute('data-swipe-moving');
 workspace.style.removeProperty('--jsb-swipe-x');
 document.documentElement.removeAttribute('data-jsb-swipe-active');
}
function stopSwipe(){
 if(disposeSwipe){disposeSwipe();disposeSwipe=null;}
 resetSwipe();workspace.classList.remove('swipe-returned');
}
function protectSwipeEditor(editor){
 editor.dataset.swipeProtected='';
 for(const name of ['input','change','click'])editor.addEventListener(name,()=>{
  editor.dataset.swipeDirty='';
 },true);
}
function setWorkspaceView(...nodes){
 stopSwipe();adminMenuOpen=false;workspace.replaceChildren(...nodes);syncAdminNav();
 const nav=workspace.querySelector('.jsb-nav');
 if(!nav||nav.querySelector('[aria-current="page"]')?.dataset.navPage==='home')return;
 const valid=()=>!busy&&session?.state==='signed-in'&&!workspace.hidden&&nav.isConnected&&workspace.contains(nav);
 const blocked=()=>Boolean(workspace.querySelector('[data-swipe-dirty]')||document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])')||(!accountTools.hidden&&!form.hidden)||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]'));
 const reduced=()=>display.animations||matchMedia('(prefers-reduced-motion: reduce)').matches;
 disposeSwipe=window.JSBEdgeSwipe.attach({
  listenerTarget:document,
  getRoot:()=>document.querySelector('main'),
  getEnabled:valid,isBlocked:blocked,
  canGoBack:()=>Boolean(nav.querySelector('[data-nav-page="home"]')),
  ignoreSelector:window.JSBEdgeSwipe.IGNORE_SELECTOR+',label,summary,form,.account-tools,.jsb-nav,.admin-topbar,.admin-menu-backdrop,[data-swipe-protected]',
  onProgress:({distancePx})=>{
   if(reduced())return;
   document.documentElement.dataset.jsbSwipeActive='';
   workspace.dataset.swipeMoving='';
   workspace.style.setProperty('--jsb-swipe-x',Math.min(distancePx*.55,64)+'px');
  },
  onCancel:resetSwipe,
  onCommit:()=>{
   resetSwipe();
   if(!valid()||blocked())return;
   const back=workspace.querySelector('#settings-back');if(back)back.click();else nav.querySelector('[data-nav-page="home"]')?.click();
   if(!reduced())workspace.classList.add('swipe-returned');
  }
 });
}

function renderWorkspace(){
 const account=session?.state==='signed-in'&&!busy?session.account:null;
 const permitted=account&&account.role==='admin';
 if(!permitted){
  stopSwipe();adminMenuOpen=false;workspace.hidden=true;workspace.replaceChildren();workspaceIdentity=null;document.querySelector('main').removeAttribute('data-admin-collapsed');
  document.querySelector('main').classList.remove('has-session');return;
 }
 const identity=account.id+':'+account.role;
 workspace.hidden=false;document.querySelector('main').classList.add('has-session');
 if(workspaceIdentity===identity)return;
 workspaceIdentity=identity;
 const items=[...workspacePages.common,...(session?.terrainReports===true?[["terrain","Science & Terrain","Retours transmis par les coachs",[]]]:[])];
 const shortLabels={home:'Accueil',accounts:'Comptes',stats:'Statistiques',catalogue:'Catalogue',legal:'Documents',tests:'Tests',maintenance:'Maintenance',settings:'Réglages',...(session?.terrainReports===true?{terrain:'Science & Terrain'}:{})};
 function navigate(key,current){
  if(busy||workspaceIdentity!==identity)return;
  if(key===current){adminMenuOpen=false;syncAdminNav();return;}
  if(key==='settings'){settings();return;}
  home(key==='home',key==='home');
  if(key!=='home')workspace.querySelector('[data-workspace-page="'+key+'"]')?.click();
 }
 function navigation(current){
  const nav=element('nav');nav.className='jsb-nav';nav.id='admin-sidebar';nav.setAttribute('aria-label','Navigation principale');
  const brand=element('div');brand.className='admin-brand';brand.append(navIcon('home'),element('span','JSB Admin'));nav.append(brand);
  const group=element('div','PLATEFORME');group.className='admin-nav-label';nav.append(group);
  for(const key of ['home',...items.map(item=>item[0]),'settings']){
   if(key==='settings'){const general=element('div','GÉNÉRAL');general.className='admin-nav-label';nav.append(general);}
   const button=element('button');button.type='button';button.dataset.navPage=key;button.setAttribute('aria-label',shortLabels[key]);button.title=shortLabels[key];
   const text=element('span',shortLabels[key]);text.className='onglet-txt';button.append(navIcon(key),text);
   if(current===key)button.setAttribute('aria-current','page');
   button.addEventListener('click',()=>navigate(key,current));nav.append(button);
  }
  const footer=element('div');footer.className='admin-nav-footer';
  const exit=element('button');exit.type='button';exit.setAttribute('aria-label','Déconnexion');exit.title='Déconnexion';const exitLabel=element('span','Déconnexion');exitLabel.className='onglet-txt';exit.append(navIcon('logout'),exitLabel);exit.addEventListener('click',()=>{if(!busy&&session?.state==='signed-in')void transition(()=>client.logout());});footer.append(exit);nav.append(footer);
  const backdrop=element('button');backdrop.type='button';backdrop.className='admin-menu-backdrop';backdrop.hidden=true;backdrop.tabIndex=-1;backdrop.setAttribute('aria-label','Fermer le menu');backdrop.addEventListener('click',()=>{adminMenuOpen=false;syncAdminNav();workspace.querySelector('#admin-menu-toggle')?.focus();});
  const bar=element('div');bar.className='admin-topbar';bar.setAttribute('role','group');bar.setAttribute('aria-label','Commandes globales');
  const toggle=element('button');toggle.type='button';toggle.id='admin-menu-toggle';toggle.setAttribute('aria-controls','admin-sidebar');toggle.append(navIcon('menu'));toggle.addEventListener('click',()=>{
   if(adminNarrow.matches){adminMenuOpen=!adminMenuOpen;syncAdminNav();if(adminMenuOpen)nav.querySelector('[aria-current="page"]')?.focus();}
   else{adminCollapsed=!adminCollapsed;syncAdminNav();}
  });
  const search=element('form');search.className='admin-search';search.setAttribute('role','search');
  const query=element('input');query.type='search';query.id='admin-section-search';query.placeholder='Rechercher une rubrique';query.setAttribute('aria-label','Rechercher une rubrique administrative');query.autocomplete='off';
  const results=element('div');results.className='admin-search-results';results.hidden=true;results.setAttribute('aria-live','polite');
  const normalize=s=>s.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const matches=()=>Object.entries(shortLabels).filter(([,name])=>normalize(name).includes(normalize(query.value.trim())));
  const showResults=()=>{results.replaceChildren();results.hidden=!query.value.trim();if(results.hidden)return;const found=matches();for(const [key,name] of found){const button=element('button',name);button.type='button';button.addEventListener('click',()=>{results.hidden=true;navigate(key,current);});results.append(button);}if(!found.length)results.append(element('p','Aucune rubrique correspondante.'));};
  query.addEventListener('input',showResults);query.addEventListener('focus',showResults);
  search.addEventListener('submit',e=>{e.preventDefault();const found=matches();if(query.value.trim()&&found.length===1){results.hidden=true;navigate(found[0][0],current);}else showResults();});
  search.addEventListener('focusout',e=>{if(!search.contains(e.relatedTarget))results.hidden=true;});
  search.addEventListener('keydown',e=>{if(e.key==='Escape'){results.hidden=true;query.focus();}});
  search.append(query,results);
  const context=element('span','Préproduction');context.className='admin-context';
  const action=(key,title,handler)=>{const button=element('button');button.type='button';button.setAttribute('aria-label',title);button.title=title;const text=element('span',title);text.className='admin-action-label';button.append(navIcon(key),text);button.addEventListener('click',handler);return button;};
  bar.append(toggle,search,context,action('settings','Affichage',()=>settings('display')),action('accounts','Compte',()=>settings('account')));
  return [nav,backdrop,bar];
 }
 function settings(section='menu'){
  if(busy||workspaceIdentity!==identity)return;
  settingsOpen=section==='account';
  clearSecrets();
  const groups=[['Général',[['general','Général','settings'],['display','Affichage et accessibilité','suivi'],['version','Version et mises à jour','seance']]],['Application',[['application','Réglages de l’application','settings']]],['Compte',[['account','Compte et sécurité','accounts'],['legal','Conditions générales et confidentialité','legal']]]];
  const titles=Object.fromEntries(groups.flatMap(([,items])=>items.map(([id,title])=>[id,title])));
  const heading=element('h2',titles[section]||'Réglages');heading.tabIndex=-1;
  if(section==='menu'){
   const menu=element('div');menu.className='settings-menu';
   for(const [name,items] of groups){
    const group=element('section');group.className='settings-group';group.setAttribute('aria-label',name);
    const label=element('h3',name),list=element('div');list.className='settings-list';
    for(const [id,title,icon] of items){
     const button=element('button');button.type='button';button.className='settings-row';button.dataset.settingsPage=id;
     const tile=element('span');tile.className='settings-icon';tile.append(navIcon(icon));
     const text=element('span',title);text.className='settings-label';
     const chevron=element('span');chevron.className='settings-chevron';chevron.append(navIcon('retour'));
     button.append(tile,text,chevron);button.addEventListener('click',()=>settings(id));list.append(button);
    }
    group.append(label,list);menu.append(group);
   }
   setWorkspaceView(...navigation('settings'),heading,menu);
  }else{
   const back=element('button','Réglages');back.type='button';back.id='settings-back';back.className='workspace-return settings-back';back.prepend(navIcon('retour'));back.addEventListener('click',()=>settings());
   const nodes=[...navigation('settings'),back,heading];
   if(section==='display')nodes.push(displaySettings());
   else if(section==='version')nodes.push(versionSettings());
   else if(section==='general'){const panel=element('section');panel.append(element('p','Interface Admin V37 · préproduction privée.'),element('p','Interface à échelle fixe, navigation tactile et réglages d’affichage propres à cet appareil.'));nodes.push(panel);}
   else if(section==='application'){const panel=element('section');panel.append(element('p',"Les actions administratives exigent une connexion et les autorisations du serveur."));nodes.push(panel);}
   
   else if(section==='legal'){const panel=legalView({client,account,admin:true,live:()=>!busy&&workspaceIdentity===identity});protectSwipeEditor(panel);nodes.push(panel);}
   setWorkspaceView(...nodes);
  }
  accountTools.hidden=section!=='account';paint(status.textContent);
  window.scrollTo(0,0);heading.focus({preventScroll:true});
 }
 function testCenterPanel(detail){
  const panel=element('section');panel.className='admin-accounts';panel.id='admin-test-center';
  const grid=element('div');grid.className='admin-overview-grid';
  const taiso=element('section');taiso.className='admin-overview-card';taiso.append(element('h3','Taïso — recette synthétique'),element('p','Contrôles du moteur avec fiches fictives fixes. Aucun catalogue réel, aucune sauvegarde, aucune publication.'));
  const runButton=element('button','Lancer la recette Taïso');runButton.type='button';runButton.id='admin-test-run';
  const status=element('p','Recette non exécutée pour cette ouverture.');status.id='admin-test-status';status.setAttribute('role','status');
  const results=element('div');results.id='admin-test-results';taiso.append(runButton,status,results);
  const judo=element('section');judo.className='admin-overview-card';judo.append(element('h3','Judo'),element('p','Recette différée : référentiel pédagogique non validé.'));
  const external=element('section');external.className='admin-overview-card';external.append(element('h3','Recettes externes'),element('p','GitHub Actions et Render : supervision non raccordée. Aucun résultat de CI estimé.'));
  const physical=element('section');physical.className='admin-overview-card';physical.append(element('h3','Validation manuelle'),element('p','Recette physique iPhone et validation pédagogique du classeur réel : à réaliser séparément.'));
  grid.append(taiso,judo,external,physical);panel.append(grid);
  const labels={'phase-budgets':'Budgets des cinq phases','unique-exercises':'Absence de doublons','source-repetitions':'Répétitions sources','source-duration':'Durées sources','restricted-exclusion':'Exclusion des fiches restreintes','determinism':'Résultat reproductible','empty-catalogue':'Catalogue vide sans invention','invalid-parameters':'Paramètres invalides refusés','coach-review':'Validation du coach requise','role-isolation':'Cloisonnement des rôles'};
  const live=()=>!busy&&workspaceIdentity===identity&&detail.isConnected&&session?.account?.id===account.id;
  runButton.addEventListener('click',async()=>{
   if(!live()||runButton.disabled)return;
   runButton.disabled=true;results.replaceChildren();status.textContent='Recette en cours…';
   try{
    const response=await fetch(location.origin+'/api/admin/tests/generator',{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({discipline:'taiso'})});
    if(!live())return;if(response.status===401){void refresh();return;}if(!response.ok)throw Error('indisponible');
    const data=await response.json(),r=data.report;
    if(!live())return;
    if(data.ok!==true||r?.scope!=='synthetic-taiso-v1'||!Number.isSafeInteger(r.at)||r.at<0||typeof r.passed!=='boolean'||!Array.isArray(r.checks)||r.checks.length!==Object.keys(labels).length||new Set(r.checks.map(c=>c?.id)).size!==r.checks.length||r.checks.some(c=>!Object.hasOwn(labels,c.id)||typeof c.passed!=='boolean')||r.passed!==r.checks.every(c=>c.passed))throw Error('invalide');
    const list=element('div');list.className='admin-test-list';
    for(const c of r.checks){const row=element('div');row.className='admin-overview-row';row.append(element('strong',labels[c.id]),element('span',c.passed?'Réussi':'Échec'));list.append(row);}results.append(list);
    status.textContent=(r.passed?'Recette synthétique réussie':'Anomalie détectée')+' · '+r.checks.filter(c=>c.passed).length+'/'+r.checks.length+' · '+new Date(r.at).toLocaleString('fr-FR')+'.';
   }catch{if(live())status.textContent='Recette indisponible. Aucun résultat confirmé.';}
   finally{if(live())runButton.disabled=false;}
  });
  return panel;
 }
 function statisticsPanel(detail){
  const panel=element('section');panel.className='admin-accounts';panel.id='admin-statistics';
  const form=element('form');form.className='admin-accounts-filters';
  const group=element('div'),label=element('label','Période des inscriptions'),period=element('select');period.id='statistics-period';label.htmlFor=period.id;
  for(const n of [7,30,90]){const opt=element('option',n+' jours');opt.value=String(n);period.append(opt);}period.value='30';group.append(label,period);
  const submit=element('button','Actualiser');submit.type='submit';form.append(group,submit);
  const status=element('p');status.id='admin-statistics-status';status.setAttribute('role','status');
  const results=element('div');results.id='admin-statistics-results';panel.append(form,status,results);
  let run=0;
  const live=()=>!busy&&workspaceIdentity===identity&&detail.isConnected&&session?.account?.id===account.id;
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  async function load(){
   if(!live())return;
   const request=++run,days=Number(period.value);results.replaceChildren();status.textContent='Chargement des statistiques…';
   try{
    const response=await fetch(location.origin+'/api/admin/statistics',{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({days})});
    if(!live()||request!==run)return;
    if(response.status===401){void refresh();return;}
    if(!response.ok)throw Error('indisponible');
    const data=await response.json(),s=data.statistics,t=s?.totals;
    if(!live()||request!==run)return;
    if(data.ok!==true||s?.days!==days||!count(s.at)||!count(s.start)||!t||!['active_coaches','active_individuals','pending','suspended'].every(k=>count(t[k]))||!Array.isArray(s.daily)||s.daily.length!==days||s.daily.some((d,i)=>Number(d?.day)!==s.start+i*86400000||!count(d.coaches)||!count(d.individuals)))throw Error('invalide');
    const total=s.daily.reduce((sum,d)=>sum+d.coaches+d.individuals,0);
    const kpis=element('div');kpis.className='admin-kpis';
    for(const [name,value,sub] of [['Inscriptions sur la période',total,'Comptes non supprimés'],['Coachs actifs',t.active_coaches,'Statut actuel'],['Particuliers actifs',t.active_individuals,'Statut actuel'],['En attente / suspendus',t.pending+' / '+t.suspended,'Statuts actuels']]){const card=element('div');card.className='admin-kpi';card.append(element('span',name),element('strong',String(value)),element('small',sub));kpis.append(card);}
    const chart=element('section');chart.className='admin-overview-card';chart.append(element('h3','Inscriptions quotidiennes'),element('p','Coachs / Particuliers · Jours calendaires UTC, aujourd’hui inclus.'));
    const legend=element('div');legend.className='admin-stat-legend';for(const [name,role] of [['Coachs','coach'],['Particuliers','individual']]){const l=element('span',name);l.dataset.role=role;legend.append(l);}chart.append(legend);
    const max=Math.max(1,...s.daily.map(d=>d.coaches+d.individuals));
    const bars=element('div');bars.className='admin-stat-chart';bars.setAttribute('aria-hidden','true');
    const table=element('table');table.className='admin-stat-table';const head=element('thead'),header=element('tr');for(const name of ['Date (UTC)','Coachs','Particuliers','Total']){const th=element('th',name);th.scope='col';header.append(th);}head.append(header);table.append(head);
    const body=element('tbody');
    for(const d of s.daily){
     const day=new Date(Number(d.day)).toLocaleDateString('fr-FR',{timeZone:'UTC'});
     const bar=element('div');bar.className='admin-stat-bar';bar.title=day+' · '+d.coaches+' coach(s) · '+d.individuals+' particulier(s)';
     for(const [role,value] of [['coach',d.coaches],['individual',d.individuals]]){const part=element('span');part.dataset.role=role;part.style.height=(100*value/max)+'%';bar.append(part);}bars.append(bar);
     const row=element('tr');for(const value of [day,d.coaches,d.individuals,d.coaches+d.individuals])row.append(element('td',String(value)));body.append(row);
    }
    table.append(body);chart.append(bars);
    const dates=element('div');dates.className='admin-stat-dates';dates.append(element('span',new Date(s.start).toLocaleDateString('fr-FR',{timeZone:'UTC'})),element('span',new Date(s.start+(days-1)*86400000).toLocaleDateString('fr-FR',{timeZone:'UTC'})));chart.append(dates);
    const accessible=element('details');accessible.append(element('summary','Données détaillées par jour'),table);chart.append(accessible);
    results.append(kpis,chart,element('p','Les comptes actifs sont des comptes autorisés à se connecter, et non une mesure de fréquentation. Aucun suivi des séances, présences ni activité individuelle.'));
    status.textContent='Statistiques actualisées le '+new Date(s.at).toLocaleString('fr-FR')+'.';
   }catch{if(live()&&request===run)status.textContent='Statistiques indisponibles. Réessayez.';}
  }
  form.addEventListener('submit',e=>{e.preventDefault();void load();});
  period.addEventListener('change',()=>void load());
  queueMicrotask(()=>void load());return panel;
 }
 function diagnosticsPanel(detail){
  const panel=element('section');panel.className='admin-overview-card';panel.id='admin-diagnostics';
  const button=element('button','Vérifier les services');button.type='button';button.id='admin-diagnostics-run';
  const status=element('p','Diagnostic non exécuté.');status.id='admin-diagnostics-status';status.setAttribute('role','status');
  const rows=element('div');rows.id='admin-diagnostics-results';
  panel.append(element('h3','Diagnostic technique'),element('p','Vérifications locales en lecture seule. Aucun secret ni journal brut transmis.'),button,status,rows);
  const links=element('div');links.className='admin-overview-row';
  links.append(element('strong','Accès aux consoles techniques'),element('p','Ouvrez les consoles avec votre propre compte autorisé. Les résultats externes ne sont pas importés automatiquement.'));
  for(const [name,url] of [['GitHub — recettes Actions','https://github.com/drop251/jsb-manager/actions'],['Render — service Admin','https://dashboard.render.com/web/srv-dc49j2ijnfac73bv5ck0'],['Render — service Manager','https://dashboard.render.com/web/srv-dc49j22jnfac73bv5ar0']]){
   const link=element('a',name);link.href=url;link.target='_blank';link.rel='noopener noreferrer';links.append(link);
  }
  panel.append(links);
  const live=()=>!busy&&workspaceIdentity===identity&&detail.isConnected&&session?.account?.id===account.id;
  button.addEventListener('click',async()=>{
   if(!live()||button.disabled)return;
   button.disabled=true;rows.replaceChildren();status.textContent='Vérification en cours…';
   try{
    const response=await fetch(location.origin+'/api/admin/diagnostics',{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'},body:'{}'});
    if(!live())return;if(response.status===401){void refresh();return;}if(!response.ok)throw Error('indisponible');
    const data=await response.json(),d=data.diagnostics;
    if(!live())return;
    if(data.ok!==true||d?.api!=='available'||!Number.isSafeInteger(d.at)||d.at<0||!['available','unavailable'].includes(d.database)||!['available','unavailable'].includes(d.audit)||!['available','unavailable','not-configured'].includes(d.excel)||!['accountActionsEnabled','publicationConfigured','restorationConfigured'].every(k=>typeof d[k]==='boolean'))throw Error('invalide');
    const labels={available:'Disponible',unavailable:'Indisponible','not-configured':'Non configuré'};
    for(const [name,value] of [['API Admin',labels[d.api]],['PostgreSQL — lecture',labels[d.database]],['Journal administratif — schéma',labels[d.audit]],['Lecteur Excel — dépendances',labels[d.excel]],['Actions sur les comptes',d.accountActionsEnabled?'Configurées':'Verrouillées'],['Publication catalogue',d.publicationConfigured?'Autorisation configurée':'Verrouillée'],['Restauration catalogue',d.restorationConfigured?'Autorisation configurée':'Verrouillée'],['Render / GitHub','Supervision externe non raccordée'],['Messagerie','Diagnostic non raccordé'],['Sauvegarde / restauration DB','Recette distincte requise']]){
     const row=element('div');row.className='admin-overview-row';row.append(element('strong',name),element('span',value));rows.append(row);
    }
    const c=d.catalogue;
    if(!c||!['published','unpublished','unavailable'].includes(c.state))throw Error('Catalogue invalide');
    const count=v=>Number.isSafeInteger(v)&&v>=0;
    if(c.state==='published'&&(typeof c.version!=='string'||!/^[A-Za-z0-9_.-]{1,80}$/.test(c.version)||typeof c.generation!=='string'||!/^[0-9]+$/.test(c.generation)||!['count','duplicateReferences','missingBasics','missingDetails'].every(k=>count(c[k])&&c[k]<=c.count)))throw Error('Catalogue invalide');
    const checks=c.state==='published'?[['Version Taïso active',c.version+' · génération '+c.generation],['Taïso — fiches enregistrées',String(c.count)],['Références en doublon (normalisées)',String(c.duplicateReferences)],['Fiches — champs de base manquants',String(c.missingBasics)],['Fiches — détails absents',String(c.missingDetails)]]:[['Catalogue Taïso',c.state==='unpublished'?'Aucune version active':'Lecture indisponible']];
    for(const [name,value] of checks){const row=element('div');row.className='admin-overview-row';row.append(element('strong',name),element('span',value));rows.append(row);}
    if(c.state==='published'){
     const a=c.contract;
     if(!a||!['checked','changed','limit','unavailable'].includes(a.state))throw Error('Audit invalide');
     if(a.state==='checked'){
      const keys=['checked','conforming','nonconforming','invalidReference','invalidDosage','missingSafety','missingContractMarker'];
      if(!keys.every(k=>count(a[k])&&a[k]<=c.count)||a.checked!==c.count||a.conforming+a.nonconforming!==a.checked)throw Error('Audit invalide');
      for(const [name,value] of [['Fiches contrôlées — contrat V1',a.checked],['Fiches conformes — données enregistrées',a.conforming],['Fiches non conformes',a.nonconforming],['Références invalides',a.invalidReference],['Dosages invalides ou absents',a.invalidDosage],['Champs de sécurité invalides ou absents',a.missingSafety],['Marqueur de contrat absent ou différent',a.missingContractMarker]]){
       const row=element('div');row.className='admin-overview-row';row.append(element('strong',name),element('span',String(value)));rows.append(row);
      }
     }else{
      const row=element('div');row.className='admin-overview-row';row.append(element('strong','Contrat V1 — données enregistrées'),element('span',a.state==='changed'?'Version modifiée : relancez le diagnostic':a.state==='limit'?'Limite de 2 000 fiches dépassée':'Audit indisponible'));rows.append(row);
     }
    }
    rows.append(element('p','Contrôle structurel de la version active uniquement : ni recette d’import Excel ni validation pédagogique.'));
    status.textContent='Diagnostic exécuté le '+new Date(d.at).toLocaleString('fr-FR')+'.';
   }catch{if(live())status.textContent='Diagnostic indisponible. Aucun état de santé confirmé.';}
   finally{if(live())button.disabled=false;}
  });
  return panel;
 }
 function journalPanel(detail){
  const panel=element('section');panel.className='admin-accounts';panel.id='admin-account-journal';
  panel.append(element('h3','Journal des actions sur les comptes'),element('p','Consultation uniquement. Les identifiants sont techniques ; aucune adresse e-mail ni donnée de pratique n’est affichée.'));
  const form=element('form');form.className='admin-accounts-filters';
  const action=element('select');action.id='journal-action';
  for(const [key,name] of [['all','Toutes les actions'],['suspend','Suspension'],['reactivate','Réactivation'],['revoke','Révocation']]){const opt=element('option',name);opt.value=key;action.append(opt);}
  const target=element('input');target.id='journal-target';target.type='text';target.maxLength=32;target.pattern='[a-f0-9]{32}';target.autocomplete='off';target.placeholder='Identifiant technique (facultatif)';
  function field(title,input){const label=element('label',title);label.htmlFor=input.id;const wrap=element('div');wrap.append(label,input);return wrap;}
  const search=element('button','Consulter le journal');search.type='submit';form.append(field('Action',action),field('Compte cible',target),search);
  const feedback=element('p','Sélectionnez les filtres puis consultez le journal.');feedback.id='admin-journal-status';feedback.setAttribute('role','status');
  const results=element('div');results.id='admin-journal-results';
  const nav=element('div');nav.className='admin-accounts-pagination';const prev=element('button','Précédent'),next=element('button','Suivant');prev.type=next.type='button';prev.disabled=next.disabled=true;nav.append(prev,next);
  panel.append(form,feedback,results,nav);
  let filters={action:'all',targetId:''},run=0,offset=0,total=0;
  const live=()=>!busy&&workspaceIdentity===identity&&detail.isConnected&&session?.account?.id===account.id;
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  async function load(position){
   if(!live())return;
   const request=++run;prev.disabled=next.disabled=true;results.replaceChildren();feedback.textContent='Chargement du journal…';
   try{
    const response=await fetch(location.origin+'/api/admin/journal/accounts',{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({...filters,offset:position})});
    if(!live()||request!==run)return;
    if(response.status===401){void refresh();return;}
    if(response.status===403)throw Error('Accès refusé');
    if(!response.ok)throw Error('indisponible');
    const data=await response.json(),j=data.journal;
    if(!live()||request!==run)return;
    if(data.ok!==true||!count(j?.total)||j.offset!==position||j.limit!==25||!Array.isArray(j.items)||j.items.length>25||j.items.some(e=>typeof e.id!=='string'||!/^[1-9][0-9]{0,18}$/.test(e.id)||typeof e.actorId!=='string'||!/^[a-f0-9]{32}$/.test(e.actorId)||typeof e.targetId!=='string'||!/^[a-f0-9]{32}$/.test(e.targetId)||!['suspend','reactivate','revoke'].includes(e.action)||!['active','suspended'].includes(e.previousStatus)||!['active','suspended'].includes(e.nextStatus)||typeof e.reason!=='string'||e.reason.length>500||!count(Number(e.occurredAt))||!count(e.revokedSessions)))throw Error('invalide');
    total=j.total;offset=position;feedback.textContent=total+' opération(s) journalisée(s).';
    const list=element('div');list.className='admin-account-list';
    for(const entry of j.items){const row=element('article');row.className='admin-journal-row';
     row.append(element('strong',({suspend:'Suspension',reactivate:'Réactivation',revoke:'Révocation des sessions'})[entry.action]),element('small',new Date(Number(entry.occurredAt)).toLocaleString('fr-FR')),element('p',entry.reason),element('small','Compte : '+entry.targetId),element('small','Administrateur : '+entry.actorId),element('small',({active:'Actif',suspended:'Suspendu'})[entry.previousStatus]+' → '+({active:'Actif',suspended:'Suspendu'})[entry.nextStatus]+' · '+entry.revokedSessions+' session(s) révoquée(s)'));
     list.append(row);
    }
    if(!j.items.length)results.append(element('p','Aucune opération correspondant aux filtres.'));
    results.append(list);prev.disabled=offset===0;next.disabled=offset+25>=total||offset>=1000000;
   }catch{if(live()&&request===run)feedback.textContent='Journal indisponible. Réessayez après vérification du service.';}
  }
  form.addEventListener('submit',e=>{e.preventDefault();filters={action:action.value,targetId:target.value.trim()};void load(0);});
  prev.addEventListener('click',()=>void load(Math.max(0,offset-25)));next.addEventListener('click',()=>void load(offset+25));
  return panel;
 }
 function accountsPanel(detail){
  const panel=element('section');panel.className='admin-accounts';panel.id='admin-accounts';
  const form=element('form');form.className='admin-accounts-filters';
  function field(id,title,input){const label=element('label',title);label.htmlFor=id;input.id=id;const wrap=element('div');wrap.append(label,input);return wrap;}
  const search=element('input');search.type='search';search.maxLength=254;search.placeholder='Adresse e-mail';search.autocomplete='off';
  const role=element('select'),state=element('select');
  for(const [key,name] of [['all','Tous les rôles'],['coach','Coach'],['individual','Particulier']]){const option=element('option',name);option.value=key;role.append(option);}
  for(const [key,name] of [['all','Tous les statuts'],['active','Actif'],['pending','À confirmer'],['suspended','Suspendu']]){const option=element('option',name);option.value=key;state.append(option);}
  const submit=element('button','Rechercher');submit.type='submit';form.append(field('account-query','Recherche',search),field('account-role','Rôle',role),field('account-state','Statut',state),submit);
  const feedback=element('p');feedback.id='admin-accounts-status';feedback.setAttribute('role','status');
  const results=element('div');results.id='admin-accounts-results';
  const navigation=element('div');navigation.className='admin-accounts-pagination';
  const previous=element('button','Précédent'),next=element('button','Suivant');previous.type=next.type='button';previous.disabled=next.disabled=true;navigation.append(previous,next);
  panel.append(form,feedback,results,navigation);
  let run=0,offset=0,total=0,acting=false,filters={query:'',role:'all',status:'all'};
  const live=()=>!busy&&workspaceIdentity===identity&&detail.isConnected&&session?.account?.id===account.id;
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  async function load(position){
   if(!live()||acting)return;
   const request=++run;previous.disabled=next.disabled=true;results.replaceChildren();feedback.textContent='Chargement des comptes…';
   try{
    const response=await fetch(location.origin+'/api/admin/accounts/list',{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({...filters,offset:position})});
    if(!live()||request!==run)return;
    if(response.status===401){void refresh();return;}
    if(response.status===403)throw Error('Accès refusé');
    if(!response.ok)throw Error('indisponible');
    const data=await response.json(),a=data.accounts;
    if(!live()||request!==run)return;
    if(data.ok!==true||!count(a?.total)||a.offset!==position||a.limit!==25||typeof a.actionsEnabled!=='boolean'||!Array.isArray(a.items)||a.items.length>25||a.items.some(x=>typeof x.id!=='string'||!/^[a-f0-9]{32}$/.test(x.id)||typeof x.email!=='string'||x.email.length>254||!['coach','individual'].includes(x.role)||!['active','pending','suspended'].includes(x.status)||typeof x.emailVerified!=='boolean'||typeof x.revision!=='string'||!/^[1-9][0-9]{0,18}$/.test(x.revision)||!count(Number(x.createdAt))))throw Error('invalide');
    total=a.total;offset=position;feedback.textContent=total+' compte(s) · '+(a.items.length?String(offset+1)+'–'+String(offset+a.items.length):'aucun résultat');
    if(!a.items.length)results.append(element('p','Aucun compte correspondant.'));
    const list=element('div');list.className='admin-account-list';
    for(const entry of a.items){
     const card=element('article');card.className='admin-account-row';
     const primary=element('div');primary.append(element('strong',entry.email),element('small',entry.role==='coach'?'Coach':'Particulier'));
     const status=element('span',({active:'Actif',pending:'À confirmer',suspended:'Suspendu'})[entry.status]);status.className='admin-account-state';status.dataset.state=entry.status;
     const date=element('small','Inscription : '+new Date(Number(entry.createdAt)).toLocaleDateString('fr-FR')+' · E-mail '+(entry.emailVerified?'vérifié':'non vérifié'));
     card.append(primary,status,date);
     if(a.actionsEnabled&&entry.emailVerified&&['active','suspended'].includes(entry.status)){
      const disclosure=element('details');disclosure.className='admin-account-action';
      disclosure.append(element('summary','Actions sécurisées'));
      const action=element('select');action.setAttribute('aria-label','Action administrative');
      for(const [key,name] of entry.status==='active'?[['suspend','Suspendre le compte'],['revoke','Révoquer les sessions']]:[['reactivate','Réactiver le compte']]){const opt=element('option',name);opt.value=key;action.append(opt);}
      const reason=element('textarea');reason.maxLength=500;reason.placeholder='Motif administratif (sans donnée privée)';reason.setAttribute('aria-label','Motif administratif');
      const confirmation=element('input');confirmation.type='text';confirmation.autocomplete='off';confirmation.maxLength=254;confirmation.placeholder='Saisir exactement l’adresse e-mail';confirmation.setAttribute('aria-label','Confirmer l’adresse e-mail');
      const confirm=element('button','Confirmer l’action');confirm.type='button';confirm.disabled=true;
      const msg=element('p');msg.setAttribute('role','status');
      const eligible=()=>{confirm.disabled=acting||!reason.value.trim()||confirmation.value!==entry.email;};
      reason.addEventListener('input',eligible);confirmation.addEventListener('input',eligible);
      confirm.addEventListener('click',async()=>{
       if(!live()||acting||confirm.disabled)return;
       const request=run;
       if(!window.confirm('Confirmer cette action sur '+entry.email+' ? Les sessions et liens de récupération seront révoqués.'))return;
       acting=true;confirm.disabled=true;submit.disabled=true;previous.disabled=next.disabled=true;msg.textContent='Opération en cours…';
       try{
        const response=await fetch(location.origin+'/api/admin/accounts/action',{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({action:action.value,targetId:entry.id,expectedStatus:entry.status,expectedRevision:entry.revision,confirmationEmail:confirmation.value,reason:reason.value,confirmed:true})});
        if(!live()||request!==run)return;
        if(response.status===401){void refresh();return;}
        if(!response.ok){msg.textContent=response.status===409?'Compte modifié depuis la consultation. Actualisez la liste.':'Action refusée. Actualisez la liste.';return;}
        const data=await response.json();
        if(!live()||request!==run)return;
        if(data.ok!==true||data.action?.targetId!==entry.id)throw Error('Résultat incohérent');
        acting=false;await load(offset);if(live())feedback.textContent='Action confirmée et journalisée. '+feedback.textContent;
       }catch{if(live())msg.textContent='Résultat non confirmé. Actualisez la liste avant toute nouvelle tentative.';}
       finally{acting=false;if(live()){submit.disabled=false;previous.disabled=offset===0;next.disabled=offset+25>=total||offset>=1000000;}}
      });
      disclosure.append(element('p','Action tracée. Les données privées restent conservées.'),action,reason,confirmation,confirm,msg);card.append(disclosure);
     }
     list.append(card);
    }
    results.append(list);previous.disabled=offset===0;next.disabled=offset+25>=total||offset>=1000000;
   }catch{if(live()&&request===run)feedback.textContent='Liste indisponible. Relancez la recherche.';}
  }
  form.addEventListener('submit',e=>{e.preventDefault();filters={query:search.value.trim(),role:role.value,status:state.value};void load(0);});
  previous.addEventListener('click',()=>void load(Math.max(0,offset-25)));next.addEventListener('click',()=>void load(offset+25));
  queueMicrotask(()=>void load(0));return panel;
 }
 function overviewPanel(){
  const panel=element('section');panel.className='admin-overview';panel.id='admin-overview';
  const heading=element('h3','Vue d’ensemble'),reloadOverview=element('button','Actualiser');reloadOverview.type='button';reloadOverview.id='admin-overview-refresh';
  const top=element('div');top.className='admin-overview-heading';top.append(heading,reloadOverview);
  const state=element('p');state.id='admin-overview-status';state.setAttribute('role','status');
  const content=element('div');content.className='admin-overview-content';
  panel.append(top,state,content);
  const valid=()=>!busy&&workspaceIdentity===identity&&panel.isConnected&&session?.account?.id===account.id;
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  const version=v=>typeof v==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(v);
  async function load(){
   if(!valid()||reloadOverview.disabled)return;
   reloadOverview.disabled=true;state.textContent='Chargement des indicateurs…';content.replaceChildren();
   try{
    const response=await fetch(location.origin+'/api/admin/overview',{credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}});
    if(!valid())return;
    if(response.status===401){void refresh();return;}
    if(response.status===403)throw Error('Accès refusé');
    if(!response.ok)throw Error('indisponible');
    const data=await response.json(),o=data.overview,a=o?.accounts;
    if(!valid())return;
    if(data.ok!==true||!count(o?.at)||!a||!['active','coaches','individuals','pending','suspended','recent'].every(k=>count(a[k]))||a.active!==a.coaches+a.individuals||!count(o.openRights)||!Array.isArray(o.catalogues)||o.catalogues.length!==2||new Set(o.catalogues.map(c=>c?.discipline)).size!==2||o.catalogues.some(c=>!['taiso','judo'].includes(c.discipline)||!count(c.count)||typeof c.journaled!=='boolean'||(c.version!==null&&!version(c.version)))||!Array.isArray(o.events)||o.events.length>8||o.events.some(e=>!['taiso','judo'].includes(e?.discipline)||!version(e.version)||!['publication','restoration'].includes(e.kind)||!count(Number(e.at))))throw Error('Données invalides');
    const kpis=element('div');kpis.className='admin-kpis';
    for(const [name,value,detail,icon] of [['Comptes actifs',a.active,a.coaches+' coach(s) · '+a.individuals+' particulier(s)','accounts'],['Inscriptions sur 30 jours',a.recent,'Comptes non supprimés','accounts'],['Comptes à confirmer',a.pending,a.suspended+' suspendu(s)','settings'],['Demandes RGPD ouvertes',o.openRights,'À traiter dans Documents','legal']]){
     const card=element('div');card.className='admin-kpi';card.append(navIcon(icon),element('span',name),element('strong',String(value)),element('small',detail));kpis.append(card);
    }
    const catalogue=element('section');catalogue.className='admin-overview-card';catalogue.append(element('h3','Catalogues actifs'));
    for(const c of o.catalogues){const row=element('div');row.className='admin-overview-row';row.append(element('strong',c.discipline==='taiso'?'Taïso':'Judo'),element('span',c.version===null?'Aucune version active':!c.journaled?'Version non journalisée : '+c.version:c.version+' · '+c.count+' fiche(s)'));catalogue.append(row);}
    const activity=element('section');activity.className='admin-overview-card';activity.append(element('h3','Activité récente des catalogues'));
    if(!o.events.length)activity.append(element('p','Aucune publication ou restauration journalisée.'));
    for(const e of o.events){const row=element('div');row.className='admin-overview-row';row.append(element('strong',(e.kind==='publication'?'Publication':'Restauration')+' · '+(e.discipline==='taiso'?'Taïso':'Judo')),element('span',e.version+' · '+new Date(Number(e.at)).toLocaleString('fr-FR')));activity.append(row);}
    const services=element('section');services.className='admin-overview-card';services.append(element('h3','État des services'),element('p','API Admin et lecture PostgreSQL : confirmées par cette réponse.'),element('p','Manager, Render et GitHub : supervision externe non raccordée.'));
    const grid=element('div');grid.className='admin-overview-grid';grid.append(catalogue,activity,services);
    content.append(kpis,grid);state.textContent='Indicateurs actualisés le '+new Date(o.at).toLocaleString('fr-FR')+'.';
   }catch{if(valid())state.textContent='Indicateurs indisponibles. Réessayez sans supposer de valeurs.';}
   finally{if(valid())reloadOverview.disabled=false;}
  }
  reloadOverview.addEventListener('click',()=>void load());
  // Avoid starting a request for the temporary home used by navigation.
  queueMicrotask(()=>void load());return panel;
 }
 function home(focus=false,load=true){
  if(busy||workspaceIdentity!==identity)return;
  settingsOpen=false;
  accountTools.hidden=true;
  setWorkspaceView(...navigation('home'));
  const heading=element('h2','Tableau de bord Administrateur');heading.tabIndex=-1;
  const intro=element('div');intro.className='workspace-hero';intro.append(heading,element('p','Administration de la plateforme'));workspace.append(intro);
  const summary=element('section');summary.className='workspace-overview';summary.append(element('strong','Préproduction privée'),element('p','Contrôle des catalogues et documents juridiques. Publication selon autorisation serveur. Les autres services restent à raccorder.'));workspace.append(summary);
  if(load)workspace.append(overviewPanel());
  workspace.append(element('h3','Services administratifs'));
  const grid=element('div');grid.className='workspace-grid blocs raccourcis';
  for(const [key,title,description,sections] of items){
   const button=element('button');button.type='button';button.dataset.workspacePage=key;
   if(key==='judo'||key==='taiso')button.dataset.discipline=key;
   button.className='bloc';button.append(...workspaceTile(key,title,description));
   button.addEventListener('click',()=>{
    if(busy||workspaceIdentity!==identity)return;
    const detail=element('div');detail.className='workspace-detail';
    const h=element('h3',title);h.tabIndex=-1;detail.append(h,element('p','Fonctionnalités prévues — API métier non raccordée.'));
    const list=element('ul');for(const name of sections)list.append(element('li',name));detail.append(list);
    const back=element('button','Retour à l’accueil');back.type='button';back.id='workspace-back';back.className='workspace-return';back.prepend(navIcon('retour'));back.addEventListener('click',()=>home(true));detail.append(back);
    setWorkspaceView(...navigation(key),detail);window.scrollTo(0,0);h.focus({preventScroll:true});
    if(key==='legal'){const panel=legalView({client,account,admin:true,live:()=>!busy&&workspaceIdentity===identity&&detail.isConnected});protectSwipeEditor(panel);list.replaceWith(panel);detail.querySelector('p')?.replaceWith(element('p','Consultation et préparation des documents juridiques. Publication verrouillée.'));}
    if(key==='terrain'){
     detail.querySelector('p')?.replaceWith(element('p','Retours volontairement transmis par les coachs, sans accès à leurs séances privées. Les observations ne valident pas scientifiquement un exercice.'));
     const panel=element('section');panel.className='workspace-detail';protectSwipeEditor(panel);list.replaceWith(panel);
     const notice=element('p');notice.setAttribute('role','status');
     const results=element('div');
     const reload=element('button','Actualiser les retours'),previous=element('button','Page précédente'),next=element('button','Page suivante');
     for(const button of [reload,previous,next])button.type='button';
     previous.disabled=next.disabled=true;
     let offset=0,pending=false;
     const live=()=>!busy&&workspaceIdentity===identity&&detail.isConnected&&session?.terrainReports===true;
     const labels={interrupted:'Exercice interrompu', 'adaptation-needed':'Adaptation nécessaire','no-signal':'Aucun signalement','not-assessed':'Non évalué',good:'Bonne',acceptable:'Acceptable',insufficient:'Insuffisante',easy:'Trop facile',adapted:'Adaptée',hard:'Trop difficile',beginner:'Débutant',intermediate:'Intermédiaire',expert:'Expert',mixed:'Mixte',unknown:'Non évalué','gym-douce':'Gym douce',training:'Training',none:'Aucune',dosage:'Dosage','easier-variant':'Variante plus facile','harder-variant':'Variante plus difficile',instruction:'Consignes',equipment:'Matériel',accessibility:'Accessibilité',safety:'Sécurité',other:'Autre'};
     const show=v=>v===null?'Non affiché / non renseigné':labels[v]??String(v);
     const dossierPanel=element('section');dossierPanel.className='workspace-detail';
     const versionInput=element('input'),referenceInput=element('input');
     versionInput.maxLength=80;referenceInput.maxLength=70;
     versionInput.autocomplete=referenceInput.autocomplete='off';
     const versionLabel=element('label','Version du catalogue'),referenceLabel=element('label','Référence permanente');
     versionLabel.append(versionInput);referenceLabel.append(referenceInput);
     const openDossier=element('button','Analyser la fiche');openDossier.type='button';
     const dossierStatus=element('p');dossierStatus.setAttribute('role','status');
     const dossierResult=element('div');
     let dossierBusy=false;
     async function inspect(version,reference){
      if(!live()||dossierBusy)return;
      if(!/^[A-Za-z0-9_.-]{1,80}$/.test(version)||!/^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$/.test(reference)){dossierStatus.textContent='Renseignez une version et une référence Taïso valides.';return;}
      versionInput.value=version;referenceInput.value=reference;
      dossierBusy=true;openDossier.disabled=true;dossierResult.replaceChildren();dossierStatus.textContent='Analyse en cours…';
      try{
       const result=await client.terrainAction(account.id,{action:'dossier',version,reference});
       if(!live())return;
       if(result.state!=='ready'){dossierStatus.textContent='Dossier indisponible : vérifiez la version, la référence ou les limites de consultation.';return;}
       const d=result.dossier,a=d.assessment;
       const priority={'urgent-review':'Réexamen urgent','review-needed':'Réexamen nécessaire','scientific-review-pending':'Analyse scientifique requise'};
       dossierStatus.textContent=priority[a.priority]||'Priorité à vérifier';
       dossierResult.append(element('h4',d.name),element('p',d.family+' · '+a.reference+' · '+a.version),element('h5','Conformité de la fiche'),element('p',a.technical.errors.length?a.technical.errors.length+' anomalie(s) structurelle(s).':'Structure conforme. La validation technique reste distincte.'));
       if(a.technical.errors.length){const issues=element('ul');for(const issue of a.technical.errors)issues.append(element('li',issue.field+' — '+issue.code));dossierResult.append(issues);}
       dossierResult.append(element('h5','Observations terrain'),element('p',a.terrain.reports+' retour(s) transmis · '+a.terrain.safety.interrupted+' interruption(s) · '+a.terrain.safety.adaptationNeeded+' adaptation(s) nécessaire(s) · '+a.terrain.safety.notAssessed+' non évalué(s).'));
       for(const g of a.terrain.groups){
        dossierResult.append(element('p',show(g.subgroup)+' · '+show(g.level)+' · '+g.sets+' série(s) · '+(g.effortSeconds===null?'':g.effortSeconds+' s · ')+(g.repetitions===null?'':g.repetitions+' répétitions · ')+g.reports+' retour(s) · '+(g.observedAttempts?g.observedSuccesses+'/'+g.observedAttempts+' réussites observées':'Réussites non évaluées')));
       }
       dossierResult.append(element('h5','Adaptation globale au public'),element('p','Nombre de retours Coach par public et niveau, pour cette version. Les petits groupes masqués sont exclus ; les réponses non évaluées ne sont pas favorables.'));
       for(const g of (a.terrain.suitabilityByPublic||[]))dossierResult.append(element('p',show(g.subgroup)+' · '+show(g.level)+' · '+g.assessedReports+'/'+g.reports+' retours évalués · Oui : '+g.yes+' · Partiellement : '+g.partial+' · Non : '+g.no+' · Non évalué : '+g.notAssessed));
       if(!(a.terrain.suitabilityByPublic||[]).length)dossierResult.append(element('p','Aucun retour exploitable par public.'));
       if(a.terrain.suggestions.length)dossierResult.append(element('p','Suggestions : '+a.terrain.suggestions.map(show).join(', ')));
       dossierResult.append(element('h5','Pistes bibliographiques — lecture critique requise'));
       for(const source of d.sources){
        const section=element('article');section.className='workspace-detail';
        section.append(element('strong',source.id+' · '+source.author+' — '+source.year),element('p',source.population),element('p',source.finding),element('p','Limites : '+source.limitation));
        if(typeof source.url==='string'&&/^https:\/\/(doi\.org|pubmed\.ncbi\.nlm\.nih\.gov|www\.who\.int|www\.bmj\.com)\//.test(source.url)){const link=element('a','Consulter la référence');link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';section.append(link);}
        dossierResult.append(section);
       }
       dossierResult.append(element('p','Les retours ne constituent pas une preuve causale. Décision humaine requise ; aucune publication ni modification automatique.'));
       if(session?.terrainCorrections===true&&typeof d.baseHash==='string'&&d.fields)mountCorrections(d);

      }catch{if(live())dossierStatus.textContent='Analyse non confirmée.';}
      finally{dossierBusy=false;if(live())openDossier.disabled=false;}
     }
     function mountCorrections(d){
      const section=element('section');section.className='workspace-detail';protectSwipeEditor(section);
      const active=()=>live()&&section.isConnected&&session?.terrainCorrections===true;
      const a=d.assessment,fields={executionDescription:'Exécution',safety:'Point de sécurité',dosage:'Dosage complet',successCriteria:'Critère de réussite',easier:'Variante plus facile',harder:'Variante plus difficile',accessibility:'Accessibilité',restrictions:'Restrictions',objective:'Objectif'};
      const field=element('select');field.setAttribute('aria-label','Champ à corriger');
      for(const [key,label] of Object.entries(fields)){const o=element('option',label);o.value=key;field.append(o);}
      const before=element('p'),after=element('textarea'),reason=element('textarea');after.maxLength=1800;reason.maxLength=1000;
      after.setAttribute('aria-label','Valeur proposée');reason.setAttribute('aria-label','Justification de la correction');
      const mode=element('select'),seconds=element('input'),reps=element('input');
      mode.setAttribute('aria-label','Mode de dosage');seconds.setAttribute('aria-label','Durée en secondes');reps.setAttribute('aria-label','Répétitions');
      for(const value of ['Répétitions','Durée','Durée et répétitions']){const o=element('option',value);o.value=value;mode.append(o);}
      for(const e of [seconds,reps]){e.type='number';e.min='1';e.step='1';}seconds.max='7200';reps.max='10000';
      const dosageText=v=>v?v.dosageMode+' · '+(v.effortSeconds===null?'durée non applicable':v.effortSeconds+' s')+' · '+(v.repetitions===null?'répétitions non applicables':v.repetitions+' répétitions'):'Paramètres structurés absents ou non conformes';
      const dosageBefore=element('p',dosageText(d.structuredDosage));
      const dosageFields=element('fieldset');dosageFields.append(element('legend','Paramètres structurés avant/après'),dosageBefore,mode,seconds,reps,element('p','Vérifiez la cohérence du texte, du mode et des valeurs. La conformité numérique ne valide pas le dosage pédagogique.'));
      const bundle=()=>({dosageMode:mode.value,effortSeconds:mode.value==='Répétitions'?null:seconds.value,repetitions:mode.value==='Durée'?null:reps.value});
      const validNumber=(v,max)=>/^[1-9][0-9]*$/.test(v)&&Number(v)<=max;
      const validBundle=()=>{const v=bundle();return !!d.structuredDosage&&(v.effortSeconds===null||validNumber(v.effortSeconds,7200))&&(v.repetitions===null||validNumber(v.repetitions,10000));};
      const source=element('select');source.setAttribute('aria-label','Source à rattacher');
      const none=element('option','Aucune source — expertise à documenter');none.value='';source.append(none);
      for(const item of d.sources){const o=element('option',item.author+' · '+item.year);o.value=item.id;source.append(o);}
      const locator=element('input'),rationale=element('textarea'),relation=element('select');
      locator.maxLength=300;rationale.maxLength=700;locator.setAttribute('aria-label','Passage de la publication');rationale.setAttribute('aria-label','Lien avec la correction');relation.setAttribute('aria-label','Nature de la preuve');
      for(const [key,label] of [['context','Contexte'],['direct','Directe'],['indirect','Indirecte'],['contradictory','Contradictoire']]){const o=element('option',label);o.value=key;relation.append(o);}
      const evidenceFields=element('fieldset');evidenceFields.append(element('legend','Qualification déclarée par Admin, non vérifiée automatiquement'),locator,rationale,relation);evidenceFields.disabled=true;evidenceFields.hidden=true;
      const confirmed=element('input');confirmed.type='checkbox';const confirmLabel=element('label','Je confirme cette proposition ; elle ne publie aucune fiche.');confirmLabel.prepend(confirmed);
      const propose=element('button','Enregistrer la proposition');propose.type='button';propose.disabled=true;
      const status=element('p');status.setAttribute('role','status');
      const history=element('div'),refreshHistory=element('button','Actualiser le journal'),prev=element('button','Page précédente'),next=element('button','Page suivante');
      for(const b of [refreshHistory,prev,next])b.type='button';prev.disabled=next.disabled=true;
      let busyCorrection=false,page=0,requestId=null,attempted=false;
      const ready=()=>!busyCorrection&&!attempted&&confirmed.checked&&after.value.trim()&&reason.value.trim()&&after.value.trim()!==d.fields[field.value]&&(!source.value||(locator.value.trim()&&rationale.value.trim()))&&(field.value!=='dosage'||validBundle());
      function sync(){propose.disabled=!ready();evidenceFields.disabled=attempted||!source.value;evidenceFields.hidden=!source.value;dosageFields.hidden=field.value!=='dosage';dosageFields.disabled=attempted||field.value!=='dosage';seconds.disabled=mode.value==='Répétitions';reps.disabled=mode.value==='Durée';}
      function resetField(){before.textContent=d.fields[field.value]??'Champ absent';after.value=d.fields[field.value]??'';mode.value=d.structuredDosage?.dosageMode??'Répétitions';seconds.value=d.structuredDosage?.effortSeconds??'';reps.value=d.structuredDosage?.repetitions??'';confirmed.checked=false;requestId=null;attempted=false;sync();}
      field.addEventListener('change',resetField);
      for(const e of [after,reason,source,locator,rationale,relation,mode,seconds,reps])e.addEventListener('input',()=>{confirmed.checked=false;sync();});
      confirmed.addEventListener('change',sync);resetField();
      async function loadHistory(offset=0){
       if(!active()||busyCorrection)return;
       busyCorrection=true;sync();refreshHistory.disabled=prev.disabled=next.disabled=true;history.replaceChildren();
       try{
        const result=await client.terrainCorrection(account.id,'history',{version:a.version,reference:a.reference,offset});
        if(!active())return;
        if(result.state!=='ready'){history.append(element('p','Journal indisponible.'));return;}
        page=offset;const items=result.history.items;
        if(!items.length)history.append(element('p','Aucune proposition sur cette page.'));
        for(const item of items){
         const card=element('article');card.className='workspace-detail';
         card.append(element('h5',fields[item.field]||item.field),element('p','Avant : '+(item.beforeValue??'Champ absent')),element('p','Après : '+item.afterValue),element('p','Justification : '+item.reason),element('p','État : '+({'approve-for-review':'Approuvée pour révision',reject:'Refusée'}[item.decision]||'En attente')));
         if(item.field==='dosage')card.append(element('p','Paramètres avant : '+dosageText(item.beforeDosage)),element('p','Paramètres après : '+dosageText(item.afterDosage)));
         for(const ev of item.evidence||[])card.append(element('p',ev.sourceId+' · '+ev.locator+' · '+ev.relation+' — '+ev.rationale));
         if(item.decision)card.append(element('p','Motif de décision : '+item.decisionReason));
         else{
          const why=element('textarea');why.maxLength=1000;why.setAttribute('aria-label','Motif de décision');
          const approve=element('button','Approuver pour révision'),reject=element('button','Refuser');approve.type=reject.type='button';
          async function decide(decision){
           if(!active()||busyCorrection||!why.value.trim()||!window.confirm(decision==='reject'?'Confirmer le refus ?':'Confirmer la révision, sans publication ?'))return;
           busyCorrection=true;approve.disabled=reject.disabled=true;sync();
           try{
            const r=await client.terrainCorrection(account.id,'decide',{id:item.id,decision,reason:why.value.trim(),confirmed:true});
            if(active())status.textContent=r.state==='ready'?'Décision enregistrée. Catalogue inchangé.':'Décision non confirmée. Vérifiez le journal et la version.';
           }catch{if(active())status.textContent='Décision non confirmée. Consultez le journal.';}
           finally{busyCorrection=false;if(active()){sync();void loadHistory(page);}}
          }
          approve.addEventListener('click',()=>void decide('approve-for-review'));reject.addEventListener('click',()=>void decide('reject'));
          card.append(why,approve,reject);
         }
         history.append(card);
        }
        prev.disabled=page===0;next.disabled=items.length!==30;
       }catch{if(active())history.append(element('p','Lecture du journal non confirmée.'));}
       finally{busyCorrection=false;if(active()){refreshHistory.disabled=false;sync();}}
      }
      propose.addEventListener('click',async()=>{
       if(!active()||!ready())return;
       requestId=requestId||crypto.randomUUID();attempted=true;busyCorrection=true;sync();
       const input={id:requestId,version:a.version,reference:a.reference,baseHash:d.baseHash,field:field.value,afterValue:after.value.trim(),reason:reason.value.trim(),evidence:source.value?[{sourceId:source.value,locator:locator.value.trim(),rationale:rationale.value.trim(),relation:relation.value}]:[],confirmed:true};
       if(field.value==='dosage')input.afterDosage=bundle();
       for(const e of [field,after,reason,source,locator,rationale,relation,confirmed,mode,seconds,reps])e.disabled=true;
       try{
        const r=await client.terrainCorrection(account.id,'propose',input);
        if(active())status.textContent=r.state==='ready'?'Proposition enregistrée. Catalogue inchangé.':'Proposition non confirmée. Vérifiez le journal avant toute nouvelle proposition.';
       }catch{if(active())status.textContent='Envoi non confirmé. Consultez le journal avant de recommencer.';}
       finally{busyCorrection=false;if(active()){sync();void loadHistory(0);}}
      });
      refreshHistory.addEventListener('click',()=>void loadHistory(0));prev.addEventListener('click',()=>void loadHistory(Math.max(0,page-30)));next.addEventListener('click',()=>void loadHistory(page+30));
      section.append(element('h4','Corrections pédagogiques'),element('p','Proposition pour une version future. Ne saisissez aucune information personnelle de pratiquant. Le dosage exige une proposition complète : texte et paramètres structurés.'),field,element('h5','Valeur actuelle'),before,element('h5','Valeur proposée'),after,dosageFields,element('h5','Justification'),reason,source,evidenceFields,confirmLabel,propose,status,element('h4','Journal des décisions'),refreshHistory,history,prev,next);
      dossierResult.append(section);void loadHistory();
     }
     openDossier.addEventListener('click',()=>void inspect(versionInput.value.trim(),referenceInput.value.trim()));
     dossierPanel.append(element('h4','Dossier pédagogique par exercice'),element('p','Consultez une fiche publiée, même sans retour terrain.'),versionLabel,referenceLabel,openDossier,dossierStatus,dossierResult);
     async function load(page){
      if(!live()||pending)return;pending=true;reload.disabled=previous.disabled=next.disabled=true;results.replaceChildren();notice.textContent='Chargement des retours…';
      try{
       const answer=await client.terrainAction(account.id,{offset:page});
       if(!live())return;
       if(answer.state!=='ready'){notice.textContent=answer.state==='rate-limited'?'Trop de demandes. Réessayez ultérieurement.':'Consultation indisponible.';return;}
       offset=page;
       const items=answer.review.items;
       notice.textContent=items.length?items.length+' retour(s) sur cette page, signalements prioritaires en premier.':'Aucun retour sur cette page.';
       for(const item of items){
        const card=element('article');card.className='workspace-detail';
        card.append(element('h4',show(item.reference)),element('p','Catalogue : '+show(item.version)),element('strong','Sécurité : '+show(item.safety)));
        const dl=element('dl');
        for(const [label,key] of [['Public','subgroup'],['Niveau','level'],['Pratiquants','participants'],['Réussites','successful'],['Séries','sets'],['Durée par série (s)','effortSeconds'],['Répétitions par série','repetitions'],['Qualité','quality'],['Difficulté','difficulty'],['Suggestion','suggestion']])dl.append(element('dt',label),element('dd',show(item[key])));
        const open=element('button','Ouvrir le dossier pédagogique');open.type='button';open.addEventListener('click',()=>{void inspect(item.version,item.reference);dossierPanel.scrollIntoView({block:'start'});});card.append(dl,open);results.append(card);
       }
       previous.disabled=offset===0;next.disabled=items.length!==30;
      }catch{if(live())notice.textContent='Impossible de confirmer la lecture des retours.';}
      finally{pending=false;if(live())reload.disabled=false;}
     }
     reload.addEventListener('click',()=>void load(0));previous.addEventListener('click',()=>void load(Math.max(0,offset-30)));next.addEventListener('click',()=>void load(offset+30));
     panel.append(element('h4','Observations terrain'),element('p','Les données détaillées des groupes de moins de cinq pratiquants sont masquées. Les signalements restent visibles. Aucune modification du catalogue depuis cette liste.'),reload,notice,results,previous,next,dossierPanel);
     void load(0);
     let reassessmentHold=null,onReassessmentHoldChange=()=>{};
     function invalidateOlderHold(version,reference,revision){
      if(reassessmentHold?.version===version&&reassessmentHold.reference===reference&&reassessmentHold.revision!==revision){reassessmentHold=null;onReassessmentHoldChange('Nouvelle révision de l’alerte : dossier précédent invalidé. Sélectionnez de nouveau l’alerte.');}
     }
     if(session?.terrainSafety===true){
      const safetyPanel=element('section');safetyPanel.className='workspace-detail';protectSwipeEditor(safetyPanel);
      const active=()=>live()&&safetyPanel.isConnected&&session?.terrainSafety===true;
      const safetyStatus=element('p');safetyStatus.setAttribute('role','status');
      const items=element('div');
      const refresh=element('button','Actualiser les alertes'),prev=element('button','Alertes précédentes'),next=element('button','Alertes suivantes');
      for(const b of [refresh,prev,next])b.type='button';
      let page=0,more=false,loading=false;
      const lock=()=>{refresh.disabled=loading;prev.disabled=loading||page===0;next.disabled=loading||!more;};
      async function loadSafety(offset){
       if(!active()||loading)return;
       loading=true;lock();items.replaceChildren();safetyStatus.textContent='Chargement des alertes…';
       try{
        const r=await client.terrainSafety(account.id,'list',{offset});
        if(!active())return;
        if(r.state!=='ready'){more=false;safetyStatus.textContent='Registre de sécurité indisponible.';return;}
        page=offset;more=r.safety.hasMore;
        safetyStatus.textContent=r.safety.items.length?r.safety.items.length+' blocage(s) sur cette page.':'Aucun blocage sur cette page.';
        for(const alert of r.safety.items){
         invalidateOlderHold(alert.version,alert.reference,alert.revision);
         const card=element('article');card.className='workspace-detail';
         card.append(element('h5',alert.name),element('p',alert.reference+' · '+alert.version+' · Révision '+alert.revision),
          element('strong',alert.state==='review-required'?'Revue de sécurité requise — publication bloquée':'Blocage maintenu après revue'));
         const open=element('button','Consulter la fiche signalée');open.type='button';open.addEventListener('click',()=>{void inspect(alert.version,alert.reference);dossierPanel.scrollIntoView({block:'start'});});card.append(open);
         if(alert.state==='hold-maintained')card.append(element('p','Justification : '+alert.reason));
         else{
          const reason=element('textarea');reason.maxLength=1000;reason.setAttribute('aria-label','Justification du maintien');reason.placeholder='Motif technique ou pédagogique, sans données personnelles';
          const confirmed=element('input');confirmed.type='checkbox';
          const label=element('label','Je confirme le maintien du blocage.');label.prepend(confirmed);
          const maintain=element('button','Enregistrer le maintien');maintain.type='button';
          const result=element('p');result.setAttribute('role','status');
          let attempted=false;
          function sync(){maintain.disabled=loading||attempted||!confirmed.checked||!reason.value.trim()||reason.value.trim().length>1000;}
          reason.addEventListener('input',sync);confirmed.addEventListener('change',sync);sync();
          maintain.addEventListener('click',async()=>{
           if(!active()||loading||maintain.disabled)return;
           if(!window.confirm('Confirmer le maintien de cette alerte ?'))return;
           attempted=true;loading=true;lock();sync();reason.disabled=confirmed.disabled=true;
           try{
            const r=await client.terrainSafety(account.id,'maintain',{version:alert.version,reference:alert.reference,revision:alert.revision,reason:reason.value.trim(),confirmed:true});
            if(!active())return;
            result.textContent=r.state==='ready'?'Maintien enregistré. Le blocage reste actif.':'Décision non confirmée. Actualisez le registre avant toute nouvelle tentative.';
           }catch{if(active())result.textContent='Décision non confirmée. Actualisez le registre.';}
           finally{loading=false;if(active())lock();}
          });
          card.append(reason,label,maintain,result);
         }
         if(session?.terrainCorrections===true){
          const choose=element('button','Préparer la réévaluation');choose.type='button';
          choose.addEventListener('click',()=>{if(!active()||loading)return;reassessmentHold={version:alert.version,reference:alert.reference,revision:alert.revision};onReassessmentHoldChange();safetyStatus.textContent='Alerte sélectionnée : '+alert.reference+'. Sélectionnez les corrections approuvées puis simulez le catalogue.';});
          const history=element('button','Historique des réévaluations');history.type='button';
          const historyPanel=element('div'),historyStatus=element('p');historyStatus.setAttribute('role','status');
          const historyPrev=element('button','Dossiers précédents'),historyNext=element('button','Dossiers suivants');
          historyPrev.type=historyNext.type='button';historyPrev.hidden=historyNext.hidden=true;
          let historyOffset=0,historyBusy=false;
          async function readHistory(offset){
           if(!active()||!card.isConnected||historyBusy)return;historyBusy=true;history.disabled=historyPrev.disabled=historyNext.disabled=true;historyPanel.replaceChildren();historyStatus.textContent='Lecture des dossiers…';
           try{
            const r=await client.terrainSafety(account.id,'history',{version:alert.version,reference:alert.reference,offset});
            if(!active()||!card.isConnected)return;
            if(r.state!=='ready'){historyStatus.textContent='Historique indisponible.';historyPrev.hidden=historyNext.hidden=true;return;}
            invalidateOlderHold(alert.version,alert.reference,r.history.holdRevision);
            historyOffset=offset;historyPrev.hidden=offset===0;historyNext.hidden=!r.history.hasMore;
            historyStatus.textContent=r.history.items.length?r.history.items.length+' dossier(s) · Révision actuelle '+r.history.holdRevision:'Aucun dossier enregistré.';
            for(const item of r.history.items){
             const d=item.dossier,entry=element('article');entry.className='workspace-detail';
             entry.append(element('strong',item.current?'Dossier lié à la révision actuelle':'Dossier historique / obsolète'),element('p','Révision '+item.revision+' · '+item.baseVersion+' → '+item.targetVersion),element('p','Empreinte : '+item.candidateHash),
              element('p',d.state==='ready-for-independent-review'?'Revue indépendante requise':'Réévaluation incomplète'),element('p','Risques : '+d.risk),element('p','Adaptations : '+d.mitigation),element('p','Publics : '+d.audiences.join(', ')),element('p','Incertitude : '+d.uncertainty));
             for(const [key,value] of Object.entries(d.technical))entry.append(element('p',key+' · '+value.state+' : '+value.rationale));
             for(const source of d.evidence)entry.append(element('p',source.sourceId+' · '+source.audience+' · '+source.relation+' · '+source.reading+' — '+source.locator+' : '+source.finding+' ; limites : '+source.limitations));
             entry.append(element('p','Points non résolus : '+(d.blockers.join(', ')||'Aucun déclaré')),element('p','Aucune autorisation de levée ni validation scientifique.'));
             historyPanel.append(entry);
            }
           }catch{if(active()&&card.isConnected)historyStatus.textContent='Lecture non confirmée.';}
           finally{historyBusy=false;if(active()&&card.isConnected)history.disabled=historyPrev.disabled=historyNext.disabled=false;}
          }
          history.addEventListener('click',()=>void readHistory(0));historyPrev.addEventListener('click',()=>void readHistory(Math.max(0,historyOffset-10)));historyNext.addEventListener('click',()=>void readHistory(historyOffset+10));
          card.append(choose,history,historyStatus,historyPanel,historyPrev,historyNext);
         }
         items.append(card);
        }
       }catch{if(active()){more=false;safetyStatus.textContent='Lecture des alertes non confirmée.';}}
       finally{loading=false;if(active()){lock();for(const e of items.querySelectorAll('textarea'))e.dispatchEvent(new Event('input'));}}
      }
      refresh.addEventListener('click',()=>void loadSafety(0));prev.addEventListener('click',()=>void loadSafety(Math.max(0,page-30)));next.addEventListener('click',()=>void loadSafety(page+30));
      safetyPanel.append(element('h4','Alertes de sécurité'),element('p','Le registre conserve les blocages indépendamment des retours personnels. La levée reste verrouillée.'),refresh,safetyStatus,items,prev,next);
      panel.append(safetyPanel);lock();
     }
     if(session?.terrainCorrections===true){
      const simulation=element('section');simulation.className='workspace-detail';protectSwipeEditor(simulation);
      const active=()=>live()&&simulation.isConnected&&session?.terrainCorrections===true;
      const selection=new Map();
      const state=element('p'),selectionStatus=element('p'),status=element('p');status.setAttribute('role','status');
      const listApproved=element('div'),previewResult=element('div'),holdStatus=element('p');
      const refresh=element('button','Actualiser les corrections approuvées'),prev=element('button','Page précédente'),next=element('button','Page suivante'),clear=element('button','Vider la sélection');
      const target=element('input');target.maxLength=80;target.autocomplete='off';
      const targetLabel=element('label','Nom de la version candidate');targetLabel.append(target);
      const run=element('button','Simuler sans publier');
      for(const b of [refresh,prev,next,clear,run])b.type='button';
      let base=null,offset=0,hasMore=false,loading=false;
      const controls=new Map();
      const fieldLabels={executionDescription:'Exécution',safety:'Point de sécurité',dosage:'Dosage',successCriteria:'Critère de réussite',easier:'Variante plus facile',harder:'Variante plus difficile',accessibility:'Accessibilité',restrictions:'Restrictions',objective:'Objectif'};
      const formatDosage=v=>v?v.dosageMode+' · '+(v.effortSeconds===null?'—':v.effortSeconds+' s')+' · '+(v.repetitions===null?'—':v.repetitions+' répétitions'):'Non renseigné';
      let previewGeneration=0;
      function invalidate(){previewGeneration++;previewResult.replaceChildren();status.textContent='';}
      onReassessmentHoldChange=(message)=>{invalidate();holdStatus.textContent=message||(reassessmentHold?'Alerte sélectionnée : '+reassessmentHold.reference+' · '+reassessmentHold.version+' · Révision '+reassessmentHold.revision:'Aucune alerte sélectionnée.');};onReassessmentHoldChange();
      function sync(){
       selectionStatus.textContent=selection.size+' correction(s) sélectionnée(s) — maximum 100.';
       refresh.disabled=loading;prev.disabled=loading||!base||offset===0;next.disabled=loading||!base||!hasMore;clear.disabled=loading||selection.size===0;
       target.disabled=loading;
       run.disabled=loading||!base||!selection.size||!/^[A-Za-z0-9_.-]{1,80}$/.test(target.value.trim())||target.value.trim()===base?.baseVersion||/^recette[-_]/i.test(target.value.trim());
       for(const [id,check] of controls){check.checked=selection.has(id);check.disabled=loading||(!check.checked&&selection.size>=100);}
      }
      async function loadApproved(page,reset=false){
       if(!active()||loading)return;
       loading=true;invalidate();sync();listApproved.replaceChildren();controls.clear();
       if(reset){base=null;selection.clear();}
       state.textContent='Chargement des propositions approuvées…';
       try{
        const r=await client.terrainCorrection(account.id,'approved',{offset:page});
        if(!active())return;
        if(r.state!=='ready'){base=null;selection.clear();state.textContent='Liste indisponible.';return;}
        const a=r.approved;
        if(base&&(a.baseVersion!==base.baseVersion||a.generation!==base.generation)){
         base=null;selection.clear();state.textContent='Le catalogue actif a changé. Actualisez la liste.';return;
        }
        offset=page;hasMore=a.hasMore;
        if(a.baseVersion===null){base=null;selection.clear();state.textContent='Aucun catalogue Taïso publié et journalisé.';return;}
        base={baseVersion:a.baseVersion,generation:a.generation,count:a.count};
        state.textContent='Version active : '+base.baseVersion+' · '+base.count+' exercices';
        if(!a.items.length)listApproved.append(element('p','Aucune correction approuvée sur cette page.'));
        for(const item of a.items){
         const card=element('article');card.className='workspace-detail';
         card.append(element('h5',item.name+' · '+(fieldLabels[item.field]||item.field)),element('p',item.reference),element('p','Avant : '+(item.beforeValue??'Champ absent')),element('p','Après : '+item.afterValue),element('p','Justification : '+item.reason),element('p','Décision : '+item.decisionReason));
         if(item.field==='dosage')card.append(element('p','Paramètres avant : '+formatDosage(item.beforeDosage)),element('p','Paramètres après : '+formatDosage(item.afterDosage)));
         if(item.field==='dosage'&&(!item.beforeDosage||!item.afterDosage)){
          card.append(element('p','Ancienne proposition textuelle : nouvelle proposition complète nécessaire.'));
         }else{
          const check=element('input');check.type='checkbox';const label=element('label','Inclure cette correction dans la simulation');label.prepend(check);controls.set(item.id,check);
          check.addEventListener('change',()=>{if(!active()||loading)return;if(check.checked&&selection.size<100)selection.set(item.id,item);else selection.delete(item.id);invalidate();sync();});
          card.append(label);
         }
         listApproved.append(card);
        }
       }catch{if(active()){base=null;selection.clear();state.textContent='Lecture des propositions non confirmée.';}}
       finally{loading=false;if(active())sync();}
      }
      refresh.addEventListener('click',()=>void loadApproved(0,true));prev.addEventListener('click',()=>void loadApproved(Math.max(0,offset-30)));next.addEventListener('click',()=>void loadApproved(offset+30));
      clear.addEventListener('click',()=>{if(!active()||loading)return;selection.clear();invalidate();sync();});
      target.addEventListener('input',()=>{invalidate();sync();});
      run.addEventListener('click',async()=>{
       if(!active()||run.disabled||loading||!base)return;
       const input={baseVersion:base.baseVersion,expectedGeneration:base.generation,targetVersion:target.value.trim(),proposalIds:[...selection.keys()].sort()};
       loading=true;invalidate();const requestedGeneration=previewGeneration;sync();status.textContent='Contrôle du catalogue complet…';
       try{
        const r=await client.terrainCorrection(account.id,'preview',input);
        if(!active()||requestedGeneration!==previewGeneration)return;
        if(r.state!=='ready'){status.textContent='Simulation refusée ou indisponible. Vérifiez la version active, les conflits et la conformité de toutes les fiches.';return;}
        const p=r.preview,modified=new Set(p.changes.map(c=>c.reference)).size;
        status.textContent='Contrôle structurel réussi. Aucune publication.';
        previewResult.append(element('h5','Version candidate : '+p.targetVersion),element('p','Catalogue complet : '+p.count+' exercices · '+modified+' concernés par les corrections · '+(p.count-modified)+' inchangés.'),element('p','Empreinte SHA-256 : '+p.hash));
        for(const c of p.changes){const card=element('article');card.className='workspace-detail';card.append(element('strong',c.reference+' · '+(fieldLabels[c.field]||c.field)),element('p','Avant : '+(c.beforeValue??'Champ absent')),element('p','Après : '+c.afterValue));if(c.field==='dosage')card.append(element('p','Paramètres avant : '+formatDosage(c.beforeDosage)),element('p','Paramètres après : '+formatDosage(c.afterDosage)));previewResult.append(card);}
        previewResult.append(element('p','Simulation en lecture seule. La conformité structurelle ne constitue pas une validation scientifique.'));
        if(p.safetyHold){
         previewResult.append(element('p','Publication bloquée : un signalement d’interruption concerne un exercice conservé dans le catalogue. Une revue de sécurité distincte est nécessaire.'));
         const hold=reassessmentHold?{...reassessmentHold}:null;
         const safetyFields=new Set(['executionDescription','safety','dosage','easier','harder','accessibility','restrictions','successCriteria']);
         if(hold&&p.changes.some(c=>c.reference===hold.reference&&safetyFields.has(c.field))&&session?.terrainSafety===true){
          const reviewPanel=element('section');reviewPanel.className='workspace-detail';protectSwipeEditor(reviewPanel);
          const isCurrent=()=>active()&&reviewPanel.isConnected&&session?.terrainSafety===true;
          const allControls=[],evidenceRows=[];
          function field(parent,label,{options,max=1000}={}){
           const control=element(options?'select':'textarea');control.setAttribute('aria-label',label);
           if(options){const placeholder=element('option','Choisir');placeholder.value='';control.append(placeholder);for(const [v,t] of options){const o=element('option',t);o.value=v;control.append(o);}}
           else control.maxLength=max;
           const wrapper=element('label',label);wrapper.append(control);parent.append(wrapper);allControls.push(control);return control;
          }
          reviewPanel.append(element('h5','Dossier de réévaluation de sécurité'),element('p',hold.reference+' · '+hold.version+' · Révision '+hold.revision),element('p','Candidat : '+p.targetVersion+' · '+p.hash),element('p','Saisissez uniquement des éléments techniques et scientifiques, sans données personnelles. Le dossier ne lève aucun blocage.'));
          const audienceChecks=[];
          for(const group of ['Gym douce','Training']){const c=element('input');c.type='checkbox';const label=element('label','Public évalué : '+group);label.prepend(c);reviewPanel.append(label);audienceChecks.push([group,c]);allControls.push(c);}
          const risk=field(reviewPanel,'Analyse des risques'),mitigation=field(reviewPanel,'Mesures correctives'),uncertainty=field(reviewPanel,'Incertitudes restantes');
          const technical={};
          for(const [key,label] of [['execution','Exécution'],['dosage','Dosage'],['progression','Progressivité'],['accessibility','Accessibilité'],['stopCriteria','Critères d’arrêt']]){
           const block=element('div');block.append(element('strong',label));reviewPanel.append(block);
           technical[key]={state:field(block,label+' — état',{options:[['reviewed','Examiné'],['unresolved','Non résolu']]}),rationale:field(block,label+' — justification')};
          }
          const evidenceContainer=element('div'),addEvidence=element('button','Ajouter une référence scientifique');addEvidence.type='button';
          reviewPanel.append(element('h6','Preuves examinées'),element('p','Utilisez les identifiants du registre affichés dans les dossiers pédagogiques. La relation et la lecture intégrale restent des déclarations à vérifier.'),evidenceContainer,addEvidence);
          function appendEvidence(){
           if(evidenceRows.length>=12)return;
           const block=element('article');block.className='workspace-detail';evidenceContainer.append(block);
           const row={sourceId:field(block,'Identifiant de source',{max:80}),audience:field(block,'Public de la preuve',{options:[['Gym douce','Gym douce'],['Training','Training']]}),locator:field(block,'Passage ou localisation',{max:250}),finding:field(block,'Résultat examiné'),limitations:field(block,'Limites de la preuve'),relation:field(block,'Relation avec l’exercice',{options:[['direct','Directe'],['indirect','Indirecte'],['contradictory','Contradictoire'],['not-applicable','Non applicable']]}),reading:field(block,'Lecture effectuée',{options:[['full-text','Texte intégral'],['summary-only','Résumé uniquement']]})};
           const remove=element('button','Retirer cette référence');remove.type='button';
           remove.addEventListener('click',()=>{if(attempted||!isCurrent()||evidenceRows.length<=1)return;evidenceRows.splice(evidenceRows.indexOf(row),1);block.remove();addEvidence.disabled=false;syncReview();});
           block.append(remove);evidenceRows.push(row);allControls.push(remove);addEvidence.disabled=evidenceRows.length>=12;syncReview();
          }
          const confirm=element('input');confirm.type='checkbox';const label=element('label','Je confirme cette réévaluation, sans autorisation de levée ni publication.');label.prepend(confirm);
          const save=element('button','Enregistrer la réévaluation');save.type='button';const result=element('p');result.setAttribute('role','status');
          let attempted=false;
          const complete=controls=>Object.values(controls).every(c=>c.value.trim());
          function syncReview(){save.disabled=attempted||!confirm.checked||!audienceChecks.some(([,c])=>c.checked)||![risk,mitigation,uncertainty].every(c=>c.value.trim())||!Object.values(technical).every(complete)||!evidenceRows.length||!evidenceRows.every(complete);}
          reviewPanel.addEventListener('input',syncReview);reviewPanel.addEventListener('change',syncReview);
          addEvidence.addEventListener('click',()=>{if(!attempted&&isCurrent())appendEvidence();});
          save.addEventListener('click',async()=>{
           if(!isCurrent()||save.disabled||loading)return;
           const values=object=>Object.fromEntries(Object.entries(object).map(([k,c])=>[k,c.value.trim()]));
           const review={holdRevision:hold.revision,candidateHash:p.hash,audiences:audienceChecks.filter(([,c])=>c.checked).map(([g])=>g),risk:risk.value.trim(),mitigation:mitigation.value.trim(),technical:Object.fromEntries(Object.entries(technical).map(([k,v])=>[k,values(v)])),evidence:evidenceRows.map(values),uncertainty:uncertainty.value.trim(),confirmed:true};
           attempted=true;loading=true;sync();syncReview();for(const control of [...allControls,confirm,addEvidence])control.disabled=true;
           try{
            const r=await client.terrainSafety(account.id,'reassess',{id:crypto.randomUUID(),version:hold.version,reference:hold.reference,selection:input,review});
            if(!isCurrent())return;
            if(r.state!=='ready'){result.textContent='Réévaluation non confirmée. Vérifiez la révision, le candidat, les publics et les références avant une nouvelle simulation.';return;}
            result.textContent='Réévaluation enregistrée. Blocage maintenu.';
            reviewPanel.append(element('p',r.reassessment.state==='ready-for-independent-review'?'Admissible à une revue indépendante.':'Dossier incomplet : '+r.reassessment.blockers.join(', ')),element('p','Consultez l’historique dans le registre des alertes.'));
           }catch{if(isCurrent())result.textContent='Enregistrement non confirmé. Consultez l’historique avant de recommencer.';}
           finally{loading=false;if(active())sync();}
          });
          reviewPanel.append(label,save,result);previewResult.append(reviewPanel);appendEvidence();
         }else previewResult.append(element('p','Sélectionnez une alerte dans le registre, puis simulez une correction de sécurité de cette fiche pour préparer sa réévaluation.'));
        }else if(session?.terrainPublication!==true||p.publicationAuthorized!==true){
         previewResult.append(element('p','Publication verrouillée : aucune autorisation serveur correspondant à cette simulation.'));
        }else{
         const final=element('section');final.className='workspace-detail';
         const versionConfirm=element('input');versionConfirm.maxLength=80;versionConfirm.autocomplete='off';
         const typedLabel=element('label','Saisir exactement la version candidate pour confirmer');typedLabel.append(versionConfirm);
         const reviewed=element('input');reviewed.type='checkbox';
         const reviewedLabel=element('label','Je confirme avoir examiné les corrections, leurs limites et leurs implications de sécurité.');reviewedLabel.prepend(reviewed);
         const consent=element('input');consent.type='checkbox';
         const consentLabel=element('label','Je confirme l’activation de cette version officielle pour les utilisateurs.');consentLabel.prepend(consent);
         const publish=element('button','Publier la version corrigée');publish.type='button';publish.disabled=true;
         const message=element('p');message.setAttribute('role','status');
         let attempted=false;
         const authorized=()=>active()&&final.isConnected&&session?.terrainPublication===true;
         function checkPublication(){publish.disabled=!authorized()||loading||attempted||versionConfirm.value!==p.targetVersion||!reviewed.checked||!consent.checked;}
         for(const control of [versionConfirm,reviewed,consent])control.addEventListener('input',checkPublication);
         publish.addEventListener('click',async()=>{
          if(publish.disabled||!authorized()||loading||attempted)return;
          if(!window.confirm('Confirmer la publication de '+p.targetVersion+' ('+p.count+' exercices) ?'))return;
          attempted=true;loading=true;sync();checkPublication();
          for(const control of [versionConfirm,reviewed,consent])control.disabled=true;
          message.textContent='Contrôle et transaction de publication…';
          try{
           const result=await client.terrainCorrection(account.id,'publish',{...input,expectedHash:p.hash,confirmed:true,confirmationVersion:versionConfirm.value,reviewConfirmed:true});
           if(!authorized())return;
           if(result.state!=='ready'){message.textContent='Publication non confirmée. Vérifiez le catalogue actif et le journal avant toute nouvelle tentative.';return;}
           const receipt=result.publication;
           message.textContent='Publication confirmée : '+receipt.version+' · '+receipt.count+' exercices · génération '+receipt.generation+'.';
           final.append(element('p','Ancienne version conservée : '+receipt.previousVersion),element('p','Empreinte : '+receipt.hash));
           base=null;selection.clear();state.textContent='Catalogue publié. Actualisez la liste des corrections.';
          }catch{if(authorized())message.textContent='Résultat non confirmé. Consultez le catalogue actif et le journal avant de recommencer.';}
          finally{loading=false;if(active()){sync();checkPublication();}}
         });
         final.append(element('h5','Confirmation finale de publication'),element('p','Le serveur vérifiera à nouveau la version active, la génération, les corrections approuvées et l’empreinte. Une autorisation exacte indépendante est nécessaire.'),typedLabel,reviewedLabel,consentLabel,publish,message);
         previewResult.append(final);
        }
       }catch{if(active()&&requestedGeneration===previewGeneration)status.textContent='Simulation non confirmée.';}
       finally{loading=false;if(active())sync();}
      });
      simulation.append(element('h4','Préparer une version corrigée'),element('p','Sélectionnez les propositions approuvées sur la version active. Cette opération ne crée aucune version.'),holdStatus,refresh,state,listApproved,prev,next,selectionStatus,clear,targetLabel,run,status,previewResult);
      panel.append(simulation);sync();
     }
    }
    if(key==='tests'){
     list.replaceWith(testCenterPanel(detail));detail.querySelector('p')?.replaceWith(element('p','Centre de recette isolée. Les tests techniques ne constituent pas une validation pédagogique.'));
    }
    if(key==='stats'){
     list.replaceWith(statisticsPanel(detail));detail.querySelector('p')?.replaceWith(element('p','Indicateurs agrégés de la plateforme, sans suivi individuel.'));
    }
    if(key==='maintenance'){
     detail.insertBefore(diagnosticsPanel(detail),list);detail.insertBefore(journalPanel(detail),list);
     detail.querySelector('p')?.replaceWith(element('p','Journal des comptes disponible en lecture seule. Les autres diagnostics restent à raccorder.'));
    }
    if(key==='accounts'){
     list.replaceWith(accountsPanel(detail));detail.querySelector('p')?.replaceWith(element('p','Consultation administrative des comptes Coach et Particulier. Aucune donnée privée de pratique.'));
    }
    if(key==='catalogue'){
     const block=element('section');block.className='workspace-detail';protectSwipeEditor(block);
     block.append(element('h3','Contrôle d’un fichier'),element('p','Analyse JSON ou Excel selon le modèle Judo ou Taïso. Le classeur Taïso provisoire reste réservé à la recette. Toute publication nécessite une confirmation distincte.'));
     const dl=element('label','Discipline');dl.htmlFor='import-discipline';
     const select=element('select');select.id='import-discipline';
     for(const [value,name] of [['taiso','Taïso'],['judo','Judo']]){const option=element('option',name);option.value=value;select.append(option);}
     const vl=element('label','Version du nouveau catalogue (Excel définitif)');vl.htmlFor='import-version';
     const version=element('input');version.id='import-version';version.type='text';version.maxLength=80;version.placeholder='2026-v1';
     const fl=element('label','Fichier JSON ou Excel (.xlsx)');fl.htmlFor='import-file';
     const file=element('input');file.id='import-file';file.type='file';file.accept='.json,.xlsx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
     const check=element('button','Analyser sans importer');check.type='button';check.disabled=true;
     const report=element('div');report.id='import-report';report.setAttribute('role','status');
     let generation=0;
     const live=()=>!busy&&workspaceIdentity===identity&&block.isConnected;
     function reset(){generation++;report.replaceChildren();check.disabled=!file.files?.length;}
     file.addEventListener('change',reset);select.addEventListener('change',reset);version.addEventListener('input',reset);
     check.addEventListener('click',async()=>{
      const selected=file.files?.[0],discipline=select.value;
      if(!live()||!selected)return;
      const run=++generation;check.disabled=true;report.replaceChildren(element('p','Analyse en cours…'));
      try{
       if(selected.size>4*1024*1024)throw Error('Fichier trop volumineux (4 Mio maximum).');
       let body;
       const excel=/\.xlsx$/i.test(selected.name);
       if(excel){
        const bytes=new Uint8Array(await selected.arrayBuffer()),chunks=[];
        for(let i=0;i<bytes.length;i+=16384)chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
        body={discipline,format:'xlsx-contract',version:version.value.trim(),base64:btoa(chunks.join(''))};
       }else if(/\.json$/i.test(selected.name))body={discipline,text:await selected.text()};
       else throw Error('Sélectionnez un fichier JSON ou XLSX.');

       if(!live()||run!==generation)return;
       const before=await client.session();
       if(!live()||run!==generation)return;
       if(before.state!=='signed-in'||before.account.id!==account.id||before.account.role!=='admin'){void refresh();return;}
       const response=await fetch(location.origin+'/api/admin/catalogue/analyze',{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{'Accept':'application/json','Content-Type':'application/json'},body:JSON.stringify(body)});
       if(response.status===401||response.status===403){if(live()&&run===generation)void refresh();return;}
       if(response.status===429)throw Error('Trop d’analyses. Réessayez plus tard.');
       if(excel&&response.status===503)throw Error('Analyse Excel indisponible : vérifiez la configuration serveur.');
       if(!response.ok)throw Error('Analyse indisponible.');
       const data=await response.json(),confirmed=await client.session();
       if(!live()||run!==generation)return;
       if(confirmed.state!=='signed-in'||confirmed.account.id!==account.id||confirmed.account.role!=='admin'){void refresh();return;}
       const a=data.analysis;
       if(data.ok!==true||typeof a?.valid!=='boolean')throw Error('Rapport invalide.');
       report.replaceChildren();
       if(!a.valid){
        report.append(element('h4','Fichier refusé'),element('p',String(a.errorCount)+' erreur(s). Aucune modification.'));
        const errors=element('ul');
        const labels={'invalid-xlsx':'Classeur hors contrat ou non conforme','invalid-headers':'En-têtes non conformes au modèle','invalid-version':'Version manquante ou invalide','empty-catalogue':'Aucune fiche renseignée','invalid-columns':'Nombre de colonnes invalide','required':'Champ obligatoire','positive-integer':'Entier positif hors limites ou invalide','invalid-sheet-type':'Type de fiche invalide','invalid-permanent-reference':'Référence pérenne invalide','invalid-level':'Niveau non reconnu','invalid-subgroup':'Sous-groupe non reconnu','invalid-mode':'Mode de dosage non autorisé','repetition-fields':'Renseigner uniquement les répétitions','duration-fields':'Renseigner uniquement la durée d’effort','alternative-fields':'Renseigner la durée et les répétitions','combined-fields':'Renseigner la durée et le plafond de répétitions','invalid-age':'Catégorie d’âge invalide','invalid-role':'Rôle pédagogique invalide','invalid-opposition':'Niveau d’opposition invalide','combined-age':'Mode combiné réservé aux Benjamins et plus','eveil-opposition':'Opposition inadaptée à l’Éveil','pre-poussin-opposition':'Opposition libre interdite en Pré-poussins','invalid-contract':'Version de contrat inconnue','invalid-discipline':'Discipline invalide','size-limit':'Taille dépassée','invalid-json':'JSON illisible','invalid-envelope':'Structure ou discipline incorrecte','row-limit':'Nombre de fiches hors limites','invalid-shape':'Structure de fiche incorrecte','invalid-text':'Texte absent ou invalide','duplicate-reference':'Référence en double','invalid-pedagogical-fields':'Champs pédagogiques manquants ou invalides'};
        for(const e of a.errors)errors.append(element('li',(e.row?'Fiche '+e.row:'Fichier')+' · '+e.field+' : '+(labels[e.code]||'Erreur de validation')));
        report.append(errors);
       }else{
        if(a.discipline!==discipline||(excel&&(a.publishable!==false||!((a.mode==='xlsx-recipe'&&discipline==='taiso'&&a.columns===22)||(a.mode==='xlsx-contract'&&a.contractVersion==='JSB-EXCEL-1'&&a.columns===(discipline==='taiso'?27:35))))))throw Error('Discipline ou rapport incohérent.');
        report.append(element('h4',excel?'Structure Excel conforme':'Structure conforme'),element('p','Version '+a.version+' · '+a.count+' fiche(s)'),element('p','Empreinte SHA-256 : '+a.hash));
        if(excel)report.append(element('p',a.columns+' colonnes · '+(a.columns*a.count)+' cellules'+(a.mode==='xlsx-recipe'?' restituées sans perte. Références temporaires — publication interdite.':' contrôlées. Contrat '+a.contractVersion+' — '+(a.confirmation?'confirmation distincte requise.':'analyse uniquement, publication interdite à ce stade.'))));
        const families=element('ul');for(const f of a.families)families.append(element('li',f.family+' : '+f.count));report.append(families);
        const sample=element('ul');for(const e of a.sample)sample.append(element('li',e.reference+' · '+e.name+' · '+e.family));
        report.append(element('h4','Aperçu des cinq premières fiches au maximum'),sample,element('p','Contrôle structurel uniquement. La validation pédagogique et la publication restent distinctes.'));
        const confirmation=a.confirmation;
        if(confirmation&&typeof confirmation.receipt==='string'&&Number.isSafeInteger(confirmation.expiresAt)&&(confirmation.previousVersion===null||typeof confirmation.previousVersion==='string')){
         const panel=element('section');panel.className='workspace-detail';
         panel.append(element('h4','Confirmer la publication'),element('p','Discipline : '+discipline+' · Version active : '+(confirmation.previousVersion??'Aucune')+' · Nouvelle version : '+a.version),element('p','Cette opération rend le nouveau catalogue accessible. Les anciennes versions sont conservées. La confirmation expire après 10 minutes.'));
         const attest=element('input');attest.type='checkbox';attest.id='publication-attestation';
         const attestLabel=element('label','Je confirme avoir vérifié pédagogiquement toutes les fiches et leurs conditions de sécurité.');attestLabel.htmlFor=attest.id;
         const line=element('div');line.append(attest,attestLabel);
         const typed=element('input');typed.id='publication-version';typed.type='text';typed.maxLength=80;
         const typedLabel=element('label','Saisir exactement la nouvelle version : '+a.version);typedLabel.htmlFor=typed.id;
         const publish=element('button','Publier le catalogue');publish.type='button';publish.disabled=true;
         function eligible(){publish.disabled=!attest.checked||typed.value!==a.version;}
         attest.addEventListener('change',eligible);typed.addEventListener('input',eligible);
         publish.addEventListener('click',async()=>{
          if(!live()||run!==generation||publish.disabled)return;
          publish.disabled=true;attest.disabled=true;typed.disabled=true;
          select.disabled=true;version.disabled=true;file.disabled=true;check.disabled=true;
          const state=element('p','Publication en cours…');panel.append(state);
          try{
           const before=await client.session();
           if(!live()||run!==generation)return;
           if(before.state!=='signed-in'||before.account.id!==account.id||before.account.role!=='admin'){void refresh();return;}
           const response=await fetch(location.origin+'/api/admin/catalogue/publish',{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{'Accept':'application/json','Content-Type':'application/json'},body:JSON.stringify({...body,receipt:confirmation.receipt,confirmed:attest.checked,confirmationVersion:typed.value})});
           if(!live()||run!==generation)return;
           if(response.status===401){void refresh();return;}
    if(response.status===403)throw Error('Accès refusé');
           if(response.status===409){state.textContent='Confirmation expirée ou catalogue modifié. Relancez l’analyse.';return;}
           if(response.status===400||response.status===429){state.textContent='Publication refusée. Relancez l’analyse avant toute nouvelle tentative.';return;}
           if(!response.ok)throw Error('Publication non confirmée');
           const result=await response.json(),p=result.publication;
           if(!live()||run!==generation)return;
           if(result.ok!==true||p?.discipline!==discipline||p.version!==a.version||p.hash!==a.hash||p.count!==a.count)throw Error('Confirmation incohérente');
           panel.replaceChildren(element('h4','Catalogue publié'),element('p',p.version+' · '+p.count+' fiches. Version précédente conservée.'));
          }catch{if(live()&&run===generation)state.textContent='Résultat non confirmé. Vérifiez le catalogue actif avant toute nouvelle tentative.';}
          finally{if(live()&&run===generation){select.disabled=false;version.disabled=false;file.disabled=false;check.disabled=!file.files?.length;}}
         });
         panel.append(line,typedLabel,typed,publish);report.append(panel);
        }

       }
      }catch(e){if(live()&&run===generation)report.replaceChildren(element('p',['Fichier trop volumineux (4 Mio maximum).','Trop d’analyses. Réessayez plus tard.','Le format Excel provisoire est réservé au Taïso.','Sélectionnez un fichier JSON ou XLSX.','Analyse Excel indisponible : vérifiez la configuration serveur.'].includes(e.message)?e.message:'Analyse indisponible. Vérifiez votre fichier et votre session.'));}
      finally{if(live()&&run===generation)check.disabled=!file.files?.length;}
     });
     const historyBlock=element('section');historyBlock.className='workspace-detail';
     const historyButton=element('button','Consulter l’historique');historyButton.type='button';
     const historyResult=element('div');historyResult.id='catalogue-history';historyResult.setAttribute('aria-live','polite');
     let historyRun=0,restoring=false;
     async function historyRequest(path,body){
      const response=await fetch(location.origin+'/api/admin/catalogue/'+path,{method:'POST',credentials:'same-origin',mode:'same-origin',referrer:location.origin+'/',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',headers:{'Accept':'application/json','Content-Type':'application/json'},body:JSON.stringify(body)});
      if(response.status===401||response.status===403){void refresh();throw Error('Session indisponible');}
      if(!response.ok)throw Error(response.status===409?'Le catalogue a changé. Rechargez l’historique.':'Opération non confirmée. Rechargez l’historique.');
      return response.json();
     }
     async function loadHistory(offset=0){
      if(!live()||restoring)return;
      const run=++historyRun,discipline=select.value;
      const current=()=>live()&&run===historyRun&&select.value===discipline;
      historyButton.disabled=true;historyResult.replaceChildren(element('p','Chargement des versions…'));
      try{
       const data=await historyRequest('history',{discipline,offset});
       if(!current())return;
       const h=data.history;
       if(data.ok!==true||h?.discipline!==discipline||!Array.isArray(h.versions)||!Array.isArray(h.restorations)||typeof h.generation!=='string')throw Error('Historique invalide');
       historyResult.replaceChildren(element('h4','Version active : '+(h.activeVersion??'Aucune')),element('p',h.total+' version(s) publiées'));
       if(!h.versions.length)historyResult.append(element('p','Aucune version enregistrée dans le journal.'));
       for(const entry of h.versions){
        const section=element('section');section.className='workspace-detail';
        section.append(element('h4',entry.version+(entry.version===h.activeVersion?' · Active':' · Archivée')),element('p',entry.count+' fiche(s) · '+new Date(Number(entry.publishedAt)).toLocaleString('fr-FR')),element('p','Empreinte : '+entry.hash));
        if(h.restoreEnabled===true&&h.activeVersion&&entry.version!==h.activeVersion&&(h.restoreTarget===undefined||(h.restoreTarget?.version===entry.version&&h.restoreTarget.hash===entry.hash))){
         const open=element('button','Préparer la restauration');open.type='button';
         open.addEventListener('click',()=>{
          if(!current()||restoring)return;
          open.remove();
          const warning=element('p','Réactiver '+entry.version+' à la place de '+h.activeVersion+'. Toutes les versions seront conservées.');
          const reason=element('textarea');reason.maxLength=500;reason.setAttribute('aria-label','Motif de restauration');reason.placeholder='Motif obligatoire';
          const typed=element('input');typed.type='text';typed.maxLength=80;typed.setAttribute('aria-label','Version à restaurer');typed.placeholder=entry.version;
          const confirm=element('button','Restaurer cette version');confirm.type='button';confirm.disabled=true;
          const eligible=()=>{confirm.disabled=restoring||!reason.value.trim()||typed.value!==entry.version;};
          reason.addEventListener('input',eligible);typed.addEventListener('input',eligible);
          confirm.addEventListener('click',async()=>{
           if(!current()||restoring||confirm.disabled)return;
           restoring=true;confirm.disabled=true;select.disabled=true;historyButton.disabled=true;
           try{
            const data=await historyRequest('restore',{discipline,targetVersion:entry.version,expectedVersion:h.activeVersion,expectedGeneration:h.generation,confirmationVersion:typed.value,confirmed:true,reason:reason.value});
            if(!current())return;
            if(data.ok!==true||data.restoration?.version!==entry.version||data.restoration.discipline!==discipline)throw Error('Résultat non confirmé. Rechargez l’historique.');
            reset();historyResult.replaceChildren(element('p','Version '+entry.version+' restaurée. Toutes les versions sont conservées.'));
           }catch(e){if(current())historyResult.replaceChildren(element('p',e.message));}
           finally{restoring=false;if(live()){select.disabled=false;historyButton.disabled=false;}}
          });
          section.append(warning,reason,typed,confirm);
         });
         section.append(open);
        }
        historyResult.append(section);
       }
       if(offset>0||offset+30<h.total){
        const prev=element('button','Précédent'),next=element('button','Suivant');prev.type=next.type='button';
        prev.disabled=offset===0;next.disabled=offset+30>=h.total;
        prev.addEventListener('click',()=>void loadHistory(Math.max(0,offset-30)));next.addEventListener('click',()=>void loadHistory(offset+30));historyResult.append(prev,next);
       }
       if(h.restorations.length){
        historyResult.append(element('h4','Dernières restaurations'));
        for(const e of h.restorations)historyResult.append(element('p',e.previousVersion+' → '+e.restoredVersion+' · '+new Date(Number(e.restoredAt)).toLocaleString('fr-FR')+' · '+e.reason));
       }
      }catch(e){if(current())historyResult.replaceChildren(element('p',e.message));}
      finally{if(current())historyButton.disabled=false;}
     }
     select.addEventListener('change',()=>{historyRun++;historyResult.replaceChildren();historyButton.disabled=false;});
     historyButton.addEventListener('click',()=>void loadHistory());
     historyBlock.append(element('h3','Historique des versions'),element('p','Sélectionnez la discipline ci-dessus. La restauration ne supprime aucune version.'),historyButton,historyResult);
     block.append(dl,select,vl,version,fl,file,check,report,historyBlock);detail.insertBefore(block,list);
    }
   });grid.append(button);
  }
  workspace.append(grid);window.scrollTo(0,0);if(focus)heading.focus({preventScroll:true});
 }
 home();
}

function paint(message){
 renderWorkspace();
 const entry=document.querySelector('#legal-entry');
 const visible=session?.state!=='signed-in';entry.hidden=!visible;
 if(!visible){entry.open=false;entry.querySelector('.legal-entry-content').replaceChildren();}
 const signedIn=session?.state==='signed-in';
 if(!signedIn&&!busy){settingsOpen=false;}
 accountTools.hidden=Boolean(signedIn&&!settingsOpen)||Boolean(busy&&!session&&!settingsOpen);
 form.hidden=Boolean(signedIn);

 fields.disabled=busy||!session||session.state==='signed-in';
 logout.hidden=session?.state!=='signed-in';logout.disabled=busy||logout.hidden;
 active.textContent=session?.state==='signed-in'?'Compte actif : '+label(session.account.role):session?.state==='signed-out'?'Aucun compte connecté':'Session non confirmée';
 refreshButton.disabled=busy||!client;
 status.textContent=message;
}
async function refresh(){
 if(busy){refreshPending=true;return;}
 // Preserve only a navigation key in memory, never account data, form contents or credentials.
 const previous=session?.state==='signed-in'?{id:session.account.id,page:workspace.querySelector('.jsb-nav [aria-current="page"]')?.dataset.navPage}:null;
 busy=true;session=null;clearSecrets();paint('Vérification de la session…');
 let message='Serveur indisponible. Connexion verrouillée.';
 try{
  do{
   refreshPending=false;
   session=await client.session();
  }while(refreshPending);
  message=session.state==='signed-in'?'Session vérifiée : '+label(session.account.role)+'.':'Connectez-vous à votre compte.';
 }catch{session=null;refreshPending=false;}
 finally{
  busy=false;paint(message);
  if(previous&&session?.state==='signed-in'&&session.account.id===previous.id&&previous.page&&previous.page!=='home'){
   workspace.querySelector('[data-nav-page="'+previous.page+'"]')?.click();
  }
 }
}
async function transition(operation){
 if(busy||!session)return;
 busy=true;paint('Vérification en cours…');
 try{
  const result=await operation();session=await client.session();
  if(result.ok)channel?.postMessage('session-changed');
  paint(result.ok?(session.state==='signed-in'?'Session vérifiée : '+label(session.account.role)+'.':'Vous êtes déconnecté.'):result.status===429?'Trop de tentatives. Réessayez plus tard.':'Identifiants incorrects ou accès refusé.');
 }catch{session=null;channel?.postMessage('session-changed');paint('État de session non confirmé. Accès verrouillé. Vérifiez la session.');}
 finally{clearSecrets();busy=false;paint(status.textContent);if(refreshPending){refreshPending=false;void refresh();}}
}
form.addEventListener('submit',e=>{e.preventDefault();if(fields.disabled)return;const email=document.querySelector('#email').value,password=document.querySelector('#password').value,mfaCode=document.querySelector('#mfa').value;clearSecrets();void transition(()=>client.login({email,password,mfaCode}));});
logout.addEventListener('click',()=>void transition(()=>client.logout()));
refreshButton.addEventListener('click',()=>{if(client&&!busy)void refresh()});
if(location.protocol!=='https:'||!navigator.locks){paint('Connexion désactivée : origine HTTPS et navigateur compatible requis.');}
else{client=createAuthClient({origin:location.origin,fetchImpl:fetch.bind(window),locks:navigator.locks,allowedRoles:["admin"]});if(typeof BroadcastChannel==='function'){try{channel=new BroadcastChannel('jsb-auth-session-v1');channel.onmessage=e=>{if(e.data==='session-changed')void refresh()};}catch{channel=null;}}
window.addEventListener('pageshow',e=>{if(e.persisted)void refresh()});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refresh()});void refresh();}

const legalEntry=document.querySelector('#legal-entry');
legalEntry.addEventListener('toggle',()=>{if(!legalEntry.open||legalEntry.hidden)return;const target=legalEntry.querySelector('.legal-entry-content');if(!target.firstChild)target.append(legalView({client,live:()=>legalEntry.open&&!legalEntry.hidden}));});
