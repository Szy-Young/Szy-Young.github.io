'use strict';
const data = JSON.parse(document.getElementById('report-data').textContent);
const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const typeClasses = {'Temporal Adjustment':'temporal','Intensity Adjustment':'intensity','Spatial Adjustment':'spatial','Motion Replacement':'replacement'};
const playbackBar = `<div class="playback-bar"><button class="group-play">Play</button><input class="group-seek" type="range" min="0" max="1" step="0.01" value="0" aria-label="Playback time"><span class="group-time">0.00 s</span><label class="group-loop"><input type="checkbox" checked> Loop</label><label class="group-autoplay"><input type="checkbox" checked> Auto Play</label></div>`;
const isOurs = role => role.includes('Ours') || role.startsWith('Round');
const gridClass = {versatile:'single-edits', comparison:'comparisons', 'multi-round':'rounds'};
const instructionHead = (sample, key) => {
  if (!sample.instruction) return '';
  const types = key === 'versatile' && sample.edit_types?.length
    ? `<div class="edit-types" aria-label="Editing types">${sample.edit_types.map(type => `<span class="edit-type ${typeClasses[type] || ''}">${escapeHtml(type)}</span>`).join('')}</div>` : '';
  return `<div class="instruction-head"><p class="instruction-text">“${escapeHtml(sample.instruction)}”</p>${types}</div>`;
};
// Equal-area layout (Multi-Round and Comparison; Versatile overrides it in CSS with a fixed-height stage where each
// clip is fitted to the column width or stage height, whichever binds first). Within a module every video gets the same on-screen area. The module's frame is sized so the
// widest clip spans the full frame width and the tallest clip spans the full frame height; squarer clips keep a margin on
// both axes. The frame never changes size when switching samples. The method label sits directly above each video.
const sampleRatio = sample => {
  const ref = sample.clips.find(clip => isOurs(clip.role) && clip.width && clip.height) || sample.clips.find(clip => clip.width && clip.height);
  return ref ? ref.width / ref.height : 16 / 9;
};
const clipPanel = (sample, clip, rmax) => {
  const ours = isOurs(clip.role);
  const r = sampleRatio(sample);
  const width = (100 * Math.sqrt(r / rmax)).toFixed(3);
  return `
  <div class="media-panel${ours ? ' ours-panel' : ''}">
    <div class="real-video-frame"><div class="video-area"><div class="video-stack" style="--w:${width}%;--ar:${r.toFixed(5)}">
      <div class="media-label${ours ? ' ours' : ''}${clip.role.includes('Ours') ? ' ours-main' : ''}">${escapeHtml(clip.role)}</div>
      <div class="video-box${ours ? ' ours' : ''}"><video playsinline muted preload="none" data-src="${escapeHtml(clip.path)}" poster="${escapeHtml(clip.poster)}" aria-label="${escapeHtml(sample.label + ' ' + clip.role)}"></video><span class="media-state" aria-live="polite"></span></div>
    </div></div></div>
    ${clip.instruction ? `<p class="round-caption">“${escapeHtml(clip.instruction)}”</p>` : ''}
  </div>`;
};
const sampleSlide = (sample, key, rmax) => `${instructionHead(sample, key)}<div class="media-grid real-rounds ${gridClass[key]}">${sample.clips.map(clip => clipPanel(sample, clip, rmax)).join('')}</div>${playbackBar}`;

for (const carousel of document.querySelectorAll('[data-carousel]')) {
  const key = carousel.dataset.carousel;
  const track = carousel.querySelector('.carousel-track');
  const entries = data[key];
  const names = entries.map(entry => entry.label);

  // Thumbnail navigation: Versatile gets one independent strip per navigation group (VMEBench | More Applications, side by side);
  // other modules get a single untitled strip.
  const host = carousel.querySelector('.thumb-strips');
  const grouped = key === 'versatile';
  const strips = new Map();
  const makeStrip = name => {
    const strip = document.createElement('div');
    strip.className = 'thumb-strip';
    strip.innerHTML = `${grouped ? `<div class="thumb-group-title">${escapeHtml(name)}</div>` : ''}<div class="thumb-strip-body"><button class="thumb-nav prev" aria-label="Scroll ${escapeHtml(name)} thumbnails left">‹</button><div class="thumb-scroll" role="group" aria-label="${escapeHtml(grouped ? name : 'Select an example')}"></div><button class="thumb-nav next" aria-label="Scroll ${escapeHtml(name)} thumbnails right">›</button></div>`;
    host.append(strip);
    const scroller = strip.querySelector('.thumb-scroll');
    const prev = strip.querySelector('.prev'), next = strip.querySelector('.next');
    const page = () => Math.max(120, scroller.clientWidth * 0.8);
    prev.addEventListener('click', () => scroller.scrollBy({left: -page(), behavior: 'smooth'}));
    next.addEventListener('click', () => scroller.scrollBy({left: page(), behavior: 'smooth'}));
    const syncNav = () => {
      strip.classList.toggle('has-overflow', scroller.scrollWidth > scroller.clientWidth + 2);
      prev.disabled = scroller.scrollLeft <= 2;
      next.disabled = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2;
    };
    scroller.addEventListener('scroll', syncNav, {passive: true});
    new ResizeObserver(syncNav).observe(scroller);
    return scroller;
  };
  const stripFor = name => {
    if (!strips.has(name)) strips.set(name, makeStrip(name));
    return strips.get(name);
  };
  const dots = entries.map((entry, i) => {
    const button = document.createElement('button');
    button.className = 'carousel-dot';
    button.setAttribute('aria-label', `Show ${names[i]}`);
    button.setAttribute('aria-controls', track.id);
    button.title = entry.instruction || names[i];
    const source = entry.clips.find(clip => clip.role === 'Source');
    button.innerHTML = `<img src="${escapeHtml(source.poster)}" alt="" loading="lazy">`;
    button.addEventListener('click', () => update(i));
    stripFor(grouped ? entry.navigation_group || 'VMEBench' : 'all').append(button);
    return button;
  });
  host.style.setProperty('--strip-cols', [...strips.values()].map(() => "minmax(0, 1fr)").join(' '));
  // Bring the selected thumbnail into view inside its own strip without scrolling the page.
  const revealDot = dot => {
    const scroller = dot.parentElement;
    const left = dot.offsetLeft, right = left + dot.offsetWidth;
    if (left < scroller.scrollLeft + 8) scroller.scrollTo({left: left - 40, behavior: 'smooth'});
    else if (right > scroller.scrollLeft + scroller.clientWidth - 8) scroller.scrollTo({left: right - scroller.clientWidth + 40, behavior: 'smooth'});
  };

  let selected = 0;
  let visible = false;
  const ratios = entries.map(sampleRatio);
  const rmax = Math.max(...ratios), rmin = Math.min(...ratios);
  carousel.style.setProperty('--box-ar', Math.sqrt(rmax * rmin).toFixed(5));
  track.innerHTML = entries.map((entry, i) => `<article class="slide" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${names.length}: ${escapeHtml(names[i])}">${sampleSlide(entry, key, rmax)}</article>`).join('');
  const slides = [...track.children];
  function update(i, first = false) {
    if (!first && i !== selected) {
      stopMedia(slides[selected], true);
      selected = i;
      slides.forEach((slide, j) => {slide._visible = visible && j === i;});
      if (visible) {loadMedia(slides[i]); slides[i]._autoplay?.();}
    }
    selected = i;
    dots.forEach((dot, j) => dot.setAttribute('aria-current', String(i === j)));
    slides.forEach((slide, j) => {slide.hidden = i !== j; slide.setAttribute('aria-hidden', String(i !== j));});
    if (!first) revealDot(dots[i]);
  }
  carousel.addEventListener('keydown', event => {
    if (event.target.closest('input')) return;
    if (event.key === 'ArrowRight') update((selected + 1) % names.length);
    else if (event.key === 'ArrowLeft') update((selected - 1 + names.length) % names.length);
  });
  update(0, true);
  slides.forEach(setupPlayback);
  new IntersectionObserver(items => {
    for (const item of items) {
      visible = item.isIntersecting;
      slides.forEach((slide, i) => {slide._visible = visible && i === selected;});
      if (visible) {loadMedia(slides[selected]); slides[selected]._autoplay?.();}
      else stopMedia(slides[selected], false);
    }
  }, {threshold: 0.05}).observe(carousel);
}

function loadMedia(slide) {
  slide.querySelectorAll('video').forEach(v => {
    if (!v.getAttribute('src')) {v.src = v.dataset.src; v.load();}
  });
}
function stopMedia(slide, unload) {
  slide._pause?.();
  if (unload) slide.querySelectorAll('video').forEach(v => {v.removeAttribute('src'); v.load();});
}
function setupPlayback(slide) {
  const videos = [...slide.querySelectorAll('video')];
  const play = slide.querySelector('.group-play');
  const seek = slide.querySelector('.group-seek');
  const time = slide.querySelector('.group-time');
  const loop = slide.querySelector('.group-loop input');
  const autoplay = slide.querySelector('.group-autoplay input');
  let running = false, buffering = false, epoch = 0, position = 0, start = 0, frame = 0;
  const duration = () => Math.max(0, ...videos.map(v => Number.isFinite(v.duration) ? v.duration : 0));
  function pause() {
    epoch++; running = false; buffering = false; cancelAnimationFrame(frame);
    videos.forEach(v => v.pause()); play.textContent = 'Play';
  }
  slide._pause = pause;
  function setTime(t) {
    position = Math.min(duration(), Math.max(0, t));
    videos.forEach(v => {
      if (v.readyState >= 1) v.currentTime = Math.min(position, Math.max(0, v.duration - 0.001));
    });
    videos.forEach(v => {v.parentElement.querySelector('.media-state').textContent = '';});
    seek.value = String(position); time.textContent = position.toFixed(2) + ' s';
  }
  async function startPlayback() {
    loadMedia(slide);
    const token = ++epoch;
    if (position >= duration() - 0.02) setTime(0);
    try {
      if (videos.some(v => v.readyState < 2 || v.seeking)) time.textContent = 'Loading videos…';
      await Promise.all(videos.map(v => new Promise((resolve, reject) => {
        if (v.error) {reject(new Error('Media error'));return;}
        if (v.readyState >= 2 && !v.seeking) {resolve();return;}
        const timer = setTimeout(() => finish(new Error('Media timeout')), 15000);
        const check = () => {if (v.readyState >= 2 && !v.seeking) finish();};
        const error = () => finish(new Error('Media error'));
        function finish(err) {
          clearTimeout(timer);v.removeEventListener('canplay',check);v.removeEventListener('seeked',check);v.removeEventListener('error',error);
          err ? reject(err) : resolve();
        }
        v.addEventListener('canplay',check);v.addEventListener('seeked',check);v.addEventListener('error',error);
      })));
      if (token !== epoch) return;
      await Promise.all(videos.filter(v => position < v.duration - 0.02).map(v => v.play()));
      if (token !== epoch) return;
      running = true; play.textContent = 'Pause'; start = performance.now() - position * 1000;
      frame = requestAnimationFrame(tick);
    } catch (_) {
      if (token !== epoch) return;
      pause(); time.textContent = 'Playback unavailable; try again.';
    }
  }
  function tick(now) {
    if (!running) return;
    position = Math.min(duration(), (now - start) / 1000);
    videos.forEach(v => {
      if (position >= v.duration) {v.pause(); v.parentElement.querySelector('.media-state').textContent = 'Ended';}
      else if (Math.abs(v.currentTime - position) > 0.15 && !v.seeking) v.currentTime = position;
    });
    seek.value = String(position); time.textContent = position.toFixed(2) + ' s';
    if (position >= duration()) {
      pause();
      if (loop.checked) {setTime(0);startPlayback();}
      return;
    }
    frame = requestAnimationFrame(tick);
  }
  play.addEventListener('click', () => running ? pause() : startPlayback());
  slide._autoplay = () => {if (autoplay.checked && slide._visible) startPlayback();};
  autoplay.addEventListener('change', () => {if (autoplay.checked) slide._autoplay(); else pause();});
  seek.addEventListener('input', () => {pause();setTime(Number(seek.value));});
  videos.forEach(v => {
    v.addEventListener('loadedmetadata', () => {seek.max = String(duration());});
    v.addEventListener('canplay', () => {
      v.parentElement.querySelector('.media-state').textContent = '';
      if (buffering && slide._visible && videos.every(v => v.readyState >= 3)) {buffering = false;startPlayback();}
      else if (!running) time.textContent = position.toFixed(2) + ' s';
    });
    v.addEventListener('waiting', () => {if (running && v.readyState < 3) {pause();buffering = true;time.textContent = 'Buffering…';}});
    v.addEventListener('error', () => {
      if (!v.getAttribute('src')) return;
      pause();v.parentElement.querySelector('.media-state').textContent = 'Video unavailable';
    });
  });
}

// Hero teaser: play source and result in lockstep, restart both together on loop.
(() => {
  const videos = [...document.querySelectorAll('.teaser-video')];
  if (!videos.length) return;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let running = false;
  const ready = () => videos.every(v => v.readyState >= 3);
  function restart() {
    videos.forEach(v => {v.currentTime = 0;});
    Promise.all(videos.map(v => v.play())).then(() => {running = true;}).catch(() => {running = false;});
  }
  function onEnded() {
    if (videos.every(v => v.ended || v.currentTime >= v.duration - 0.05)) setTimeout(restart, 400);
  }
  videos.forEach(v => {
    v.addEventListener('ended', onEnded);
    v.addEventListener('canplaythrough', () => {if (!running && !reduceMotion && ready()) restart();});
    v.addEventListener('click', () => {
      if (videos[0].paused) restart(); else videos.forEach(x => x.pause());
    });
  });
  new IntersectionObserver(([entry]) => {
    if (reduceMotion) return;
    if (entry.isIntersecting) {if (ready()) Promise.all(videos.map(v => v.play())).catch(() => {});}
    else videos.forEach(v => v.pause());
  }, {threshold: 0.1}).observe(videos[0].closest('.teaser'));
})();

// BibTeX copy button.
(() => {
  const button = document.querySelector('.bibtex-copy');
  const code = document.getElementById('bibtex-code');
  if (!button || !code) return;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = 'Copied';
    } catch (_) {
      getSelection().selectAllChildren(code);
      button.textContent = 'Press Ctrl/⌘+C';
    }
    setTimeout(() => {button.textContent = 'Copy';}, 1600);
  });
})();
