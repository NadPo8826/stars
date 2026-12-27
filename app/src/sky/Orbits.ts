import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Body, Ecliptic, HelioVector } from 'astronomy-engine';
import { assetUrl } from '../core/catalog';

export const bodies = [
  Body.Mercury,
  Body.Venus,
  Body.Earth,
  Body.Mars,
  Body.Jupiter,
  Body.Saturn,
  Body.Uranus,
  Body.Neptune,
  Body.Sun,
  Body.Moon,
];
export const diameters = [4879, 12104, 12742, 6779, 139820, 116460, 50724, 49244, 1392700, 3475];
export const periods = [87.97, 224.7, 365.26, 686.98, 4332.59, 10759.2, 30688.5, 60182];
export const day = 86400000;
const axes = [0.387, 0.723, 1, 1.524, 5.203, 9.537, 19.19, 30.07];
const radii = [4, 6, 6.5, 5, 13, 10, 8, 8, 16];
export function position(i: number, date: Date) {
  if (i === 8) return new T.Vector3();
  const { vec } = Ecliptic(HelioVector(bodies[i], date));
  return new T.Vector3(vec.x, vec.z, -vec.y).multiplyScalar((32 + 17 * i) / axes[i]);
}

export function orbits(canvas: HTMLCanvasElement, choose: (i: number) => void, tilt: (v: number) => void) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(400, 400, false);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-176, 176, 176, -176, 1, 1200);
  camera.position.set(250, 440, 120);
  let dirty = true, lastFrame = 0;
  const controls = new OrbitControls(camera, canvas);
  controls.addEventListener('change', () => { dirty = true; });
  controls.enablePan = false;
  controls.minZoom = 0.8;
  controls.maxZoom = 6;
  controls.maxPolarAngle = 1.48;
  controls.addEventListener('change', () => tilt(Math.round(90 - (controls.getPolarAngle() * 180) / Math.PI)));
  scene.add(new T.AmbientLight(0xffffff, 0.54), new T.PointLight(0xfff0dd, 2.5, 0, 0));
  const loader = new T.TextureLoader(),
    textures: T.Texture[] = [];
  function texture(file: string) {
    const map = loader.load(assetUrl('data/3d/' + file), () => { dirty = true; });
    map.colorSpace = T.SRGBColorSpace;
    textures.push(map);
    return map;
  }
  const now = Date.now();
  const tracks = periods.map((p, i) => {
    const pts = Array.from({ length: 150 }, (_, j) => position(i, new Date(now + p * day * (j / 150 - 0.5))));
    const track = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(pts),
      new T.LineBasicMaterial({ transparent: true, opacity: 0.42 }),
    );
    scene.add(track);
    return track;
  });
  const meshes = radii.map((r, i) => {
    const map = texture(bodies[i].toLowerCase() + '.jpg');
    const mesh = new T.Mesh(
      new T.SphereGeometry(r, 48, 32),
      i === 8 ? new T.MeshBasicMaterial({ map }) : new T.MeshStandardMaterial({ map, roughness: 1 }),
    );
    mesh.position.copy(position(i, new Date(now)));
    scene.add(mesh);
    if (i === 5) {
      const geo = new T.RingGeometry(12, 21, 96);
      const v = geo.attributes.position;
      for (let j = 0; j < v.count; j++) geo.attributes.uv.setXY(j, (Math.hypot(v.getX(j), v.getY(j)) - 12) / 9, 0.5);
      const ring = new T.Mesh(
        geo,
        new T.MeshBasicMaterial({ map: texture('saturn-ring.png'), transparent: true, side: T.DoubleSide }),
      );
      ring.rotation.x = Math.PI / 2;
      mesh.rotation.z = 0.46;
      mesh.add(ring);
    }
    return mesh;
  });
  const halo = new T.Mesh(
    new T.RingGeometry(0.95, 1, 72),
    new T.MeshBasicMaterial({ color: 0xffda94, transparent: true, opacity: 0.88, side: T.DoubleSide }),
  );
  scene.add(halo);
  let selected = 5,
    down = [0, 0],
    multi = false;
  function start(e: PointerEvent) {
    if (e.isPrimary) {
      down = [e.clientX, e.clientY];
      multi = false;
    } else multi = true;
  }
  function pick(e: PointerEvent) {
    if (multi || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const box = canvas.getBoundingClientRect();
    let dist = Infinity,
      choice = -1;
    meshes.forEach((m, i) => {
      const v = m.position.clone().project(camera);
      const d = Math.hypot(
        ((v.x + 1) * box.width) / 2 + box.left - e.clientX,
        ((1 - v.y) * box.height) / 2 + box.top - e.clientY,
      );
      if (d < dist && d < Math.max(17, (radii[i] * camera.zoom * box.width) / 352)) {
        choice = i;
        dist = d;
      }
    });
    if (choice >= 0) choose(choice);
  }
  canvas.addEventListener('pointerdown', start);
  canvas.addEventListener('pointerup', pick);
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.setAnimationLoop((t) => {
    if (document.hidden || (!dirty && (!motion || t - lastFrame < 33))) return;
    dirty = false;
    lastFrame = t;
    if (motion) meshes.forEach((m, i) => (m.rotation.y = t * 0.00012 * (i === 1 ? -1 : 1)));
    halo.position.copy(meshes[selected].position);
    halo.quaternion.copy(camera.quaternion);
    halo.scale.setScalar(radii[selected] + 5);
    renderer.render(scene, camera);
  });
  return {
    update(date: Date, index: number) {
      dirty = true;
      selected = index;
      meshes.forEach((mesh, i) => mesh.position.copy(position(i, date)));
      tracks.forEach((track, i) => {
        track.material.color.setHex(i === index ? 0xffd484 : 0x90acdb);
        track.material.opacity = i === index ? 0.96 : 0.42;
      });
    },
    angle(v: number) {
      camera.position.setFromSphericalCoords(500, ((90 - v) * Math.PI) / 180, controls.getAzimuthalAngle());
      controls.update();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      controls.dispose();
      canvas.removeEventListener('pointerdown', start);
      canvas.removeEventListener('pointerup', pick);
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Line) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      textures.forEach((t) => t.dispose());
      renderer.dispose();
    },
  };
}
