const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();

// The lens is the cursor: it glides after the mouse or a finger, and drifts over the name when left alone
(() => {
  const lens = document.getElementById('lens');
  const name = document.querySelector('.name');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // All positions are the lens centre, in viewport px
  const pos = { x: 0, y: 0 };
  const light = { x: 0, y: 0 };
  const wobble = { stretch: 0, speed: 0 };
  let pointer = null, driftFrom = 0;

  // Drift path follows the name: wide sweep across it, gentle bob over the letters
  const drift = now => {
    const box = name.getBoundingClientRect();
    return {
      x: box.left + box.width * (0.5 + 0.42 * Math.sin(now / 2600)),
      y: box.top + box.height * (0.66 + 0.25 * Math.sin(now / 1700))
    };
  };

  // A lamp above the page lights the glass; it leans towards the pointer
  const lampDirection = () => {
    const x = pointer ? 0.1 + 0.8 * pointer.x / innerWidth : 0.2;
    const y = pointer ? pointer.y / innerHeight : 0;
    const dx = innerWidth * x - pos.x, dy = innerHeight * (0.3 * y - 0.35) - pos.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  };

  const render = () => {
    lens.style.translate = `${pos.x - lens.offsetWidth / 2}px ${pos.y - lens.offsetHeight / 2}px`;
    lens.style.transform = `scale(${(1 + wobble.stretch).toFixed(4)}, ${(1 - wobble.stretch).toFixed(4)})`;
    lens.style.setProperty('--lx', light.x.toFixed(3));
    lens.style.setProperty('--ly', light.y.toFixed(3));
    lens.style.setProperty('--light', (Math.atan2(light.y, light.x) * 180 / Math.PI + 90).toFixed(1) + 'deg');
  };

  const snap = target => {
    Object.assign(pos, target);
    Object.assign(light, lampDirection());
    render();
  };

  const track = e => {
    pointer = { x: e.clientX, y: e.clientY };
    if (still) snap(pointer);
  };
  const press = on => {
    lens.classList.toggle('is-pressed', on);
    lens.liquidGlass.animateStrength(on ? 1.35 : 1);
  };
  const letGo = () => {
    pointer = null;
    driftFrom = performance.now() + 600;
  };

  addEventListener('pointermove', track, { passive: true });
  addEventListener('pointerdown', e => { track(e); press(true); });
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, e => {
      press(false);
      if (e.pointerType === 'touch') letGo(); // a lifted finger is gone; a mouse is still there
    });
  }
  document.documentElement.addEventListener('mouseleave', letGo);

  snap(drift(0));
  if (still) {
    addEventListener('resize', () => { if (!pointer) snap(drift(0)); });
    return;
  }

  // Time-based easing, so the lens feels the same on 60 Hz and 144 Hz screens
  let last = performance.now();
  requestAnimationFrame(function frame(now) {
    const dt = clamp((now - last) / 1000, 0.001, 1 / 30);
    last = now;

    const from = { ...pos };
    const target = pointer || (now > driftFrom ? drift(now) : pos);
    const follow = 1 - Math.exp(-dt * (pointer ? 11 : 3.7));
    pos.x += (target.x - pos.x) * follow;
    pos.y += (target.y - pos.y) * follow;

    // Liquid body: stretches along its motion, then wobbles back to rest
    const speed = (Math.abs(pos.x - from.x) - Math.abs(pos.y - from.y)) / dt;
    const goal = clamp(speed * 0.00013, -0.1, 0.1);
    wobble.speed += ((goal - wobble.stretch) * 410 - wobble.speed * 12) * dt;
    wobble.stretch += wobble.speed * dt;

    const lamp = lampDirection(), ease = 1 - Math.exp(-dt * 7.7);
    light.x += (lamp.x - light.x) * ease;
    light.y += (lamp.y - light.y) * ease;

    render();
    requestAnimationFrame(frame);
  });
})();
