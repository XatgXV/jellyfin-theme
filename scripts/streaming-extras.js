/* Jellyfin Streaming theme — https://github.com/XatgXV/jellyfin-theme (MIT) */
/* Jellyfin « Streaming » — extras (v1.11)
   Second script du JavaScript Injector, à côté de « Thème Streaming ».
   - Aperçu au survol des affiches (infos, boutons, petit extrait vidéo)
   - Rangée « Top 10 » sur l'accueil
   - Extrait vidéo dans la bannière d'accueil
   - Fiche série : saisons en onglets et liste d'épisodes
   Il apporte son propre CSS (balise <style id="st-extras-css">). */
(function () {
  'use strict';
  if (window.__stExtras) return; window.__stExtras = true;

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = () => window.ApiClient;
  const uid = () => api().getCurrentUserId();
  const sid = () => api().serverId();
  const hashParam = (k) => new URLSearchParams((location.hash.split('?')[1] || '')).get(k);
  const img = (id, type, tag, w) => api().getImageUrl(id, { type, tag, maxWidth: w, quality: 85 });
  const dur = (t) => { if (!t) return ''; const m = Math.round(t / 6e8); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  const mobile = () => document.documentElement.classList.contains('layout-mobile') || !matchMedia('(hover: hover) and (pointer: fine)').matches;
  const items = {};
  const getItem = (id) => items[id] || (items[id] = api().getItem(uid(), id).catch(e => { delete items[id]; throw e; }));

  // Bouton « Passer l'intro / le générique » : affiché 11 s au lieu de 8 s.
  // Jellyfin cache le bouton avec un setTimeout(…, 8000) lancé juste après l'avoir montré ;
  // on rallonge ce minuteur-là, et seulement lui (bouton visible à cet instant).
  const SKIP_BUTTON_MS = 11000;
  const nativeSetTimeout = window.setTimeout;
  window.setTimeout = function (fn, ms, ...rest) {
    if (ms === 8000 && typeof fn === 'function') {
      const b = document.querySelector('.skip-button');
      if (b && !b.classList.contains('skip-button-hidden') && !b.classList.contains('hide')) ms = SKIP_BUTTON_MS;
    }
    return nativeSetTimeout.call(this, fn, ms, ...rest);
  };

  // Texte du bouton en anglais court : « Skip intro » (et équivalents pour les autres segments)
  function skipLabel(t) {
    if (/fin|outro|credit|ending/i.test(t)) return 'Skip outro';
    if (/r[ée]cap/i.test(t)) return 'Skip recap';
    if (/aper[çc]u|preview/i.test(t)) return 'Skip preview';
    if (/pub|commercial/i.test(t)) return 'Skip ad';
    return 'Skip intro';
  }
  function relabelSkip(b) {
    const txt = [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    if (!txt || /^Skip (intro|outro|recap|preview|ad)$/.test(txt)) return;
    const label = skipLabel(txt);
    [...b.childNodes].filter(n => n.nodeType === 3).forEach(n => n.remove());
    b.insertBefore(document.createTextNode(label), b.firstChild);
  }
  new MutationObserver(() => { const b = document.querySelector('.skip-button'); if (b) relabelSkip(b); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });

  // Lecture : on ouvre la fiche puis on appuie sur « Lecture »
  function playItem(id) {
    location.hash = `#/details?id=${id}&serverId=${sid()}`;
    let n = 0; const t = setInterval(() => { const p = $('.mainAnimatedPage:not(.hide) .mainDetailButtons .btnPlay:not(.hide)'); if (p || ++n > 40) { clearInterval(t); p && p.click(); } }, 200);
  }

  // Extrait vidéo transcodé à la volée (h264), coupé proprement côté serveur
  function clipUrl(it, ratio, small) {
    const ms = (it.MediaSources && it.MediaSources[0] && it.MediaSources[0].Id) || it.Id;
    const ps = 'stx' + Date.now() + Math.floor(Math.random() * 1e4);
    return { ps, url: api().getUrl(`Videos/${it.Id}/stream.mp4`, {
      static: false, mediaSourceId: ms, videoCodec: 'h264', audioCodec: 'aac', audioChannels: 2, audioBitrate: 128000,
      maxWidth: small ? 640 : 1280, videoBitrate: small ? 1500000 : 3000000, startTimeTicks: Math.round(it.RunTimeTicks * ratio),
      playSessionId: ps, deviceId: api().deviceId(), api_key: api().accessToken() }) };
  }
  function clipStart(it) {
    const ch = (it.Chapters || []).map(c => c.StartPositionTicks).filter(t => t > it.RunTimeTicks * 0.3 && t < it.RunTimeTicks * 0.6);
    return ch.length ? ch[Math.floor(Math.random() * ch.length)] / it.RunTimeTicks : 0.3 + Math.random() * 0.3;
  }
  function killClip(video, ps) {
    try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) {}
    if (ps) api().ajax({ type: 'DELETE', url: api().getUrl('Videos/ActiveEncodings', { deviceId: api().deviceId(), playSessionId: ps }) }).catch(() => {});
  }

  /* ---------- 1. Aperçu au survol ---------- */
  let pop = null, popFor = null, hoverT = null, clipT = null, leaveT = null, popClip = null;
  function closePop() {
    clearTimeout(hoverT); clearTimeout(clipT); clearTimeout(leaveT);
    if (popClip) { killClip(popClip.video, popClip.ps); popClip = null; }
    if (pop) { const p = pop; p.classList.remove('is-on'); setTimeout(() => p.remove(), 200); }
    pop = null; popFor = null;
  }
  function cardId(el) {
    if (el.classList.contains('st-card')) { const m = /id=([0-9a-f]{32})/.exec(el.getAttribute('href') || ''); return m && m[1]; }
    return el.dataset.id;
  }
  async function openPop(el) {
    const id = cardId(el); if (!id || !document.body.contains(el)) return;
    let it; try { it = await getItem(id); } catch (e) { return; }
    if (popFor !== el || !/^(Movie|Series|Episode|BoxSet|Season)$/.test(it.Type)) return;
    const r = el.querySelector('.st-card-img, .cardScalable, .cardBox') ? (el.querySelector('.st-card-img, .cardScalable, .cardBox')).getBoundingClientRect() : el.getBoundingClientRect();
    const w = Math.min(380, Math.max(300, r.width * 1.7));
    const left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
    const bd = it.BackdropImageTags && it.BackdropImageTags.length ? [it.Id, 'Backdrop', it.BackdropImageTags[0]]
      : it.ImageTags && it.ImageTags.Thumb ? [it.Id, 'Thumb', it.ImageTags.Thumb]
      : it.ParentBackdropImageTags && it.ParentBackdropImageTags.length ? [it.ParentBackdropItemId, 'Backdrop', it.ParentBackdropImageTags[0]]
      : it.ImageTags && it.ImageTags.Primary ? [it.Id, 'Primary', it.ImageTags.Primary] : null;
    const logo = it.ImageTags && it.ImageTags.Logo ? img(it.Id, 'Logo', it.ImageTags.Logo, 400) : (it.ParentLogoImageTag ? img(it.ParentLogoItemId, 'Logo', it.ParentLogoImageTag, 400) : '');
    const ud = it.UserData || {};
    const meta = [
      it.CommunityRating ? `<span class="st-pop-score">★ ${it.CommunityRating.toFixed(1)}</span>` : '',
      it.ProductionYear ? esc(it.ProductionYear) : '',
      it.OfficialRating ? `<span class="st-pop-badge">${esc(it.OfficialRating)}</span>` : '',
      it.Type === 'Series' ? esc(it.ChildCount ? `${it.ChildCount} saison${it.ChildCount > 1 ? 's' : ''}` : 'Série') : esc(dur(it.RunTimeTicks)),
      (it.MediaStreams || []).some(s => s.Type === 'Video' && s.Width >= 3800) ? '<span class="st-pop-badge">4K</span>' : ''
    ].filter(Boolean).join('');
    const ep = it.Type === 'Episode' ? `<p class="st-pop-ep">${esc(it.SeriesName || '')} · S${it.ParentIndexNumber || 0} É${it.IndexNumber || 0} · ${esc(it.Name)}</p>` : '';
    const prog = ud.PlayedPercentage && !ud.Played ? `<span class="st-pop-prog"><i style="width:${Math.round(ud.PlayedPercentage)}%"></i></span>` : '';
    const p = document.createElement('div');
    p.className = 'st-pop'; p.dataset.id = it.Id;
    p.style.cssText = `left:${left}px;top:${Math.max(70, r.top - 30)}px;width:${w}px`;
    p.innerHTML = `<div class="st-pop-media"${bd ? ` style="background-image:url('${img(bd[0], bd[1], bd[2], 780)}')"` : ''}>
        <video muted playsinline preload="none"></video>${logo ? `<span class="st-pop-logo" style="background-image:url('${logo}')"></span>` : `<span class="st-pop-name">${esc(it.Type === 'Episode' ? it.SeriesName : it.Name)}</span>`}${prog}
      </div>
      <div class="st-pop-body">
        <div class="st-pop-btns">
          <button type="button" class="st-pop-btn is-play" data-act="play" title="Lecture"><span class="material-icons">play_arrow</span></button>
          <button type="button" class="st-pop-btn${ud.IsFavorite ? ' is-on' : ''}" data-act="fav" title="Ma liste"><span class="material-icons">${ud.IsFavorite ? 'favorite' : 'favorite_border'}</span></button>
          <button type="button" class="st-pop-btn${ud.Played ? ' is-on' : ''}" data-act="seen" title="Déjà vu"><span class="material-icons">check</span></button>
          <button type="button" class="st-pop-btn is-more" data-act="info" title="Plus d'infos"><span class="material-icons">expand_more</span></button>
        </div>
        <p class="st-pop-meta">${meta}</p>${ep}
        ${(it.Genres || []).length ? `<p class="st-pop-genres">${it.Genres.slice(0, 3).map(esc).join('<i>•</i>')}</p>` : ''}
        ${it.Overview ? `<p class="st-pop-ov">${esc(it.Overview)}</p>` : ''}
      </div>`;
    document.body.appendChild(p);
    if (pop) pop.remove();
    pop = p;
    requestAnimationFrame(() => p.classList.add('is-on'));
    p.addEventListener('mouseenter', () => clearTimeout(leaveT));
    p.addEventListener('mouseleave', () => { leaveT = setTimeout(closePop, 120); });
    p.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) { closePop(); location.hash = `#/details?id=${it.Id}&serverId=${sid()}`; return; }
      e.stopPropagation();
      const act = b.dataset.act;
      if (act === 'play') { closePop(); playItem(it.Id); }
      else if (act === 'info') { closePop(); location.hash = `#/details?id=${it.Id}&serverId=${sid()}`; }
      else if (act === 'fav') {
        const on = !b.classList.contains('is-on');
        await api().updateFavoriteStatus(uid(), it.Id, on).catch(() => {});
        b.classList.toggle('is-on', on); b.querySelector('.material-icons').textContent = on ? 'favorite' : 'favorite_border';
        delete items[it.Id];
      } else if (act === 'seen') {
        const on = !b.classList.contains('is-on');
        await (on ? api().markPlayed(uid(), it.Id, new Date()) : api().markUnplayed(uid(), it.Id)).catch(() => {});
        b.classList.toggle('is-on', on); delete items[it.Id];
      }
    });
    // Petit extrait après un moment (films et épisodes)
    if ((it.Type === 'Movie' || it.Type === 'Episode') && it.RunTimeTicks && localStorage.getItem('stPreview') !== 'off') {
      clipT = setTimeout(() => {
        if (pop !== p) return;
        const v = p.querySelector('video'); const c = clipUrl(it, clipStart(it), true);
        popClip = { video: v, ps: c.ps };
        v.addEventListener('playing', () => { if (pop === p) p.classList.add('is-playing'); }, { once: true });
        v.addEventListener('error', () => { if (popClip && popClip.video === v) { killClip(v, c.ps); popClip = null; } }, { once: true });
        v.src = c.url; v.play().catch(() => {});
      }, 1300);
    }
  }
  document.addEventListener('mouseover', (e) => {
    if (mobile()) return;
    const el = e.target.closest('.st-card, .card[data-id]');
    if (!el || el.classList.contains('personCard') || el.closest('.st-pop, .itemSelectionPanel, .actionSheet, .dialog, .videoOsd')) return;
    if (el === popFor) { clearTimeout(leaveT); return; }
    clearTimeout(hoverT);
    if (pop) closePop();
    popFor = el;
    hoverT = setTimeout(() => openPop(el), 550);
    const out = (ev) => { if (ev.relatedTarget && (el.contains(ev.relatedTarget) || (pop && pop.contains(ev.relatedTarget)))) return;
      el.removeEventListener('mouseleave', out); clearTimeout(hoverT); leaveT = setTimeout(() => { if (popFor === el) closePop(); }, 150); };
    el.addEventListener('mouseleave', out);
  });
  window.addEventListener('hashchange', closePop);
  document.addEventListener('scroll', (e) => { if (pop && !(e.target instanceof Node && pop.contains(e.target))) closePop(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) closePop(); });

  /* ---------- 2. Top 10 sur l'accueil ---------- */
  let top10 = null;
  async function topTen() {
    if (!/^#\/home/.test(location.hash)) return;
    const rows = $('.mainAnimatedPage:not(.hide) .st-rows');
    if (!rows || rows.querySelector('.st-top10')) return;
    if (!top10) top10 = (await api().getItems(uid(), { Recursive: true, IncludeItemTypes: 'Movie,Series', ImageTypes: 'Primary',
      SortBy: 'PlayCount,CommunityRating', SortOrder: 'Descending', Limit: 10, Fields: 'ProductionYear' })).Items;
    if (rows.querySelector('.st-top10') || top10.length < 5) return;
    const sec = document.createElement('section');
    sec.className = 'st-row st-top10';
    sec.innerHTML = `<h2 class="sectionTitle"><span class="st-top10-tag">TOP 10</span> Les plus regardés chez toi</h2>
      <div class="st-row-wrap"><button type="button" class="st-arrow st-prev is-off" aria-label="Précédent"><span class="material-icons" aria-hidden="true">chevron_left</span></button><div class="st-row-scroll">${top10.map((it, i) =>
        `<a class="st-card st-topcard" href="#/details?id=${it.Id}&serverId=${sid()}" title="${esc(it.Name)}"><span class="st-topnum" aria-hidden="true">${i + 1}</span><span class="st-card-img"><img loading="lazy" alt="" src="${img(it.Id, 'Primary', it.ImageTags.Primary, 320)}"></span></a>`).join('')}</div><button type="button" class="st-arrow st-next" aria-label="Suivant"><span class="material-icons" aria-hidden="true">chevron_right</span></button></div>`;
    const first = rows.querySelector('.st-row');
    if (first) first.after(sec); else rows.prepend(sec);
  }

  /* ---------- 3. Extrait vidéo dans la bannière d'accueil ---------- */
  let heroClip = null, heroWait = null;
  function stopHeroClip() {
    clearTimeout(heroWait); heroWait = null;
    if (heroClip) { const h = heroClip; heroClip = null; h.slide.classList.remove('is-playing'); window.__stHeroHold = false;
      setTimeout(() => { killClip(h.video, h.ps); h.video.remove(); }, 700); }
  }
  async function heroVideo() {
    const box = $('.mainAnimatedPage:not(.hide) .st-hero');
    if (!box || !/^#\/home/.test(location.hash) || document.hidden || localStorage.getItem('stPreview') === 'off') { stopHeroClip(); return; }
    if (!box.querySelector('.st-hero-mute')) {
      box.insertAdjacentHTML('beforeend', '<button type="button" class="st-hero-mute" aria-label="Activer le son" hidden><span class="material-icons">volume_off</span></button>');
      box.querySelector('.st-hero-mute').addEventListener('click', (e) => { e.stopPropagation(); if (!heroClip) return; const v = heroClip.video; v.muted = !v.muted; e.currentTarget.querySelector('.material-icons').textContent = v.muted ? 'volume_off' : 'volume_up'; });
      if (!box.dataset.stx) { box.dataset.stx = '1'; box.addEventListener('click', (e) => { if (e.target.closest('.st-dot, [data-act]')) stopHeroClip(); }); }
    }
    const slide = box.querySelector('.st-hero-slide.is-on'); if (!slide) return;
    const mute = box.querySelector('.st-hero-mute');
    if (heroClip && heroClip.slide !== slide) stopHeroClip();
    mute.hidden = !(heroClip && heroClip.slide.classList.contains('is-playing'));
    if (heroClip || heroWait) return;
    const id = (slide.querySelector('[data-id]') || {}).dataset?.id; if (!id || slide.dataset.stxDone) return;
    heroWait = setTimeout(async () => {
      heroWait = null;
      if (!slide.classList.contains('is-on') || heroClip) return;
      let it; try { it = await getItem(id); } catch (e) { return; }
      if (it.Type !== 'Movie' || !it.RunTimeTicks) { slide.dataset.stxDone = '1'; return; }
      window.__stHeroHold = true;
      const v = document.createElement('video'); v.className = 'st-hero-video'; v.muted = true; v.playsInline = true;
      slide.insertBefore(v, slide.firstChild);
      const c = clipUrl(it, clipStart(it), mobile());
      heroClip = { slide, video: v, ps: c.ps };
      v.addEventListener('playing', () => { if (heroClip && heroClip.video === v) { slide.classList.add('is-playing');
        setTimeout(() => { if (heroClip && heroClip.video === v) { slide.dataset.stxDone = '1'; stopHeroClip(); } }, 30000); } }, { once: true });
      v.addEventListener('error', () => { if (heroClip && heroClip.video === v) { slide.dataset.stxDone = '1'; stopHeroClip(); } }, { once: true });
      v.src = c.url; v.play().catch(() => {});
    }, 2500);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopHeroClip(); });
  window.addEventListener('hashchange', () => { if (!/^#\/home/.test(location.hash)) stopHeroClip(); });

  /* ---------- 4. Fiche série : saisons en onglets + épisodes ---------- */
  async function seriesEpisodes() {
    if (!/^#\/details/.test(location.hash)) return;
    const page = $('.mainAnimatedPage.itemDetailPage:not(.hide)'); const id = hashParam('id');
    if (!page || !id) return;
    const old = page.querySelector('.st-eps');
    if (old && old.dataset.id === id) return;
    const seasonsSec = [...page.querySelectorAll('.verticalSection')].find(s => /^\s*Saisons\s*$/i.test((s.querySelector('.sectionTitle') || {}).textContent || '') && s.offsetParent !== null);
    if (!seasonsSec) { if (old) old.remove(); return; }
    let it; try { it = await getItem(id); } catch (e) { return; }
    if (it.Type !== 'Series') return;
    if (old) old.remove();
    const box = document.createElement('section');
    box.className = 'st-eps verticalSection'; box.dataset.id = id;
    seasonsSec.before(box); seasonsSec.classList.add('st-hidden');
    const seasons = (await api().getSeasons(id, { userId: uid(), Fields: 'ItemCounts' })).Items;
    let next = null;
    try { next = (await api().getNextUpEpisodes({ SeriesId: id, UserId: uid(), Limit: 1 })).Items[0]; } catch (e) {}
    let cur = (next && seasons.find(s => s.Id === next.SeasonId)) || seasons[0];
    const draw = async () => {
      box.innerHTML = `<div class="st-eps-head"><h2 class="sectionTitle">Épisodes</h2>
        <div class="st-seasons"><button type="button" class="st-sarrow st-sprev" aria-label="Saisons précédentes"><span class="material-icons" aria-hidden="true">chevron_left</span></button>
        <nav class="st-chips st-seasons-scroll">${seasons.map(s => `<button type="button" class="st-chip${s.Id === cur.Id ? ' is-on' : ''}" data-season="${s.Id}">${esc(s.Name)}</button>`).join('')}</nav>
        <button type="button" class="st-sarrow st-snext" aria-label="Saisons suivantes"><span class="material-icons" aria-hidden="true">chevron_right</span></button></div></div>
        <div class="st-eps-list"><p class="st-eps-wait">Chargement…</p></div>`;
      // Saison choisie visible au centre, flèches seulement s'il y a de quoi défiler
      const sc = box.querySelector('.st-seasons-scroll'), on = sc.querySelector('.is-on');
      const arrowsS = () => { const p = sc.scrollLeft < 4, n = sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 4;
        box.querySelector('.st-sprev').classList.toggle('is-off', p); box.querySelector('.st-snext').classList.toggle('is-off', n);
        sc.parentElement.classList.toggle('can-prev', !p); sc.parentElement.classList.toggle('can-next', !n); };
      if (on) sc.scrollLeft = Math.max(0, on.offsetLeft - sc.offsetLeft - (sc.clientWidth - on.offsetWidth) / 2);
      sc.addEventListener('scroll', arrowsS, { passive: true }); arrowsS();
      const eps = (await api().getItems(uid(), { ParentId: cur.Id, IncludeItemTypes: 'Episode', SortBy: 'IndexNumber', Fields: 'Overview,PrimaryImageAspectRatio', Recursive: true })).Items;
      box.querySelector('.st-eps-list').innerHTML = eps.map(e => {
        const ud = e.UserData || {}, isNext = next && next.Id === e.Id;
        const th = e.ImageTags && e.ImageTags.Primary ? img(e.Id, 'Primary', e.ImageTags.Primary, 480) : '';
        return `<article class="st-ep${isNext ? ' is-next' : ''}${ud.Played ? ' is-seen' : ''}" data-id="${e.Id}">
          <span class="st-ep-num">${e.IndexNumber ?? ''}</span>
          <button type="button" class="st-ep-thumb" data-act="play" aria-label="Lire ${esc(e.Name)}"${th ? ` style="background-image:url('${th}')"` : ''}>
            <span class="material-icons">play_arrow</span>${ud.PlayedPercentage && !ud.Played ? `<span class="st-pop-prog"><i style="width:${Math.round(ud.PlayedPercentage)}%"></i></span>` : ''}</button>
          <div class="st-ep-body"><h3><a href="#/details?id=${e.Id}&serverId=${sid()}">${esc(e.Name)}</a>${isNext ? '<span class="st-ep-tag">À suivre</span>' : ''}${ud.Played ? '<span class="material-icons st-ep-seen" title="Vu">check_circle</span>' : ''}</h3>
            <p class="st-ep-meta">${esc(dur(e.RunTimeTicks))}${e.PremiereDate ? ' · ' + new Date(e.PremiereDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</p>
            <p class="st-ep-ov">${esc(e.Overview || '')}</p></div></article>`;
      }).join('') || '<p class="st-eps-wait">Aucun épisode.</p>';
    };
    box.addEventListener('click', (e) => {
      const a = e.target.closest('.st-sarrow'); if (a) { const sc = box.querySelector('.st-seasons-scroll'); sc.scrollBy({ left: (a.classList.contains('st-sprev') ? -1 : 1) * sc.clientWidth * 0.7, behavior: 'smooth' }); return; }
      const c = e.target.closest('[data-season]'); if (c) { cur = seasons.find(s => s.Id === c.dataset.season); draw(); return; }
      const p = e.target.closest('[data-act="play"]'); if (p) playItem(p.closest('.st-ep').dataset.id);
    });
    await draw();
  }

  /* ---------- 5. Lecteur : logo et titre en haut à gauche ---------- */
  let osdFor = null, osdObs = null;
  async function osdTitle() {
    const onVideo = /^#\/video/.test(location.hash);
    let box = document.querySelector('.st-osd-title');
    if (!onVideo) { if (box) box.remove(); osdFor = null; if (osdObs) { osdObs.disconnect(); osdObs = null; } return; }
    const bottom = document.querySelector('.videoOsdBottom');
    if (bottom && !osdObs) {
      const sync = () => { const b = document.querySelector('.st-osd-title'); if (b) b.classList.toggle('is-hidden', bottom.classList.contains('videoOsdBottom-hidden') || bottom.classList.contains('hide')); };
      osdObs = new MutationObserver(sync); osdObs.observe(bottom, { attributes: true, attributeFilter: ['class'] }); sync();
    }
    const ss = await api().getSessions({ deviceId: api().deviceId() }).catch(() => []);
    const np = ss[0] && ss[0].NowPlayingItem; if (!np || np.Id === osdFor) return;
    osdFor = np.Id;
    let it; try { it = await getItem(np.Id); } catch (e) { return; }
    const logo = it.ImageTags && it.ImageTags.Logo ? img(it.Id, 'Logo', it.ImageTags.Logo, 600) : (it.ParentLogoImageTag ? img(it.ParentLogoItemId, 'Logo', it.ParentLogoImageTag, 600) : '');
    if (!box) { box = document.createElement('div'); box.className = 'st-osd-title'; document.body.appendChild(box); }
    const top = logo ? `<span class="st-osd-logo" style="background-image:url('${logo}')"></span>` : `<p class="st-osd-name">${esc(it.SeriesName || it.Name)}</p>`;
    const sub = it.Type === 'Episode' ? `<p class="st-osd-sub"><b>S${it.ParentIndexNumber || 0} · É${it.IndexNumber || 0}</b>${esc(it.Name)}</p>` : (it.ProductionYear ? `<p class="st-osd-sub">${esc(it.ProductionYear)}${it.RunTimeTicks ? ' · ' + esc(dur(it.RunTimeTicks)) : ''}</p>` : '');
    box.innerHTML = top + sub;
    if (bottom) box.classList.toggle('is-hidden', bottom.classList.contains('videoOsdBottom-hidden') || bottom.classList.contains('hide'));
  }

  /* ---------- 6. Page acteur : fond tiré de ses films, photo ronde, filmographie en rangée ---------- */
  async function personPage() {
    if (!/^#\/details/.test(location.hash)) return;
    const page = $('.mainAnimatedPage.itemDetailPage:not(.hide)'); const id = hashParam('id');
    if (!page || !id || page.dataset.stPerson === id) return;
    const hero = page.querySelector('.st-detail-hero'); if (!hero || hero.dataset.id !== id) return;
    let it; try { it = await getItem(id); } catch (e) { return; }
    if (it.Type !== 'Person') { page.classList.remove('st-person'); page.dataset.stPerson = id; return; }
    page.dataset.stPerson = id; page.classList.add('st-person');
    const list = (await api().getItems(uid(), { PersonIds: id, Recursive: true, IncludeItemTypes: 'Movie,Series', SortBy: 'ProductionYear,SortName', SortOrder: 'Descending', Fields: 'ProductionYear', ImageTypes: 'Primary' })).Items;
    const withBd = list.filter(x => x.BackdropImageTags && x.BackdropImageTags.length);
    if (withBd.length && !hero.querySelector('.st-detail-img')) {
      const b = withBd[Math.floor(Math.random() * withBd.length)];
      const div = document.createElement('div'); div.className = 'st-detail-img';
      div.style.backgroundImage = `url('${img(b.Id, 'Backdrop', b.BackdropImageTags[0], 1920)}')`;
      hero.insertBefore(div, hero.firstChild);
    }
    const sec2 = page.querySelector('.detailPageSecondaryContainer');
    if (!sec2 || !list.length) return;
    sec2.querySelectorAll('.verticalSection').forEach(s => { if (!s.querySelector('.personCard')) s.classList.add('st-hidden'); });
    const box = document.createElement('section'); box.className = 'st-row st-filmo';
    const card = (x) => `<a class="st-card" href="#/details?id=${x.Id}&serverId=${sid()}" title="${esc(x.Name)}"><span class="st-card-img"><img loading="lazy" alt="" src="${img(x.Id, 'Primary', x.ImageTags.Primary, 320)}"></span><span class="st-card-title">${esc(x.Name)}</span><span class="st-card-sub">${esc(x.ProductionYear || '')}</span></a>`;
    box.innerHTML = `<h2 class="sectionTitle">Dans ta bibliothèque <span class="st-filmo-count">${list.length} titre${list.length > 1 ? 's' : ''}</span></h2>
      <div class="st-row-wrap"><button type="button" class="st-arrow st-prev is-off" aria-label="Précédent"><span class="material-icons" aria-hidden="true">chevron_left</span></button><div class="st-row-scroll">${list.map(card).join('')}</div><button type="button" class="st-arrow st-next" aria-label="Suivant"><span class="material-icons" aria-hidden="true">chevron_right</span></button></div>`;
    sec2.prepend(box);
  }

  /* ---------- 7. Mobile : logo dans la barre du haut (à côté du menu) ---------- */
  function mobileBrand() {
    if (!document.documentElement.classList.contains('layout-mobile')) return;
    const tb = $('.MuiAppBar-root > .MuiToolbar-root'); if (!tb || tb.querySelector('.st-brand')) return;
    const first = tb.querySelector('button, a'); if (!first) return;
    const a = document.createElement('a'); a.href = '#/home'; a.className = 'st-brandlink st-brand-m'; a.setAttribute('aria-label', 'Accueil');
    a.innerHTML = `<span class="st-brand"><svg class="st-brand-mark" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="stbgm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#6d28d9"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#stbgm)"/><path d="M12.5 9.5v13l10-6.5z" fill="#fff"/></svg><b>JELLYFIN</b></span>`;
    first.after(a);
  }

  /* ---------- 8. Plus de menu à gauche : la navigation passe dans le menu de l'avatar ---------- */
  function addNavToUserMenu(paper) {
    if (!paper.querySelector('a[href="#/mypreferencesmenu"]')) return;
    const list = paper.querySelector('ul') || paper;
    const views = window.__stViews || [];
    const links = [['#/home', 'home', 'Accueil'], ...views.map(v => [`#/${v.CollectionType === 'tvshows' ? 'tv' : 'movies'}?topParentId=${v.Id}&collectionType=${v.CollectionType}`, v.CollectionType === 'tvshows' ? 'tv' : 'movie', v.Name]), ...(animeHref() ? [[animeHref(), 'animation', 'Animés']] : []), ['#/home?tab=1', 'favorite', 'Favoris']];
    const old = paper.querySelector('.st-umenu');
    if (old && +old.dataset.n === links.length) return;
    if (old) old.remove();
    const frag = document.createElement('div'); frag.className = 'st-umenu'; frag.dataset.n = links.length;
    frag.innerHTML = links.map(([h, ic, t]) => `<a class="st-mi" href="${h}"><span class="material-icons" aria-hidden="true">${ic}</span>${esc(t)}</a>`).join('') + '<hr class="st-mi-sep">';
    list.prepend(frag);
    frag.addEventListener('click', (e) => { if (!e.target.closest('.st-mi')) return;
      const bd = paper.closest('.MuiPopover-root, .MuiModal-root'); const b = bd && bd.querySelector('.MuiBackdrop-root'); setTimeout(() => b && b.click(), 30); });
  }
  new MutationObserver(() => { document.querySelectorAll('.MuiPopover-paper').forEach(addNavToUserMenu); })
    .observe(document.body, { childList: true, subtree: true });
  async function loadViews() { if (window.__stViews || !api() || !api().getCurrentUserId || !api().getCurrentUserId()) return;
    window.__stViews = []; try { window.__stViews = (await api().getUserViews({}, uid())).Items.filter(v => /^(movies|tvshows)$/.test(v.CollectionType)); } catch (e) { window.__stViews = null; } }
  // Barre d'état du téléphone aux couleurs du thème (application ajoutée à l'écran d'accueil)
  (function () { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = '#0d0b14';
    if (!document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')) { const s = document.createElement('meta'); s.name = 'apple-mobile-web-app-status-bar-style'; s.content = 'black-translucent'; document.head.appendChild(s); } })();

  /* ---------- 9. Catégorie « Animés » : onglet dans la barre du haut + page dédiée ---------- */
  const animeLib = () => (window.__stViews || []).find(v => v.CollectionType === 'tvshows' && /anim/i.test(v.Name));
  const animeHref = () => { if (animeLib()) return ''; const tv = (window.__stViews || []).find(v => v.CollectionType === 'tvshows'); return tv ? `#/list?parentId=${tv.Id}&serverId=${sid()}&st=anime` : ''; };
  const isAnimePage = () => /^#\/list/.test(location.hash) && hashParam('st') === 'anime';
  function animeNav() {
    const h = animeHref(); const tb = $('.MuiAppBar-root > .MuiToolbar-root:first-child');
    if (!h) { const old = tb && tb.querySelector('a.st-nav-anime'); if (old) old.remove(); document.documentElement.classList.remove('st-on-anime');
      const lib = animeLib(); if (tb && lib) { const links = [...tb.querySelectorAll('a.MuiButton-root[href^="#/tv"]')]; const an = links.find(x => x.getAttribute('href').includes(lib.Id)); if (an && an.style.order !== '1') an.style.order = '1'; }
      return; }
    if (!tb) return;
    const tvLink = tb.querySelector('a.MuiButton-root[href^="#/tv"]');
    let a = tb.querySelector('a.st-nav-anime');
    if (!a && tvLink) {
      a = tvLink.cloneNode(true); a.classList.add('st-nav-anime'); a.classList.remove('MuiButton-colorPrimary');
      a.href = h; a.querySelectorAll('.MuiTouchRipple-root, .MuiButton-startIcon').forEach(x => x.remove());
      [...a.childNodes].forEach(n => { if (n.nodeType === 3) n.remove(); }); a.append('Animés');
      tvLink.after(a);
    }
    const on = isAnimePage();
    document.documentElement.classList.toggle('st-on-anime', on);
    if (a) a.classList.toggle('st-nav-on', on);
    if (on && document.title !== 'Animés') document.title = 'Animés';
  }
  async function animeLists() {
    if (window.__stAnime) return window.__stAnime;
    const q = (o) => api().getItems(uid(), Object.assign({ Recursive: true, SortBy: 'SortName', Fields: 'ProductionYear,Overview,Genres,ChildCount,CommunityRating', ImageTypes: 'Primary' }, o)).then(r => r.Items);
    const [st, sg, mt] = await Promise.all([q({ IncludeItemTypes: 'Series', Tags: 'anime' }), q({ IncludeItemTypes: 'Series', Genres: 'Anime' }), q({ IncludeItemTypes: 'Movie', Tags: 'anime' })]);
    const seen = new Set(); const series = [...st, ...sg].filter(x => !seen.has(x.Id) && seen.add(x.Id)).sort((a, b) => (a.SortName || a.Name).localeCompare(b.SortName || b.Name, 'fr'));
    window.__stAnime = { series, movies: mt }; setTimeout(() => { window.__stAnime = null; }, 60000);
    return window.__stAnime;
  }
  async function animePage() {
    if (!isAnimePage()) return;
    const page = $('.mainAnimatedPage.libraryPage:not(.hide)'); if (!page) return;
    const key = location.hash; if (page.dataset.stAnime === key && page.querySelector('.st-anime')) return;
    if (page.dataset.stBusy) return; page.dataset.stBusy = '1';
    let lists; try { lists = await animeLists(); } finally { delete page.dataset.stBusy; }
    const { series, movies } = lists; page.dataset.stAnime = key;
    page.querySelectorAll(':scope > *:not(.st-anime)').forEach(x => x.classList.add('st-hidden'));
    page.classList.add('st-anime-host');
    let box = page.querySelector('.st-anime'); if (!box) { box = document.createElement('div'); box.className = 'st-anime'; page.appendChild(box); }
    const card = (x, sub) => `<a class="st-card" href="#/details?id=${x.Id}&serverId=${sid()}" title="${esc(x.Name)}"><span class="st-card-img">${x.ImageTags && x.ImageTags.Primary ? `<img loading="lazy" alt="" src="${img(x.Id, 'Primary', x.ImageTags.Primary, 360)}">` : ''}</span><span class="st-card-title">${esc(x.Name)}</span><span class="st-card-sub">${esc(sub(x))}</span></a>`;
    const sSub = (x) => [x.ProductionYear, x.ChildCount ? `${x.ChildCount} saison${x.ChildCount > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
    const withBd = series.concat(movies).filter(x => x.BackdropImageTags && x.BackdropImageTags.length);
    const h = withBd[Math.floor(Math.random() * withBd.length)];
    let next = [];
    try { const ids = new Set(series.map(s => s.Id)); next = (await api().getNextUpEpisodes({ userId: uid(), Limit: 40, Fields: 'SeriesId', EnableTotalRecordCount: false })).Items.filter(e => ids.has(e.SeriesId)); } catch (e) {}
    const row = (title, list, cardFn) => `<section class="st-row"><h2 class="sectionTitle">${title}</h2><div class="st-row-wrap"><button type="button" class="st-arrow st-prev is-off" aria-label="Précédent"><span class="material-icons" aria-hidden="true">chevron_left</span></button><div class="st-row-scroll">${list.map(cardFn).join('')}</div><button type="button" class="st-arrow st-next" aria-label="Suivant"><span class="material-icons" aria-hidden="true">chevron_right</span></button></div></section>`;
    const epCard = (e) => `<a class="st-card st-card-wide" href="#/details?id=${e.Id}&serverId=${sid()}" title="${esc(e.SeriesName)}"><span class="st-card-img">${e.ImageTags && e.ImageTags.Primary ? `<img loading="lazy" alt="" src="${img(e.Id, 'Primary', e.ImageTags.Primary, 480)}">` : ''}</span><span class="st-card-title">${esc(e.SeriesName)}</span><span class="st-card-sub">S${e.ParentIndexNumber || 0} · É${e.IndexNumber || 0} · ${esc(e.Name)}</span></a>`;
    box.innerHTML = (h ? `<div class="st-hero st-anime-hero"><div class="st-hero-slide is-on" style="background-image:url('${img(h.Id, 'Backdrop', h.BackdropImageTags[0], 1920)}')"><div class="st-hero-shade"></div><div class="st-hero-body">
        <span class="st-hero-kicker">Animés</span>
        ${h.ImageTags && h.ImageTags.Logo ? `<img class="st-hero-logo" alt="${esc(h.Name)}" src="${img(h.Id, 'Logo', h.ImageTags.Logo, 700)}">` : `<h1 class="st-hero-title">${esc(h.Name)}</h1>`}
        <p class="st-hero-meta">${esc([h.ProductionYear, (h.Genres || []).slice(0, 2).join(' · ')].filter(Boolean).join(' · '))}</p>
        <p class="st-hero-overview">${esc(h.Overview || '')}</p>
        <div class="st-hero-actions"><a class="st-btn st-btn-play" href="#/details?id=${h.Id}&serverId=${sid()}"><span class="material-icons" aria-hidden="true">info</span>Voir la fiche</a></div>
      </div></div></div>` : `<h1 class="st-anime-title">Animés</h1>`)
      + (next.length ? row('Reprendre', next, epCard) : '')
      + `<section class="st-anime-sec"><h2 class="sectionTitle">Séries animées <span class="st-filmo-count">${series.length}</span></h2><div class="st-anime-grid">${series.map(x => card(x, sSub)).join('')}</div></section>`
      + (movies.length ? row(`Films d'animation japonaise <span class="st-filmo-count">${movies.length}</span>`, movies, (x) => card(x, (m) => m.ProductionYear || '')) : '');
    box.querySelectorAll('.st-row-scroll').forEach(sc => sc.dispatchEvent(new Event('scroll')));
  }
  window.addEventListener('hashchange', () => { if (!isAnimePage()) document.querySelectorAll('.st-anime-host').forEach(p => { p.classList.remove('st-anime-host'); p.querySelectorAll(':scope > .st-hidden').forEach(x => x.classList.remove('st-hidden')); const b = p.querySelector('.st-anime'); b && b.remove(); delete p.dataset.stAnime; }); });

  /* ---------- 10. « Continuer de regarder » : une seule carte par série (l'épisode le plus récent) ---------- */
  const seriesOf = {};
  async function dedupeResume() {
    if (!/^#\/home/.test(location.hash)) return;
    const page = $('.mainAnimatedPage:not(.hide)'); if (!page) return;
    for (const sec of page.querySelectorAll('.verticalSection')) {
      const cards = [...sec.querySelectorAll('.card[data-type="Episode"][data-id][data-positionticks]')];
      if (cards.length < 2) continue;
      const sig = cards.map(c => c.dataset.id).join(',');
      if (sec.dataset.stDedup === sig) continue;
      const missing = cards.map(c => c.dataset.id).filter(id => !(id in seriesOf));
      if (missing.length) {
        try { (await api().getItems(uid(), { Ids: missing.join(','), Fields: 'SeriesId' })).Items.forEach(it => { seriesOf[it.Id] = it.SeriesId || it.Id; }); } catch (e) { return; }
      }
      const seen = new Set();
      cards.forEach(c => { const s = seriesOf[c.dataset.id] || c.dataset.id; c.classList.toggle('st-hidden', seen.has(s)); seen.add(s); });
      sec.dataset.stDedup = sig;
    }
  }

  /* ---------- 11. Animations d'intro : à l'ouverture de l'appli et au lancement d'un film / épisode ----------
     Désactivables : localStorage.stIntro = 'off' (animations), localStorage.stIntroSound = 'off' (son). */
  (function () {
    const off = () => localStorage.stIntro === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mark = (id) => `<svg class="st-in-mark" viewBox="0 0 32 32"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#6d28d9"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#${id})"/><path d="M12.5 9.5v13l10-6.5z" fill="#fff"/></svg>`;
    // Petit son maison (grave doux + accord brillant), joué seulement après un clic (lancement d'une vidéo)
    function sound() {
      if (localStorage.stIntroSound === 'off') return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC(); if (ac.state === 'suspended') ac.resume();
        const t = ac.currentTime; const out = ac.createGain(); out.gain.value = 0.16; out.connect(ac.destination);
        const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
        o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.7);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.3);
        [659.25, 830.61, 987.77].forEach((f, i) => {
          const o2 = ac.createOscillator(), g2 = ac.createGain(); o2.type = 'triangle'; o2.frequency.value = f; const s = t + 0.22 + i * 0.07;
          g2.gain.setValueAtTime(0, s); g2.gain.linearRampToValueAtTime(0.22, s + 0.05); g2.gain.exponentialRampToValueAtTime(0.001, s + 1.3);
          o2.connect(g2); g2.connect(out); o2.start(s); o2.stop(s + 1.4);
        });
        setTimeout(() => ac.close(), 2500);
      } catch (e) {}
    }
    function play(kind) {
      if (off() || document.querySelector('.st-intro')) return;
      const d = document.createElement('div'); d.className = 'st-intro st-intro-' + kind; d.setAttribute('aria-hidden', 'true');
      d.innerHTML = `<div class="st-in-rays"></div><div class="st-in-flash"></div><div class="st-in-logo">${mark('stin' + kind)}${kind === 'open' ? '<b>JELLYFIN</b>' : ''}</div>`;
      document.body.appendChild(d);
      if (kind === 'play') sound();
      const dur = kind === 'open' ? 2600 : 1500;
      setTimeout(() => d.classList.add('is-out'), dur - 450); setTimeout(() => d.remove(), dur);
    }
    window.stIntro = play; // test : stIntro('open') ou stIntro('play')
    if (!sessionStorage.stIntroShown) { sessionStorage.stIntroShown = '1'; if (document.body) play('open'); else document.addEventListener('DOMContentLoaded', () => play('open')); }
    // Le lecteur de Jellyfin ajoute un .videoPlayerContainer au <body> dès qu'on lance la lecture (avant le chargement)
    new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.classList && n.classList.contains('videoPlayerContainer')) { play('play'); return; } })
      .observe(document.body || document.documentElement, { childList: true });
  })();

  /* ---------- Boucle ---------- */
  let busy = false;
  async function tick() {
    if (busy || !window.ApiClient || !api().getCurrentUserId || !api().getCurrentUserId()) return;
    busy = true;
    document.documentElement.classList.toggle('st-dash', /^#\/(dashboard|metadata|configurationpage)/.test(location.hash));
    try { mobileBrand(); await loadViews(); animeNav(); await animePage(); await dedupeResume(); await topTen(); await heroVideo(); await seriesEpisodes(); await osdTitle(); await personPage(); } catch (e) { console.warn('[st-extras]', e); }
    busy = false;
  }
  setInterval(tick, 700);
  document.addEventListener('viewshow', () => setTimeout(tick, 60));

  /* ---------- CSS ---------- */
  const css = `
.st-pop { position: fixed; z-index: 1200; background: #1a1626; border-radius: 12px; overflow: hidden; box-shadow: 0 24px 60px rgba(0,0,0,.7), 0 0 0 1px rgba(167,139,250,.18); transform: scale(.82); transform-origin: center top; opacity: 0; transition: transform .2s ease, opacity .2s ease; cursor: pointer; }
.st-pop.is-on { transform: scale(1); opacity: 1; }
.st-pop-media { position: relative; aspect-ratio: 16 / 9; background: #0d0b14 center / cover no-repeat; }
.st-pop-media video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .6s; }
.st-pop.is-playing .st-pop-media video { opacity: 1; }
.st-pop-media::after { content: ""; position: absolute; inset: 0; background: linear-gradient(0deg, #1a1626 0%, rgba(26,22,38,0) 45%); pointer-events: none; }
.st-pop-logo { position: absolute; left: 14px; bottom: 12px; width: 55%; height: 34%; background: left bottom / contain no-repeat; z-index: 1; }
.st-pop-name { position: absolute; left: 14px; right: 14px; bottom: 10px; z-index: 1; font: 700 1.25em/1.1 'Space Grotesk', Inter, sans-serif; color: #fff; text-shadow: 0 2px 10px rgba(0,0,0,.8); }
.st-pop-prog { position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: rgba(255,255,255,.18); z-index: 2; }
.st-pop-prog i { display: block; height: 100%; background: #7c3aed; }
.st-pop-body { padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 8px; }
.st-pop-btns { display: flex; gap: 8px; }
.st-pop-btn { width: 38px; height: 38px; border-radius: 50%; border: 2px solid rgba(255,255,255,.45); background: rgba(13,11,20,.6); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; transition: border-color .15s, background .15s, transform .15s; }
.st-pop-btn .material-icons { font-size: 22px; }
.st-pop-btn:hover { border-color: #fff; transform: scale(1.08); }
.st-pop-btn.is-play { background: #7c3aed; border-color: #7c3aed; }
.st-pop-btn.is-play .material-icons { font-size: 26px; }
.st-pop-btn.is-on { border-color: #a78bfa; color: #a78bfa; }
.st-pop-btn.is-more { margin-left: auto; }
.st-pop-meta { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: .85em; color: #d9d4e6; }
.st-pop-score { color: #a78bfa; font-weight: 700; }
.st-pop-badge { border: 1px solid rgba(255,255,255,.4); border-radius: 4px; padding: 0 5px; font-size: .85em; line-height: 1.5; }
.st-pop-ep { margin: 0; font-size: .85em; color: #fff; font-weight: 600; }
.st-pop-genres { margin: 0; font-size: .82em; color: #fff; }
.st-pop-genres i { font-style: normal; color: #7c3aed; margin: 0 6px; }
.st-pop-ov { margin: 0; font-size: .8em; line-height: 1.45; color: #b9b3c9; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }

.st-top10-tag { display: inline-block; background: linear-gradient(135deg, #a78bfa, #6d28d9); color: #fff; font-size: .62em; letter-spacing: .08em; padding: 4px 8px; border-radius: 6px; vertical-align: middle; margin-right: 6px; }
.st-top10 .st-row-scroll { gap: 6px; }
.st-topcard { flex: 0 0 236px !important; width: 236px !important; max-width: 236px !important; flex-direction: row !important; align-items: flex-end; gap: 0 !important; }
.st-topnum { flex: 0 0 96px; font: 800 170px/.78 'Space Grotesk', Inter, sans-serif; letter-spacing: -.08em; text-align: right; color: #0d0b14; -webkit-text-stroke: 3px #7c3aed; text-shadow: 0 0 24px rgba(124,58,237,.45); margin-right: -14px; position: relative; z-index: 0; user-select: none; }
.st-topcard:nth-child(10) .st-topnum { font-size: 130px; flex-basis: 120px; letter-spacing: -.12em; }
.st-topcard .st-card-img { flex: 0 0 140px; width: 140px; position: relative; z-index: 1; }
.layout-mobile .st-topcard { flex-basis: 150px !important; width: 150px !important; max-width: 150px !important; }
.layout-mobile .st-topnum { flex-basis: 56px; font-size: 104px; margin-right: -10px; -webkit-text-stroke-width: 2px; }
.layout-mobile .st-topcard:nth-child(10) .st-topnum { font-size: 80px; flex-basis: 70px; }
.st-brand-m { display: inline-flex; align-items: center; margin: 0 auto 0 6px; text-decoration: none; }
.layout-mobile .MuiAppBar-root > .MuiToolbar-root:first-child { flex-wrap: nowrap !important; }
.layout-mobile .st-brand-m .st-brand { font-size: 15px; gap: 7px; }
.layout-mobile .st-brand-m .st-brand-mark { width: 24px; height: 24px; }
html:not(.st-dash) .MuiAppBar-root .MuiIconButton-root:has(svg[data-testid="MenuIcon"]) { display: none !important; }
.st-brand-m { margin-left: 2px; }
.MuiPopover-paper { background: #1a1626 !important; border: 1px solid rgba(167,139,250,.18); border-radius: 14px !important; box-shadow: 0 20px 50px rgba(0,0,0,.6) !important; }
.MuiPopover-paper .MuiMenuItem-root, .st-mi { font-family: Inter, sans-serif; color: #e9e5f5; }
.st-umenu { padding: 6px 0 0; }
.st-mi { display: flex; align-items: center; gap: 14px; padding: 10px 18px; font-size: 1rem; font-weight: 600; text-decoration: none; }
.st-mi .material-icons { font-size: 22px; color: #a78bfa; }
.st-mi:hover, .st-mi:active { background: rgba(124,58,237,.18); }
.st-mi-sep { border: 0; border-top: 1px solid rgba(255,255,255,.08); margin: 6px 0; }
.layout-mobile .st-topcard .st-card-img { flex-basis: 100px; width: 100px; }

.st-hero-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 1s ease; z-index: 0; }
.st-hero-slide.is-playing .st-hero-video { opacity: 1; }
.st-hero-slide.is-playing .st-hero-overview { opacity: 0; max-height: 0; margin: 0; transition: opacity .6s, max-height .6s .2s; }
.st-hero-shade, .st-hero-body { z-index: 1; }
.st-hero-mute { position: absolute; right: 3.3%; bottom: 20%; z-index: 3; width: 44px; height: 44px; border-radius: 50%; border: 2px solid rgba(255,255,255,.6); background: rgba(13,11,20,.4); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.st-hero-mute[hidden] { display: none; }

.st-eps { padding: 0 3.3%; }
.st-eps-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; margin-bottom: 14px; }
.st-eps-head .sectionTitle { margin: 0; padding: 0; }
.st-eps-head .st-chips { margin: 0; padding: 0; }
.st-seasons { position: relative; flex: 1 1 0; min-width: 0; display: flex; align-items: center; }
.st-seasons-scroll { flex-wrap: nowrap !important; overflow-x: auto; scroll-behavior: smooth; scrollbar-width: none; padding: 4px 2px !important; }
.st-seasons-scroll::-webkit-scrollbar { display: none; }
.st-seasons-scroll .st-chip { flex: none; }
.st-sarrow { position: absolute; top: 50%; transform: translateY(-50%); z-index: 2; width: 34px; height: 34px; border: 0; padding: 0; background: none; cursor: pointer; color: #fff; display: flex; align-items: center; justify-content: center; transition: opacity .2s; }
.st-seasons-scroll { --l: 0px; --r: 0px; -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 var(--l), #000 calc(100% - var(--r)), transparent 100%); mask-image: linear-gradient(90deg, transparent 0, #000 var(--l), #000 calc(100% - var(--r)), transparent 100%); }
.st-seasons.can-prev .st-seasons-scroll { --l: 64px; }
.st-seasons.can-next .st-seasons-scroll { --r: 64px; }
.st-sarrow .material-icons { font-size: 26px; width: 34px; height: 34px; border-radius: 50%; background: #7c3aed; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,.5); }
.st-sarrow:hover .material-icons { background: #8b5cf6; }
.st-sprev { left: 0; }
.st-snext { right: 0; }
.st-sarrow.is-off { opacity: 0; pointer-events: none; }
.layout-mobile .st-eps-head { flex-direction: column; align-items: stretch; }
.layout-mobile .st-sarrow { width: 28px; height: 28px; }
.layout-mobile .st-sarrow .material-icons { width: 28px; height: 28px; font-size: 22px; }
.st-eps-list { display: flex; flex-direction: column; gap: 4px; max-width: 1100px; }
.st-eps-wait { color: #b9b3c9; }
.st-ep { display: grid; grid-template-columns: 34px 220px 1fr; gap: 18px; align-items: center; padding: 14px 16px; border-radius: 12px; border-bottom: 1px solid rgba(255,255,255,.06); transition: background .15s; }
.st-ep:hover { background: #1a1626; }
.st-ep.is-next { background: linear-gradient(90deg, rgba(124,58,237,.22), rgba(124,58,237,.04)); box-shadow: inset 3px 0 0 #7c3aed; }
.st-ep-num { font: 700 1.6em 'Space Grotesk', Inter, sans-serif; color: #b9b3c9; text-align: center; }
.st-ep-thumb { position: relative; aspect-ratio: 16 / 9; border-radius: 8px; border: 0; padding: 0; background: #241e35 center / cover no-repeat; cursor: pointer; overflow: hidden; display: flex; align-items: center; justify-content: center; }
.st-ep-thumb .material-icons { font-size: 30px; color: #fff; width: 48px; height: 48px; border-radius: 50%; background: rgba(13,11,20,.55); border: 2px solid #fff; display: flex; align-items: center; justify-content: center; opacity: 0; transition: opacity .15s; }
.st-ep:hover .st-ep-thumb .material-icons, .st-ep.is-next .st-ep-thumb .material-icons { opacity: 1; }
.st-ep.is-seen .st-ep-thumb { filter: saturate(.6) brightness(.8); }
.st-ep-body h3 { margin: 0 0 4px; font: 600 1.05em Inter, sans-serif; display: flex; align-items: center; gap: 10px; }
.st-ep-body h3 a { color: #fff; text-decoration: none; }
.st-ep-tag { font-size: .7em; font-weight: 700; color: #fff; background: #7c3aed; padding: 2px 8px; border-radius: 999px; }
.st-ep-seen { font-size: 18px !important; color: #a78bfa; }
.st-ep-meta { margin: 0 0 6px; font-size: .82em; color: #b9b3c9; }
.st-ep-ov { margin: 0; font-size: .88em; line-height: 1.45; color: #d9d4e6; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.layout-mobile .st-eps { padding: 0 16px; }
.layout-mobile .st-ep { grid-template-columns: 130px 1fr; gap: 12px; padding: 10px 0; }
.layout-mobile .st-ep-num { display: none; }
.layout-mobile .st-ep-ov { -webkit-line-clamp: 3; }
.st-eps { background: rgba(13,11,20,.72); border-radius: 16px; padding-top: 18px; padding-bottom: 12px; margin: 0 3.3% 2em; backdrop-filter: blur(6px); }
.layout-mobile .st-eps { margin: 0 0 1.5em; border-radius: 0; }
.st-person .st-detail-hero { height: 64vh; }
.st-person .st-detail-img { filter: blur(4px) brightness(.5) saturate(1.2); transform: scale(1.06); }
.st-person .detailImageContainer .card { border-radius: 50% !important; overflow: hidden; box-shadow: 0 0 0 4px #7c3aed, 0 0 40px rgba(124,58,237,.45), 0 24px 60px rgba(0,0,0,.6) !important; }
.st-person .detailImageContainer .cardPadder, .st-person .detailImageContainer [class*="cardPadder"] { padding-bottom: 100% !important; }
.st-person .detailImageContainer .cardImageContainer, .st-person .detailImageContainer .cardContent { background-position: center 18% !important; border-radius: 50% !important; }
.st-person .detailPagePrimaryContent .overview, .st-person .itemOverview { max-width: 900px; line-height: 1.6; color: #d9d4e6; }
.st-filmo { margin: 0 0 2em; }
.st-filmo .sectionTitle, .st-filmo .st-row-scroll { padding-left: 0 !important; }
.st-person .detailSection .detailVerticalSection:has(.card:not(.personCard)) { display: none !important; }
.st-filmo-count { font: 600 .55em Inter, sans-serif; color: #c4b5fd; background: rgba(124,58,237,.22); padding: 3px 10px; border-radius: 999px; vertical-align: middle; margin-left: 8px; }
/* ---------- Lecteur vidéo ---------- */
.videoOsdBottom { background: linear-gradient(0deg, rgba(13,11,20,.96) 0%, rgba(13,11,20,.55) 60%, rgba(13,11,20,0) 100%) !important; padding: 60px 3% 18px !important; }
.osdHeader { background: linear-gradient(rgba(13,11,20,.85), rgba(13,11,20,0)) !important; }
.videoOsdBottom .osdTextContainer, .videoOsdBottom .osdTimeText { font-family: Inter, sans-serif; }
.videoOsdBottom .sliderMarker.watched, .videoOsdBottom .mdl-slider-background-lower { background: #7c3aed !important; }
.videoOsdBottom .mdl-slider-background-flex { height: 5px !important; border-radius: 5px; overflow: hidden; }
.videoOsdBottom .mdl-slider::-webkit-slider-thumb { background: #a78bfa !important; box-shadow: 0 0 0 5px rgba(124,58,237,.35) !important; }
.videoOsdBottom .mdl-slider::-moz-range-thumb { background: #a78bfa !important; }
.videoOsdBottom .sliderBubble { background: #241e35 !important; border-radius: 8px !important; color: #fff; }
.videoOsdBottom .paper-icon-button-light { border-radius: 50%; transition: color .15s, background .15s, transform .15s; }
.videoOsdBottom .paper-icon-button-light:hover { color: #c4b5fd !important; background: rgba(255,255,255,.08) !important; transform: scale(1.08); }
.videoOsdBottom .btnPause { background: #7c3aed !important; color: #fff !important; box-shadow: 0 0 22px rgba(124,58,237,.6); margin: 0 6px; }
.videoOsdBottom .btnPause:hover { background: #8b5cf6 !important; color: #fff !important; }
.osdMediaStatus { color: #c4b5fd; }
.st-osd-title { position: fixed; left: 3%; top: 76px; z-index: 5; pointer-events: none; transition: opacity .3s; max-width: 46vw; }
.st-osd-title.is-hidden { opacity: 0; }
.st-osd-logo { display: block; width: min(30vw, 380px); height: 90px; background: left bottom / contain no-repeat; filter: drop-shadow(0 4px 14px rgba(0,0,0,.7)); }
.st-osd-name { margin: 6px 0 0; font: 700 1.6em 'Space Grotesk', Inter, sans-serif; color: #fff; text-shadow: 0 2px 12px rgba(0,0,0,.8); }
.st-osd-sub { margin: 6px 0 0; font: 500 1em Inter, sans-serif; color: #e9e5f5; text-shadow: 0 2px 10px rgba(0,0,0,.8); }
.st-osd-sub b { color: #c4b5fd; margin-right: 6px; }
.upNextDialog { background: rgba(26,22,38,.94) !important; border-radius: 14px !important; border: 1px solid rgba(167,139,250,.25); box-shadow: 0 20px 50px rgba(0,0,0,.6); }
.upNextDialog .btnStartNow, .btnSkipIntro { background: #7c3aed !important; color: #fff !important; border-radius: 999px !important; border: 0 !important; font-weight: 600; }
.btnSkipIntro:hover { background: #8b5cf6 !important; }
.layout-mobile .st-osd-title { top: 64px; max-width: 70vw; }
.layout-mobile .st-osd-logo { width: 46vw; height: 56px; }
/* 9. Animés */
.MuiAppBar-root a.st-nav-anime.st-nav-on { color: #fff !important; }
.MuiAppBar-root a.st-nav-anime.st-nav-on::after { content: ""; position: absolute; left: 14px; right: 14px; bottom: 2px; height: 3px; border-radius: 3px; background: var(--st-accent); box-shadow: 0 0 12px rgba(124,58,237,.8); }
html.st-on-anime .MuiAppBar-root a.MuiButton-colorPrimary:not(.st-nav-anime):not(.st-brandlink) { color: var(--st-muted) !important; }
html.st-on-anime .MuiAppBar-root a.MuiButton-colorPrimary:not(.st-nav-anime):not(.st-brandlink)::after { display: none !important; }
.st-anime-host > .st-hidden { display: none !important; }
.st-anime a.st-btn { text-decoration: none !important; }
.st-anime { padding: 0 3.3% 3em; }
.st-anime .st-row .sectionTitle, .st-anime .st-row .st-row-scroll { padding-left: 0 !important; }
.st-anime-title { font: 700 2.4em/1.1 var(--st-title); margin: .4em 0 .6em; }
.st-anime-sec { margin: 1.2em 0 2em; }
.st-anime-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 22px 16px; }
.st-anime-grid .st-card { width: auto; max-width: none; flex: none; }
.st-card-wide { flex-basis: 290px !important; width: 290px !important; max-width: 290px !important; }
.st-card-wide .st-card-img { aspect-ratio: 16 / 9; }
.layout-mobile .st-anime { padding: 0 12px 3em; }
.layout-mobile .st-anime-grid { grid-template-columns: repeat(3, 1fr); gap: 14px 10px; }
.layout-mobile .st-card-wide { flex-basis: 220px !important; width: 220px !important; max-width: 220px !important; }
/* 11. Animations d'intro */
.st-intro { position: fixed; inset: 0; z-index: 100000; background: #0d0b14; display: flex; align-items: center; justify-content: center; overflow: hidden; pointer-events: none; transition: opacity .45s ease; }
.st-intro.is-out { opacity: 0; }
.st-intro-play { background: #000; }
.st-in-logo { position: relative; z-index: 2; display: flex; align-items: center; gap: 26px; font: 700 84px/1 'Space Grotesk', sans-serif; letter-spacing: .08em; color: #fff; }
.st-in-mark { width: 124px; height: 124px; flex: none; filter: drop-shadow(0 0 18px rgba(167,139,250,.9)) drop-shadow(0 0 50px rgba(124,58,237,.8)); animation: st-in-pop 1s cubic-bezier(.2,1.4,.4,1) both; }
.st-in-logo b { background: linear-gradient(90deg, #fff 30%, #c4b5fd); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 14px rgba(167,139,250,.6)); clip-path: inset(0 100% 0 0); animation: st-in-reveal .9s .55s cubic-bezier(.6,0,.2,1) forwards; }
.st-in-rays { position: absolute; inset: -50%; background: repeating-conic-gradient(from 0deg, transparent 0 6deg, rgba(124,58,237,.18) 6deg 8deg); -webkit-mask-image: radial-gradient(circle, #000 0, transparent 55%); mask-image: radial-gradient(circle, #000 0, transparent 55%); animation: st-in-spin 2.6s linear both, st-in-fade 2.6s ease both; }
.st-in-flash { position: absolute; left: 50%; top: 50%; width: 10px; height: 10px; border-radius: 50%; background: radial-gradient(circle, #fff, rgba(167,139,250,.6) 40%, transparent 70%); transform: translate(-50%, -50%) scale(0); animation: st-in-flash .9s .15s ease-out both; }
.st-intro-play .st-in-mark { width: 120px; height: 120px; animation: st-in-pop .7s cubic-bezier(.2,1.4,.4,1) both, st-in-zoom .6s .8s ease-in forwards; }
.st-intro-play .st-in-rays { animation-duration: 1.5s, 1.5s; }
@keyframes st-in-pop { 0% { transform: scale(.2) rotate(-20deg); opacity: 0; } 100% { transform: none; opacity: 1; } }
@keyframes st-in-reveal { to { clip-path: inset(0 0 0 0); } }
@keyframes st-in-spin { to { transform: rotate(40deg); } }
@keyframes st-in-fade { 0% { opacity: 0; } 30% { opacity: 1; } 100% { opacity: .4; } }
@keyframes st-in-flash { 0% { transform: translate(-50%, -50%) scale(0); opacity: 1; } 100% { transform: translate(-50%, -50%) scale(120); opacity: 0; } }
@keyframes st-in-zoom { to { transform: scale(14); opacity: 0; } }
.layout-mobile .st-in-logo { font-size: 36px; gap: 12px; }
.layout-mobile .st-in-mark, .layout-mobile .st-intro-play .st-in-mark { width: 60px; height: 60px; }
`;
  if (!document.getElementById('st-extras-css')) {
    const st = document.createElement('style'); st.id = 'st-extras-css'; st.textContent = css; document.head.appendChild(st);
  }
})();
