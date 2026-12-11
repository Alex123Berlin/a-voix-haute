'use strict';
// ---------- Le bouton retour du navigateur (et le glissé de retour de Safari) ----------
// 11 déc. 2026 (audit navigation G1, demande) : avant, ce bouton faisait sortir de l'app à chaque étape ; l'app ne connaissait que sa
// propre flèche. Désormais, il remonte d'un cran DANS l'app :
//   1. une fenêtre ouverte (aperçu du Word, « ⋯ », fiche, question « Supprimer ? »…) se ferme ;
//   2. sinon, une page ouverte par-dessus (« Retranscrire mon interview », « Obtenir un nouveau résumé », un choix) se referme ;
//   3. sinon, l'écran précédent s'affiche : l'interview → la liste ; Réglages › Logo → Réglages ; Réglages ou la liste → l'onglet
//      d'où l'on venait, puis l'Accueil ;
//   4. sur l'Accueil, le retour quitte l'app, comme avant… SAUF pendant un enregistrement, une transcription ou un résumé : l'app reste
//      ouverte, quoi qu'il arrive.
// Comment : l'app pose dans l'historique du navigateur autant d'étapes (history.pushState) qu'elle a de « crans » ouverts
// (profondeur) ; chaque retour en retire une (événement popstate) et l'app fait le geste de sa propre flèche (même code, mêmes règles).
// Sur l'iPhone, le glissé depuis le bord gauche de Safari est le même retour : même comportement.
{
  const TABS = ['welcome', 'home', 'settings'];
  // Un travail en cours que le retour ne doit jamais interrompre (enregistrement, micro qui s'ouvre, transcription, résumé).
  const occupe = () => !!(S.live || S.ready || (typeof Micro === 'object' && Micro.r && !Micro.r.closed) || (window.Reel && Reel.job)
    || (window.Resume && Resume.enCours) || (window.P16 && P16.attente && Object.keys(P16.attente).length));
  // Combien de « crans » sont ouverts au-dessus de l'Accueil.
  const profondeur = () => {
    const g = pageGauche(), R = window.P16R;
    let d = g === 'welcome' ? 0 : g === 'brand' || INTERVIEW(g) ? 2 : 1;
    if (BUREAU() && S.droite) d = Math.max(d, 1) + 1;   // Mac : l'interview ouverte à droite, par-dessus la liste
    if (R && R.refaire) d++;
    if (S.sheet) d++;
    if (S.del != null) d++;
    if (S.options) d++;
    return occupe() ? Math.max(d, 1) : d;
  };
  // Les onglets visités (Accueil, Interviews, Réglages), pour revenir à celui d'où l'on venait.
  const pile = []; let avantG = pageGauche(), enRetour = false;
  const suit = () => { const g = pageGauche(); if (g === avantG) return;
    if (!enRetour && TABS.includes(g) && TABS.includes(avantG)) pile.push(avantG);
    if (g === 'welcome') pile.length = 0; avantG = g; };
  // Un clic sur un bouton de l'app (le même chemin qu'un vrai doigt).
  const col = () => BUREAU() ? stage.querySelector(INTERVIEW(S.screen) && S.droite ? '[data-col="droite"]' : '[data-col="gauche"]') || stage : stage;
  const clic = (sel, ou) => { const b = (ou || col()).querySelector(sel); if (!b) return false; b.click(); return true; };
  const ferme = '[data-act="p16RfNon"],[data-act="resRetour"],[data-act="bkClose"]';
  const recule = () => {
    if (S.saisie && typeof finSaisie === 'function') finSaisie(false);
    if (S.sheet) { S.sheet = null; return draw(); }
    if (S.del != null) { S.del = null; return draw(); }
    if (S.options) { S.options = false; return draw(); }
    // Mac : l'interview de droite d'abord (même si l'on agissait à gauche).
    const droite = BUREAU() ? S.droite && stage.querySelector('[data-col="droite"]') : null;
    const page = BUREAU() ? (droite ? S.droite : pageGauche()) : S.screen, zone = BUREAU() ? droite || stage.querySelector('[data-col="gauche"]') || stage : stage;
    if (INTERVIEW(page)) return clic(ferme, zone) || clic('.nav [aria-label="Retour"]', zone) || clic('.tabs [data-go="home"]', zone) || clic('[data-go="home"]', zone);
    if (page === 'welcome') return;   // l'Accueil : rien (le navigateur quitte l'app, sauf travail en cours)
    if (TABS.includes(page)) { let p; while (pile.length && ((p = pile.pop()) === page)) p = undefined;
      return clic(`.tabs [data-go="${p || 'welcome'}"]`, zone); }
    return clic('.nav [aria-label="Retour"]', zone) || clic('.tabs [data-go="welcome"]', zone);
  };
  let h = (history.state && history.state.avh) || 0, ignore = 0;
  const accorde = () => { const d = profondeur();
    if (d > h) { while (h < d) history.pushState({ avh: ++h }, ''); }
    else if (d < h && !ignore) { ignore++; const n = d - h; h = d; history.go(n); } };
  addEventListener('popstate', e => {
    const n = (e.state && e.state.avh) || 0;
    if (ignore) { ignore--; h = n; return accorde(); }
    const pas = h - n; h = n;
    if (pas > 0) { enRetour = true; try { for (let k = 0; k < pas; k++) recule(); } catch (x) { console.error(x); } finally { enRetour = false; } }
    accorde();
  });
  const avant = draw; draw = (...a) => { const out = avant(...a); try { suit(); if (!enRetour) accorde(); } catch (x) { console.error(x); } return out; };
  window.Retour = { recule, profondeur, occupe };
  accorde();
}

// ---------- Deux transcriptions à la fois (audit navigation G3) ----------
// 11 déc. 2026 : l'app ne fait qu'un calcul à la fois (startJob / transcribeOnline arrêtent le précédent). Lancer une deuxième transcription
// annulait donc la première sans un mot. Désormais, une question le dit avant : « Attendre » (rien ne change) ou « Arrêter l'autre et lancer ».
{
  const autre = rec => Reel.job && rec && Reel.job.id !== rec.id ? DATA.find(d => d.rec && d.rec.id === Reel.job.id) || null : null;
  const LANCE = ['p16go', 'p16RfGo', 'lancer'];
  let suite = null, passe = false;
  const avant = Reel.action;
  Reel.action = (a, el, i) => {
    if (a === 'navOccupeOui') { const s = suite; suite = null; S.sheet = null; if (!s) { draw(); return true; }
      passe = true; try { return Reel.action(s.a, s.el, s.i); } finally { passe = false; } }
    if (LANCE.includes(a) && !passe) {
      const rec = current(), R = window.P16R, refaitResume = a === 'p16RfGo' && R && R.refaire && R.refaire.t === 'r';
      const pret = a !== 'p16go' || (rec && rec.combien);   // sans nombre de personnes, l'app le demande d'abord (rien ne part)
      const d = pret && !refaitResume ? autre(rec) : null;
      if (d) { suite = { a, el: { dataset: { ...(el && el.dataset) } }, i }; S.sheet = { t: 'navOccupe', titre: d[1] || 'Une autre interview' }; draw(); return true; }
    }
    return avant(a, el, i);
  };
  const avantSheet = sheet;
  sheet = function () { const k = S.sheet;
    if (!k || k.t !== 'navOccupe') return avantSheet();
    return fenetre(`<h2>Une transcription est en cours</h2><p class="mut" style="margin:8px 0 16px">« ${esc(k.titre)} » est en train d’être transcrite. Si vous lancez celle-ci maintenant, l’autre s’arrête.</p><button class="btn soft" data-act="close2">Attendre</button><button class="btn red" data-act="navOccupeOui" style="margin-top:8px">Arrêter l’autre et lancer</button>`); };
}

// ---------- Après une suppression : « Interview supprimée — Annuler » (audit navigation G9) ----------
// 11 déc. 2026 : une interview supprimée (liste, interview, enregistrement) va 30 minutes dans la Corbeille (moteur/ecrans.js). Avant, rien
// ne proposait de revenir en arrière sur le moment : il fallait savoir aller dans Réglages › Interviews supprimées. Un message de 7 s,
// juste au-dessus de la barre du bas, porte « Annuler » (le même geste que « Récupérer » des Réglages : goneBack).
{
  const DUREE = 7000;
  const plusRecente = () => Corbeille.list.reduce((m, g) => Math.max(m, g.at), 0);
  let vu = plusRecente(), message = null, minuterie = 0;
  const pose = () => {
    document.querySelectorAll('.nav-annule').forEach(e => e.remove());
    if (!message || Date.now() > message.fin || !Corbeille.list.some(g => g.at === message.at)) { message = null; return; }
    const col = BUREAU() ? stage.querySelector('[data-col="gauche"]') : stage, scr = col && col.querySelector('.screen'); if (!scr) return;
    const barre = scr.querySelector(':scope>nav.tabs, :scope .tabs'), sb = scr.getBoundingClientRect();
    const bas = barre ? Math.round(sb.bottom - barre.getBoundingClientRect().top + 10) : 20;
    scr.insertAdjacentHTML('beforeend', `<div class="nav-annule" role="status" style="bottom:${bas}px"><span>${esc(message.titre)} : supprimée</span><button data-act="goneBack" data-at="${message.at}">Annuler</button></div>`);
  };
  const avant = draw; draw = (...a) => { const out = avant(...a);
    try { const n = plusRecente();
      if (n > vu) { const g = Corbeille.list.find(x => x.at === n); message = { at: n, titre: g && g.d ? g.d[1] : 'Interview', fin: Date.now() + DUREE };
        clearTimeout(minuterie); minuterie = setTimeout(() => { message = null; draw(); }, DUREE + 50); }
      vu = Math.max(vu, n); pose(); } catch (x) { console.error(x); }
    return out; };
  document.head.insertAdjacentHTML('beforeend', `<style id="nav-annule">
.nav-annule{position:absolute;left:16px;right:16px;z-index:40;display:flex;align-items:center;gap:10px;padding:10px 10px 10px 16px;border-radius:14px;background:#221C18;color:#fff;font-size:14px;font-weight:600;box-shadow:0 10px 24px rgba(0,0,0,.3)}
.nav-annule span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nav-annule button{flex:none;min-height:36px;padding:0 14px;border-radius:10px;border:1.5px solid #fff;background:transparent;color:#fff;font:inherit;font-weight:700}
</style>`);
}

// ---------- Échap sur le Mac (audit navigation G7, G9, G11) ----------
// 11 déc. 2026 : Échap fermait déjà les fenêtres (prototype.html). Désormais, sans fenêtre ouverte, il répond aussi « Garder » à la question
// « Supprimer cette interview ? » de la liste, referme les pages « Retranscrire » / « Nouveau résumé », et vide la recherche en cours.
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || S.sheet || S.saisie || e.defaultPrevented) return;
  const t = e.target, champ = t && (t.id === 'find' || t.id === 'q') ? t : null;
  if (champ && champ.value) { e.preventDefault(); champ.value = ''; champ.dispatchEvent(new Event('input', { bubbles: true })); return; }
  if (S.del != null) { e.preventDefault(); S.del = null; draw(); const b = document.querySelector('.story [data-act="open"]'); if (b) b.focus(); return; }
  const R = window.P16R; if (R && R.refaire) { e.preventDefault(); Reel.action('p16RfNon', null, 0); }
});

// ---------- Le Mac au clavier (audit navigation G11) ----------
// 11 déc. 2026 : après Entrée sur une interview, un onglet ou un bouton qui change d'écran, le focus était perdu (Tab repartait du haut et
// retraversait toute la liste). Désormais, au clavier seulement (jamais au doigt : sur l'iPhone, cela ouvrirait le clavier) :
//   - le focus va au premier élément du nouvel écran (dans la colonne où l'on agit) ;
//   - dans une fenêtre ouverte, Tab reste dans la fenêtre ;
//   - ← et → passent d'un onglet à l'autre (Transcription | Résumé) ;
//   - le champ de recherche montre un contour quand il a le focus.
{
  let clavier = false;
  addEventListener('keydown', e => { if (['Tab', 'Enter', ' ', 'Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) clavier = true; }, true);
  addEventListener('pointerdown', () => { clavier = false; }, true);
  const FOCUS = 'button:not([disabled]):not([tabindex="-1"]),input:not([type=hidden]):not([disabled]),[tabindex="0"],a[href]';
  const visible = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length) && getComputedStyle(e).visibility !== 'hidden';
  let avantCle = '';
  const cle = () => `${pageGauche()}|${BUREAU() ? S.droite || '' : ''}|${S.cur}|${window.P16R && P16R.refaire ? 'rf' : ''}`;
  const avant = draw; draw = (...a) => { const out = avant(...a);
    try { const k = cle(), change = k !== avantCle; avantCle = k;
      const perdu = !document.activeElement || document.activeElement === document.body || !document.contains(document.activeElement);
      if (clavier && change && perdu && !S.sheet) {
        const zone = (BUREAU() && INTERVIEW(S.screen) ? stage.querySelector('[data-col="droite"] .screen') : null) || (BUREAU() ? stage.querySelector('[data-col="gauche"] .screen') : stage.querySelector('.screen')) || stage;
        const f = [...zone.querySelectorAll(FOCUS)].find(e => visible(e) && !e.closest('.nav') && !e.closest('.tabs'));
        if (f) f.focus({ preventScroll: true });
      } } catch (x) { console.error(x); }
    return out; };
  document.addEventListener('keydown', e => {
    if (e.key === 'Tab') { const d = document.querySelector('.sheet [role="dialog"]'); if (!d) return;
      const L = [...d.querySelectorAll(FOCUS)].filter(visible); if (!L.length) return;
      const i = L.indexOf(document.activeElement);
      if (i < 0) { e.preventDefault(); (e.shiftKey ? L[L.length - 1] : L[0]).focus(); }
      else if (!e.shiftKey && i === L.length - 1) { e.preventDefault(); L[0].focus(); }
      else if (e.shiftKey && i === 0) { e.preventDefault(); L[L.length - 1].focus(); }
      return; }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.target && e.target.matches && e.target.matches('[role="tab"][data-act="p16Onglet"]')) {
      const L = [...e.target.closest('[role="tablist"]').querySelectorAll('[role="tab"]')], i = L.indexOf(e.target), n = L[(i + (e.key === 'ArrowRight' ? 1 : -1) + L.length) % L.length];
      if (n && n !== e.target) { e.preventDefault(); const v = n.dataset.v; n.click(); const m = document.querySelector(`[role="tab"][data-act="p16Onglet"][data-v="${v}"]`); if (m) m.focus(); } }
  });
  document.head.insertAdjacentHTML('beforeend', '<style id="nav-clavier">.find:focus-within,.search:focus-within{box-shadow:0 0 0 2px var(--acc)}</style>');
}

// ---------- Les messages de l'écran de résultat, juste au-dessus des boutons du bas (audit navigation F2) ----------
// 11 déc. 2026 : « Noms enregistrés », « Word remis… » s'affichaient en haut, sur la flèche de retour et la recherche, pendant 3,5 s.
// Ils sont posés 10 px au-dessus du premier bloc du bas (boutons, sinon la barre d'onglets), comme les fenêtres.
{
  const pose = () => document.querySelectorAll('.screen>.p16r-toast').forEach(t => {
    const scr = t.parentElement, b = scr.querySelector(':scope>.p16r-pied, :scope>.pied, :scope>.findepage, :scope>nav.tabs'); if (!b) return;
    t.style.top = 'auto'; t.style.bottom = Math.round(scr.getBoundingClientRect().bottom - b.getBoundingClientRect().top + 10) + 'px'; t.style.animation = 'none'; });
  const avant = draw; draw = (...a) => { const out = avant(...a); try { pose(); } catch (x) { console.error(x); } return out; };
}
