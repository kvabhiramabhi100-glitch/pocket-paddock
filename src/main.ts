import * as THREE from 'three';
import './style.css';
import { manager, setAnisotropy } from './core/assets';
import { Opening } from './core/opening';
import { Controls } from './core/controls';
import { Governor, pickQuality } from './core/quality';
import { buildGroundMap, time } from './world/shared';
import { Lawn, U, bakeHills, buildSky, buildSun, buildTerrain, installHaze } from './meadow/meadow';
import { Pipeline } from './meadow/pipeline';
import { buildFarmyard } from './world/buildings';
import { buildTrees } from './world/vegetation';
import { buildPond } from './world/water';
import { Flock } from './sheep/flock';
import { SHINE, type Contact, type Sheep } from './sheep/sheep';
import { Sound } from './core/sound';
import { Clipper, Motor } from './sheep/clipper';
import { Fluff } from './sheep/fluff';

/** Touch screens show no buttons or text, so gestures and timers do their work. */
const bare = document.documentElement.classList.contains('bare');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function start() {
  const q = pickQuality(), canvas = $<HTMLCanvasElement>('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
  setAnisotropy(Math.min(q.name === 'low' ? 2 : 4, renderer.capabilities.getMaxAnisotropy()));
  manager.onProgress = (_u, n, of) => { $('bar').style.transform = `scaleX(${n / of})`; };
  const loaded = new Promise<void>((ok) => { manager.onLoad = ok; });

  installHaze(); buildGroundMap(); bakeHills(renderer);
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0);   // switches the haze on for the scanned materials
  const cam = new THREE.PerspectiveCamera(36, 1, 0.15, 3000); cam.layers.enable(1);
  const terrain = buildTerrain(q.name === 'high'), lawn = new Lawn(q.grass); scene.add(terrain, lawn.group, buildSky()); buildFarmyard(scene); buildPond(scene, q.reflection);
  await buildTrees(scene); const flock = await Flock.load(scene, cam, 9);

  const clipper = new Clipper(), sound = new Sound(), motor = new Motor(sound), fluff = new Fluff(flock.kit.curl); scene.add(clipper.group, fluff.mesh);
  const controls = new Controls(cam, canvas), lens = new Pipeline(renderer, q.samples), ray = new THREE.Raycaster();
  const dot = $('dot'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  controls.onFirst = () => { if (!controls.tracking) $('hint').classList.add('gone'); };
  const about = $<HTMLDialogElement>('about'), hint = $('hint'), tools = $('tools'), back = $('back'), regrow = $('regrow');
  const choose = (s: Sheep | null) => {
    if (flock.picked && flock.picked !== s) flock.picked.shine = Math.min(flock.picked.shine, 0.4); if (s) s.shine = SHINE; flock.select(s); controls.track(s?.root ?? null); if (s) controls.flank(s.heading); clipper.show(!!s && !s.bare, cam); motor.set(false, 0); label();
  };
  /** Keeps the message and buttons in step with where the job stands. */
  const label = () => {
    const s = flock.picked, n = flock.minds.length, done = flock.minds.filter((m) => m.sheep.bare).length, all = done === n; hint.classList.toggle('gone', !s && !done);
    hint.textContent = s ? (s.bare ? (all ? 'All shorn, and that was the last one' : 'All shorn') : 'Sweep over the wool. Drag elsewhere to turn.') : all ? 'The whole flock is shorn' : `${done} of ${n} shorn. Tap another sheep.`;
    tools.hidden = !s && !all; back.hidden = !s; back.textContent = s?.bare && !all ? 'Next sheep' : 'Back to flock'; back.classList.toggle('main', !!s?.bare); regrow.hidden = s ? s.cut < 0.02 : !all; regrow.textContent = s ? 'Regrow wool' : 'Regrow the flock';
  };
  /** Where a sheep is heard from: left or right of the view, and how far off. */
  const heard = (s: Sheep) => { s.voice = 0.9; const v = s.root.position.clone().project(cam), d = cam.position.distanceTo(s.root.position); return { pan: v.z < 1 ? v.x * 0.7 : 0, far: d, deep: s.root.scale.x ** 3 }; };
  const finish = (s: Sheep) => { controls.drop(); clipper.show(false, cam); s.joy = calm ? 0 : 0.9; const h = heard(s); sound.bleat(h.pan, h.far, h.deep); navigator.vibrate?.([20, 60, 20]); label(); if (bare) { shorn = s; rest = 2.8; } };
  // Without buttons: a shorn sheep is let go by itself, and once all are shorn the flock grows its wool back.
  let shorn: Sheep | null = null, rest = 0, grow = 0;
  const carryOn = (dt: number) => {
    if (rest > 0 && (rest -= dt) <= 0) { if (flock.picked === shorn) choose(null); if (flock.minds.every((m) => m.sheep.bare)) grow = 3; }
    if (grow > 0 && (grow -= dt) <= 0) { for (const m of flock.minds) m.sheep.regrowWool(); if (flock.picked) clipper.show(true, cam); label(); }
  };
  if (bare) controls.onOut = () => choose(null);
  back.onclick = () => choose(null);
  regrow.onclick = () => { const s = flock.picked; for (const m of s ? [s] : flock.minds.map((o) => o.sheep)) m.regrowWool(); if (s) clipper.show(true, cam); label(); };
  const COMB = 0.2; let last: Contact | null = null, sweep = 0;   // metres cut either side of the comb's centre
  const clip = (p: THREE.Vector2) => {
    const s = flock.picked; if (!s || s.bare) return false; ray.setFromCamera(p, cam); const h = s.probe(ray); if (!h) { last = null; return false; }
    // Fill in between pointer samples so a quick stroke leaves no gaps.
    const from = last?.rest, d = from ? from.distanceTo(h.rest) : 0, n = d < 0.8 ? Math.ceil(d / (COMB * 0.5)) : 0; let cut = 0; const q = new THREE.Vector3();
    for (let i = 1; i < n; i++) cut += s.shear(q.lerpVectors(from!, h.rest, i / n), COMB);
    cut += s.shear(h.rest, COMB); clipper.touch(h, cut); fluff.burst(h.point, h.normal, cut); motor.shake(cut); last = h; if (cut && regrow.hidden) label(); return true;
  };
  const tidy = () => { const s = flock.picked; if (!s?.cut || s.bare) return; for (const p of s.tidy()) fluff.burst(p, new THREE.Vector3(p.x - s.root.position.x, 0.2, p.z - s.root.position.z).normalize(), 0.004); if (s.bare) finish(s); };
  controls.onGrab = (p, tool) => {
    const s = flock.picked; if (!s || s.bare) return false; ray.setFromCamera(p, cam); if (!s.probe(ray)) return false;
    last = null; clipper.on = true; motor.set(true, 0); clip(tool); return true;
  };
  controls.onRub = clip; controls.onRelease = () => { last = null; clipper.lift(); motor.set(false, 0); tidy(); };
  const hush = (v: boolean) => { sound.mute(v); $('sound').textContent = v ? 'Sound off' : 'Sound on'; $('sound').setAttribute('aria-pressed', String(!v)); try { localStorage.setItem('paddock-quiet', v ? '1' : ''); } catch { /* storage may be blocked */ } };
  $('sound').onclick = () => hush(!sound.muted); try { if (!bare && localStorage.getItem('paddock-quiet')) hush(true); } catch { /* same */ }
  for (const e of ['pointerup', 'keydown'] as const) addEventListener(e, () => sound.wake());
  // Browsers that allow it go full screen on the first tap. iPhones do not; there the home-screen icon opens without bars.
  if (bare && document.fullscreenEnabled && !/Apple/.test(navigator.vendor) && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches)
    addEventListener('pointerup', () => { document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* not allowed here */ }); }, { once: true });
  // Keyboard: Enter picks the nearest sheep, Space held clips in the middle of the view, Escape steps back.
  let held = false; const mid = new THREE.Vector2(0, 0.02);
  addEventListener('keydown', (e) => {
    if (about.open || e.target instanceof HTMLButtonElement || e.repeat) return;
    if (e.key === 'Escape') choose(null);
    else if (e.key === 'Enter' && !flock.picked) choose(flock.minds.map((m) => m.sheep).sort((a, b) => a.root.position.distanceToSquared(controls.focus) - b.root.position.distanceToSquared(controls.focus))[0]);
    else if (e.key === ' ' && flock.picked && !flock.picked.bare) { e.preventDefault(); held = clipper.on = true; last = null; motor.set(true, 0); }
  });
  const letGo = () => { if (held) { held = false; controls.onRelease!(); } }; addEventListener('keyup', (e) => { if (e.key === ' ') letGo(); }); addEventListener('blur', letGo);
  controls.onTap = (p) => {
    ray.setFromCamera(p, cam); const h = ray.intersectObject(terrain)[0], s = flock.pick(ray);
    if (s && (!h || s.d < h.distance + 0.3)) { choose(s.s); return; }
    if (bare && flock.picked) { choose(null); return; }   // a tap beside the sheep goes back to the flock
    if (!h || flock.picked) return;
    controls.goTo(h.point.x, h.point.z);
    dot.style.translate = `${((p.x + 1) / 2) * canvas.clientWidth}px ${((1 - p.y) / 2) * canvas.clientHeight}px`; dot.getAnimations().forEach((a) => a.cancel());
    dot.animate([{ opacity: 0.9, scale: 0.4 }, { opacity: 0, scale: 1.5 }], { duration: 420, easing: 'cubic-bezier(.2,.7,.3,1)' });
  };
  const fit = () => { const v = renderer.getDrawingBufferSize(new THREE.Vector2()); lens.setSize(v.x, v.y); };
  const star = flock.minds[1], film = new Opening($('film'), star.sheep.root, flock.minds.map((m) => m.sheep.root), () => { star.left = 2; star.sheep.lookGoal.set(0, 0); }); let wide = 36;
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; wide = 36 + 14 * (1 - Math.min(1, cam.aspect / 1.2)); cam.fov = wide * film.zoom; cam.updateProjectionMatrix(); fit(); };
  addEventListener('resize', size);
  const gov = new Governor(q, (s) => { renderer.setPixelRatio(s.dpr); lawn.density(s.grass); if (lens.soft !== s.blur) lens.soft = s.blur; size(); });

  const stats = $('stats'); let shown = 0;
  $('perf').onclick = () => { stats.hidden = !stats.hidden; $('perf').setAttribute('aria-pressed', String(!stats.hidden)); $('perf').textContent = stats.hidden ? 'Show frame rate' : 'Hide frame rate'; };
  $('credits').onclick = () => about.showModal(); about.onclick = (e) => { if (e.target === about) about.close(); };

  let n = 0;
  const frame = (dt: number) => {
    time.value += dt; carryOn(dt); flock.update(dt, cam, gov.now.shells); controls.update(dt); if (film.on) { film.update(dt, cam); cam.fov = wide * film.zoom; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); clipper.update(dt, cam); fluff.update(dt); sound.update(dt, () => heard(flock.minds[Math.floor(Math.random() * flock.minds.length)].sheep)); if (n % 20 === 0 && flock.picked && regrow.hidden !== flock.picked.cut < 0.02) label(); if (held) clip(mid); if (clipper.on) { motor.set(true, clipper.strain); if ((sweep += dt) > 0.5) { sweep = 0; tidy(); } } lawn.update(cam);
    // Focus on what the camera orbits; blur the background more when close to a sheep.
    const d = cam.position.distanceTo(controls.focus), close = controls.tracking ? 1 : 0; lens.lens.focus += (Math.max(1, d - close * 0.35) - lens.lens.focus) * Math.min(1, dt * 6 + 0.02); lens.lens.aperture += ((close ? 5.5 : 1.7) - lens.lens.aperture) * Math.min(1, dt * 4);
    if (film.on) { lens.lens.focus = film.focus; lens.lens.aperture = film.blur; }
    if (n++ % gov.now.shadowEvery === 0) renderer.shadowMap.needsUpdate = true;
    renderer.info.reset(); lens.render(scene, cam, time.value);
  };
  await loaded;
  const sun = buildSun(scene, renderer, q.shadow); renderer.shadowMap.needsUpdate = true; frame(0);
  U.uSunMap.value = sun.shadow.map!.depthTexture; U.uSunMat.value = sun.shadow.matrix; frame(0);
  // Draw the tools once out of sight, so the first pick does not stutter while their shaders are prepared.
  clipper.show(true, cam); fluff.burst(new THREE.Vector3(0, -40, 0), new THREE.Vector3(0, 1, 0), 0.01); flock.minds[0].sheep.detail(true, 4); frame(0.001); clipper.show(false, cam);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); renderer.setAnimationLoop(null); document.body.classList.remove('ready'); $('track').hidden = true; $('fail').textContent = 'The graphics stopped. Reload to carry on.'; $('fail').hidden = $('again').hidden = false; });
  $('again').onclick = () => location.reload();
  const clock = new THREE.Timer();
  renderer.setAnimationLoop((t) => {
    clock.update(t); const raw = Math.max(0, clock.getDelta());   // the first tick can come out negative
    gov.tick(raw); frame(Math.min(raw, 0.05));
    if (!stats.hidden && t - shown > 500) { shown = t; const i = renderer.info.render; stats.textContent = `${gov.fps ? Math.round(gov.fps) + ' fps' : 'measuring'} · ${(i.triangles / 1000).toFixed(0)}k triangles · ${i.calls} draws · ${gov.now.dpr.toFixed(2)}x · ${q.name} ${gov.rung}`; }
  });
  star.sheep.play('idle'); star.state = 'idle'; star.left = 60; film.start(calm); document.body.classList.add('ready');
  if (import.meta.env.DEV) Object.assign(window, { farm: { lens, lawn, U, controls, cam, scene, renderer, frame, sun, gov, flock, choose, clip, clipper, fluff, tidy, motor, sound, label, film, probeAt: (x: number, y: number) => { ray.setFromCamera(new THREE.Vector2((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2), cam); return !!flock.picked?.probe(ray); } } });
}
start().catch((e) => { console.error(e); $('fail').hidden = false; });
