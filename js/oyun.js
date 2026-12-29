/* Maşın futbolu: 3D (Three.js), onlayn (sebeke.js / PeerJS) və ya bir kompüterdə.
   Host fizikanı hesablayır və vəziyyəti göndərir; qoşulan yalnız düymələrini göndərir. */
(function () {
  'use strict';

  // ---- Sabitlər ----
  const W = 60, D = 40, GOAL = 4;            // meydan eni/uzunluğu, qapı yarım eni
  const CAR_R = 1.6, BALL_R = 0.8;
  const STEP = 1 / 60, SEND_EVERY = 1 / 30;
  const WIN = 5;
  const ACCEL = 14, MAX_V = 22, TURN = 2.2;
  const DIRS = ['u', 'd', 'l', 'r'];
  const MAP_WASD = { u: ['KeyW'], d: ['KeyS'], l: ['KeyA'], r: ['KeyD'] };
  const MAP_ARROWS = { u: ['ArrowUp'], d: ['ArrowDown'], l: ['ArrowLeft'], r: ['ArrowRight'] };
  const MAP_ANY = { u: ['KeyW', 'ArrowUp'], d: ['KeyS', 'ArrowDown'], l: ['KeyA', 'ArrowLeft'], r: ['KeyD', 'ArrowRight'] };
  const CAR_COLORS = [0x1c69d4, 0xd62828];

  const $ = id => document.getElementById(id);
  const ui = {
    lobby: $('lobby'), oyun: $('oyun'), ad1: $('ad1'), num1: $('num1'), ad2: $('ad2'), num2: $('num2'),
    hostBox: $('hostBox'), linkBox: $('linkBox'), link: $('link'), joinBox: $('joinBox'), local2: $('local2'),
    lobbyMsg: $('lobbyMsg'), hud: $('hud'), sahne: $('sahne'), msg: $('msg'),
    btnYeni: $('btnYeni'), touch: $('touch')
  };

  // ---- Tema ----
  const themeBtn = $('themeToggle');
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    themeBtn.textContent = t === 'dark' ? 'Light mode' : 'Dark mode';
    localStorage.setItem('theme', t);
  }
  themeBtn.addEventListener('click', () => {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });
  applyTheme(localStorage.getItem('theme') === 'light' ? 'light' : 'dark');

  // ---- Köməkçilər ----
  const clean = (v, def, max) => {
    const s = String(v == null ? '' : v).trim().slice(0, max);
    return s || def;
  };
  const cleanPlayer = (p, defName) => ({
    name: clean(p && p.name, defName, 16),
    num: clean(p && p.num, '00', 10)
  });
  const setLobbyMsg = t => { ui.lobbyMsg.textContent = t; };
  function showMsg(t, cls) {
    ui.msg.textContent = t;
    ui.msg.className = 'overlay' + (cls ? ' ' + cls : '');
    ui.msg.hidden = !t;
  }

  // ---- Otaq linki ----
  const otaqRaw = new URLSearchParams(location.search).get('otaq');
  const otaq = otaqRaw && /^[a-z0-9]{4,12}$/.test(otaqRaw) ? otaqRaw : null;

  // ---- Vəziyyət ----
  let role = null;                 // 'host' | 'guest' | 'local'
  let players = [{ name: 'Oyunçu 1', num: '00' }, { name: 'Oyunçu 2', num: '00' }];
  let sim = null;                  // host / local: fizika vəziyyəti
  let view = null;                 // guest: host-dan gələn son vəziyyət
  let inGame = false;
  let fullNotice = false;
  const keys = new Set();
  const touch = { u: false, d: false, l: false, r: false };
  let remoteInput = [false, false, false, false];
  let lastSent = '';
  let acc = 0, sendAcc = 0, lastT = 0;
  let lastKey = '';

  // ---- Girişlər ----
  function readInput(map, withTouch) {
    return DIRS.map(k => (withTouch && touch[k]) || map[k].some(c => keys.has(c)));
  }

  // ---- Fizika ----
  function mkCar(x, a) { return { x, z: 0, a, v: 0, vx: 0, vz: 0 }; }

  function newSim() {
    return {
      cars: [mkCar(-12, Math.PI / 2), mkCar(12, -Math.PI / 2)],
      ball: { x: 0, z: 0, vx: 0, vz: 0 },
      score: [0, 0], phase: 'play', phaseT: 0, winner: -1, lastGoal: -1
    };
  }

  // Sağ qapı (x>0) 0-cı oyunçunun hücumu, sol qapı 1-ci oyunçunun hücumudur.
  // Top qapıya girəndə hücum edən oyunçu xal alır (özünə qol olsa rəqib alır).
  function kickOff(s) {
    s.cars[0] = mkCar(-12, Math.PI / 2);
    s.cars[1] = mkCar(12, -Math.PI / 2);
    s.ball = { x: 0, z: 0, vx: 0, vz: 0 };
    s.phase = 'play';
  }

  function goalScored(s, who) {
    s.score[who]++;
    s.lastGoal = who;
    s.ball.vx = 0; s.ball.vz = 0;
    if (s.score[who] >= WIN) {
      s.phase = 'over';
      s.winner = who;
    } else {
      s.phase = 'goal';
      s.phaseT = 2.2;
    }
  }

  function updateCar(c, inp, dt) {
    const u = inp[0], d = inp[1], l = inp[2], r = inp[3];
    if (u) c.v += ACCEL * dt;
    if (d) c.v -= (c.v > 0.5 ? 30 : 8) * dt;      // əvvəl əyləc, sonra geri
    if (!u && !d) c.v *= Math.exp(-0.8 * dt);      // sürtünmə
    c.v = Math.max(-MAX_V * 0.5, Math.min(MAX_V, c.v));
    const turn = TURN * dt * Math.min(1, Math.abs(c.v) / 6) * (c.v >= 0 ? 1 : -1);
    if (r) c.a += turn;
    if (l) c.a -= turn;
    c.vx = Math.sin(c.a) * c.v;
    c.vz = Math.cos(c.a) * c.v;
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    const lx = W / 2 - CAR_R, lz = D / 2 - CAR_R;
    if (c.x > lx) { c.x = lx; c.v *= 0.6; }
    if (c.x < -lx) { c.x = -lx; c.v *= 0.6; }
    if (c.z > lz) { c.z = lz; c.v *= 0.6; }
    if (c.z < -lz) { c.z = -lz; c.v *= 0.6; }
  }

  function carCar(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = CAR_R * 2;
    if (d <= 0 || d >= min) return;
    const k = (min - d) / 2, nx = dx / d, nz = dz / d;
    a.x -= nx * k; a.z -= nz * k;
    b.x += nx * k; b.z += nz * k;
    a.v *= 0.9; b.v *= 0.9;
  }

  function carBall(c, b) {
    const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz), min = CAR_R + BALL_R;
    if (d <= 0 || d >= min) return;
    const nx = dx / d, nz = dz / d;
    b.x = c.x + nx * min;
    b.z = c.z + nz * min;
    const rvn = (b.vx - c.vx) * nx + (b.vz - c.vz) * nz;
    if (rvn < 0) {
      const j = -1.5 * rvn;
      b.vx += nx * j;
      b.vz += nz * j;
    }
  }

  function step(s, inp, dt) {
    if (s.phase === 'over') return;
    if (s.phase === 'goal') {
      s.phaseT -= dt;
      if (s.phaseT <= 0) kickOff(s);
      return;
    }
    updateCar(s.cars[0], inp[0], dt);
    updateCar(s.cars[1], inp[1], dt);
    carCar(s.cars[0], s.cars[1]);

    const b = s.ball;
    carBall(s.cars[0], b);
    carBall(s.cars[1], b);

    b.x += b.vx * dt;
    b.z += b.vz * dt;
    const f = Math.exp(-0.45 * dt);
    b.vx *= f; b.vz *= f;
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 40) { b.vx *= 40 / sp; b.vz *= 40 / sp; }

    // Yan divarlar
    const lz = D / 2 - BALL_R, lx = W / 2 - BALL_R;
    if (b.z > lz) { b.z = lz; b.vz = -Math.abs(b.vz) * 0.8; }
    if (b.z < -lz) { b.z = -lz; b.vz = Math.abs(b.vz) * 0.8; }

    // Qapı xətti: mənfəz ağzında (|z|<=GOAL) top keçərsə qol
    if (Math.abs(b.z) <= GOAL) {
      if (b.x > W / 2) { goalScored(s, 0); return; }
      if (b.x < -W / 2) { goalScored(s, 1); return; }
    } else {
      if (b.x > lx) { b.x = lx; b.vx = -Math.abs(b.vx) * 0.8; }
      if (b.x < -lx) { b.x = -lx; b.vx = Math.abs(b.vx) * 0.8; }
    }
  }

  function snapshot(s) {
    return {
      c: s.cars.map(c => [c.x, c.z, c.a]),
      b: [s.ball.x, s.ball.z],
      s: s.score.slice(),
      p: s.phase,
      w: s.winner,
      g: s.lastGoal
    };
  }

  // ---- 3D ----
  let renderer = null, scene = null, camera = null, ball3d = null;
  let cars3d = [];

  function textTex(text, w, h, bg, fg, maxFont, weight) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = bg;
    x.fillRect(0, 0, w, h);
    let size = maxFont;
    x.font = `${weight} ${size}px Arial`;
    while (x.measureText(text).width > w * 0.92 && size > 12) {
      size -= 2;
      x.font = `${weight} ${size}px Arial`;
    }
    x.fillStyle = fg;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(text, w / 2, h / 2 + 2);
    return new THREE.CanvasTexture(c);
  }

  function buildField() {
    const addBox = (w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      scene.add(m);
      return m;
    };
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 12, D + 12),
      new THREE.MeshStandardMaterial({ color: 0x2f8f46, roughness: 0.9 })
    );
    grass.rotation.x = -Math.PI / 2;
    scene.add(grass);

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    addBox(0.25, 0.02, D, 0, 0.02, 0, lineMat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.6, 5.8, 48), lineMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    scene.add(ring);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.6 });
    addBox(W + 2, 1.2, 1, 0, 0.6, -D / 2 - 0.5, wallMat);
    addBox(W + 2, 1.2, 1, 0, 0.6, D / 2 + 0.5, wallMat);
    const segLen = D / 2 - GOAL;
    for (const s of [-1, 1]) {
      addBox(1, 1.2, segLen, s * (W / 2 + 0.5), 0.6, s * (GOAL + segLen / 2), wallMat);
      addBox(1, 1.2, segLen, s * (W / 2 + 0.5), 0.6, -s * (GOAL + segLen / 2), wallMat);
    }

    const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    const netMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 });
    for (const s of [-1, 1]) {
      for (const z of [-GOAL, GOAL]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.6, 12), postMat);
        p.position.set(s * W / 2, 1.3, z);
        scene.add(p);
      }
      addBox(0.3, 0.3, GOAL * 2, s * W / 2, 2.6, 0, postMat);
      addBox(3, 2.4, GOAL * 2, s * (W / 2 + 1.5), 1.2, 0, netMat);
    }
  }

  function buildCar(color, name, num) {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.2 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x14202c, roughness: 0.15, metalness: 0.6 });
    const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 });
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0x333333 });
    const red = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0x300000 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x1c69d4, roughness: 0.4 });
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };

    add(new THREE.BoxGeometry(2.1, 0.75, 4.3), paint, 0, 0.55, 0);       // gövdə
    add(new THREE.BoxGeometry(1.8, 0.5, 2.2), glass, 0, 1.2, -0.3);      // şüşə kabina
    add(new THREE.BoxGeometry(1.84, 0.12, 2.2), paint, 0, 1.5, -0.3);    // dam
    add(new THREE.BoxGeometry(2.0, 0.28, 0.1), black, 0, 0.3, 2.15);     // ön tampon
    add(new THREE.BoxGeometry(0.55, 0.4, 0.06), black, -0.42, 0.55, 2.17); // böyrək barmaqlıq
    add(new THREE.BoxGeometry(0.55, 0.4, 0.06), black, 0.42, 0.55, 2.17);
    add(new THREE.BoxGeometry(0.55, 0.18, 0.08), white, -0.7, 0.8, 2.15); // faralar
    add(new THREE.BoxGeometry(0.55, 0.18, 0.08), white, 0.7, 0.8, 2.15);
    add(new THREE.BoxGeometry(0.5, 0.16, 0.08), red, -0.75, 0.8, -2.15); // arxa işıqlar
    add(new THREE.BoxGeometry(0.5, 0.16, 0.08), red, 0.75, 0.8, -2.15);

    // BMW emblemi: mavi-ağ dairə (ön hissədə)
    const emb = add(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 20), blue, 0, 0.98, 2.18);
    emb.rotation.x = Math.PI / 2;
    const embIn = add(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 20), white, 0, 0.98, 2.2);
    embIn.rotation.x = Math.PI / 2;

    // Təkərlər: fırlanma oxu x-dir
    const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.42, 18);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheels = [];
    for (const x of [-1.05, 1.05]) {
      for (const z of [-1.35, 1.35]) {
        const w = new THREE.Mesh(wheelGeo, black);
        w.position.set(x, 0.5, z);
        g.add(w);
        wheels.push(w);
      }
    }

    // Nömrə lövhələri
    const plateGeo = new THREE.PlaneGeometry(1.2, 0.3);
    const plateF = new THREE.Mesh(plateGeo, new THREE.MeshBasicMaterial({ map: textTex(num, 256, 64, '#ffffff', '#111111', 40, 'bold') }));
    plateF.position.set(0, 0.3, 2.31);
    g.add(plateF);
    const plateB = new THREE.Mesh(plateGeo, new THREE.MeshBasicMaterial({ map: textTex(num, 256, 64, '#ffffff', '#111111', 40, 'bold') }));
    plateB.position.set(0, 0.3, -2.31);
    plateB.rotation.y = Math.PI;
    g.add(plateB);

    // Ad etiketi (həmişə kameraya baxır)
    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: textTex(name, 512, 128, 'rgba(0,0,0,0.55)', '#ffffff', 56, 'bold'),
      transparent: true, depthTest: false
    }));
    label.scale.set(4, 1, 1);
    label.position.set(0, 3.2, 0);
    g.add(label);

    return { g, wheels };
  }

  function buildCars() {
    cars3d.forEach(c => scene.remove(c.g));
    cars3d = [0, 1].map(i => buildCar(CAR_COLORS[i], players[i].name, players[i].num));
    cars3d.forEach(c => scene.add(c.g));
  }

  function initScene() {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    ui.sahne.insertBefore(renderer.domElement, ui.msg);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87b6d9);
    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const sun = new THREE.DirectionalLight(0xffffff, 0.9);
    sun.position.set(12, 30, 18);
    scene.add(sun);
    buildField();
    ball3d = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
    );
    scene.add(ball3d);
    window.addEventListener('resize', resize);
  }

  function resize() {
    if (!renderer || ui.oyun.hidden) return;
    const w = ui.sahne.clientWidth || 800;
    const h = Math.round(Math.min(window.innerHeight * 0.7, w * 0.6));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    const k = camera.aspect < 1 ? 1.7 : 1;
    camera.position.set(0, 46 * k, 40 * k);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  // Vəziyyəti 3D obyektlərə tətbiq et. k=1 host üçün, k<1 guest üçün hamarlama.
  function applyTo3D(snap, k) {
    for (let i = 0; i < 2; i++) {
      const c = cars3d[i];
      if (!c) continue;
      const [x, z, a] = snap.c[i];
      const px = c.g.position.x, pz = c.g.position.z;
      c.g.position.x += (x - px) * k;
      c.g.position.z += (z - pz) * k;
      let da = a - c.g.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      c.g.rotation.y += da * k;
      const dist = Math.hypot(c.g.position.x - px, c.g.position.z - pz);
      c.wheels.forEach(w => { w.rotation.x += dist / 0.5; });
    }
    const bp = ball3d.position;
    const dx = (snap.b[0] - bp.x) * k, dz = (snap.b[1] - bp.z) * k;
    bp.x += dx;
    bp.z += dz;
    ball3d.rotation.x += dz / BALL_R;
    ball3d.rotation.z -= dx / BALL_R;
  }

  function updateHud(snap) {
    ui.hud.textContent = `${players[0].name} (${players[0].num})   ${snap.s[0]} : ${snap.s[1]}   ${players[1].name} (${players[1].num})`;
  }

  function updateOverlay(snap) {
    const key = snap.p + '|' + snap.w + '|' + snap.g + '|' + snap.s.join('-');
    if (key === lastKey) return;
    lastKey = key;
    if (snap.p === 'goal') showMsg(`QOL! ${players[snap.g].name}`, 'goal');
    else if (snap.p === 'over') showMsg(`${players[snap.w].name} qalib gəldi! ${snap.s[0]} : ${snap.s[1]}`, 'over');
    else showMsg('', '');
    ui.btnYeni.hidden = snap.p !== 'over';
  }

  // ---- Oyun dövrü ----
  function restart() {
    sim = newSim();
    acc = 0;
    lastKey = '';
  }

  function startGame() {
    ui.lobby.hidden = true;
    ui.oyun.hidden = false;
    if (!renderer) initScene();
    buildCars();
    inGame = true;
    lastT = performance.now();
    lastSent = '';
    acc = 0; sendAcc = 0; lastKey = '';
    remoteInput = [false, false, false, false];
    view = null;
    if (role !== 'guest') sim = newSim();
    showMsg('', '');
    ui.btnYeni.hidden = true;
    resize();
  }

  function tick(dt) {
    acc += dt;
    while (acc >= STEP) {
      const inp = role === 'local'
        ? [readInput(MAP_WASD, true), readInput(MAP_ARROWS, false)]
        : [readInput(MAP_ANY, true), remoteInput];
      step(sim, inp, STEP);
      acc -= STEP;
    }
  }

  function sendMyInput() {
    const inp = readInput(MAP_ANY, true);
    const k = inp.map(Number).join('');
    if (k !== lastSent) {
      lastSent = k;
      Sebeke.send({ t: 'in', k: inp });
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!inGame || !renderer) return;
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;

    if (role === 'guest') {
      sendMyInput();
      if (view) {
        applyTo3D(view, 0.35);
        updateHud(view);
        updateOverlay(view);
      }
    } else {
      tick(dt);
      const snap = snapshot(sim);
      if (role === 'host') {
        sendAcc += dt;
        if (sendAcc >= SEND_EVERY) {
          sendAcc = 0;
          Sebeke.send({ t: 'st', s: snap });
        }
      }
      applyTo3D(snap, 1);
      updateHud(snap);
      updateOverlay(snap);
    }
    renderer.render(scene, camera);
  }

  // ---- Host ----
  function hostData(d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hi') {
      players[1] = cleanPlayer(d, 'Oyunçu 2');
      Sebeke.send({ t: 'start', players: players });
      startGame();
    } else if (d.t === 'in' && Array.isArray(d.k)) {
      remoteInput = [0, 1, 2, 3].map(i => Boolean(d.k[i]));
    } else if (d.t === 'rst' && sim && sim.phase === 'over') {
      restart();
    }
  }

  // ---- Lobbi ----
  function showLobbyState() {
    ui.linkBox.hidden = true;
    ui.hostBox.hidden = !!otaq;
    ui.joinBox.hidden = !otaq;
    ui.local2.hidden = true;
    setLobbyMsg('');
  }

  $('btnQur').addEventListener('click', () => {
    role = 'host';
    players[0] = cleanPlayer({ name: ui.ad1.value, num: ui.num1.value }, 'Oyunçu 1');
    setLobbyMsg('Otaq qurulur...');
    Sebeke.host({
      onCode(kod) {
        const u = new URL(location.href);
        u.search = '?otaq=' + kod;
        u.hash = '';
        ui.link.value = u.toString();
        ui.linkBox.hidden = false;
        ui.hostBox.hidden = true;
        setLobbyMsg('Rəqib gözlənilir...');
      },
      onData: hostData,
      onClose() {
        if (inGame) {
          remoteInput = [false, false, false, false];
          showMsg('Rəqib ayrıldı. Yeni rəqib eyni linklə qoşula bilər.', 'warn');
        } else {
          setLobbyMsg('Rəqib ayrılıb. Gözlənilir...');
        }
      },
      onError(t) { setLobbyMsg('Xəta: ' + t); }
    });
  });

  $('btnKopya').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(ui.link.value);
      setLobbyMsg('Link kopyalandı.');
    } catch (e) {
      ui.link.select();
      setLobbyMsg('Linki əl ilə kopyalayın.');
    }
  });

  $('btnQosul').addEventListener('click', () => {
    role = 'guest';
    fullNotice = false;
    const me = cleanPlayer({ name: ui.ad1.value, num: ui.num1.value }, 'Oyunçu 2');
    setLobbyMsg('Qoşulunur...');
    Sebeke.join(otaq, {
      onOpen() {
        Sebeke.send({ t: 'hi', name: me.name, num: me.num });
        setLobbyMsg('Qoşuldu, oyun başlayır...');
      },
      onData(d) {
        if (!d || typeof d !== 'object') return;
        if (d.t === 'start') {
          players = [cleanPlayer(d.players[0], 'Oyunçu 1'), cleanPlayer(d.players[1], 'Oyunçu 2')];
          startGame();
        } else if (d.t === 'st') {
          view = d.s;
        } else if (d.t === 'full') {
          fullNotice = true;
          setLobbyMsg('Otaq doludur.');
        }
      },
      onClose() {
        if (fullNotice) return;
        if (inGame) showMsg('Host ilə bağlantı kəsildi.', 'warn');
        else setLobbyMsg('Bağlantı kəsildi.');
      },
      onError(t) {
        setLobbyMsg(t === 'peer-unavailable'
          ? 'Otaq tapılmadı. Linki yoxlayın, ya da host oyunu bağlayıb.'
          : 'Xəta: ' + t);
      }
    });
  });

  $('btnLocal').addEventListener('click', () => {
    ui.local2.hidden = !ui.local2.hidden;
  });

  $('btnLocalBasla').addEventListener('click', () => {
    role = 'local';
    players = [
      cleanPlayer({ name: ui.ad1.value, num: ui.num1.value }, 'Oyunçu 1'),
      cleanPlayer({ name: ui.ad2.value, num: ui.num2.value }, 'Oyunçu 2')
    ];
    startGame();
  });

  // ---- Oyun idarəsi ----
  ui.btnYeni.addEventListener('click', () => {
    if (role === 'guest') Sebeke.send({ t: 'rst' });
    else restart();
  });

  $('btnGeri').addEventListener('click', () => {
    Sebeke.close();
    inGame = false;
    role = null;
    sim = null;
    view = null;
    remoteInput = [false, false, false, false];
    showMsg('', '');
    ui.oyun.hidden = true;
    ui.lobby.hidden = false;
    showLobbyState();
  });

  // Klaviatura (oxlar səhifəni sürüşdürməsin)
  window.addEventListener('keydown', e => {
    if (inGame && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // Toxunuş düymələri (telefon)
  ui.touch.querySelectorAll('button').forEach(b => {
    const k = b.dataset.k;
    const on = e => { e.preventDefault(); touch[k] = true; };
    const off = e => { e.preventDefault(); touch[k] = false; };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointerleave', off);
    b.addEventListener('pointercancel', off);
  });

  // ---- Başlanğıc ----
  if (otaq) setLobbyMsg('Oyun linki tapıldı. Adınızı yazıb "Qoşul" basın.');
  showLobbyState();
  requestAnimationFrame(frame);
})();
