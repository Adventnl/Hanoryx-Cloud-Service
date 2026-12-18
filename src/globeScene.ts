import * as T from "three";
import { coordinates } from "./globeCoordinates";

const radius = 1;
const direction = (yaw: number, pitch: number, length = radius) =>
  new T.Vector3(
    length * Math.sin(yaw) * Math.cos(pitch),
    length * Math.sin(pitch),
    length * Math.cos(yaw) * Math.cos(pitch),
  );

// Evaluate the same radial waves for the surface and its project anchors.
const waves = [
  new T.Vector4(3, 2, -2, 0.046),
  new T.Vector4(-2, 5, 3, 0.033),
  new T.Vector4(4, -3, 6, 0.018),
  new T.Vector4(7, 6, 3, 0.009),
];
function surface(p: T.Vector3, t: number) {
  return waves.reduce(
    (r, v, i) =>
      r +
      v.w * Math.sin(p.x * v.x + p.y * v.y + p.z * v.z + t * (0.6 + i * 0.23)),
    radius,
  );
}
function liquid() {
  return new T.ShaderMaterial({
    uniforms: { waves: { value: waves }, clock: { value: 0 } },
    vertexShader: `
      uniform vec4 waves[4];
      uniform float clock;
      varying vec3 viewNormal, eye, local;
      void main(){
        vec3 p = normalize(position);
        float r = 1.;
        vec3 slope = vec3(0.);
        for(int i=0;i<4;i++){
          vec4 wave = waves[i];
          float phase = dot(p,wave.xyz)+clock*(.6+float(i)*.23);
          r += wave.w*sin(phase);
          slope += wave.xyz*wave.w*cos(phase);
        }
        local = p;
        viewNormal = normalMatrix * (p-(slope-p*dot(p,slope))/r);
        vec4 pos = modelViewMatrix*vec4(p*r,1.);
        eye = -pos.xyz;
        gl_Position = projectionMatrix*pos;
      }`,
    fragmentShader: `
      uniform float clock;
      varying vec3 viewNormal, eye, local;
      float band(float x,float width){
        return exp(-pow(abs(x)/width,2.));
      }
      void main(){
        vec3 p=normalize(local), v=normalize(eye), n=normalize(viewNormal);
        vec3 r=reflect(-v,n);
        float rim=pow(1.-clamp(dot(n,v),0.,1.),2.);
        float flow=dot(p,vec3(2.,3.,1.))+sin(p.z*5.+clock*.44)+.5*sin(p.x*6.-clock*.5+p.y*3.);
        float a=r.y+.38*r.x+.23*sin(3.*r.z+clock*.31);
        float b=r.x+.32*r.y-.3*r.z;
        vec3 ice=vec3(.24,.95,1.);
        vec3 blue=vec3(.055,.34,1.);
        vec3 violet=vec3(.49,.32,1.);
        vec3 color=vec3(.008,.035,.103);
        color+=mix(blue,ice,.5+.5*sin(flow))*(.11+.22*(n.y+.5)+.24*band(sin(flow),.49));
        color+=mix(violet,blue,.5+.5*r.x)*band(a+.44,.27)*.74;
        color+=ice*band(a-.48,.25)*.68+vec3(.75,1.,1.)*band(a-.65,.045)*.56;
        color+=mix(ice,violet,.5+.5*r.y)*band(b+.72,.14)*.66;
        color+=ice*band(b-.84,.057)*.56;
        color+=vec3(.75,.91,1.)*pow(max(dot(r,normalize(vec3(-.48,.6,.7))),0.),64.);
        float stripe=flow*3.5;
        color+=ice*band(sin(stripe),.065)*.22*(1.-smoothstep(.05,.3,fwidth(stripe)));
        color+=mix(ice,violet,.5+.5*n.x)*rim*1.24;
        gl_FragColor=vec4(color,1.);
      }`,
  });
}

export type Pin = { key: string; name: string };

export function createGlobe(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(40, 1, 0.02, 30);
  const world = new T.Group();
  scene.add(world);
  const sphere = new T.Mesh(new T.SphereGeometry(radius, 224, 144), liquid());
  world.add(sphere);

  const orbits = new T.Group();
  const tracks: { material: T.LineBasicMaterial; opacity: number }[] = [];
  for (const [size, tilt, opacity] of [
    [1.19, 0.43, 0.44],
    [1.31, -0.38, 0.22],
    [1.42, 0.51, 0.14],
  ]) {
    const points = Array.from({ length: 384 }, (_, i) =>
      direction((i / 384) * Math.PI * 2, 0, size),
    );
    const line = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color: 0x65ddff, transparent: true, opacity }),
    );
    line.rotation.set(tilt, 0, tilt * 0.6);
    tracks.push({ material: line.material, opacity });
    orbits.add(line);
  }
  scene.add(orbits);

  const dots = new T.Group();
  world.add(dots);
  const dotGeometry = new T.SphereGeometry(0.021, 32, 20);
  const dotMaterial = new T.MeshBasicMaterial({
    color: 0xffce87,
    transparent: true,
  });
  const pinMeshes = new Map<string, T.Mesh>();
  const marker = new T.Group();
  const markerDot = new T.Mesh(
    dotGeometry,
    new T.MeshBasicMaterial({ color: 0xffd5a0, depthTest: true }),
  );
  marker.add(markerDot);
  const rings = [0.048, 0.089, 0.135].map((size, i) => {
    const ring = new T.Mesh(
      new T.RingGeometry(
        size - 0.003,
        size,
        128,
        1,
        (i * Math.PI) / 3,
        Math.PI * (i === 1 ? 1.52 : 2),
      ),
      new T.MeshBasicMaterial({
        color: i ? 0x55e5ff : 0xffbf7a,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
      }),
    );
    marker.add(ring);
    return ring;
  });
  world.add(marker);
  let selected = "";
  const ray = new T.Raycaster();
  let width = 0;
  let height = 0;

  return {
    setPins(pins: Pin[]) {
      dots.clear();
      pinMeshes.clear();
      for (const { key } of pins) {
        const { yaw, pitch } = coordinates(key);
        const mesh = new T.Mesh(dotGeometry, dotMaterial);
        mesh.position.copy(direction(yaw, pitch, 1.016));
        dots.add(mesh);
        pinMeshes.set(key, mesh);
      }
    },
    target(key: string) {
      if (selected === key) return;
      selected = key;
      const { yaw, pitch } = coordinates(key);
      const normal = direction(yaw, pitch);
      marker.position.copy(normal).multiplyScalar(1.014);
      marker.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), normal);
    },
    render(
      view: { yaw: number; pitch: number; distance: number },
      spin: number,
      rect: DOMRect,
      x: number,
      y: number,
      frameHeight: number,
      time: number,
      lock: number,
    ) {
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (width !== w || height !== h) {
        renderer.setSize(w, h, false);
        width = w;
        height = h;
      }
      camera.fov = T.MathUtils.radToDeg(
        2 * Math.atan((Math.tan(Math.PI / 9) * h) / frameHeight),
      );
      camera.setViewOffset(w, h, w / 2 - x, h / 2 - y, w, h);
      world.rotation.y = spin;
      orbits.rotation.y = spin * 0.4;
      for (const track of tracks)
        track.material.opacity = track.opacity * (1 - lock);
      sphere.material.uniforms.clock.value = time;
      marker.position.setLength(
        surface(marker.position.normalize(), time) + 0.017,
      );
      for (const pin of pinMeshes.values())
        pin.position.setLength(surface(pin.position.normalize(), time) + 0.018);
      camera.position.copy(
        direction(view.yaw + spin, view.pitch, view.distance),
      );
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      marker.visible = lock > 0;
      dots.visible = lock < 0.98;
      dotMaterial.opacity = 1 - lock;
      for (const [key, pin] of pinMeshes)
        pin.visible = lock === 0 || key !== selected;
      markerDot.scale.setScalar(0.45 + lock * 0.18);
      for (const [i, ring] of rings.entries()) {
        ring.rotation.z = time * (i === 1 ? -0.65 : 0.28);
        ring.scale.setScalar(1 + 0.065 * Math.sin(time * 3 - i));
        ring.material.opacity = lock * (0.89 - i * 0.18);
      }
      renderer.render(scene, camera);
    },
    pick(x: number, y: number) {
      ray.setFromCamera(new T.Vector2(x, y), camera);

      for (const [key, pin] of pinMeshes) {
        const point = pin.getWorldPosition(new T.Vector3());
        const along = point.clone().sub(ray.ray.origin).dot(ray.ray.direction);
        if (along < 0 || point.dot(camera.position) < point.lengthSq())
          continue;
        if (ray.ray.distanceToPoint(point) < 0.045) return key;
      }
    },
    dispose() {
      const geometries = new Set<T.BufferGeometry>([dotGeometry]);
      const materials = new Set<T.Material>([dotMaterial]);
      scene.traverse((object) => {
        if (object instanceof T.Mesh || object instanceof T.Line) {
          geometries.add(object.geometry);
          materials.add(object.material);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      renderer.dispose();
    },
  };
}
