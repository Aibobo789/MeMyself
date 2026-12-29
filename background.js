/*
 * Living background: six liquid scenes drawn by the graphics card, a new one every 4 hours.
 * It follows the visitor's own clock, and the order moves along by one each day,
 * so coming back at the same time tomorrow shows something different.
 *
 * Preview any scene by adding its name to the address, for example index.html#pearl
 */
(() => {
  // All six appear every day, one per 4-hour slot
  const SCHEDULE = ['silk', 'aurora', 'pearl', 'hologram', 'ember', 'chrome'];
  const FADE = 4; // seconds, when the slot changes while the page is open

  const COMMON = `#version 300 es
    precision highp float;
    uniform vec2 R; uniform float T; uniform vec2 M; uniform float A; out vec4 O;
    float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
    // Folds space over itself with layered waves: this is what makes everything look liquid
    vec2 flow(vec2 q,float t){
      for(float i=1.;i<5.;i++){
        q.x+=.62/i*sin(i*1.5*q.y+t*1.3+i*1.7);
        q.y+=.62/i*cos(i*1.4*q.x-t+i*.9);
      }
      return q;
    }
    float fold(vec2 p,float t){vec2 q=flow(p,t);return sin(q.x*1.6+q.y*1.1);}
    // Surface direction of the folds; larger k = flatter
    vec3 slope(vec2 p,float t,float k){
      float e=.006,f=fold(p,t);
      return normalize(vec3(f-fold(p+vec2(e,0.),t),f-fold(p+vec2(0.,e),t),e*k));
    }
    vec3 rainbow(float x){return .5+.5*cos(6.2832*(x+vec3(0.,.33,.67)));}
    vec3 scene(vec2 p);
    void main(){
      vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
      O=vec4(scene(p)+(hash(gl_FragCoord.xy+fract(T))-.5)/160.,A); // grain hides colour banding
    }
    float dim(vec2 p,float k){vec2 v=p*R.y/R;return 1.-k*length(v);}
  `;

  const SCENES = {
    hologram: `vec3 scene(vec2 p){
      vec2 s=p*2.1+M*.12; float t=T*.16; vec2 q=flow(s,t); vec3 n=slope(s,t,2.6);
      float film=q.x*.32+q.y*.24+n.x*.35+T*.02;
      vec3 tint=mix(vec3(.08,.72,1.),vec3(.52,.22,1.),.5+.5*sin(film*6.28));
      tint=mix(tint,vec3(1.,.25,.72),smoothstep(.35,1.,sin(film*6.28+2.2)));
      float l=.5+.5*dot(n,normalize(vec3(-.5,.65,.55)));
      vec3 c=mix(vec3(.05,.03,.17),tint,.12+.75*l*l);
      c+=vec3(.85,.93,1.)*pow(l,26.)*.75+tint*pow(1.-n.z,3.)*.35;
      return c*dim(p,.5);
    }`,

    // Mirror metal: the folds reflect an imaginary studio with bright and dark bands
    chrome: `vec3 metal(vec2 p){
      vec2 s=p*1.9+M*.12; float t=T*.13+31., e=.006;
      float f=fold(s,t), r1=fold(s+vec2(e,0.),t), l1=fold(s-vec2(e,0.),t), u1=fold(s+vec2(0.,e),t), d1=fold(s-vec2(0.,e),t);
      vec3 n=normalize(vec3(l1-r1,d1-u1,e*4.4));
      // How far the surface turns within one pixel: folds too tight to draw cleanly go dark
      float turn=(abs(r1+l1-2.*f)+abs(u1+d1-2.*f))/(e*e)*.86/R.y;
      vec3 r=reflect(vec3(0.,0.,-1.),n);
      float band=.5+.5*sin(r.y*4.2+r.x*2.6+.6);
      band*=1.-smoothstep(.12,.45,turn);
      vec3 c=mix(vec3(.025,.03,.07),vec3(.62,.68,.82),smoothstep(.25,.95,band));
      c+=vec3(1.)*pow(band,14.)*.4;
      c=mix(c,c*(.35+1.3*rainbow(r.x*.55+r.y*.35+.55)),.42*smoothstep(.1,.75,1.-n.z)+.12);
      return c;
    }
    vec3 scene(vec2 p){ // four samples per pixel keep hair-thin reflections smooth
      vec2 a=vec2(.375,.125)/R.y, b=vec2(-.125,.375)/R.y;
      return (metal(p+a)+metal(p-a)+metal(p+b)+metal(p-b))*.25*dim(p,.65)*.88;
    }`,

    // Almost black, with colour only where light grazes a fold
    silk: `vec3 scene(vec2 p){
      vec2 s=p*2.3+M*.1; float t=T*.12+58.; vec2 q=flow(s,t); vec3 n=slope(s,t,1.7);
      float l=max(0.,dot(n,normalize(vec3(-.55,.6,.6))));
      float l2=max(0.,dot(n,normalize(vec3(.8,-.35,.45))));
      vec3 film=mix(vec3(.15,.55,1.),vec3(1.,.3,.75),.5+.5*sin(q.x*1.6+q.y+T*.1));
      vec3 c=vec3(.012,.011,.026)+vec3(.05,.05,.1)*l;
      c+=film*(pow(l,5.)*.42+pow(l,18.)*.4)+vec3(1.)*pow(l,70.)*.5;
      c+=mix(vec3(.1,.35,.9),vec3(.5,.15,.9),.5+.5*sin(q.y*1.3))*pow(l2,5.)*.42;
      return c*dim(p,.4);
    }`,

    // Hanging curtains of light over a starry sky
    aurora: `vec3 scene(vec2 p){
      p+=M*vec2(.03,-.015);
      vec3 c=mix(vec3(.02,.05,.12),vec3(.012,.01,.05),p.y+.5);
      vec2 g=p*70.; float h=hash(floor(g));
      c+=step(.985,h)*smoothstep(.16,.0,length(fract(g)-.5))*(.5+.5*sin(T*1.5+h*800.));
      for(float i=0.;i<4.;i++){
        float t=T*(.07+.015*i)+i*13.;
        float x=p.x*(1.+.15*i)+.28*sin(p.y*1.6+t*1.7+i)+.35*(fbm(vec2(p.x*1.1+i*5.,t))-.5);
        float base=-.34+.13*i+.16*sin(x*2.1+t*1.4+i*2.);
        float y=p.y-base;
        float rays=.35+.65*smoothstep(.2,.8,noise(vec2(x*17.+i*31.,t*1.6)))*(.6+.4*noise(vec2(x*55.,t*3.)));
        float veil=smoothstep(-.015,.07,y)*exp(-max(y,0.)*3.4);
        float gate=smoothstep(.22,.68,fbm(vec2(x*1.3+i*9.,t*.8)));
        vec3 k=mix(vec3(.1,1.,.62),vec3(.2,.5,1.),smoothstep(0.,.3,y));
        k=mix(k,vec3(.75,.2,1.),smoothstep(.18,.6,y));
        c+=k*veil*rays*gate*.95;
      }
      return c;
    }`,

    // Mother-of-pearl: the light one
    pearl: `vec3 scene(vec2 p){
      vec2 s=p*1.8+M*.1; float t=T*.12+77.; vec2 q=flow(s,t); vec3 n=slope(s,t,3.4);
      float l=.5+.5*dot(n,normalize(vec3(-.45,.7,.55)));
      float film=(q.x*.2+q.y*.15+n.x*.35+T*.012)*6.28;
      vec3 tint=mix(vec3(1.,.8,.89),vec3(.82,.8,1.),.5+.5*sin(film));
      tint=mix(tint,vec3(.76,.92,1.),smoothstep(.1,1.,sin(film+2.1)));
      tint=mix(tint,vec3(.8,1.,.93),.6*smoothstep(.75,1.,sin(film*1.3+4.)));
      vec3 c=mix(vec3(.98,.965,.985),tint,.85);
      c*=.72+.32*l;
      return min(c+pow(l,22.)*.22,1.);
    }`,

    // Glowing metal: black, red, orange, then gold where it is hottest
    ember: `vec3 scene(vec2 p){
      vec2 s=p*1.9+M*.12; float t=T*.13+96.; vec3 n=slope(s,t,2.5);
      float l=.5+.5*dot(n,normalize(vec3(-.4,.7,.5)));
      float heat=l*l*(.75+.35*fold(s*.6+3.,t));
      vec3 c=mix(vec3(.045,.008,.03),vec3(.5,.04,.1),smoothstep(.05,.4,heat));
      c=mix(c,vec3(.98,.4,.08),smoothstep(.35,.75,heat));
      c=mix(c,vec3(1.,.78,.36),smoothstep(.7,1.02,heat));
      c+=vec3(1.,.9,.7)*pow(l,34.)*.5+vec3(.5,.05,.35)*pow(1.-n.z,3.)*.35;
      return c*dim(p,.6);
    }`
  };

  const root = document.documentElement;
  const canvas = document.getElementById('scene');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mouse = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
  let programs = {}, current = '', previous = '', fade = 1, clock = 20;

  const scheduled = () => {
    const asked = location.hash.slice(1);
    if (SCHEDULE.includes(asked)) return asked;
    const now = new Date();
    const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
    return SCHEDULE[(day + Math.floor(now.getHours() / 4)) % SCHEDULE.length];
  };

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  function program(name) {
    if (programs[name]) return programs[name];
    const id = gl.createProgram();
    // One oversized triangle covers the screen
    gl.attachShader(id, compile(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}'));
    gl.attachShader(id, compile(gl.FRAGMENT_SHADER, COMMON + SCENES[name]));
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) console.error(name, gl.getProgramInfoLog(id));
    const at = n => gl.getUniformLocation(id, n);
    return programs[name] = { id, R: at('R'), T: at('T'), M: at('M'), A: at('A') };
  }

  function paint(name, opacity) {
    const p = program(name);
    gl.useProgram(p.id);
    gl.uniform2f(p.R, canvas.width, canvas.height);
    gl.uniform1f(p.T, clock);
    gl.uniform2f(p.M, mouse.x, -mouse.y);
    gl.uniform1f(p.A, opacity);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function draw() {
    if (!gl || gl.isContextLost()) return;
    if (fade < 1) paint(previous, 1);
    paint(current, fade * fade * (3 - 2 * fade));
  }
  function setup() {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
  function resize() {
    const scale = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    gl?.viewport(0, 0, canvas.width, canvas.height);
    draw();
  }

  // Colours of the name and lens follow through [data-scene] in style.css
  function update() {
    const next = scheduled();
    if (next === current) return;
    previous = current;
    current = next;
    fade = previous && !still ? 0 : 1;
    root.dataset.scene = current;
    draw();
  }

  if (gl) {
    setup();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { programs = {}; setup(); resize(); });
  } else {
    canvas.remove(); // style.css has a plain gradient for each scene underneath
  }
  update();
  resize();
  addEventListener('resize', resize);
  addEventListener('hashchange', update);
  setInterval(update, 20000);

  if (!gl || still) return;
  addEventListener('pointermove', e => {
    aim.x = e.clientX / innerWidth * 2 - 1;
    aim.y = e.clientY / innerHeight * 2 - 1;
  }, { passive: true });
  let last = performance.now();
  requestAnimationFrame(function frame(now) {
    const dt = Math.min(1 / 20, Math.max(0, (now - last) / 1000));
    const ease = 1 - Math.exp(-dt * 3);
    last = now;
    clock += dt;
    fade = Math.min(1, fade + dt / FADE);
    mouse.x += (aim.x - mouse.x) * ease;
    mouse.y += (aim.y - mouse.y) * ease;
    draw();
    requestAnimationFrame(frame);
  });
})();
