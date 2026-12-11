/* JSB Manager — interactions tactiles communes (11/12/2026)
 *
 * Un seul contrôleur par liste, par délégation (les lignes sont rendues dans des boucles, sans hook par ligne) :
 *   - glisser-déposer : poignée [data-poignee] (immédiat, souris ou doigt) ou appui long sur la ligne (doigt) ;
 *     lignes [data-ordre="groupe"], réordonnées dans leur groupe ; flèches haut et bas sur la poignée au clavier ;
 *   - balayage horizontal : lignes [data-balayage="clé"], actions fournies par la configuration
 *     (gauche : balayer vers la gauche ; droite : balayer vers la droite) ; mode « page » pour tourner une page ;
 *   - message d'annulation (toast) et retours visuels ; respect de « réduire les animations ».
 * Les boutons existants restent la voie principale : les gestes sont des raccourcis.
 */
(function (root) {
  'use strict';
  var doc = root.document, api = { vibreur: null };
  function mouvementReduit() { try { return (doc && doc.documentElement.getAttribute('data-anim') === 'reduit') || !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  // Retour haptique : celui de l'application (réglage « vibrations », astuce iPhone) quand il est branché
  function vibrer(type) { try { if (api.vibreur) return api.vibreur(type === 'leger' ? 'selection' : type); if (root.navigator && root.navigator.vibrate) root.navigator.vibrate(type === 'succes' ? [14, 70, 14] : 6); } catch (e) {} }
  function champ(el) { return !!(el && el.closest && el.closest('input, select, textarea, [contenteditable="true"], .gn-dosage, .sd-controles, video')); }

  // ===== Calculs purs (testés) =====
  // Index d'arrivée d'un élément glissé : centre déplacé comparé aux centres des autres lignes
  function indexCible(rects, de, dy) {
    var c = rects[de].top + rects[de].height / 2 + dy, vers = de;
    for (var k = 0; k < rects.length; k++) {
      if (k === de) continue;
      var ck = rects[k].top + rects[k].height / 2;
      if (k < de && c < ck) { vers = Math.min(vers, k); }
      if (k > de && c > ck) { vers = Math.max(vers, k); }
    }
    return vers;
  }
  // Décalage de chaque ligne pendant le glissement (place libérée par l'élément déplacé)
  function decalages(rects, de, vers) {
    var out = rects.map(function () { return 0; }), pas = rects[de].height + ecart(rects, de);
    for (var k = 0; k < rects.length; k++) {
      if (de < vers && k > de && k <= vers) out[k] = -pas;
      if (de > vers && k >= vers && k < de) out[k] = pas;
    }
    return out;
  }
  function ecart(rects, i) {
    var a = rects[i], b = rects[i + 1] || rects[i - 1];
    if (!b) return 0;
    return Math.max(0, b.top > a.top ? b.top - (a.top + a.height) : a.top - (b.top + b.height));
  }
  // Nouvel ordre d'une liste après déplacement
  function deplacer(liste, de, vers) {
    var l = liste.slice();
    if (de < 0 || de >= l.length || vers < 0 || vers >= l.length || de === vers) return l;
    var x = l.splice(de, 1)[0]; l.splice(vers, 0, x); return l;
  }
  // Décision d'un balayage : seuil en distance ou vitesse
  function decisionBalayage(dx, largeur, vitesse) {
    var seuil = Math.max(70, Math.min(160, largeur * 0.35));
    if (Math.abs(dx) >= seuil || (Math.abs(dx) > 40 && Math.abs(vitesse) > 0.6)) return dx < 0 ? 'gauche' : 'droite';
    return '';
  }

  // ===== Message d'annulation =====
  var toastEl = null, toastMinuteur = null;
  function toast(texte, options) {
    options = options || {};
    if (!doc) return;
    if (!toastEl) {
      toastEl = doc.createElement('div'); toastEl.className = 'geste-toast'; toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
      doc.body.appendChild(toastEl);
    }
    clearTimeout(toastMinuteur);
    toastEl.textContent = '';
    var t = doc.createElement('span'); t.textContent = texte; toastEl.appendChild(t);
    if (options.action && options.onAction) {
      var b = doc.createElement('button'); b.type = 'button'; b.textContent = options.action;
      b.addEventListener('click', function () { cacher(); options.onAction(); });
      toastEl.appendChild(b);
    }
    toastEl.classList.remove('visible'); void toastEl.offsetWidth; toastEl.classList.add('visible');
    toastMinuteur = setTimeout(cacher, options.duree || 5000);
    function cacher() { if (toastEl) toastEl.classList.remove('visible'); }
  }

  // ===== Contrôleur d'une liste =====
  function installer(racine, lireConfig) {
    var geste = null, avalerClic = false, minuteurAvaler = null;
    function config() { return lireConfig() || {}; }
    function lignesDu(groupe) { return Array.prototype.slice.call(racine.querySelectorAll('[data-ordre]')).filter(function (el) { return el.getAttribute('data-ordre') === groupe; }); }
    function avaler() { avalerClic = true; clearTimeout(minuteurAvaler); minuteurAvaler = setTimeout(function () { avalerClic = false; }, 450); }

    // --- Glisser-déposer ---
    function demarrerGlisse(ligne, ev) {
      var groupe = ligne.getAttribute('data-ordre'), lignes = lignesDu(groupe), de = lignes.indexOf(ligne);
      if (de < 0 || lignes.length < 2) return false;
      annulerAppui();
      geste = { type: 'glisse', ligne: ligne, groupe: groupe, lignes: lignes, de: de, vers: de, y0: ev.clientY, sy0: root.scrollY || 0,
        rects: lignes.map(function (l) { var r = l.getBoundingClientRect(); return { top: r.top, height: r.height }; }), id: ev.pointerId };
      ligne.classList.add('geste-glisse'); racine.classList.add('geste-en-cours');
      lignes.forEach(function (l) { if (l !== ligne) l.classList.add('geste-decale'); });
      try { ligne.setPointerCapture(ev.pointerId); } catch (e) {}
      vibrer('leger');
      defiler();
      return true;
    }
    function bougerGlisse(ev) {
      var g = geste; g.yp = ev.clientY;
      var dy = ev.clientY - g.y0 + ((root.scrollY || 0) - g.sy0);
      g.ligne.style.transform = 'translateY(' + dy + 'px)';
      var vers = indexCible(g.rects, g.de, dy);
      if (vers !== g.vers) { g.vers = vers; vibrer('leger'); }
      var dec = decalages(g.rects, g.de, g.vers);
      g.lignes.forEach(function (l, k) { if (l !== g.ligne) l.style.transform = dec[k] ? 'translateY(' + dec[k] + 'px)' : ''; });
    }
    function defiler() {
      if (!geste || geste.type !== 'glisse') return;
      var y = geste.yp, h = root.innerHeight || 800, v = 0;
      if (y != null && y < 90) v = -Math.ceil((90 - y) / 6);
      else if (y != null && y > h - 90) v = Math.ceil((y - (h - 90)) / 6);
      if (v) { root.scrollBy(0, v); bougerGlisse({ clientY: geste.yp }); }
      geste.raf = root.requestAnimationFrame(defiler);
    }
    function finirGlisse(valider) {
      var g = geste; geste = null;
      if (g.raf) root.cancelAnimationFrame(g.raf);
      g.lignes.forEach(function (l) { l.style.transform = ''; l.classList.remove('geste-decale', 'geste-glisse'); });
      racine.classList.remove('geste-en-cours');
      avaler();
      if (valider && g.vers !== g.de) {
        var cfg = config();
        if (cfg.reordonner) cfg.reordonner(g.groupe, g.de, g.vers);
        vibrer('succes');
      }
    }

    // --- Balayage ---
    function actionsDe(ligne) {
      var cfg = config(), cle = ligne.getAttribute('data-balayage');
      return cfg.balayage ? cfg.balayage(cle, ligne) : null;
    }
    function enfants(ligne) { return Array.prototype.slice.call(ligne.children).filter(function (c) { return !c.classList.contains('geste-fond'); }); }
    function fondPour(g, dir) {
      var a = g.actions[dir];
      if (!g.fond) { g.fond = doc.createElement('div'); g.fond.className = 'geste-fond'; g.fond.setAttribute('aria-hidden', 'true'); g.ligne.appendChild(g.fond); }
      g.fond.setAttribute('data-sens', dir); g.fond.setAttribute('data-ton', a ? a.ton || '' : '');
      g.fond.textContent = a ? a.libelle : '';
    }
    function bougerBalayage(ev) {
      var g = geste, dx = ev.clientX - g.x0, dy = ev.clientY - g.y0;
      if (!g.decide) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { geste = null; return; }   // défilement vertical : on laisse faire
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        g.decide = true; annulerAppui(); g.ligne.classList.add('geste-balaye');
        try { g.ligne.setPointerCapture(ev.pointerId); } catch (e) {}
      }
      var dir = dx < 0 ? 'gauche' : 'droite';
      if (!g.actions[dir]) dx = dx / 6;                       // résistance s'il n'y a pas d'action de ce côté
      g.dx = dx; g.t1 = ev.timeStamp || Date.now(); g.v = (dx - (g.dxPrec || 0)) / Math.max(1, g.t1 - (g.tPrec || g.t0)); g.dxPrec = dx; g.tPrec = g.t1;
      if (!g.page) {
        fondPour(g, dir);
        var pret = !!g.actions[dir] && !!decisionBalayage(dx, g.largeur, 0);
        if (pret !== g.pret) { g.pret = pret; if (pret) vibrer('leger'); }
        g.fond.classList.toggle('pret', pret);
      }
      enfants(g.ligne).forEach(function (c) { c.style.transform = 'translateX(' + dx + 'px)'; });
    }
    function finirBalayage() {
      var g = geste; geste = null;
      if (!g.decide) return;
      avaler();
      var dir = decisionBalayage(g.dx || 0, g.largeur, g.v || 0), action = dir && g.actions[dir], doux = !mouvementReduit();
      var els = enfants(g.ligne);
      function remettre() {
        els.forEach(function (c) { c.style.transition = doux ? 'transform .18s ease' : ''; c.style.transform = ''; });
        setTimeout(function () { els.forEach(function (c) { c.style.transition = ''; }); if (g.fond && g.fond.parentNode) g.fond.parentNode.removeChild(g.fond); g.ligne.classList.remove('geste-balaye'); }, doux ? 200 : 0);
      }
      if (!action) { remettre(); return; }
      vibrer('succes');
      if (g.page) {
        // Page tournée : sortie d'un côté, l'action change le contenu, entrée de l'autre côté
        els.forEach(function (c) { c.style.transition = doux ? 'transform .16s ease, opacity .16s ease' : ''; c.style.transform = 'translateX(' + (dir === 'gauche' ? -1 : 1) * g.largeur * 0.4 + 'px)'; c.style.opacity = '0'; });
        setTimeout(function () {
          action.action();
          els.forEach(function (c) { c.style.transition = ''; c.style.transform = 'translateX(' + (dir === 'gauche' ? 1 : -1) * g.largeur * 0.3 + 'px)'; });
          void g.ligne.offsetWidth;
          els.forEach(function (c) { c.style.transition = doux ? 'transform .2s ease, opacity .2s ease' : ''; c.style.transform = ''; c.style.opacity = ''; });
          setTimeout(function () { els.forEach(function (c) { c.style.transition = ''; }); g.ligne.classList.remove('geste-balaye'); }, 220);
        }, doux ? 160 : 0);
        return;
      }
      els.forEach(function (c) { c.style.transition = doux ? 'transform .16s ease' : ''; c.style.transform = 'translateX(' + (dir === 'gauche' ? -1 : 1) * g.largeur + 'px)'; });
      setTimeout(function () { action.action(); remettre(); }, doux ? 170 : 0);
    }

    // --- Appui long (doigt) : saisir une ligne réordonnable ---
    var appui = null;
    function annulerAppui() { if (appui) { clearTimeout(appui.t); appui = null; } }

    function down(ev) {
      if (geste || ev.button > 0) return;
      var poignee = ev.target.closest && ev.target.closest('[data-poignee]');
      var ligneOrdre = ev.target.closest && ev.target.closest('[data-ordre]');
      if (poignee && ligneOrdre && racine.contains(ligneOrdre)) { ev.preventDefault(); demarrerGlisse(ligneOrdre, ev); return; }
      if (ev.pointerType === 'mouse' || champ(ev.target)) return;
      var ligne = ev.target.closest && ev.target.closest('[data-balayage]');
      if (ligne && racine.contains(ligne)) {
        var actions = actionsDe(ligne);
        if (actions && (actions.gauche || actions.droite)) {
          geste = { type: 'balayage', ligne: ligne, actions: actions, page: !!actions.page, x0: ev.clientX, y0: ev.clientY, t0: ev.timeStamp || Date.now(), largeur: ligne.getBoundingClientRect().width || 320 };
        }
      }
      if (ligneOrdre && racine.contains(ligneOrdre) && lignesDu(ligneOrdre.getAttribute('data-ordre')).length > 1) {
        appui = { x: ev.clientX, y: ev.clientY, t: setTimeout(function () {
          var p = appui; appui = null;
          if (geste && geste.decide) return;
          geste = null;
          demarrerGlisse(ligneOrdre, { clientY: p.y, pointerId: ev.pointerId });
        }, 450) };
      }
    }
    function move(ev) {
      if (appui && (Math.abs(ev.clientX - appui.x) > 8 || Math.abs(ev.clientY - appui.y) > 8)) annulerAppui();
      if (!geste) return;
      if (geste.type === 'glisse') { ev.preventDefault(); bougerGlisse(ev); }
      else bougerBalayage(ev);
    }
    function up(ev) {
      annulerAppui();
      if (!geste) return;
      if (geste.type === 'glisse') finirGlisse(ev.type !== 'pointercancel');
      else if (ev.type === 'pointercancel' && geste.decide) { geste.dx = 0; finirBalayage(); }
      else finirBalayage();
    }
    function touchmove(ev) { if (geste && (geste.type === 'glisse' || geste.decide)) ev.preventDefault(); }   // iPhone : pas de défilement pendant le geste
    function clic(ev) { if (avalerClic) { ev.stopPropagation(); ev.preventDefault(); avalerClic = false; } }
    function clavier(ev) {
      var poignee = ev.target.closest && ev.target.closest('[data-poignee]');
      if (!poignee || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
      var ligne = poignee.closest('[data-ordre]'); if (!ligne) return;
      var groupe = ligne.getAttribute('data-ordre'), lignes = lignesDu(groupe), de = lignes.indexOf(ligne), vers = de + (ev.key === 'ArrowUp' ? -1 : 1);
      ev.preventDefault();
      if (vers < 0 || vers >= lignes.length) return;
      var cle = poignee.getAttribute('data-poignee'), cfg = config();
      if (cfg.reordonner) cfg.reordonner(groupe, de, vers);
      root.requestAnimationFrame(function () { root.requestAnimationFrame(function () {
        var p = racine.querySelector('[data-poignee="' + (root.CSS && root.CSS.escape ? root.CSS.escape(cle) : cle) + '"]'); if (p) p.focus();
      }); });
    }
    racine.addEventListener('pointerdown', down);
    racine.addEventListener('pointermove', move);
    racine.addEventListener('pointerup', up);
    racine.addEventListener('pointercancel', up);
    racine.addEventListener('touchmove', touchmove, { passive: false });
    racine.addEventListener('click', clic, true);
    racine.addEventListener('keydown', clavier);
    racine.addEventListener('contextmenu', function (ev) { if (geste || appui) ev.preventDefault(); });
    return function () {
      annulerAppui();
      if (geste && geste.type === 'glisse') finirGlisse(false);
      racine.removeEventListener('pointerdown', down); racine.removeEventListener('pointermove', move); racine.removeEventListener('pointerup', up);
      racine.removeEventListener('pointercancel', up); racine.removeEventListener('touchmove', touchmove); racine.removeEventListener('click', clic, true); racine.removeEventListener('keydown', clavier);
    };
  }

  // Hook React : ref de rappel stable, contrôleur réinstallé si l'élément change, configuration toujours à jour
  function useGestes(config) {
    var R = root.React, cfg = R.useRef(config), st = R.useRef(null);
    cfg.current = config;
    if (!st.current) {
      var s = { el: null, off: null };
      s.ref = function (el) {
        if (s.el === el) return;
        if (s.off) s.off();
        s.el = el; s.off = el ? installer(el, function () { return cfg.current; }) : null;
      };
      st.current = s;
    }
    R.useEffect(function () { return function () { if (st.current.off) st.current.off(); st.current.off = null; st.current.el = null; }; }, []);
    return st.current.ref;
  }

  api.installer = installer; api.useGestes = useGestes; api.toast = toast; api.deplacer = deplacer; api.indexCible = indexCible; api.decalages = decalages; api.decisionBalayage = decisionBalayage; api.mouvementReduit = mouvementReduit;
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JSBInteractions = api;
})(typeof window !== 'undefined' ? window : globalThis);
