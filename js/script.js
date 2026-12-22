document.getElementById('year').textContent = new Date().getFullYear();

// Mobile nav
const navToggle = document.getElementById('navToggle');
const nav = document.getElementById('nav');

navToggle.addEventListener('click', () => {
  const isOpen = nav.classList.toggle('open');
  navToggle.setAttribute('aria-expanded', isOpen);
});

const closeNav = () => {
  nav.classList.remove('open');
  navToggle.setAttribute('aria-expanded', false);
};

nav.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', closeNav);
});

// Close the mobile menu with Escape (focus returns to the toggle) or a tap outside it
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && nav.classList.contains('open')) {
    closeNav();
    navToggle.focus();
  }
});
document.addEventListener('click', (ev) => {
  if (nav.classList.contains('open') && !nav.contains(ev.target) && !navToggle.contains(ev.target)) closeNav();
});

// Highlight the nav link for the section in view
const navLinks = [...nav.querySelectorAll('a[href^="#"]')];
const sections = navLinks.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      navLinks.forEach((a) => a.classList.toggle('is-current', a.getAttribute('href') === '#' + entry.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach((s) => observer.observe(s));
}

// Project filter
const chips = document.querySelectorAll('.filter-bar .chip');
const cases = document.querySelectorAll('.case');
chips.forEach((chip) => {
  chip.addEventListener('click', () => {
    const filter = chip.dataset.filter;
    chips.forEach((c) => {
      const active = c === chip;
      c.classList.toggle('is-active', active);
      c.setAttribute('aria-pressed', active);
    });
    cases.forEach((card) => {
      card.hidden = filter !== 'all' && !card.dataset.cat.split(' ').includes(filter);
    });
    const status = document.getElementById('filterStatus');
    if (status) {
      const shown = [...cases].filter((c) => !c.hidden).length;
      status.textContent = `Showing ${shown} of ${cases.length} case studies`;
    }
  });
});

// Back-to-top button: show it once the visitor scrolls past the hero
const toTop = document.getElementById('toTop');
if (toTop) {
  const onScroll = () => toTop.classList.toggle('is-visible', window.scrollY > 600);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Interactive PFD: hover, tap, or focus a unit to describe it; flow dashes run only while the diagram is on screen
const pfd = document.querySelector('.pfd');
const pfdInfo = document.getElementById('pfdInfo');
if (pfd && pfdInfo) {
  pfdInfo.hidden = false;
  const units = [...pfd.querySelectorAll('.pfd-unit')];
  const describe = (unit) => {
    units.forEach((u) => u.classList.toggle('is-active', u === unit));
    const [head, ...rest] = unit.dataset.info.split(': ');
    const label = document.createElement('b');
    label.textContent = head + ': ';
    pfdInfo.replaceChildren(label, rest.join(': '));
  };
  units.forEach((unit) => {
    // Transparent hit area over the unit's whole footprint, so the gap between a symbol and its tag is pointable
    const box = unit.getBBox();
    const hit = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    hit.setAttribute('class', 'pfd-hit');
    hit.setAttribute('x', box.x - 4);
    hit.setAttribute('y', box.y - 4);
    hit.setAttribute('width', box.width + 8);
    hit.setAttribute('height', box.height + 8);
    unit.prepend(hit);
    unit.addEventListener('mouseenter', () => describe(unit));
    unit.addEventListener('focus', () => describe(unit));
    unit.addEventListener('click', () => describe(unit));
    unit.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); describe(unit); }
    });
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      pfd.classList.toggle('is-live', entry.isIntersecting && !reduceMotion.matches);
    }).observe(pfd);
  }
}

// Scroll reveal: cards fade up once as they enter the viewport (skipped for reduced motion)
if ('IntersectionObserver' in window && !reduceMotion.matches) {
  const revealer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      revealer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.case, .more-work, .matrix, .timeline-item, .edu-grid, .philosophy').forEach((el) => {
    el.classList.add('reveal');
    revealer.observe(el);
  });
}

// Depth tilt (max 3 degrees) on static case visuals, for mouse and trackpad users only.
// The interactive PFD stays flat so its units remain easy to point at.
if (window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reduceMotion.matches) {
  document.querySelectorAll('.case-visual').forEach((fig) => {
    if (fig.querySelector('.pfd, .drum-slot')) return;
    fig.classList.add('tilt');
    let frame = 0;
    fig.addEventListener('pointermove', (ev) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = fig.getBoundingClientRect();
        const x = (ev.clientX - r.left) / r.width - 0.5;
        const y = (ev.clientY - r.top) / r.height - 0.5;
        fig.style.setProperty('--ry', (x * 6).toFixed(2) + 'deg');
        fig.style.setProperty('--rx', (-y * 6).toFixed(2) + 'deg');
      });
    });
    fig.addEventListener('pointerleave', () => {
      cancelAnimationFrame(frame);
      fig.style.setProperty('--rx', '0deg');
      fig.style.setProperty('--ry', '0deg');
    });
  });
}

// 3D flash-drum viewer (APEX case study). Three.js is downloaded only when the visitor asks for it,
// and every GPU resource is released when the view is closed. Without JavaScript the button stays hidden.
const drumOpen = document.getElementById('drumOpen');
const drumSlot = document.getElementById('drumSlot');
if (drumOpen && drumSlot && 'IntersectionObserver' in window && 'ResizeObserver' in window) {
  const label = drumOpen.querySelector('span');
  let viewer = null;
  let busy = false;
  drumOpen.hidden = false;
  drumOpen.addEventListener('click', async () => {
    if (busy) return;
    if (viewer) {
      viewer.dispose();
      viewer = null;
      drumOpen.setAttribute('aria-expanded', 'false');
      label.textContent = 'View the flash drum in 3D';
      return;
    }
    busy = true;
    label.textContent = 'Loading 3D model…';
    try {
      const { mountDrumViewer } = await import('./drum-viewer.js');
      viewer = mountDrumViewer(drumSlot, { reduceMotion: reduceMotion.matches });
      drumOpen.setAttribute('aria-expanded', 'true');
      label.textContent = 'Close 3D view';
    } catch (err) {
      drumSlot.replaceChildren();
      const msg = document.createElement('p');
      msg.className = 'drum-error';
      msg.textContent = 'The 3D view could not start in this browser (it needs WebGL). The plots below show the same drum responding to a feed step.';
      drumSlot.append(msg);
      drumOpen.hidden = true;
    } finally {
      busy = false;
    }
  });
}
