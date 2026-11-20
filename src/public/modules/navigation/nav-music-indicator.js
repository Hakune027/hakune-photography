/**
 * HAKUNE ARCHIVE — Option A Menu Bar Music Playback Indicator
 * Connects music-box.html playback & AnalyserNode breath state to .archive-nav
 */
(function () {
  var STYLE_ID = 'hakune-nav-eq-style';
  var BASE_CSS = [
    '.archive-nav nav a[data-music-nav="true"],',
    '.archive-nav nav a[data-nav="music"],',
    '.archive-nav nav a[href*="music"]{display:inline-flex;align-items:center;gap:0}',
    '.archive-nav .nav-eq{display:inline-flex;align-items:flex-end;gap:1px;width:0;height:9px;margin-left:0;overflow:hidden;opacity:0;flex:none;transform:translateY(-.5px);transition:width 320ms cubic-bezier(.16,1,.3,1),margin-left 320ms cubic-bezier(.16,1,.3,1),opacity 220ms ease;pointer-events:none}',
    '.archive-nav.is-music-playing .nav-eq{width:5px;margin-left:6px;opacity:1}',
    '.archive-nav .nav-eq+small{margin-left:6px;transition:margin-left 320ms cubic-bezier(.16,1,.3,1)}',
    '.archive-nav .nav-eq i{display:block;flex:0 0 1px;width:1px;height:9px;background:var(--accent,#B83B32);transform-origin:bottom;animation:navEqPulse 820ms ease-in-out infinite alternate;animation-play-state:paused}',
    '.archive-nav.is-music-playing .nav-eq i{animation-play-state:running}',
    '.archive-nav .nav-eq i:nth-child(2){animation-delay:-260ms}',
    '.archive-nav .nav-eq i:nth-child(3){animation-delay:-520ms}',
    '@keyframes navEqPulse{from{transform:scaleY(.28)}to{transform:scaleY(calc(.6 + var(--music-breath,.35) * .4))}}',
    '@media (max-width:640px){.archive-nav nav a[data-music-nav="true"],.archive-nav nav a[data-nav="music"],.archive-nav nav a[href*="music"]{gap:5px}.archive-nav .nav-eq{height:8px}.archive-nav .nav-eq i{height:8px}.archive-nav.is-music-playing .nav-eq{width:5px;margin-left:0}}',
    '@media (max-width:390px){.archive-nav nav a[data-music-nav="true"],.archive-nav nav a[data-nav="music"],.archive-nav nav a[href*="music"]{gap:4px}.archive-nav.is-music-playing .nav-eq{width:5px;margin-left:0}}',
    '@media (prefers-reduced-motion:reduce){.archive-nav .nav-eq,.archive-nav .nav-eq+small{transition:none}.archive-nav .nav-eq i{animation:none!important;transform:none}.archive-nav.is-music-playing .nav-eq i:nth-child(1){height:4px}.archive-nav.is-music-playing .nav-eq i:nth-child(2){height:7.5px}.archive-nav.is-music-playing .nav-eq i:nth-child(3){height:5px}}'
  ].join('');

  var playbackState = {
    playing: false,
    title: '',
    breath: 0
  };

  function ensureBaseStyle() {
    var style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = BASE_CSS;
  }

  function findMusicNavLinks() {
    var nav = document.querySelector('.archive-nav');
    if (!nav) return [];
    var links = Array.prototype.slice.call(nav.querySelectorAll('nav a, a'));
    return links.filter(function (a) {
      if (a.classList.contains('archive-nav__brand')) return false;
      if (a.dataset && (a.dataset.musicNav === 'true' || a.dataset.nav === 'music' || a.dataset.route === 'music')) {
        return true;
      }
      var href = (a.getAttribute('href') || '').toLowerCase();
      if (href.indexOf('music') !== -1) return true;
      var text = (a.textContent || '').trim();
      return /^(音乐盒|音樂盒|music\s*box|音楽盒|オルゴール)$/i.test(text);
    });
  }

  function ensureNavEqMarkup() {
    var links = findMusicNavLinks();
    links.forEach(function (link) {
      link.setAttribute('data-music-nav', 'true');
      if (!link.querySelector('.nav-eq')) {
        var eq = document.createElement('span');
        eq.className = 'nav-eq';
        eq.setAttribute('aria-hidden', 'true');
        eq.innerHTML = '<i></i><i></i><i></i>';
        var musicLabel = link.querySelector('small');
        if (musicLabel) link.insertBefore(eq, musicLabel);
        else link.appendChild(eq);
      }
      if (playbackState.playing && playbackState.title) {
        link.setAttribute('title', '正在播放：' + playbackState.title);
      } else {
        link.removeAttribute('title');
      }
    });
  }

  function applyStateToNav() {
    var nav = document.querySelector('.archive-nav');
    if (!nav) return;
    ensureNavEqMarkup();
    nav.classList.toggle('is-music-playing', playbackState.playing);
    nav.style.setProperty('--music-breath', playbackState.playing ? String(playbackState.breath) : '0');
  }

  function handlePlaybackMessage(data) {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'hakune-music-playback') {
      playbackState.playing = Boolean(data.playing);
      playbackState.title = data.title || '';
      if (!playbackState.playing) playbackState.breath = 0;
      applyStateToNav();
    } else if (data.type === 'hakune-music-breath') {
      playbackState.breath = Number(data.breath) || 0;
      var nav = document.querySelector('.archive-nav');
      if (nav && playbackState.playing) {
        nav.style.setProperty('--music-breath', String(playbackState.breath));
      }
    }
  }

  function queryEmbeddedMusicFrames() {
    var origin = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : '*';
    var frames = document.querySelectorAll('iframe');
    frames.forEach(function (frame) {
      try {
        if (frame.contentWindow) {
          frame.contentWindow.postMessage({ type: 'hakune-music-query-playback' }, origin);
        }
      } catch (e) {}
    });
  }

  window.addEventListener('message', function (event) {
    if (window.location.origin && window.location.origin !== 'null' && event.origin !== window.location.origin) {
      return;
    }
    handlePlaybackMessage(event.data);
  });

  window.addEventListener('hakune-music-playback', function (event) {
    handlePlaybackMessage(event.detail);
  });

  window.addEventListener('hakune-music-breath', function (event) {
    handlePlaybackMessage(event.detail);
  });

  function init() {
    ensureBaseStyle();
    applyStateToNav();
    queryEmbeddedMusicFrames();

    if (typeof MutationObserver === 'function' && document.body) {
      var observer = new MutationObserver(function () {
        applyStateToNav();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
