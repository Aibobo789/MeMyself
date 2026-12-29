/*
 * Liquid glass: per-element refraction maps applied through an SVG backdrop filter.
 * Technique: https://kube.io/blog/liquid-glass-css-svg/
 *
 * Usage: <div class="glass" data-glass='{"surface":"circle","bezel":60,"thickness":80}'></div>
 * The instance is exposed as element.liquidGlass.
 */
(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // SVG filters in backdrop-filter only work in Chromium; others get frosted blur
  const supportsRefraction = !!(navigator.userAgentData &&
    navigator.userAgentData.brands.some(b => b.brand === 'Chromium'));

  // Bezel height profiles, x: 0 = outer edge → 1 = flat interior
  const squircle = x => Math.pow(1 - Math.pow(1 - x, 4), 0.25);
  const smootherstep = x => x * x * x * (x * (6 * x - 15) + 10);
  const SURFACES = {
    circle: x => Math.sqrt(1 - (1 - x) ** 2),
    squircle,
    // Between the two: rounder than a squircle, but eases into the centre without a kink
    lens: x => Math.cbrt(1 - (1 - x) ** 3),
    lip: x => {
      const convex = squircle(x);
      const s = smootherstep(x);
      return convex * (1 - s) + (1 - convex) * s;
    }
  };

  const DEFAULTS = {
    surface: 'squircle',
    bezel: 24,        // px, width of the curved rim
    thickness: 50,    // px, glass height: drives refraction strength
    // Optional: bezelRatio / thicknessRatio size these relative to the element's
    // shorter side instead, so the glass looks the same at any size
    bezelRatio: 0,
    thicknessRatio: 0,
    frost: 0,         // px, blur before refraction
    saturation: 1.4,
    ior: 1.5,         // index of refraction
    magnify: 0,       // domed centre, 0.1 = 10% larger
    dispersion: 0,    // colour fringing: refraction spread between red and blue
    reflection: 0,    // how much the rim mirrors the colours around it
    smoothing: 0.6,   // px, antialiasing after refraction
    strength: 1       // multiplier, animate with animateStrength()
  };

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  let defs = null;
  function getDefs() {
    if (!defs) {
      const svgEl = document.createElementNS(SVG_NS, 'svg');
      svgEl.setAttribute('width', 0);
      svgEl.setAttribute('height', 0);
      svgEl.setAttribute('aria-hidden', 'true');
      svgEl.style.position = 'absolute';
      defs = document.createElementNS(SVG_NS, 'defs');
      svgEl.append(defs);
      document.body.append(svgEl);
    }
    return defs;
  }

  function svg(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  }

  // Refraction along one bezel radius (Snell's law): signed px shift, positive = inward
  function bezelProfile(o, bezel) {
    const f = SURFACES[o.surface] || SURFACES.squircle;
    const N = 128, d = 0.001;
    const profile = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5) / N;
      const slope = (f(Math.min(x + d, 1)) - f(Math.max(x - d, 0))) / (2 * d) * o.thickness / bezel;
      const incident = Math.atan(Math.abs(slope));
      const refracted = Math.asin(Math.sin(incident) / o.ior);
      const shift = f(x) * o.thickness * Math.tan(incident - refracted) * Math.sign(slope);
      profile[i] = shift;
    }
    return profile;
  }

  // Two textures at device resolution:
  //   map: R/G = refraction shift (128 = none), B = how strongly the rim mirrors its surroundings
  //   rim: alpha mask for the edge highlight, coloured by a light-aware gradient in CSS
  function renderMaps(w, h, radius, bezel, o) {
    const profile = bezelProfile(o, bezel);
    const N = profile.length;
    const k = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(w * k), H = Math.round(h * k);
    const map = ctx.createImageData(W, H);
    const rim = ctx.createImageData(W, H);
    const hx = w / 2 - radius, hy = h / 2 - radius;
    const pull = 1 - 1 / (1 + o.magnify); // domed centre: sample closer to the middle
    const shifts = new Float32Array(W * H * 2);
    let max = 0.001;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const px = (x + 0.5) / k - w / 2, py = (y + 0.5) / k - h / 2;
        const qx = Math.abs(px) - hx, qy = Math.abs(py) - hy;
        let dist, nx, ny; // signed distance to rounded-rect edge + outward normal
        if (qx > 0 && qy > 0) {
          const l = Math.hypot(qx, qy);
          dist = l - radius; nx = qx / l * Math.sign(px); ny = qy / l * Math.sign(py);
        } else if (qx > qy) {
          dist = qx - radius; nx = Math.sign(px); ny = 0;
        } else {
          dist = qy - radius; nx = 0; ny = Math.sign(py);
        }

        const i = (y * W + x) * 4;
        const inset = Math.max(0, -dist);
        let vx = -px * pull, vy = -py * pull, mirror = 0, a = 0;
        if (inset < bezel) {
          const t = inset / bezel;
          const fi = Math.min(N - 1, Math.max(0, t * N - 0.5));
          const i0 = Math.floor(fi), i1 = Math.min(N - 1, i0 + 1);
          const s = profile[i0] + (profile[i1] - profile[i0]) * (fi - i0);
          vx -= nx * s; vy -= ny * s;
          mirror = Math.pow(1 - t, 3); // Fresnel: grazing angles reflect most
          a = Math.min(1, Math.exp(-inset / 1.5) + 0.32 * Math.exp(-inset / (bezel * 0.22)) * (1 - t));
        }
        shifts[i / 2] = vx; shifts[i / 2 + 1] = vy;
        max = Math.max(max, Math.abs(vx), Math.abs(vy));
        map.data[i + 2] = mirror * 255;
        map.data[i + 3] = 255;
        rim.data[i] = rim.data[i + 1] = rim.data[i + 2] = 255;
        rim.data[i + 3] = a * 255;
      }
    }

    // 8 bits per channel is coarse where the rim stretches the image, so rounding is
    // dithered: stair-steps become fine noise that the smoothing pass removes
    for (let i = 0; i < shifts.length; i++) {
      map.data[(i >> 1) * 4 + (i & 1)] = 128 + shifts[i] / max * 127 + Math.random() - 0.5;
    }

    canvas.width = W; canvas.height = H;
    ctx.putImageData(map, 0, 0);
    const mapUrl = canvas.toDataURL();
    ctx.putImageData(rim, 0, 0);
    const rimUrl = canvas.toDataURL();
    return { mapUrl, rimUrl, max };
  }

  // Keeps a single colour channel, so each can be bent by a different amount
  const CHANNELS = {
    r: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
    g: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
    b: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'
  };

  let count = 0;

  class LiquidGlass {
    constructor(el, opts = {}) {
      this.el = el;
      this.opts = { ...DEFAULTS, ...opts };
      this.strength = this.opts.strength;
      this.max = 0;
      this.id = 'liquid-glass-' + (++count);

      this.filter = svg('filter', { id: this.id, 'color-interpolation-filters': 'sRGB' });
      this.bends = [];
      getDefs().append(this.filter);

      el.liquidGlass = this;
      new ResizeObserver(() => this.schedule()).observe(el);
    }

    set(opts) {
      Object.assign(this.opts, opts);
      this.schedule();
    }

    schedule() {
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(() => this.build());
    }

    build() {
      const w = this.el.offsetWidth, h = this.el.offsetHeight;
      if (!w || !h) return;
      const cssRadius = getComputedStyle(this.el).borderTopLeftRadius;
      const radiusPx = cssRadius.endsWith('%')
        ? parseFloat(cssRadius) / 100 * Math.min(w, h)
        : parseFloat(cssRadius) || 0;
      const radius = Math.min(radiusPx, w / 2, h / 2);
      const size = Math.min(w, h);
      const o = this.opts;
      const bezel = Math.max(1, Math.min(o.bezelRatio ? o.bezelRatio * size : o.bezel, size / 2));
      const thickness = o.thicknessRatio ? o.thicknessRatio * size : o.thickness;
      const { mapUrl, rimUrl, max } = renderMaps(w, h, radius, bezel, { ...o, thickness });
      this.max = max;
      this.buildFilter(w, h, mapUrl);
      this.el.style.setProperty('--rim', `url("${rimUrl}")`);
      this.applyScale();
      this.applyFilter();
    }

    // backdrop → frost → refraction (split by colour) → smoothing → saturation → mirrored rim
    buildFilter(w, h, mapUrl) {
      const o = this.opts;
      const nodes = [
        svg('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: o.frost, result: 'frosted' }),
        svg('feImage', { x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', href: mapUrl, result: 'map' })
      ];
      this.bends = [];
      const bend = (spread, result) => {
        const node = svg('feDisplacementMap', { in: 'frosted', in2: 'map', scale: 0, xChannelSelector: 'R', yChannelSelector: 'G', result });
        this.bends.push({ node, spread });
        nodes.push(node);
      };

      if (o.dispersion > 0) {
        // Shorter wavelengths bend more: red least, blue most
        const spreads = { r: 1 - o.dispersion, g: 1, b: 1 + o.dispersion };
        for (const c in spreads) {
          bend(spreads[c], 'bent-' + c);
          nodes.push(svg('feColorMatrix', { in: 'bent-' + c, values: CHANNELS[c], result: 'only-' + c }));
        }
        nodes.push(
          svg('feComposite', { in: 'only-r', in2: 'only-g', operator: 'arithmetic', k1: 0, k2: 1, k3: 1, k4: 0, result: 'only-rg' }),
          svg('feComposite', { in: 'only-rg', in2: 'only-b', operator: 'arithmetic', k1: 0, k2: 1, k3: 1, k4: 0, result: 'refracted' })
        );
      } else {
        bend(1, 'refracted');
      }

      nodes.push(
        // Displacement has no antialiasing of its own; this takes the jaggies off
        svg('feGaussianBlur', { in: 'refracted', stdDeviation: o.smoothing, result: 'smooth' }),
        svg('feColorMatrix', { in: 'smooth', type: 'saturate', values: o.saturation, result: 'body' })
      );

      if (o.reflection > 0) {
        const gain = 1.6;
        nodes.push(
          svg('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 14, result: 'around' }),
          svg('feColorMatrix', { in: 'around', values: `${gain} 0 0 0 .02  0 ${gain} 0 0 .02  0 0 ${gain} 0 .02  0 0 0 1 0`, result: 'glow' }),
          svg('feColorMatrix', { in: 'map', values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 ${o.reflection} 0 0`, result: 'fresnel' }),
          svg('feComposite', { in: 'glow', in2: 'fresnel', operator: 'in', result: 'mirror' }),
          svg('feBlend', { in: 'mirror', in2: 'body', mode: 'screen' })
        );
      }
      this.filter.replaceChildren(...nodes);
    }

    applyScale() {
      for (const { node, spread } of this.bends) {
        node.setAttribute('scale', (2 * this.max * this.strength * spread).toFixed(2));
      }
    }

    applyFilter() {
      const value = supportsRefraction
        ? `url(#${this.id})`
        : `blur(${4 + this.opts.frost * 2}px) saturate(${this.opts.saturation})`;
      this.el.style.backdropFilter = value;
      this.el.style.webkitBackdropFilter = value;
    }

    animateStrength(target, ms = 400) {
      const from = this.strength, t0 = performance.now();
      cancelAnimationFrame(this.anim);
      const step = now => {
        const p = Math.min(1, (now - t0) / ms);
        this.strength = from + (target - from) * (1 - Math.pow(1 - p, 3));
        this.applyScale();
        if (p < 1) this.anim = requestAnimationFrame(step);
      };
      this.anim = requestAnimationFrame(step);
    }
  }

  LiquidGlass.supportsRefraction = supportsRefraction;
  window.LiquidGlass = LiquidGlass;

  document.querySelectorAll('[data-glass]').forEach(el => {
    new LiquidGlass(el, JSON.parse(el.dataset.glass || '{}'));
  });
})();
