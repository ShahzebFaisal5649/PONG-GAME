// The arcade cabinet in three.js. The game canvas is its screen; the camera moves in when a
// match starts, and the joystick follows the player's paddle. Lazy loaded.
export async function createCabinet(stage, court, onPointer) {
  const THREE = await import('three');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor('#d9cdb2');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  stage.prepend(canvas);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1.5, 0.1, 100);
  scene.add(new THREE.HemisphereLight('#fff6df', '#4b3b28', 1.5));
  const sun = new THREE.DirectionalLight('#fff1d6', 2);
  sun.position.set(5, 9, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 9, bottom: -6 });
  scene.add(sun);

  const paint = (color, roughness = 0.55) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });
  const orange = paint('#ef5b2b'), ink = paint('#1b1917', 0.7), cream = paint('#f4ecd8'), teal = paint('#1f6f66'), chrome = paint('#c9c4b8', 0.25);
  const add = (geometry, material, x, y, z, parent = scene) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d, material, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);
  add(new THREE.PlaneGeometry(60, 60), paint('#cdbf9f', 0.95), 0, -4.4, 0).rotation.x = -Math.PI / 2;

  // Side panels cut from the classic upright profile (drawn in the z/y plane).
  const side = new THREE.Shape([[-1.9, -4.4], [1.5, -4.4], [1.5, -1.9], [2.2, -1.55], [0.75, -1.05], [0.3, 2.45], [1.25, 2.75], [1.1, 3.9], [-1.9, 3.9]]
    .map(([z, y]) => new THREE.Vector2(z, y)));
  const panel = new THREE.ExtrudeGeometry(side, { depth: 0.22, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  for (const x of [-2.98, 2.76]) add(panel, orange, x, 0, 0).rotation.y = -Math.PI / 2;
  for (const x of [-3.2, 3.02]) { box(0.02, 4.2, 0.18, cream, x + (x < 0 ? -0.01 : 0.01), -1.2, -0.9); box(0.02, 4.2, 0.18, teal, x + (x < 0 ? -0.01 : 0.01), -1.2, -0.55); }

  box(5.6, 8.3, 0.2, ink, 0, -0.25, -1.75);                 // back
  box(5.55, 2.4, 0.2, ink, 0, -3.15, 1.35);                 // coin door wall
  box(1.5, 1.5, 0.08, chrome, 0, -3.1, 1.48);
  for (const x of [-0.3, 0.3]) box(0.08, 0.5, 0.06, orange, x, -2.9, 1.54);
  box(5.55, 0.2, 3, ink, 0, 3.82, -0.35);                   // roof

  // Screen, tilted back inside a black bezel.
  const screen = new THREE.Group();
  screen.position.set(0, 0.62, 0.42);
  screen.rotation.x = -0.127;
  scene.add(screen);
  box(5.55, 3.75, 0.12, ink, 0, 0, -0.12, screen);
  const texture = new THREE.CanvasTexture(court);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 5.1 * 560 / 900), new THREE.MeshBasicMaterial({ map: texture }));
  glass.position.z = 0.02;
  screen.add(glass);

  const marquee = document.createElement('canvas');
  marquee.width = 1024; marquee.height = 192;
  const m = marquee.getContext('2d');
  await document.fonts.load("120px 'Alfa Slab One'").catch(() => {});
  m.fillStyle = '#f4ecd8'; m.fillRect(0, 0, 1024, 192);
  m.fillStyle = '#1b1917'; m.fillRect(0, 0, 1024, 12); m.fillRect(0, 180, 1024, 12);
  m.fillStyle = '#c4461b'; m.font = "112px 'Alfa Slab One', Georgia, serif"; m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillText('PONG CLASSIC', 512, 100);
  const sign = new THREE.CanvasTexture(marquee);
  sign.colorSpace = THREE.SRGBColorSpace;
  const lit = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 1.03), new THREE.MeshBasicMaterial({ map: sign }));
  lit.position.set(0, 3.22, 1.17);
  lit.rotation.x = -0.12;
  scene.add(lit);
  box(5.55, 0.2, 2.9, ink, 0, 2.6, -0.4);

  // Control deck with a joystick and two buttons per player.
  const deck = new THREE.Group();
  deck.position.set(0, -1.52, 1.45);
  deck.rotation.x = 0.33;
  scene.add(deck);
  box(5.55, 0.18, 1.55, cream, 0, 0, 0, deck);
  const sticks = [[-1.7, orange], [1.2, teal]].map(([x, colour]) => {
    add(new THREE.CylinderGeometry(0.34, 0.38, 0.08, 32), ink, x, 0.12, 0, deck);
    const stick = new THREE.Group();
    stick.position.set(x, 0.12, 0);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 16), chrome, 0, 0.3, 0, stick);
    add(new THREE.SphereGeometry(0.2, 32, 20), colour, 0, 0.66, 0, stick);
    deck.add(stick);
    for (let i = 0; i < 2; i++) add(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 24), colour, x + 0.75 + i * 0.45, 0.13, 0.12 - i * 0.18, deck);
    return stick;
  });

  let playing = false, visible = true, frame = 0, lean = [0, 0];
  const look = new THREE.Vector3(0, -0.2, 0), where = new THREE.Vector3(8, 3.2, 17), goalAt = new THREE.Vector3(), goalLook = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(screen.quaternion);
  const tick = now => {
    frame = 0;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    if (playing) {  // head on, screen filling the view
      const distance = Math.max(3.5 / (2 * tan), 5.35 / (2 * tan * camera.aspect)) + 0.1;
      goalLook.copy(screen.position).y += 0.12;
      goalAt.copy(goalLook).addScaledVector(normal, distance);
    } else {
      const turn = calm() ? 0.42 : 0.42 + Math.sin(now / 4200) * 0.2;
      const distance = Math.max(10 / (2 * tan), 8.2 / (2 * tan * camera.aspect));
      goalLook.set(0, -0.35, 0);
      goalAt.set(Math.sin(turn) * distance, 2.4, Math.cos(turn) * distance);
    }
    const k = calm() ? 1 : 0.075;
    where.lerp(goalAt, k);
    look.lerp(goalLook, k);
    camera.position.copy(where);
    camera.lookAt(look);
    sticks.forEach((s, i) => { s.rotation.x += (lean[i] * 0.4 - s.rotation.x) * 0.3; });
    renderer.render(scene, camera);
    wake();
  };
  const wake = () => { if (!frame && visible) frame = requestAnimationFrame(tick); };
  const size = new ResizeObserver(() => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wake();
  });
  size.observe(stage);
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
  seen.observe(stage);

  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const report = e => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(glass)[0];
    if (hit) onPointer(e, hit.uv.x * 900, (1 - hit.uv.y) * 560);
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
    canvas.addEventListener(type, e => (type === 'pointerup' || type === 'pointercancel' ? onPointer(e) : report(e)));
  canvas.style.touchAction = 'none';
  wake();

  return {
    canvas,
    update() { texture.needsUpdate = true; },
    play(on) { playing = on; wake(); },
    lean(left, right) { lean = [left, right]; },
    destroy() {
      cancelAnimationFrame(frame);
      visible = false;
      size.disconnect(); seen.disconnect();
      scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
      texture.dispose(); sign.dispose();
      renderer.dispose(); renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
