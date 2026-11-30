/* Брюхо паука — 3D kit (Three.js r158, classic build). Pure functions of time. */
(function () {
  const T = window.THREE;
  const A = window.ART;
  const W = 1080,
    H = 1920;

  let renderer = null;
  function getRenderer() {
    if (renderer) return renderer;
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    renderer = new T.WebGLRenderer({
      canvas: cv,
      antialias: true,
      preserveDrawingBuffer: true,
      alpha: false,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    return renderer;
  }
  /** render a scene and copy it into a scene's own 2D canvas */
  function blit(scene, camera, ctx) {
    const r = getRenderer();
    r.render(scene, camera);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(r.domElement, 0, 0, W, H);
  }
  function camera(fov) {
    const c = new T.PerspectiveCamera(fov || 40, W / H, 0.1, 400);
    return c;
  }

  const col = (h) => new T.Color(h);
  function mat(color, o) {
    o = o || {};
    return new T.MeshStandardMaterial(
      Object.assign({ color: col(color), roughness: 0.62, metalness: 0.15 }, o),
    );
  }
  function emissive(color, intensity) {
    return new T.MeshStandardMaterial({
      color: col("#000000"),
      emissive: col(color),
      emissiveIntensity: intensity === undefined ? 2 : intensity,
      roughness: 1,
    });
  }
  function shadowy(o, cast, recv) {
    o.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = cast !== false;
        m.receiveShadow = recv !== false;
      }
    });
    return o;
  }

  /** orient a unit-height Y cylinder between points a and b */
  const UP = new T.Vector3(0, 1, 0);
  const tmpV = new T.Vector3();
  function placeSeg(mesh, a, b) {
    tmpV.subVectors(b, a);
    const len = tmpV.length();
    mesh.position.copy(a).addScaledVector(tmpV, 0.5);
    mesh.scale.set(1, len, 1);
    mesh.quaternion.setFromUnitVectors(UP, tmpV.normalize());
  }

  /** value noise on a vertex position, seeded */
  function hash3(x, y, z, s) {
    const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453;
    return n - Math.floor(n);
  }
  function noise3(x, y, z, s) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      zi = Math.floor(z);
    const xf = x - xi,
      yf = y - yi,
      zf = z - zi;
    const u = xf * xf * (3 - 2 * xf),
      v = yf * yf * (3 - 2 * yf),
      w = zf * zf * (3 - 2 * zf);
    let r = 0;
    for (let dx = 0; dx < 2; dx++)
      for (let dy = 0; dy < 2; dy++)
        for (let dz = 0; dz < 2; dz++) {
          const wt = (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
          r += wt * hash3(xi + dx, yi + dy, zi + dz, s);
        }
    return r;
  }
  function fbm(x, y, z, s) {
    return (
      noise3(x, y, z, s) * 0.6 +
      noise3(x * 2.1, y * 2.1, z * 2.1, s + 3) * 0.3 +
      noise3(x * 4.3, y * 4.3, z * 4.3, s + 7) * 0.1
    );
  }
  /** displace geometry along normals with fbm; adds vertex colour between two tones */
  function rockify(geo, amp, freq, seed, c1, c2) {
    geo = geo.toNonIndexed ? geo : geo;
    const pos = geo.attributes.position;
    geo.computeVertexNormals();
    const nor = geo.attributes.normal;
    const colors = [];
    const a = col(c1),
      b = col(c2);
    const tc = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      const n = fbm(x * freq, y * freq, z * freq, seed);
      const d = (n - 0.5) * 2 * amp;
      pos.setXYZ(i, x + nor.getX(i) * d, y + nor.getY(i) * d, z + nor.getZ(i) * d);
      tc.copy(a).lerp(b, A.clamp(n * 1.4 - 0.2, 0, 1));
      colors.push(tc.r, tc.g, tc.b);
    }
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }
  function rockMat(o) {
    return new T.MeshStandardMaterial(
      Object.assign(
        { vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true },
        o || {},
      ),
    );
  }
  /** an inside-out rock tunnel along X */
  function tunnel(len, radius, seed, c1, c2) {
    const geo = new T.CylinderGeometry(radius, radius, len, 48, 60, true);
    geo.rotateZ(Math.PI / 2);
    rockify(geo, radius * 0.16, 0.22, seed, c1, c2);
    const m = new T.Mesh(geo, rockMat({ side: T.BackSide }));
    m.receiveShadow = true;
    return m;
  }
  function groundPlane(w, d, seed, c1, c2, amp) {
    const geo = new T.PlaneGeometry(w, d, 120, 60);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = [];
    const a = col(c1),
      b = col(c2),
      tc = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        z = pos.getZ(i);
      const n = fbm(x * 0.15, 0, z * 0.15, seed);
      pos.setY(i, (n - 0.5) * (amp || 0.6));
      tc.copy(a).lerp(b, n);
      colors.push(tc.r, tc.g, tc.b);
    }
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, rockMat());
    m.receiveShadow = true;
    return m;
  }
  function boulder(r, seed, c1, c2) {
    const geo = rockify(new T.IcosahedronGeometry(r, 1), r * 0.35, 1.2 / r, seed, c1, c2);
    return shadowy(new T.Mesh(geo, rockMat()));
  }

  /** deterministic dust motes as Points; call update(t) */
  function dust(n, box, seed, color, size) {
    const r = A.rng(seed);
    const base = [];
    for (let i = 0; i < n; i++)
      base.push([
        r() * box[0] - box[0] / 2,
        r() * box[1],
        r() * box[2] - box[2] / 2,
        0.3 + r(),
        r() * 6.28,
      ]);
    const geo = new T.BufferGeometry();
    const arr = new Float32Array(n * 3);
    geo.setAttribute("position", new T.BufferAttribute(arr, 3));
    const m = new T.Points(
      geo,
      new T.PointsMaterial({
        color: col(color || "#ffd98a"),
        size: size || 0.06,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    m.userData.update = (t, fall, drift) => {
      for (let i = 0; i < n; i++) {
        const b = base[i];
        arr[i * 3] = b[0] + Math.sin(t * 0.4 + b[4]) * 0.3 + (drift || 0) * t;
        let y = b[1] - (fall === undefined ? 0.25 : fall) * b[3] * t;
        y = ((y % box[1]) + box[1]) % box[1];
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = b[2] + Math.cos(t * 0.3 + b[4]) * 0.3;
      }
      geo.attributes.position.needsUpdate = true;
    };
    m.userData.update(0);
    return m;
  }

  /* ------------------------------ the Spider ------------------------------ */
  function legPose(i, side, phase) {
    const base = [4.3, 2.1, -1.3, -4.1][i];
    const off = [0, 0.5, 0.25, 0.75][i] + (side > 0 ? 0 : 0.5);
    const stride = 2.0;
    const p = (((phase + off) % 1) + 1) % 1;
    if (p < 0.25) {
      const k = p / 0.25;
      return [base + stride * (-0.5 + A.ease.inOut(k)), Math.sin(Math.PI * k) * 1.1];
    }
    const k = (p - 0.25) / 0.75;
    return [base + stride * (0.5 - k), 0];
  }
  function spider() {
    const g = new T.Group();
    const body = new T.Group();
    g.add(body);
    const rust = mat("#9a5530", { roughness: 0.55, metalness: 0.45 });
    const rustDark = mat("#5e301c", { roughness: 0.6, metalness: 0.4 });
    const rustLight = mat("#c47a45", { roughness: 0.5, metalness: 0.4 });
    const iron = mat("#3a3240", { roughness: 0.5, metalness: 0.6 });
    const steel = mat("#8d8a92", { roughness: 0.35, metalness: 0.8, flatShading: true });
    const winMat = emissive("#ff8a20", 1.1);
    const winOff = mat("#1a1018", { roughness: 0.4 });

    // abdomen
    const ab = new T.Mesh(new T.SphereGeometry(1, 48, 32), rust);
    ab.scale.set(3.3, 2.1, 2.3);
    ab.position.set(-2.7, 3.7, 0);
    body.add(ab);
    // armour bands
    for (let k = -3; k <= 3; k++) {
      const x = k * 0.85;
      const rr = Math.sqrt(Math.max(0, 1 - (x / 3.3) ** 2));
      const band = new T.Mesh(new T.TorusGeometry(1, 0.05, 8, 48), rustDark);
      band.rotation.y = Math.PI / 2;
      band.scale.set(2.32 * rr, 2.12 * rr, 1);
      band.position.set(-2.7 + x, 3.7, 0);
      body.add(band);
    }
    // portholes on both flanks — the 580 live behind them
    const r = A.rng(58);
    const windows = [];
    for (const side of [1, -1]) {
      for (let row = 0; row < 3; row++) {
        for (let c = 0; c < 9; c++) {
          const u = -0.75 + c * 0.19 + row * 0.04; // along x (normalised)
          const v = -0.05 - row * 0.24; // height (normalised)
          const zz = Math.sqrt(Math.max(0.01, 1 - u * u - v * v));
          const p = new T.Vector3(-2.7 + u * 3.3, 3.7 + v * 2.1, side * zz * 2.3);
          const n = new T.Vector3(u / 3.3, v / 2.1, (side * zz) / 2.3).normalize();
          const lit = r() < 0.8;
          const rim = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.08, 20), iron);
          rim.position.copy(p);
          rim.quaternion.setFromUnitVectors(UP, n);
          body.add(rim);
          const glass = new T.Mesh(new T.CircleGeometry(0.12, 20), lit ? winMat : winOff);
          glass.position.copy(p).addScaledVector(n, 0.045);
          glass.lookAt(p.clone().addScaledVector(n, 2));
          body.add(glass);
          if (lit && (c + row) % 2 === 0) {
            // a silhouette standing at the window
            const fig = new T.Group();
            const hd = new T.Mesh(new T.SphereGeometry(0.028, 8, 6), winOff);
            hd.position.y = 0.035;
            const tor = new T.Mesh(new T.CylinderGeometry(0.03, 0.045, 0.09, 8), winOff);
            tor.position.y = -0.035;
            fig.add(hd, tor);
            fig.position.copy(p).addScaledVector(n, 0.05);
            fig.lookAt(p.clone().addScaledVector(n, 2));
            body.add(fig);
          }
          windows.push(glass);
        }
      }
    }
    // chimneys
    [-3.6, -2.8, -1.9].forEach((x, k) => {
      const ch = new T.Mesh(new T.CylinderGeometry(0.16, 0.2, 1.2 + k * 0.3, 12), rustDark);
      ch.position.set(x, 5.9 + k * 0.1, 0.3 - k * 0.3);
      body.add(ch);
    });
    // waist joint
    const waist = new T.Mesh(new T.CylinderGeometry(0.7, 0.8, 1.0, 20), iron);
    waist.rotation.z = Math.PI / 2;
    waist.position.set(-0.3, 3.6, 0);
    body.add(waist);
    // thorax
    const th = new T.Mesh(new T.SphereGeometry(1, 40, 28), rustLight);
    th.scale.set(1.9, 1.35, 1.55);
    th.position.set(1.1, 3.55, 0);
    body.add(th);
    // eyes
    const eyeMat = emissive("#ffc46a", 3);
    const eyes = [];
    [
      [2.45, 4.15, 0.45, 0.2],
      [2.45, 4.15, -0.45, 0.2],
      [2.75, 3.85, 0.75, 0.14],
      [2.75, 3.85, -0.75, 0.14],
      [2.05, 4.55, 0.3, 0.11],
      [2.05, 4.55, -0.3, 0.11],
    ].forEach(([x, y, z, s]) => {
      const e = new T.Mesh(new T.SphereGeometry(s, 16, 12), eyeMat);
      e.position.set(x, y, z);
      body.add(e);
      eyes.push(e);
    });
    const eyeLight = new T.PointLight(0xffb04a, 30, 14, 2);
    eyeLight.position.set(3.4, 4.2, 0);
    body.add(eyeLight);
    // drill
    const drill = new T.Group();
    const cone = new T.Mesh(new T.ConeGeometry(1.0, 3.0, 9, 1), steel);
    cone.rotation.z = -Math.PI / 2;
    cone.position.x = 1.5;
    drill.add(cone);
    for (let k = 0; k < 5; k++) {
      const ring = new T.Mesh(new T.TorusGeometry(0.95 - k * 0.19, 0.06, 6, 24), iron);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = 0.15 + k * 0.6;
      ring.rotation.x = k * 0.5;
      drill.add(ring);
    }
    const collar = new T.Mesh(new T.CylinderGeometry(1.15, 1.15, 0.4, 24), iron);
    collar.rotation.z = Math.PI / 2;
    drill.add(collar);
    drill.position.set(2.7, 3.45, 0);
    body.add(drill);

    // legs
    const legs = [];
    const upperGeo = new T.CylinderGeometry(0.2, 0.26, 1, 12);
    const lowerGeo = new T.CylinderGeometry(0.06, 0.2, 1, 12);
    const jointGeo = new T.SphereGeometry(0.34, 16, 12);
    const hips = [1.7, 0.75, -0.4, -1.5];
    for (const side of [1, -1]) {
      for (let i = 0; i < 4; i++) {
        const up = new T.Mesh(upperGeo, rust);
        const lo = new T.Mesh(lowerGeo, rustLight);
        const kn = new T.Mesh(jointGeo, rustDark);
        const hp = new T.Mesh(jointGeo, iron);
        const piston = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1, 8), steel);
        const lamp = new T.Mesh(new T.SphereGeometry(0.1, 8, 6), eyeMat);
        g.add(up, lo, kn, hp, piston, lamp);
        legs.push({ side, i, up, lo, kn, hp, piston, lamp, hipX: hips[i] });
      }
    }
    shadowy(g);
    windows.forEach((w) => (w.castShadow = false));

    const hip = new T.Vector3(),
      knee = new T.Vector3(),
      foot = new T.Vector3(),
      a = new T.Vector3(),
      b = new T.Vector3();
    function update(o) {
      const phase = o.phase || 0;
      const bob = Math.sin(phase * Math.PI * 4) * 0.06;
      body.position.y = bob;
      drill.rotation.x = (o.drill || 0) * 9;
      const ey = o.eyes === undefined ? 1 : o.eyes;
      eyeMat.emissiveIntensity = 3 * ey;
      eyeLight.intensity = 30 * ey;
      winMat.emissiveIntensity = 1.1 * (o.windows === undefined ? 1 : o.windows);
      legs.forEach((L) => {
        const [fx, fy] = legPose(L.i, L.side, phase);
        hip.set(L.hipX, 3.0 + bob, L.side * 0.95);
        foot.set(fx, fy, L.side * 3.7);
        knee.set(L.hipX + (fx - L.hipX) * 0.4, Math.max(hip.y, fy) + 2.7 + fy * 0.2, L.side * 2.4);
        placeSeg(L.up, hip, knee);
        placeSeg(L.lo, knee, foot);
        L.kn.position.copy(knee);
        L.hp.position.copy(hip);
        L.lamp.position.copy(knee).add(a.set(0, 0.35, 0));
        a.lerpVectors(hip, knee, 0.3).y -= 0.25;
        b.lerpVectors(knee, foot, 0.35);
        placeSeg(L.piston, a, b);
      });
    }
    update({ phase: 0 });
    return {
      group: g,
      update,
      drillTip: () => {
        drill.updateWorldMatrix(true, false);
        return drill.localToWorld(new T.Vector3(3.0, 0, 0));
      },
      abdomen: ab,
      thorax: th,
    };
  }

  /* ------------------------------ people ------------------------------ */
  function girl() {
    const g = new T.Group();
    const skin = mat("#d9a07e", { roughness: 0.75, metalness: 0 });
    const skinShade = mat("#b97955", { roughness: 0.8, metalness: 0 });
    const hairM = mat("#1c1424", { roughness: 0.7, metalness: 0, flatShading: true });
    const scarfM = mat("#b8432c", { roughness: 0.9, metalness: 0 });
    const scarfD = mat("#83301f", { roughness: 0.9, metalness: 0 });
    const coatM = mat("#2f2b40", { roughness: 0.85, metalness: 0 });
    const white = mat("#f4ead9", { roughness: 0.4, metalness: 0 });
    const dark = mat("#22140f", { roughness: 0.3, metalness: 0 });
    const leather = mat("#4a3022", { roughness: 0.7, metalness: 0.1 });
    const brass = mat("#9a7044", { roughness: 0.35, metalness: 0.8 });
    const lens = new T.MeshStandardMaterial({
      color: col("#202436"),
      roughness: 0.08,
      metalness: 0.3,
    });

    const head = new T.Group();
    g.add(head);
    const skull = new T.Mesh(new T.SphereGeometry(1, 40, 32), skin);
    skull.scale.set(0.9, 1.04, 0.93);
    head.add(skull);
    const jaw = new T.Mesh(new T.SphereGeometry(0.62, 28, 20), skin);
    jaw.scale.set(1, 0.8, 0.9);
    jaw.position.set(0, -0.5, 0.18);
    head.add(jaw);
    [-1, 1].forEach((s) => {
      const ear = new T.Mesh(new T.SphereGeometry(0.2, 12, 10), skinShade);
      ear.scale.set(0.5, 1, 0.7);
      ear.position.set(s * 0.9, -0.05, 0);
      head.add(ear);
    });
    const nose = new T.Mesh(new T.SphereGeometry(0.075, 12, 10), skinShade);
    nose.scale.set(0.9, 1.1, 1.1);
    nose.position.set(0, -0.2, 0.9);
    head.add(nose);
    const mouth = new T.Mesh(
      new T.TorusGeometry(0.2, 0.022, 6, 16, Math.PI * 0.35),
      mat("#7a3a2c"),
    );
    mouth.rotation.z = Math.PI + Math.PI * 0.325;
    mouth.position.set(0, -0.36, 0.84);
    head.add(mouth);
    // eyes
    const eyes = [];
    [-1, 1].forEach((s) => {
      const eg = new T.Group();
      eg.position.set(s * 0.34, 0.06, 0.8);
      const w = new T.Mesh(new T.SphereGeometry(0.2, 20, 16), white);
      w.scale.set(1.15, 0.85, 0.55);
      const p = new T.Mesh(new T.SphereGeometry(0.11, 16, 12), dark);
      p.position.z = 0.09;
      const hl = new T.Mesh(new T.SphereGeometry(0.03, 8, 6), emissive("#fff2d6", 1.5));
      hl.position.set(-0.04, 0.04, 0.19);
      const lid = new T.Mesh(
        new T.SphereGeometry(0.215, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        skinShade,
      );
      lid.scale.set(1.15, 0.9, 0.6);
      eg.add(w, p, hl, lid);
      head.add(eg);
      const brow = new T.Mesh(new T.BoxGeometry(0.36, 0.06, 0.08), hairM);
      brow.position.set(s * 0.34, 0.36, 0.84);
      brow.rotation.z = -s * 0.12;
      head.add(brow);
      eyes.push({ eg, w, p, hl, lid, brow, s });
    });
    // hair: cap + fringe spikes + back
    const cap = new T.Mesh(
      new T.SphereGeometry(1.06, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairM,
    );
    cap.position.y = 0.06;
    cap.rotation.x = -0.25;
    head.add(cap);
    const R = A.rng(13);
    for (let k = 0; k < 11; k++) {
      const a = -1.25 + k * 0.25;
      const sp = new T.Mesh(new T.ConeGeometry(0.2, 0.62 + R() * 0.25, 5), hairM);
      sp.position.set(Math.sin(a) * 0.92, 0.55 - Math.abs(a) * 0.12, Math.cos(a) * 0.72);
      sp.rotation.set(Math.PI * 0.85, a * 0.6, 0);
      head.add(sp);
    }
    for (let k = 0; k < 8; k++) {
      const a = Math.PI * 0.6 + k * 0.33;
      const sp = new T.Mesh(new T.ConeGeometry(0.28, 0.8, 5), hairM);
      sp.position.set(Math.sin(a) * 0.85, -0.05, Math.cos(a) * 0.85);
      sp.rotation.set(Math.PI, 0, Math.sin(a) * 0.3);
      head.add(sp);
    }
    // goggles on the forehead
    const band = new T.Mesh(new T.TorusGeometry(0.86, 0.06, 8, 48), leather);
    band.rotation.x = Math.PI / 2 + 0.12;
    band.position.set(0, 0.62, 0.02);
    head.add(band);
    [-1, 1].forEach((s) => {
      const rim = new T.Mesh(new T.TorusGeometry(0.22, 0.055, 12, 28), brass);
      rim.position.set(s * 0.3, 0.66, 0.9);
      rim.rotation.x = -0.45;
      const gl = new T.Mesh(new T.CircleGeometry(0.2, 28), lens);
      gl.position.set(s * 0.3, 0.66, 0.92);
      gl.rotation.x = -0.45;
      head.add(rim, gl);
    });
    const crack = new T.Mesh(new T.BoxGeometry(0.22, 0.012, 0.01), emissive("#e8e0d0", 0.6));
    crack.position.set(-0.3, 0.66, 0.94);
    crack.rotation.set(-0.45, 0, 0.7);
    head.add(crack);

    // neck, scarf, coat
    const neck = new T.Mesh(new T.CylinderGeometry(0.32, 0.36, 0.7, 16), skinShade);
    neck.position.y = -1.1;
    g.add(neck);
    const scarf = new T.Mesh(new T.TorusGeometry(0.62, 0.34, 16, 32), scarfM);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = -1.32;
    g.add(scarf);
    for (let k = 0; k < 10; k++) {
      const rib = new T.Mesh(new T.TorusGeometry(0.34, 0.025, 4, 16), scarfD);
      const a = (k / 10) * Math.PI * 2;
      rib.position.set(Math.sin(a) * 0.62, -1.32, Math.cos(a) * 0.62);
      rib.rotation.y = a;
      g.add(rib);
    }
    const tail = new T.Mesh(new T.BoxGeometry(0.38, 1.5, 0.16), scarfM);
    tail.position.set(0.45, -2.2, 0.75);
    tail.rotation.z = 0.06;
    g.add(tail);
    const coat = new T.Mesh(new T.SphereGeometry(1, 32, 24), coatM);
    coat.scale.set(2.0, 1.6, 1.2);
    coat.position.y = -2.85;
    g.add(coat);
    shadowy(g);
    function update(o) {
      o = o || {};
      const look = o.lookUp || 0;
      head.rotation.x = -look * 0.28 + (o.nod || 0);
      head.rotation.z = o.tilt || 0;
      head.rotation.y = o.turn || 0;
      eyes.forEach((e) => {
        e.p.position.y = look * 0.07;
        e.hl.position.y = 0.04 + look * 0.07;
        const blink = o.blink || 0;
        e.lid.rotation.x = A.lerp(-1.25, 0.15, blink) - look * 0.15;
        e.brow.position.y = 0.36 + look * 0.06 + (o.brows || 0);
      });
      mouth.scale.set(1, 1 + (o.mouth || 0), 1);
    }
    update({});
    return { group: g, head, update };
  }

  /** simple full-body figure; feet at origin, facing +Z, height ~h */
  function person(h, color, o) {
    o = o || {};
    const g = new T.Group();
    const m = mat(color || "#16101a", { roughness: 0.9, metalness: 0 });
    const s = h / 1.75;
    const torso = new T.Mesh(new T.CylinderGeometry(0.2 * s, 0.24 * s, 0.62 * s, 12), m);
    torso.position.y = 1.15 * s;
    const hips = new T.Mesh(new T.CylinderGeometry(0.22 * s, 0.2 * s, 0.25 * s, 12), m);
    hips.position.y = 0.8 * s;
    const head = new T.Mesh(new T.SphereGeometry(0.13 * s, 16, 12), m);
    head.position.y = 1.62 * s;
    g.add(torso, hips, head);
    const legs = [],
      arms = [];
    [-1, 1].forEach((sd) => {
      const leg = new T.Mesh(new T.CylinderGeometry(0.075 * s, 0.06 * s, 0.75 * s, 8), m);
      leg.geometry.translate(0, -0.375 * s, 0);
      leg.position.set(sd * 0.1 * s, 0.75 * s, 0);
      g.add(leg);
      legs.push(leg);
      const arm = new T.Mesh(new T.CylinderGeometry(0.055 * s, 0.045 * s, 0.62 * s, 8), m);
      arm.geometry.translate(0, -0.31 * s, 0);
      arm.position.set(sd * 0.27 * s, 1.42 * s, 0);
      g.add(arm);
      arms.push(arm);
    });
    if (o.ponytail) {
      const pt = new T.Mesh(new T.ConeGeometry(0.07 * s, 0.4 * s, 8), m);
      pt.position.set(0, 1.5 * s, -0.15 * s);
      pt.rotation.x = -0.5;
      g.add(pt);
    }
    if (o.wrench) {
      const w = new T.Mesh(
        new T.BoxGeometry(0.04 * s, 0.4 * s, 0.07 * s),
        mat("#77727a", { metalness: 0.8, roughness: 0.4 }),
      );
      w.position.set(0, -0.75 * s, 0);
      arms[1].add(w);
    }
    shadowy(g, true, false);
    g.userData.pose = (walk, armUp, t) => {
      legs.forEach((l, k) => (l.rotation.x = Math.sin(t * 5 + k * Math.PI) * 0.4 * walk));
      arms.forEach((a, k) => {
        a.rotation.x = Math.sin(t * 5 + k * Math.PI + Math.PI) * 0.35 * walk - armUp * 2.9;
        a.rotation.z = (k ? -1 : 1) * 0.08;
      });
    };
    g.userData.pose(0, 0, 0);
    return g;
  }

  /** a 2D canvas painted once as a texture */
  function canvasTex(w, h, paint) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d");
    paint(x, w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.userData = { canvas: c, ctx: x };
    return t;
  }

  /** 2D finishing on top of a blit: vignette and dust from art.js */
  function finish(ctx, t, o) {
    o = o || {};
    if (o.dust !== false)
      A.dust(ctx, t, Object.assign({ seed: 5, n: 60, dy: 14, alpha: 0.45 }, o.dustOpts || {}));
    A.vignette(ctx, W, H, o.vignette === undefined ? 0.7 : o.vignette);
  }

  window.W3 = {
    T,
    W,
    H,
    getRenderer,
    blit,
    camera,
    mat,
    emissive,
    shadowy,
    placeSeg,
    fbm,
    rockify,
    rockMat,
    tunnel,
    groundPlane,
    boulder,
    dust,
    spider,
    girl,
    person,
    canvasTex,
    finish,
  };
})();
