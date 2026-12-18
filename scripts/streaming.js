/* Jellyfin Streaming theme — https://github.com/XatgXV/jellyfin-theme (MIT) */
/* Jellyfin « Streaming » — éléments ajoutés (v1.0)
   À coller dans : Tableau de bord > Plugins > JavaScript Injector > Add Script
   - Bannière « À la une » sur l'accueil (rotation automatique)
   - Accueil : rangées thématiques (suggestions, mieux notés, genres, sagas, années 90/2000, séries)
   - Bibliothèques : vues en onglets, pastilles de genres
   - Vue Genres : tuiles avec image, collections et studios
   - Fiche film : grande image, logo, extrait vidéo de 40 s en fond (sans son par défaut)
   Rien n'est modifié sur le serveur : le script lit seulement la bibliothèque. */
(function () {
  'use strict';
  if (window.__stStreaming) return; window.__stStreaming = true;

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = () => window.ApiClient;
  const uid = () => api().getCurrentUserId();
  const sid = () => api().serverId();
  const activePage = () => $('.mainAnimatedPage:not(.hide)') || document;
  const hashParam = (k) => new URLSearchParams((location.hash.split('?')[1] || '')).get(k);
  const img = (id, type, tag, w) => api().getImageUrl(id, { type, tag, maxWidth: w, quality: 85 });
  const dur = (t) => { if (!t) return ''; const m = Math.round(t / 6e8); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  const go = (h) => { location.hash = h; };
  const cache = {};

  /* ---------- Bannière « À la une » ---------- */
  let heroTimer = null;
  async function hero() {
    const tab = $('.pageTabContent.is-active[data-index="0"] .homeSectionsContainer', activePage()) ||
                $('.homeSectionsContainer', activePage());
    if (!tab || !/^#\/home/.test(location.hash) || tab.parentElement.querySelector('.st-hero')) return;
    const box = document.createElement('section');
    box.className = 'st-hero';
    tab.parentElement.insertBefore(box, tab);
    const items = cache.hero || (cache.hero = (await api().getItems(uid(), {
      IncludeItemTypes: 'Movie,Series', Recursive: true, SortBy: 'DateCreated', SortOrder: 'Descending',
      ImageTypes: 'Backdrop', Limit: 8, Fields: 'Overview,Genres,ProductionYear,OfficialRating,CommunityRating,RunTimeTicks,ChildCount',
      IsPlayed: false
    })).Items);
    if (!items.length) { box.remove(); return; }
    box.innerHTML = items.map((it, i) => {
      const logo = it.ImageTags && it.ImageTags.Logo;
      const meta = [it.ProductionYear, it.Type === 'Series' ? (it.ChildCount ? `${it.ChildCount} saison${it.ChildCount > 1 ? 's' : ''}` : 'Série') : dur(it.RunTimeTicks), (it.Genres || []).slice(0, 2).join(' · ')].filter(Boolean).join(' · ');
      return `<div class="st-hero-slide${i === 0 ? ' is-on' : ''}" style="background-image:url('${img(it.Id, 'Backdrop', it.BackdropImageTags[0], 1920)}')">
        <div class="st-hero-shade"></div>
        <div class="st-hero-body">
          <span class="st-hero-kicker">À la une</span>
          ${logo ? `<img class="st-hero-logo" alt="${esc(it.Name)}" src="${img(it.Id, 'Logo', logo, 700)}">` : `<h1 class="st-hero-title">${esc(it.Name)}</h1>`}
          <p class="st-hero-meta">${esc(meta)}${it.CommunityRating ? ` · <span class="st-star">★</span> ${it.CommunityRating.toFixed(1)}` : ''}</p>
          <p class="st-hero-overview">${esc(it.Overview || '')}</p>
          <div class="st-hero-actions">
            <button is="emby-button" class="st-btn st-btn-play" data-id="${it.Id}" data-act="play"><span class="material-icons" aria-hidden="true">play_arrow</span>Lecture</button>
            <button is="emby-button" class="st-btn st-btn-ghost" data-id="${it.Id}" data-act="info"><span class="material-icons" aria-hidden="true">info</span>Détails</button>
          </div>
        </div></div>`;
    }).join('') + `<div class="st-hero-dots">${items.map((_, i) => `<button class="st-dot${i === 0 ? ' is-on' : ''}" data-i="${i}" aria-label="Diapositive ${i + 1}"></button>`).join('')}</div>`;
    let cur = 0;
    const show = (n) => {
      const s = box.querySelectorAll('.st-hero-slide'), d = box.querySelectorAll('.st-dot');
      s[cur].classList.remove('is-on'); d[cur].classList.remove('is-on');
      cur = (n + s.length) % s.length; s[cur].classList.add('is-on'); d[cur].classList.add('is-on');
    };
    clearInterval(heroTimer); heroTimer = setInterval(() => { if (document.body.contains(box)) { if (!window.__stHeroHold) show(cur + 1); } else clearInterval(heroTimer); }, 8000);
    box.addEventListener('click', (e) => {
      const dot = e.target.closest('.st-dot'); if (dot) { show(+dot.dataset.i); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      go(`#/details?id=${b.dataset.id}&serverId=${sid()}`);
      if (b.dataset.act === 'play') {
        let n = 0; const t = setInterval(() => { const p = $('.mainAnimatedPage:not(.hide) .mainDetailButtons .btnPlay:not(.hide)'); if (p || ++n > 30) { clearInterval(t); p && p.click(); } }, 200);
      }
    });
  }

  /* ---------- Accueil : rangées thématiques (façon plateforme de streaming) ---------- */
  const card = (it) => {
    const tag = it.ImageTags && it.ImageTags.Primary;
    return `<a class="st-card" href="#/details?id=${it.Id}&serverId=${sid()}" title="${esc(it.Name)}">
      <span class="st-card-img">${tag ? `<img loading="lazy" alt="" src="${img(it.Id, 'Primary', tag, 320)}">` : ''}${it.UserData && it.UserData.Played ? '<span class="st-card-seen material-icons" aria-label="Vu">check</span>' : ''}</span>
      <span class="st-card-title">${esc(it.Name)}</span><span class="st-card-sub">${esc(it.ProductionYear || '')}</span></a>`;
  };
  const q = (extra) => api().getItems(uid(), Object.assign({ Recursive: true, IncludeItemTypes: 'Movie,Series', ImageTypes: 'Primary', Limit: 20, Fields: 'ProductionYear' }, extra)).then(r => r.Items).catch(() => []);
  async function homeRows() {
    if (!/^#\/home/.test(location.hash)) return;
    const sec = $('.homeSectionsContainer', activePage());
    if (!sec || !sec.querySelector('.verticalSection') || sec.parentElement.querySelector('.st-rows')) return;
    const wrap = document.createElement('div'); wrap.className = 'st-rows';
    sec.after(wrap);
    if (!cache.rows) {
      const views = (await api().getUserViews({}, uid())).Items;
      const mlib = (views.find(v => v.CollectionType === 'movies') || {}).Id;
      const g = mlib ? (await genres(mlib)).filter(x => x.MovieCount >= 6).sort((a, b) => b.MovieCount - a.MovieCount).slice(0, 5) : [];
      const defs = [
        { t: 'Suggestions pour toi', p: q({ SortBy: 'Random', IsPlayed: false }) },
        { t: 'Les mieux notés', p: q({ SortBy: 'CommunityRating', SortOrder: 'Descending', MinCommunityRating: 7.5 }) },
        ...g.map(x => ({ t: x.Name, href: `#/list?genreId=${x.Id}&parentId=${mlib}&serverId=${sid()}`, p: q({ IncludeItemTypes: 'Movie', GenreIds: x.Id, SortBy: 'Random' }) })),
        { t: 'Sagas et collections', p: q({ IncludeItemTypes: 'BoxSet', SortBy: 'SortName' }) },
        { t: 'Nostalgie : les années 90', p: q({ IncludeItemTypes: 'Movie', Years: '1990,1991,1992,1993,1994,1995,1996,1997,1998,1999', SortBy: 'Random' }) },
        { t: 'Pépites des années 2000', p: q({ IncludeItemTypes: 'Movie', Years: '2000,2001,2002,2003,2004,2005,2006,2007,2008,2009', SortBy: 'Random' }) },
        { t: 'Séries à dévorer', p: q({ IncludeItemTypes: 'Series', SortBy: 'Random' }) }
      ];
      const lists = await Promise.all(defs.map(d => d.p));
      cache.rows = defs.map((d, i) => ({ t: d.t, href: d.href, items: lists[i] })).filter(r => r.items.length >= 4);
    }
    wrap.innerHTML = cache.rows.map(r => `<section class="st-row"><h2 class="sectionTitle">${r.href ? `<a href="${r.href}">${esc(r.t)} <span class="material-icons" aria-hidden="true">chevron_right</span></a>` : esc(r.t)}</h2>
      <div class="st-row-wrap"><button type="button" class="st-arrow st-prev is-off" aria-label="Précédent"><span class="material-icons" aria-hidden="true">chevron_left</span></button><div class="st-row-scroll">${r.items.map(card).join('')}</div><button type="button" class="st-arrow st-next" aria-label="Suivant"><span class="material-icons" aria-hidden="true">chevron_right</span></button></div></section>`).join('');
  }

  /* ---------- Accueil : on masque « Mes médias » (Films et Séries sont déjà dans la barre du haut) ---------- */
  function hideMyMedia() {
    document.querySelectorAll('.homeSectionsContainer .verticalSection:not(.st-hidden)').forEach(sec => {
      const t = sec.querySelector('.sectionTitle');
      if (t && /^(Mes médias|My Media)$/i.test(t.textContent.trim())) sec.classList.add('st-hidden');
    });
  }

  /* ---------- Fiche film / épisode : grande image + extrait vidéo en fond (façon Netflix) ----------
     L'extrait démarre au milieu du film (au début d'un chapitre entre 30 % et 60 % si le film en a),
     dure 40 secondes, sans le son (bouton pour l'activer), puis revient sur l'image.
     Il n'est pas compté comme visionnage. Pour le couper : localStorage.stPreview = 'off'. */
  const PREVIEW_SECONDS = 40, PREVIEW_DELAY = 2500;
  let pv = null; // extrait en cours
  function stopPreview() {
    if (!pv) return;
    const { video, ps, timers } = pv; pv = null;
    timers.forEach(clearTimeout);
    try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) {}
    api().ajax({ type: 'DELETE', url: api().getUrl('Videos/ActiveEncodings', { deviceId: api().deviceId(), playSessionId: ps }) }).catch(() => {});
  }
  async function detailHero() {
    const page = $('.mainAnimatedPage.itemDetailPage:not(.hide)') || (/^#\/details/.test(location.hash) && $('.mainAnimatedPage:not(.hide) .detailPageWrapperContainer') && activePage());
    const id = hashParam('id');
    if (!page || !id || !/^#\/details/.test(location.hash)) { stopPreview(); return; }
    const old = page.querySelector(':scope > .st-detail-hero');
    if (old && old.dataset.id === id) return;
    if (old) old.remove();
    stopPreview();
    if (document.hidden) { window.__stPvCut = true; }
    const hero = document.createElement('div'); hero.className = 'st-detail-hero'; hero.dataset.id = id;
    page.insertBefore(hero, page.firstChild);
    page.classList.add('st-has-hero');
    const it = await api().getItem(uid(), id);
    if (hero.dataset.id !== hashParam('id')) return;
    const bdId = it.BackdropImageTags && it.BackdropImageTags.length ? it.Id : (it.ParentBackdropItemId || it.SeriesId);
    const bdTag = it.BackdropImageTags && it.BackdropImageTags.length ? it.BackdropImageTags[0] : (it.ParentBackdropImageTags || [])[0];
    hero.innerHTML = `${bdTag ? `<div class="st-detail-img" style="background-image:url('${img(bdId, 'Backdrop', bdTag, 1920)}')"></div>` : ''}
      <video class="st-detail-video" muted playsinline preload="none"></video><div class="st-detail-shade"></div>
      <button type="button" class="st-mute" aria-label="Activer le son" hidden><span class="material-icons" aria-hidden="true">volume_off</span></button>`;
    // Logo : notre propre copie dans la grande image (celui de Jellyfin reste à sa place, masqué par le CSS)
    const lgId = it.ImageTags && it.ImageTags.Logo ? it.Id : (it.ParentLogoItemId || null);
    const lgTag = it.ImageTags && it.ImageTags.Logo ? it.ImageTags.Logo : it.ParentLogoImageTag;
    if (lgId && lgTag) { const lg = document.createElement('div'); lg.className = 'st-detail-logo'; lg.style.backgroundImage = `url('${img(lgId, 'Logo', lgTag, 800)}')`; hero.appendChild(lg); page.classList.add('st-has-logo'); }
    else page.classList.remove('st-has-logo');
    if (localStorage.getItem('stPreview') === 'off' || !/^(Movie|Episode)$/.test(it.Type) || !it.RunTimeTicks) return;
    const video = hero.querySelector('video'), mute = hero.querySelector('.st-mute');
    const ps = 'stpv' + Date.now();
    pv = { video, ps, timers: [] };
    const run = pv;
    run.timers.push(setTimeout(async () => {
      if (pv !== run) return;
      if (document.hidden) { stopPreview(); window.__stPvCut = true; return; }
      let start = it.RunTimeTicks * 0.35;
      const ch = (it.Chapters || []).map(c => c.StartPositionTicks).filter(t => t > it.RunTimeTicks * 0.3 && t < it.RunTimeTicks * 0.6);
      if (ch.length) start = ch[Math.floor(Math.random() * ch.length)];
      else start = it.RunTimeTicks * (0.3 + Math.random() * 0.3);
      const small = document.documentElement.classList.contains('layout-mobile');
      const ms = (it.MediaSources && it.MediaSources[0] && it.MediaSources[0].Id) || it.Id;
      video.src = api().getUrl(`Videos/${it.Id}/stream.mp4`, {
        static: false, mediaSourceId: ms, videoCodec: 'h264', audioCodec: 'aac', audioChannels: 2, audioBitrate: 128000,
        maxWidth: small ? 854 : 1280, videoBitrate: small ? 1200000 : 3000000, startTimeTicks: Math.round(start),
        playSessionId: ps, deviceId: api().deviceId(), api_key: api().accessToken()
      });
      video.addEventListener('playing', () => { if (pv !== run) return; hero.classList.add('is-playing'); mute.hidden = false;
        run.timers.push(setTimeout(() => { hero.classList.remove('is-playing'); mute.hidden = true; setTimeout(stopPreview, 900); }, PREVIEW_SECONDS * 1000)); }, { once: true });
      video.addEventListener('error', () => { if (pv === run) stopPreview(); }, { once: true });
      video.play().catch(() => {});
    }, PREVIEW_DELAY));
    mute.addEventListener('click', () => { video.muted = !video.muted; mute.querySelector('.material-icons').textContent = video.muted ? 'volume_off' : 'volume_up'; mute.setAttribute('aria-label', video.muted ? 'Activer le son' : 'Couper le son'); });
  }

  /* ---------- Bibliothèques (Films / Séries) ----------
     En 12.x, les vues (Films, Suggestions, Favoris, Collections, Genres, Studios…)
     sont cachées dans un menu déroulant : on les remet en onglets visibles. */
  async function genres(lib) {
    return cache['g' + lib] || (cache['g' + lib] = (await api().getGenres(uid(), { ParentId: lib, SortBy: 'SortName', Fields: 'ItemCounts' })).Items);
  }
  const libPage = () => $('.mainAnimatedPage.libraryPage:not(.hide)');
  // 2e barre d'outils de la barre du haut : celle qui n'a pas la recherche (menu des vues, tri, filtres)
  const libToolbar = () => [...document.querySelectorAll('.MuiAppBar-root .MuiToolbar-root')].find(t => !t.querySelector('.headerSearchButton,[aria-label="Rechercher"],[title="Rechercher"],[aria-label="Search"]') && t.querySelectorAll('button').length >= 1);
  const viewButton = () => { const t = libToolbar(); return t && t.querySelector('button'); };
  // Les vues sont repérées par le paramètre « tab » de l'adresse (#/movies?…&tab=4).
  const VIEWS_MOVIES = ['Films', 'Suggestions', 'Favoris', 'Collections', 'Genres', 'Studios'];
  const VIEWS_TV = ['Séries', 'Suggestions', 'À suivre', 'Prochainement', 'Favoris', 'Genres', 'Studios'];
  let tvOrder = null; // ordre réel du menu des séries, lu une fois
  function menuNames() {
    return new Promise((res) => {
      const b = viewButton(); if (!b) return res(null);
      b.click(); let n = 0;
      const t = setInterval(() => {
        const open = [...document.querySelectorAll('.MuiMenu-root:not(.MuiModal-hidden), .MuiPopover-root:not(.MuiModal-hidden)')].pop();
        const items = open ? [...open.querySelectorAll('[role=menuitem]')] : [];
        if (items.length || ++n > 20) {
          clearInterval(t);
          const names = items.map(m => m.textContent.trim());
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          const bd = open && open.querySelector('.MuiBackdrop-root'); bd && bd.click();
          res(names.length ? names : null);
        }
      }, 50);
    });
  }
  function setTab(i) {
    const [path, q] = location.hash.split('?'); const ps = new URLSearchParams(q || '');
    ps.set('tab', String(i)); location.hash = path + '?' + ps.toString();
  }
  async function library() {
    if (!/^#\/(movies|tv)\?/.test(location.hash)) return;
    const lib = hashParam('topParentId'); const page = libPage();
    if (!lib || !page || !viewButton()) return;
    // On s'accroche juste avant le contenu que React a déjà rendu (grille ou rangées),
    // sinon son premier rendu efface nos ajouts.
    const anchor = page.querySelector('.itemsContainer, .verticalSection');
    if (!anchor) return;
    const box = anchor.parentElement;
    const isTv = /^#\/tv/.test(location.hash);
    let order = VIEWS_MOVIES;
    if (isTv) { if (!tvOrder) tvOrder = (await menuNames()) || VIEWS_TV; order = tvOrder; }
    const idx = parseInt(hashParam('tab') || '0', 10) || 0;
    const view = order[idx] || '';
    let tabs = box.querySelector(':scope > .st-libtabs');
    if (!tabs) {
      tabs = document.createElement('nav'); tabs.className = 'st-libtabs st-chips'; tabs.setAttribute('aria-label', 'Vues de la bibliothèque');
      tabs.innerHTML = order.map((v, i) => `<button type="button" class="st-chip" data-tab="${i}">${esc(v)}</button>`).join('');
      tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
      box.insertBefore(tabs, anchor);
    }
    tabs.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('is-on', +b.dataset.tab === idx));
    const first = idx === 0;
    const isGenres = /genre/i.test(view);
    let chips = box.querySelector(':scope > .st-genrechips');
    if (first && !chips) {
      const g = await genres(lib);
      if (g.length && !box.querySelector(':scope > .st-genrechips')) {
        chips = document.createElement('nav'); chips.className = 'st-chips st-genrechips'; chips.setAttribute('aria-label', 'Genres');
        chips.innerHTML = `<span class="st-chips-label">Genres</span>` + g.map(x => `<a class="st-chip st-chip-ghost" href="#/list?genreId=${x.Id}&parentId=${lib}&serverId=${sid()}">${esc(x.Name)}</a>`).join('');
        tabs.after(chips);
      }
    } else if (!first && chips) chips.remove();
    const wrap = box.querySelector(':scope > .st-browse');
    if (isGenres && !wrap) {
      const html = cache['b' + lib];
      if (html) { const w = document.createElement('div'); w.className = 'st-browse'; w.innerHTML = html; tabs.after(w); }
      else if (!cache['bl' + lib]) { cache['bl' + lib] = true; browseHtml(lib, isTv).then(h => { cache['b' + lib] = h; }).catch(() => {}).finally(() => { cache['bl' + lib] = false; }); }
    } else if (!isGenres && wrap) wrap.remove();
  }
  // Construit la vue Genres en arrière-plan (une vingtaine de requêtes), mise en cache ensuite.
  async function browseHtml(lib, isTv) {
    const g = await genres(lib);
    const pics = await Promise.all(g.map(x => api().getItems(uid(), { ParentId: lib, GenreIds: x.Id, Recursive: true, IncludeItemTypes: isTv ? 'Series' : 'Movie', ImageTypes: 'Backdrop', SortBy: 'Random', Limit: 1 }).then(r => r.Items[0]).catch(() => null)));
    const unit = isTv ? 'séries' : 'films';
    let html = `<h2 class="sectionTitle">Genres</h2><div class="st-tiles">` + g.map((x, i) => {
      const it = pics[i]; const bg = it ? `background-image:linear-gradient(0deg,rgba(13,11,20,.9),rgba(13,11,20,.15)),url('${img(it.Id, 'Backdrop', it.BackdropImageTags[0], 640)}')` : '';
      const n = isTv ? x.SeriesCount : x.MovieCount;
      return `<a class="st-tile" style="${bg}" href="#/list?genreId=${x.Id}&parentId=${lib}&serverId=${sid()}"><span class="st-tile-name">${esc(x.Name)}</span>${n ? `<span class="st-tile-count">${n} ${unit}</span>` : ''}</a>`;
    }).join('') + `</div>`;
    if (!isTv) {
      const bs = await api().getItems(uid(), { IncludeItemTypes: 'BoxSet', Recursive: true, SortBy: 'SortName', Fields: 'ChildCount', Limit: 30 }).catch(() => ({ Items: [] }));
      if (bs.Items.length) html += `<h2 class="sectionTitle">Collections et thèmes</h2><div class="st-colls">` + bs.Items.map(c => `<a class="st-coll" href="#/details?id=${c.Id}&serverId=${sid()}">${c.ImageTags && c.ImageTags.Primary ? `<img alt="" src="${img(c.Id, 'Primary', c.ImageTags.Primary, 300)}">` : ''}<span>${esc(c.Name)}</span>${c.ChildCount ? `<small>${c.ChildCount} films</small>` : ''}</a>`).join('') + `</div>`;
    }
    const st = await api().getStudios(uid(), { ParentId: lib, SortBy: 'SortName', Limit: 40 }).catch(() => ({ Items: [] }));
    if (st.Items.length) html += `<h2 class="sectionTitle">${isTv ? 'Chaînes et studios' : 'Studios'}</h2><nav class="st-chips st-chips-wrap">` + st.Items.map(s => `<a class="st-chip" href="#/list?studioId=${s.Id}&parentId=${lib}&serverId=${sid()}">${esc(s.Name)}</a>`).join('') + `</nav>`;
    return html + `<h2 class="sectionTitle">Par genre</h2>`;
  }

  /* ---------- Barre du haut : logo, fond qui se remplit au défilement, ancien thème Netflin coupé ---------- */
  const BRAND = 'JELLYFIN';
  function killNetflin() {
    document.querySelectorAll('style, link[rel="stylesheet"]').forEach(s => {
      if (/netflin/i.test(s.href || s.textContent || '') && !/--st-bg/.test(s.textContent || '')) s.media = 'not all';
      else if (s.media === 'not all' && /--st-bg/.test(s.textContent || '')) s.media = '';
    });
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i), v = localStorage.getItem(k);
      if (/customcss/i.test(k) && v && /netflin/i.test(v)) localStorage.setItem(k, v.split('\n').filter(l => !/netflin/i.test(l)).join('\n')); } } catch (e) {}
  }
  function brand() {
    const a = $('.MuiAppBar-root a.MuiButton-root[href="#/"]');
    if (!a || a.querySelector('.st-brand')) return;
    a.classList.add('st-brandlink'); a.setAttribute('aria-label', 'Accueil');
    const s = document.createElement('span'); s.className = 'st-brand';
    s.innerHTML = `<svg class="st-brand-mark" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="stbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#6d28d9"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#stbg)"/><path d="M12.5 9.5v13l10-6.5z" fill="#fff"/></svg><b>${esc(BRAND)}</b>`;
    a.appendChild(s);
  }
  function onScroll() {
    const y = window.scrollY || (document.scrollingElement || document.documentElement).scrollTop || 0;
    document.documentElement.classList.toggle('st-scrolled', y > 40);
  }
  function arrows(sc) {
    const w = sc.parentElement; if (!w || !w.classList.contains('st-row-wrap')) return;
    w.querySelector('.st-prev').classList.toggle('is-off', sc.scrollLeft < 8);
    w.querySelector('.st-next').classList.toggle('is-off', sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 8);
  }
  document.addEventListener('scroll', (e) => {
    if (e.target && e.target.classList && e.target.classList.contains('st-row-scroll')) arrows(e.target); else onScroll();
  }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.st-arrow'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const sc = b.parentElement.querySelector('.st-row-scroll');
    sc.scrollBy({ left: (b.classList.contains('st-prev') ? -1 : 1) * sc.clientWidth * 0.85, behavior: 'smooth' });
  }, true);

  /* ---------- Boucle : la web app change de page sans recharger ---------- */
  let busy = false;
  async function tick() {
    if (busy || !window.ApiClient || !api().getCurrentUserId || !api().getCurrentUserId()) return;
    busy = true;
    try { killNetflin(); brand(); onScroll(); hideMyMedia(); await detailHero(); await library(); await hero(); await homeRows(); } catch (e) { console.warn('[st-streaming]', e); }
    busy = false;
  }
  setInterval(tick, 700);
  document.addEventListener('visibilitychange', () => {
    // onglet caché : on coupe l'extrait ; au retour, on le relance s'il avait été coupé
    if (document.hidden) { if (pv) { stopPreview(); window.__stPvCut = true; } }
    else if (window.__stPvCut) { window.__stPvCut = false; const h = document.querySelector('.st-detail-hero'); if (h) h.dataset.id = ''; }
  });
  document.addEventListener('click', (e) => { if (e.target.closest('.btnPlay, .btnResume, .btnReplay, [data-action="play"], [data-action="resume"]')) stopPreview(); }, true);
  document.addEventListener('viewshow', () => setTimeout(tick, 50));
})();
