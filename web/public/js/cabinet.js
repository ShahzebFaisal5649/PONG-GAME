// The arcade cabinet in a dim arcade, in three.js. The game canvas is the picture on its CRT;
// the camera moves in when a match starts and the joysticks follow the paddles. Lazy loaded.
// Lighting and textures are CC0 assets from Poly Haven (see assets/CREDITS.md).
export async function createCabinet(stage, court, onPointer) {
  const THREE = await import('three');
  const [{ RGBELoader }, { GLTFLoader }, { RoundedBoxGeometry }] = await Promise.all([
    import('three/addons/loaders/RGBELoader.js'), import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/geometries/RoundedBoxGeometry.js'),
  ]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setClearColor('#050805');
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;  // nothing that casts a shadow moves much
  const canvas = renderer.domElement;
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1.5, 0.1, 120);
  const textures = [];
  const keep = t => { textures.push(t); return t; };

  const loader = new THREE.TextureLoader();
  const map = async (name, repeat, colour) => {
    const t = keep(await loader.loadAsync(`assets/${name}.jpg`));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const surface = async (name, repeat, extra = {}, rough = false) => new THREE.MeshStandardMaterial({
    map: await map(`${name}-color`, repeat, true), normalMap: await map(`${name}-normal`, repeat),
    ...(rough ? { roughnessMap: await map(`${name}-rough`, repeat) } : {}), ...extra,
  });
  const [walnut, carpet, brick, steel, room] = await Promise.all([
    surface('walnut', [0.34, 0.34], { roughness: 0.9 }, true),
    surface('carpet', [9, 9], { roughness: 1, color: '#6f7a6c' }),
    surface('brick', [7, 3.5], { roughness: 0.95, color: '#57534c' }),
    surface('metal', [1, 1], { roughness: 0.7, metalness: 0.85, color: '#9a9a96' }, true),
    new RGBELoader().loadAsync('assets/room.hdr'),
  ]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(room).texture;
  room.dispose(); pmrem.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.45;

  const paint = (color, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const beige = new THREE.MeshPhysicalMaterial({ color: '#c9bfa5', roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  const black = paint('#0b0d0b', 0.45), gloss = paint('#111311', 0.18), chrome = paint('#d6d8d4', 0.18, 1);
  const green = new THREE.MeshPhysicalMaterial({ color: '#1fbf4c', roughness: 0.2, clearcoat: 1 });
  const ivory = new THREE.MeshPhysicalMaterial({ color: '#e8dfc4', roughness: 0.2, clearcoat: 1 });

  const add = (geometry, material, x, y, z, parent) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d, material, x, y, z, parent, r = 0.03) =>
    add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 3, h / 3, d / 3)), material, x, y, z, parent);

  // A flat picture drawn with canvas, used for printed and lit panels.
  const art = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  await Promise.all(["700 120px 'Barlow Condensed'", "80px 'VT323'"].map(f => document.fonts.load(f).catch(() => {})));
  const lettering = (g, s, x, y, size, colour, spacing = 6) => {
    g.font = `700 ${size}px 'Barlow Condensed', Impact, sans-serif`;
    g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.letterSpacing = `${spacing}px`;
    g.fillText(s, x, y);
  };

  // Side profile of an upright cabinet, in the z/y plane.
  const profile = [[-1.9, -4.4], [1.55, -4.4], [1.55, -2.05], [2.3, -1.72], [2.2, -1.42], [0.85, -0.98], [0.3, 2.35], [1.3, 2.72], [1.12, 3.95], [-1.9, 3.95]];
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const slab = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
  const outline = new THREE.ShapeGeometry(shape);
  const trim = new THREE.CurvePath();
  for (let i = 1; i < profile.length; i++) {
    const [a, b] = [profile[i - 1], profile[i]];
    trim.add(new THREE.LineCurve3(new THREE.Vector3(0, a[1], a[0]), new THREE.Vector3(0, b[1], b[0])));
  }
  const moulding = new THREE.TubeGeometry(trim, 500, 0.075, 8);

  const sideArt = (stripe, word) => {
    const t = art(512, 1024, (g, w, h) => {
      // Three racing stripes that turn up the side, and the name running with them.
      g.lineJoin = 'round';
      [[stripe, 0], ['#c9bfa5', 46], [stripe, 92]].forEach(([colour, shift]) => {
        g.strokeStyle = colour; g.lineWidth = 30;
        g.beginPath();
        g.moveTo(-20, 800 + shift); g.lineTo(150, 800 + shift); g.lineTo(330, 560 + shift); g.lineTo(330, -20);
        g.stroke();
      });
      g.save();
      g.translate(150, 390);
      g.rotate(-Math.PI / 2);
      lettering(g, word, 0, 0, 112, '#c9bfa5', 14);
      g.restore();
    });
    t.repeat.set(1 / 4.3, 1 / 8.4);
    t.offset.set(1.95 / 4.3, 4.4 / 8.4);
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  };

  const marquee = (title, line, colour) => art(1024, 200, (g, w, h) => {
    g.fillStyle = '#c9bfa5'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#050805'; g.fillRect(14, 14, w - 28, h - 28);
    g.fillStyle = colour;
    for (const x of [48, 76, 104]) { g.fillRect(x, 40, 14, 84); g.fillRect(w - x - 14, 40, 14, 84); }
    lettering(g, title, w / 2, 82, 104, colour, 10);
    lettering(g, line, w / 2, 152, 30, '#c9bfa5', 10);
  });

  // The parts every cabinet in the room shares.
  function shell(parent, wood, stripe, word, sign) {
    for (const x of [-2.98, 2.78]) add(slab, wood, x + 0.2, 0, 0, parent).rotation.y = -Math.PI / 2;
    const decal = sideArt(stripe, word);
    for (const [x, turn] of [[-2.99, -Math.PI / 2], [2.99, -Math.PI / 2]]) {
      const face = add(outline, decal, x, 0, 0, parent);
      face.rotation.y = turn;
      face.castShadow = false;
      if (x > 0) face.material.side = THREE.DoubleSide;
    }
    for (const x of [-2.88, 2.88]) add(moulding, beige, x, 0, 0, parent);
    box(5.6, 8.3, 0.16, black, 0, -0.25, -1.8, parent);      // back
    box(5.6, 0.18, 3, black, 0, 3.84, -0.38, parent);        // roof
    box(5.6, 2.35, 0.16, wood, 0, -3.18, 1.42, parent);      // lower front
    box(5.6, 0.34, 0.2, steel, 0, -4.2, 1.48, parent);       // kick plate
    box(5.6, 0.16, 2.9, black, 0, 2.55, -0.42, parent);      // under the marquee
    const lit = new THREE.Mesh(new THREE.PlaneGeometry(5.56, 1.09), new THREE.MeshBasicMaterial({ map: sign }));
    lit.position.set(0, 3.2, 1.2);
    lit.rotation.x = -0.145;
    parent.add(lit);
    for (const [y, z] of [[3.78, 1.14], [2.63, 1.31]]) box(5.6, 0.065, 0.065, chrome, 0, y, z, parent);
    // Speaker slats in the overhang behind the marquee.
    for (let i = 0; i < 17; i++) box(0.11, 0.05, 0.75, gloss, -1.6 + i * 0.2, 2.45, 0.55, parent);
  }

  const main = new THREE.Group();
  scene.add(main);
  shell(main, walnut, '#1f8f3f', 'PONG CLASSIC', marquee('PONG CLASSIC', 'FIVE RIVALS  -  TWO PLAYERS  -  ONE SCREEN', '#39ff6a'));

  // ---------------------------------------------------------------- tube and bezel
  const screen = new THREE.Group();
  screen.position.set(0, 0.68, 0.46);
  screen.rotation.x = -0.165;
  main.add(screen);
  const rounded = (path, w, h, r) => {
    path.moveTo(-w / 2 + r, -h / 2);
    path.lineTo(w / 2 - r, -h / 2); path.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    path.lineTo(w / 2, h / 2 - r); path.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    path.lineTo(-w / 2 + r, h / 2); path.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    path.lineTo(-w / 2, -h / 2 + r); path.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return path;
  };
  const frame = (outer, inner, depth, material, z) => {
    const s = rounded(new THREE.Shape(), ...outer);
    s.holes.push(rounded(new THREE.Path(), ...inner));
    const mesh = add(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 3, curveSegments: 12 }), material, 0, 0, z, screen);
    mesh.castShadow = false;
    return mesh;
  };
  const W = 4.86, H = W * 560 / 900;
  frame([5.54, 3.66, 0.16], [5.2, 3.3, 0.3], 0.08, beige, 0.16);
  frame([5.22, 3.32, 0.3], [W - 0.04, H - 0.04, 0.26], 0.05, black, 0.1);
  box(5.5, 3.6, 0.1, black, 0, 0, -0.34, screen);
  for (const x of [-2.68, 2.68]) for (const y of [-1.74, 1.74]) add(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 20), chrome, x, y, 0.28, screen).rotation.x = Math.PI / 2;

  const picture = keep(new THREE.CanvasTexture(court));
  // Left in sRGB and written straight out: decoding a canvas on upload costs a third of the frame rate.
  picture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  picture.minFilter = THREE.LinearFilter;
  picture.generateMipmaps = false;
  const crt = new THREE.ShaderMaterial({
    uniforms: { map: { value: picture }, time: { value: 0 }, scan: { value: 1 }, glow: { value: 1 }, flicker: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform float time, scan, glow, flicker; varying vec2 vUv;
      void main() {
        vec2 px = vec2(1.0 / 900.0, 1.0 / 560.0);
        vec3 col = texture2D(map, vUv).rgb;
        if (glow > 0.0) {   // the phosphor bleeds into the glass around bright marks
          vec3 halo = vec3(0.0);
          for (int i = 0; i < 4; i++) {
            float a = float(i) * 1.5708 + 0.7854;
            vec2 d = vec2(cos(a), sin(a)) * px;
            halo += texture2D(map, vUv + d * 6.0).rgb + texture2D(map, vUv + d.yx * vec2(11.0, -11.0)).rgb * 0.5;
          }
          col += halo * 0.07 * glow;
        }
        // Lines fade out when they would be finer than a pixel, so they never shimmer.
        float line = vUv.y * 560.0;
        float sharp = clamp(1.6 - fwidth(line) * 0.55, 0.0, 1.0);
        col *= 1.0 - scan * sharp * 0.28 * (0.5 + 0.5 * cos(line * 1.5708));
        col += vec3(0.004, 0.012, 0.006);
        vec2 c = vUv - 0.5;
        col *= 1.0 - dot(c, c) * 0.4;
        col *= 1.0 - flicker * 0.018 * (0.5 + 0.5 * sin(time * 0.11));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const face = new THREE.PlaneGeometry(W, H, 48, 32);
  const tubeMesh = new THREE.Mesh(face, crt);
  screen.add(tubeMesh);
  const reflection = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ color: '#000000', envMap: env, combine: THREE.AddOperation, reflectivity: 0.022, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  reflection.position.z = 0.006;
  screen.add(reflection);
  const bulge = on => {
    const p = face.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) / W) * 2, v = (p.getY(i) / H) * 2;
      p.setZ(i, on ? 0.2 * (1 - (u * u + v * v) / 2) - 0.04 : 0.04);
    }
    p.needsUpdate = true;
    face.computeVertexNormals();
    face.computeBoundingSphere();
  };
  bulge(true);

  // ---------------------------------------------------------------- control deck
  const deck = new THREE.Group();
  deck.position.set(0, -1.52, 1.52);
  deck.rotation.x = 0.33;
  main.add(deck);
  box(5.6, 0.24, 1.5, black, 0, -0.04, 0, deck, 0.08);
  const print = art(1400, 360, (g, w, h) => {
    g.fillStyle = '#c9bfa5'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#050805'; g.lineWidth = 8; g.strokeRect(18, 18, w - 36, h - 36);
    g.fillStyle = '#1f8f3f'; g.fillRect(w / 2 - 74, 18, 14, h - 36); g.fillRect(w / 2 + 60, 18, 14, h - 36);
    lettering(g, 'PLAYER ONE', 300, 62, 46, '#050805', 8);
    lettering(g, 'PLAYER TWO', 1100, 62, 46, '#050805', 8);
    lettering(g, 'PRESS', w / 2, 140, 30, '#050805', 4);
    lettering(g, 'TO SERVE', w / 2, 180, 30, '#050805', 4);
    lettering(g, 'AVOID MISSING BALL FOR HIGH SCORE', 300, 320, 30, '#050805', 3);
    lettering(g, 'FIRST TO THE TARGET WINS', 1100, 320, 30, '#050805', 3);
  });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(5.46, 1.4), new THREE.MeshStandardMaterial({ map: print, roughness: 0.4 }));
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.082;
  top.receiveShadow = true;
  deck.add(top);
  const lathe = points => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 36);
  const bezelRing = lathe([[0.2, 0], [0.2, 0.05], [0.17, 0.075], [0.14, 0.05]]);
  const cap = lathe([[0, 0.085], [0.07, 0.092], [0.125, 0.11], [0.138, 0.095], [0.138, 0]]);
  const cover = lathe([[0.36, 0], [0.34, 0.03], [0.12, 0.05], [0.09, 0.08], [0, 0.08]]);
  const sticks = [[-1.85, green], [1.4, ivory]].map(([x, colour]) => {
    add(cover, gloss, x, 0.09, 0.02, deck);
    const stick = new THREE.Group();
    stick.position.set(x, 0.12, 0.02);
    add(new THREE.CylinderGeometry(0.055, 0.055, 0.55, 20), chrome, 0, 0.3, 0, stick);
    add(new THREE.SphereGeometry(0.19, 32, 24), colour, 0, 0.66, 0, stick);
    deck.add(stick);
    for (let i = 0; i < 2; i++) {
      add(bezelRing, black, x + 0.72 + i * 0.46, 0.085, 0.16 - i * 0.16, deck);
      add(cap, colour, x + 0.72 + i * 0.46, 0.085, 0.16 - i * 0.16, deck);
    }
    return stick;
  });

  // ---------------------------------------------------------------- coin door
  box(2.1, 1.75, 0.07, steel, 0, -3.12, 1.53, main);
  box(1.92, 1.57, 0.04, black, 0, -3.12, 1.565, main);
  const coin = art(128, 192, (g, w, h) => {
    g.fillStyle = '#0b0d0b'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#39ff6a'; g.fillRect(12, 12, w - 24, h - 24);
    lettering(g, '25¢', w / 2, 52, 50, '#050805', 0);
    g.fillStyle = '#050805'; g.fillRect(56, 92, 16, 76);
  });
  for (const x of [-0.45, 0.45]) {
    box(0.56, 0.84, 0.08, chrome, x, -2.85, 1.6, main);
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.69), new THREE.MeshBasicMaterial({ map: coin, color: '#b8b8b8' }));
    slot.position.set(x, -2.85, 1.645);
    main.add(slot);
    box(0.5, 0.3, 0.1, steel, x, -3.6, 1.6, main);
  }
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 24), chrome, 0, -3.35, 1.62, main).rotation.x = Math.PI / 2;
  for (const x of [-0.9, 0.9]) for (const y of [-2.45, -3.8]) add(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 16), chrome, x, y, 1.6, main).rotation.x = Math.PI / 2;

  // ---------------------------------------------------------------- the room
  const floor = add(new THREE.PlaneGeometry(60, 40), carpet, 0, -4.42, 4, scene);
  floor.rotation.x = -Math.PI / 2;
  add(new THREE.PlaneGeometry(46, 22), brick, 0, 4, -4.6, scene);

  const shadow = art(256, 256, g => {
    g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 40; g.shadowOffsetX = 400;
    g.fillStyle = '#000'; g.fillRect(-360, 40, 176, 176);
  });
  const contact = (x, z, w, d, turn = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, 0, turn);
    m.position.set(x, -4.405, z);
    scene.add(m);
  };
  contact(0, -0.1, 8.4, 5.4);

  // Two more machines, so the cabinet stands in an arcade and not in a void.
  for (const [x, turn, title, colour, lines] of [
    [-7.4, 0.3, 'NIGHT RALLY', '#e6dcc0', ['HIGH SCORES', 'ACE   9100', 'MIA   7450', 'KIT   6020']],
    [7.4, -0.3, 'VOLLEY 76', '#39ff6a', ['INSERT COIN', '', '1 OR 2', 'PLAYERS']],
  ]) {
    const other = new THREE.Group();
    other.position.set(x, 0, -1.1);
    other.rotation.y = turn;
    scene.add(other);
    shell(other, black, x < 0 ? '#c9bfa5' : '#1f8f3f', title, marquee(title, 'ONE OR TWO PLAYERS', colour));
    const still = art(450, 280, g => {
      g.fillStyle = '#050805'; g.fillRect(0, 0, 450, 280);
      g.font = "44px 'VT323', monospace"; g.fillStyle = '#2fd158'; g.textAlign = 'center';
      lines.forEach((l, i) => g.fillText(l, 225, 70 + i * 52));
    });
    const tv = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.86), new THREE.MeshBasicMaterial({ map: still, color: '#9a9a9a' }));
    tv.position.set(0, 0.68, 0.62); tv.rotation.x = -0.165;
    other.add(tv);
    box(5.6, 3.6, 0.1, black, 0, 0.66, 0.42, other).rotation.x = -0.165;
    box(5.6, 0.24, 1.5, beige, 0, -1.52, 1.52, other).rotation.x = 0.33;
    contact(x, -1.2, 8, 5, turn);
  }

  scene.add(new THREE.HemisphereLight('#aab4aa', '#141008', 0.35));
  const spot = new THREE.SpotLight('#fff0d0', 520, 40, 0.55, 0.65, 2);
  spot.position.set(3.5, 10.5, 9.5);
  spot.target.position.set(0, -1, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1536, 1536);
  spot.shadow.bias = -0.0004;
  scene.add(spot, spot.target);
  // Few lights on purpose: every one is paid for on every pixel.
  for (const [colour, power, x, y, z] of [['#d8f5c8', 12, 0, 1.4, 2.6], ['#39ff6a', 55, -5, 3.4, -3]]) {
    const lamp = new THREE.PointLight(colour, power, 16, 2);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  }

  let playing = false, visible = true, ready = false, frameId = 0, lean = [0, 0];
  new GLTFLoader().loadAsync('assets/stool/stool.gltf').then(g => {
    const stool = g.scene;
    stool.scale.setScalar(5);
    stool.position.set(-4.3, -4.42, 2.7);
    stool.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    scene.add(stool);
    contact(-4.3, 2.7, 2.6, 2.6);
    renderer.shadowMap.needsUpdate = true;
  }).catch(e => console.warn('Stool not loaded:', e.message));
  renderer.shadowMap.needsUpdate = true;

  const look = new THREE.Vector3(0, -0.2, 0), where = new THREE.Vector3(10, 3.4, 22), goalAt = new THREE.Vector3(), goalLook = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(screen.quaternion);
  const tick = now => {
    frameId = 0;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    if (playing) {  // head on, the tube filling the view
      const distance = Math.max(3.55 / (2 * tan), 5.5 / (2 * tan * camera.aspect));
      goalLook.copy(screen.position).y += camera.aspect > 1.3 ? 0.27 : 0.04;
      goalAt.copy(goalLook).addScaledVector(normal, distance + 0.2);
    } else {
      const turn = calm() ? -0.34 : -0.34 + Math.sin(now / 5200) * 0.14;
      const distance = Math.max(9.6 / (2 * tan), 7.4 / (2 * tan * camera.aspect));
      goalLook.set(0, -0.25, 0);
      goalAt.set(Math.sin(turn) * distance, 1.7, Math.cos(turn) * distance);
    }
    const k = calm() ? 1 : 0.07;
    where.lerp(goalAt, k);
    look.lerp(goalLook, k);
    camera.position.copy(where);
    camera.lookAt(look);
    sticks.forEach((s, i) => { s.rotation.x += (lean[i] * 0.38 - s.rotation.x) * 0.3; });
    crt.uniforms.time.value = calm() ? 0 : now;
    renderer.render(scene, camera);
    wake();
  };
  const wake = () => { if (ready && !frameId && visible) frameId = requestAnimationFrame(tick); };
  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wake();
  };
  stage.prepend(canvas);
  const size = new ResizeObserver(resize);
  size.observe(stage);
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
  seen.observe(stage);

  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const report = e => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(tubeMesh)[0];
    if (hit) onPointer(e, hit.uv.x * 900, (1 - hit.uv.y) * 560);
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
    canvas.addEventListener(type, e => (type === 'pointerup' || type === 'pointercancel' ? onPointer(e) : report(e)));
  ready = true;
  resize();
  wake();

  return {
    canvas,
    update() { picture.needsUpdate = true; },
    play(on) { playing = on; canvas.style.touchAction = on ? 'none' : 'pan-y'; wake(); },
    lean(left, right) { lean = [left, right]; },
    picture({ scanlines, curve, glow }) {
      crt.uniforms.scan.value = scanlines ? 1 : 0;
      crt.uniforms.glow.value = glow ? 1 : 0;
      crt.uniforms.flicker.value = scanlines && !calm() ? 1 : 0;
      bulge(curve);
      wake();
    },
    destroy() {
      cancelAnimationFrame(frameId);
      visible = false;
      size.disconnect(); seen.disconnect();
      scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
      textures.forEach(t => t.dispose()); env.dispose();
      renderer.dispose(); renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
