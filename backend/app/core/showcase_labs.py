"""Photorealistic Three.js + Chart.js + GSAP showcase labs for flagship STEM topics.

Guarantees physically accurate formulas, real-world composite 3D geometry,
live reactive controls, synchronized Chart.js oscilloscopes/graphs, GSAP animations,
and zero LLM runtime bugs on core demo topics.
"""

from __future__ import annotations

import re

from app.models.responses import GeneratedApp, TopicAnalysis, ValidationReport, VariableSpec
from app.utils.validators import validate_generated_app


def _make_collision_lab(topic: str) -> tuple[TopicAnalysis, GeneratedApp]:
    analysis = TopicAnalysis(
        topic_name="Elastic & Inelastic Collision Dynamics",
        subject_category="Classical Mechanics",
        learning_objectives=[
            "Verify total momentum conservation p = m1·v1 + m2·v2 before and after impact",
            "Compare elastic (e = 1) vs inelastic (e < 1) kinetic energy retention",
            "Observe live velocity vector reversals and impulse shockwaves on impact",
        ],
        concept_difficulty="beginner",
        important_variables=[
            VariableSpec(name="m1", label="Mass 1", unit="kg", min=1, max=10, default=3),
            VariableSpec(name="m2", label="Mass 2", unit="kg", min=1, max=10, default=5),
            VariableSpec(name="v1", label="Velocity 1", unit="m/s", min=1, max=10, default=6),
            VariableSpec(name="v2", label="Velocity 2", unit="m/s", min=-8, max=4, default=-2),
            VariableSpec(name="e", label="Elasticity (e)", unit="", min=0, max=1, default=0.85),
        ],
        relevant_equations=[
            "p = m1·v1 + m2·v2",
            "v1f = ((m1 - e·m2)·v1 + (1 + e)·m2·v2) / (m1 + m2)",
            "v2f = ((m2 - e·m1)·v2 + (1 + e)·m1·v1) / (m1 + m2)",
        ],
        expected_student_interactions=[
            "Slide Elasticity (e) to 0.0 and click Launch to see an inelastic collision where both spheres stick together",
            "Set m1 = m2 and e = 1.0 to watch exact velocity exchange",
            "Watch the velocity arrows flip and compare Kinetic Energy Before vs After in the live chart",
        ],
        suitable_visualization_type="interactive_webgl_3d",
        mathematical_relationships=[
            "Total momentum (p) is always conserved in an isolated collision.",
            "Kinetic energy is conserved only when e = 1; when e < 1, mechanical energy converts to heat and sound.",
        ],
        suggested_learning_challenges=[
            "Set e = 1.0 and equal masses (m1 = m2 = 4 kg) to see complete momentum transfer.",
            "Set e = 0.0 with heavy m1 = 9 kg vs light m2 = 2 kg and predict the final shared velocity.",
        ],
    )

    html = """<div id="simulation-workspace" class="lab-root">
  <div class="lab-header">
    <div>
      <h2>3D Collision Dynamics Track</h2>
      <p id="sim-insight" class="lab-insight">Set masses, velocities &amp; elasticity, then click Launch.</p>
    </div>
    <div class="cam-row">
      <button type="button" data-cam="iso" class="btn-chip">3/4 View</button>
      <button type="button" data-cam="front" class="btn-chip">Side View</button>
      <button type="button" data-cam="top" class="btn-chip">Top View</button>
    </div>
  </div>
  <div id="three-container" class="stage-3d"></div>
  <div class="action-bar">
    <button type="button" id="btn-play" class="btn-primary">Launch Collision</button>
    <button type="button" id="btn-pause" class="btn-ghost">Pause</button>
    <button type="button" id="btn-reset" class="btn-danger">Reset</button>
    <label class="slow-toggle"><input type="checkbox" id="chk-slow"> Slow Motion (0.35×)</label>
  </div>
  <div class="ctrl-grid">
    <label class="ctrl-card"><span>Mass A (m₁) <b id="lbl-m1">3.0 kg</b></span><input id="in-m1" type="range" min="1" max="10" step="0.5" value="3"></label>
    <label class="ctrl-card"><span>Mass B (m₂) <b id="lbl-m2">5.0 kg</b></span><input id="in-m2" type="range" min="1" max="10" step="0.5" value="5"></label>
    <label class="ctrl-card"><span>Velocity A (v₁) <b id="lbl-v1">+6.0 m/s</b></span><input id="in-v1" type="range" min="1" max="10" step="0.5" value="6"></label>
    <label class="ctrl-card"><span>Velocity B (v₂) <b id="lbl-v2">-2.0 m/s</b></span><input id="in-v2" type="range" min="-8" max="4" step="0.5" value="-2"></label>
    <label class="ctrl-card span-2"><span>Elasticity / Restitution (e) <b id="lbl-e">0.85</b></span><input id="in-e" type="range" min="0" max="1" step="0.05" value="0.85"></label>
  </div>
  <div class="stats-row">
    <div class="stat-card"><span>Total Momentum (p)</span><strong id="st-p">8.0 kg·m/s</strong></div>
    <div class="stat-card"><span>Final v₁f / v₂f</span><strong id="st-vf">-3.2 / +3.6 m/s</strong></div>
    <div class="stat-card"><span>Energy Lost</span><strong id="st-loss">27.4%</strong></div>
  </div>
  <div class="chart-box"><canvas id="chart-canvas"></canvas></div>
</div>"""

    css = """
.lab-root{display:flex;flex-direction:column;gap:12px;background:#020814;color:#fff;font-family:system-ui,-apple-system,sans-serif;}
.lab-header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px;}
.lab-header h2{margin:0;font-size:18px;font-weight:700;color:#fff;}
.lab-insight{margin:4px 0 0;font-size:12.5px;color:#80bfff;background:#061b36;border-left:3px solid #4dabff;padding:6px 10px;border-radius:6px;}
.stage-3d{width:100%;height:340px;border:1px solid rgba(77,171,255,0.28);border-radius:12px;overflow:hidden;background:#030c1a;}
.cam-row,.action-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.btn-chip,.btn-primary,.btn-ghost,.btn-danger{border:1px solid rgba(77,171,255,0.35);border-radius:8px;padding:7px 12px;font-size:12px;font-weight:600;color:#e2e8f0;background:#071b36;cursor:pointer;transition:transform .12s,background .15s;}
.btn-primary{background:#10b981;border-color:#10b981;color:#022c22;padding:8px 16px;}
.btn-danger{background:#ff4d6d;border-color:#ff4d6d;color:#fff;}
.btn-chip:hover,.btn-ghost:hover{background:#0d2d57;}
.slow-toggle{margin-left:auto;font-size:12px;color:#cbd5e1;display:inline-flex;align-items:center;gap:6px;cursor:pointer;}
.ctrl-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.ctrl-card{display:flex;flex-direction:column;gap:5px;padding:10px 12px;border-radius:10px;border:1px solid rgba(77,171,255,0.22);background:#041226;font-size:12px;color:#cbd5e1;}
.ctrl-card span{display:flex;justify-content:space-between;align-items:center;}
.ctrl-card b{color:#4dabff;font-family:ui-monospace,monospace;}
.ctrl-card.span-2{grid-column:span 2;}
.stats-row{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;}
.stat-card{padding:10px;border-radius:10px;border:1px solid rgba(77,171,255,0.22);background:#041226;display:flex;flex-direction:column;gap:3px;}
.stat-card span{font-size:11px;color:#94a3b8;}
.stat-card strong{font-size:14px;font-family:ui-monospace,monospace;color:#ffffff;}
.chart-box{position:relative;width:100%;height:210px;padding:10px;border-radius:12px;border:1px solid rgba(77,171,255,0.22);background:#041226;}
"""

    js = """
const studio = window.JantraKit.createThreeStudio(document.getElementById('three-container'), {
  height: 340, cameraPos: [0, 4.4, 11.8], target: [0, 0.9, 0], exposure: 1.05
});
const scene = studio.scene;

// Precision machined aluminum physics rail + end bumpers + tick marks
const railGroup = new THREE.Group();
const baseBeam = new THREE.Mesh(
  new THREE.BoxGeometry(14.6, 0.24, 2.2),
  new THREE.MeshStandardMaterial({ color: 0x162538, metalness: 0.72, roughness: 0.34 })
);
baseBeam.position.set(0, 0.12, 0); baseBeam.receiveShadow = true; baseBeam.castShadow = true;
railGroup.add(baseBeam);

[-0.85, 0.85].forEach(z => {
  const rail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 14.2, 20),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.18 })
  );
  rail.rotation.z = Math.PI / 2; rail.position.set(0, 0.28, z);
  rail.castShadow = true; railGroup.add(rail);
});
[-7.15, 7.15].forEach(x => {
  const stop = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 1.3, 2.25),
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, metalness: 0.65, roughness: 0.35 })
  );
  stop.position.set(x, 0.65, 0); stop.castShadow = true; stop.receiveShadow = true;
  railGroup.add(stop);
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.85, 1.9),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 })
  );
  pad.position.set(x > 0 ? x - 0.2 : x + 0.2, 0.7, 0);
  railGroup.add(pad);
});
for (let x = -6; x <= 6; x++) {
  const tick = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.02, x % 2 === 0 ? 1.55 : 0.95),
    new THREE.MeshStandardMaterial({ color: x === 0 ? 0x4dabff : 0x475569, emissive: x === 0 ? 0x1d4ed8 : 0x000000 })
  );
  tick.position.set(x, 0.25, 0); railGroup.add(tick);
}
scene.add(railGroup);

// Realistic metallic collision spheres
const sphereMatA = new THREE.MeshStandardMaterial({ color: 0x4dabff, metalness: 0.72, roughness: 0.20, emissive: 0x0b2a52, emissiveIntensity: 0.45 });
const sphereMatB = new THREE.MeshStandardMaterial({ color: 0xff4d6d, metalness: 0.72, roughness: 0.20, emissive: 0x4d0e1c, emissiveIntensity: 0.45 });
const sphereA = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), sphereMatA);
const sphereB = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), sphereMatB);
sphereA.castShadow = true; sphereA.receiveShadow = true;
sphereB.castShadow = true; sphereB.receiveShadow = true;
scene.add(sphereA, sphereB);

// Velocity vector arrows
let arrowA = studio.createVectorArrow([0, 1, 0], [1, 0, 0], 1.5, 0x4dabff);
let arrowB = studio.createVectorArrow([0, 1, 0], [-1, 0, 0], 1.5, 0xff4d6d);
scene.add(arrowA, arrowB);

// Floating 3D labels
const lblA = studio.addLabel('A (3.0 kg)', [-3.8, 2.2, 0], '#4dabff');
const lblB = studio.addLabel('B (5.0 kg)', [3.8, 2.2, 0], '#ff4d6d');

// Impact shockwave ring & spark burst pool
const shock = new THREE.Mesh(
  new THREE.RingGeometry(0.18, 0.36, 36),
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, side: THREE.DoubleSide })
);
shock.rotation.y = Math.PI / 2; scene.add(shock);

const sparkCount = 26;
const sparkPos = new Float32Array(sparkCount * 3);
const sparkVel = [];
for (let i = 0; i < sparkCount; i++) sparkVel.push(new THREE.Vector3());
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
const sparkMat = new THREE.PointsMaterial({ color: 0xfde047, size: 0.22, transparent: true, opacity: 0 });
const sparks = new THREE.Points(sparkGeo, sparkMat);
scene.add(sparks);

// Chart.js Energy & Momentum Comparison
const chart = window.JantraKit.createLiveChart(document.getElementById('chart-canvas'), {
  type: 'bar',
  data: {
    labels: ['KE Sphere A (J)', 'KE Sphere B (J)', 'Total KE (J)', 'Momentum p'],
    datasets: [
      { label: 'Before Impact', data: [0, 0, 0, 0], backgroundColor: 'rgba(77,171,255,0.75)', borderRadius: 6 },
      { label: 'After Impact', data: [0, 0, 0, 0], backgroundColor: 'rgba(16,185,129,0.82)', borderRadius: 6 }
    ]
  },
  options: { plugins: { legend: { labels: { color: '#e2e8f0' } } } }
});

const sim = {
  m1: 3, m2: 5, v1Init: 6, v2Init: -2, e: 0.85,
  x1: -3.8, x2: 3.8, v1: 6, v2: -2,
  r1: 0.56, r2: 0.68,
  playing: true, collided: false, sparkLife: 0, postTimer: 0
};

function computePost(m1, m2, v1, v2, e) {
  const v1f = ((m1 - e * m2) * v1 + (1 + e) * m2 * v2) / (m1 + m2);
  const v2f = ((m2 - e * m1) * v2 + (1 + e) * m1 * v1) / (m1 + m2);
  const ke1i = 0.5 * m1 * v1 * v1, ke2i = 0.5 * m2 * v2 * v2;
  const ke1f = 0.5 * m1 * v1f * v1f, ke2f = 0.5 * m2 * v2f * v2f;
  const p = m1 * v1 + m2 * v2;
  const lossPct = (ke1i + ke2i) > 0.001 ? Math.max(0, (1 - (ke1f + ke2f) / (ke1i + ke2i)) * 100) : 0;
  return { v1f, v2f, ke1i, ke2i, ke1f, ke2f, p, lossPct };
}

function triggerImpactFX(ix, iy) {
  shock.position.set(ix, iy, 0);
  shock.scale.set(0.3, 0.3, 0.3);
  shock.material.opacity = 0.95;
  if (window.gsap) {
    gsap.to(shock.scale, { x: 4.2, y: 4.2, z: 4.2, duration: 0.55, ease: 'power2.out' });
    gsap.to(shock.material, { opacity: 0, duration: 0.55, ease: 'power2.out' });
    gsap.fromTo(sphereA.scale, { x: sim.r1 * 0.82, y: sim.r1 * 1.14, z: sim.r1 * 1.14 }, { x: sim.r1, y: sim.r1, z: sim.r1, duration: 0.32, ease: 'elastic.out(1,0.4)' });
    gsap.fromTo(sphereB.scale, { x: sim.r2 * 0.82, y: sim.r2 * 1.14, z: sim.r2 * 1.14 }, { x: sim.r2, y: sim.r2, z: sim.r2, duration: 0.32, ease: 'elastic.out(1,0.4)' });
  }
  const arr = sparkGeo.attributes.position.array;
  for (let i = 0; i < sparkCount; i++) {
    arr[i * 3] = ix; arr[i * 3 + 1] = iy; arr[i * 3 + 2] = 0;
    const ang = Math.random() * Math.PI * 2;
    const spd = 1.8 + Math.random() * 4.5;
    sparkVel[i].set((Math.random() - 0.5) * 2.2, Math.abs(Math.sin(ang)) * spd + 1.0, Math.cos(ang) * spd * 0.7);
  }
  sparkGeo.attributes.position.needsUpdate = true;
  sim.sparkLife = 1.0;
  sparkMat.opacity = 1;
}

function syncArrows() {
  const yA = 0.25 + sim.r1, yB = 0.25 + sim.r2;
  sphereA.position.set(sim.x1, yA, 0);
  sphereB.position.set(sim.x2, yB, 0);
  lblA.position.set(sim.x1, yA + sim.r1 + 0.58, 0);
  lblB.position.set(sim.x2, yB + sim.r2 + 0.58, 0);

  arrowA.visible = Math.abs(sim.v1) > 0.15;
  if (arrowA.visible) {
    arrowA.position.set(sim.x1, yA + sim.r1 * 0.08, sim.r1 + 0.12);
    arrowA.setDirection(new THREE.Vector3(Math.sign(sim.v1), 0, 0));
    arrowA.setLength(Math.min(3.0, Math.abs(sim.v1) * 0.32), 0.32, 0.2);
  }
  arrowB.visible = Math.abs(sim.v2) > 0.15;
  if (arrowB.visible) {
    arrowB.position.set(sim.x2, yB + sim.r2 * 0.08, sim.r2 + 0.12);
    arrowB.setDirection(new THREE.Vector3(Math.sign(sim.v2), 0, 0));
    arrowB.setLength(Math.min(3.0, Math.abs(sim.v2) * 0.32), 0.32, 0.2);
  }
}

function resetPositions(autoPlay) {
  sim.x1 = -3.8; sim.x2 = 3.8;
  sim.v1 = sim.v1Init; sim.v2 = sim.v2Init;
  sim.collided = false; sim.postTimer = 0;
  sim.playing = autoPlay !== undefined ? autoPlay : true;
  syncArrows();
}

function updateSimulation() {
  sim.m1 = parseFloat(document.getElementById('in-m1').value);
  sim.m2 = parseFloat(document.getElementById('in-m2').value);
  sim.v1Init = parseFloat(document.getElementById('in-v1').value);
  sim.v2Init = parseFloat(document.getElementById('in-v2').value);
  sim.e = parseFloat(document.getElementById('in-e').value);

  document.getElementById('lbl-m1').textContent = sim.m1.toFixed(1) + ' kg';
  document.getElementById('lbl-m2').textContent = sim.m2.toFixed(1) + ' kg';
  document.getElementById('lbl-v1').textContent = (sim.v1Init >= 0 ? '+' : '') + sim.v1Init.toFixed(1) + ' m/s';
  document.getElementById('lbl-v2').textContent = (sim.v2Init >= 0 ? '+' : '') + sim.v2Init.toFixed(1) + ' m/s';
  document.getElementById('lbl-e').textContent = sim.e.toFixed(2);

  sim.r1 = 0.38 + Math.cbrt(sim.m1) * 0.19;
  sim.r2 = 0.38 + Math.cbrt(sim.m2) * 0.19;
  sphereA.scale.setScalar(sim.r1);
  sphereB.scale.setScalar(sim.r2);
  lblA.updateLabel('A (' + sim.m1.toFixed(1) + ' kg)', '#4dabff');
  lblB.updateLabel('B (' + sim.m2.toFixed(1) + ' kg)', '#ff4d6d');

  const r = computePost(sim.m1, sim.m2, sim.v1Init, sim.v2Init, sim.e);
  document.getElementById('st-p').textContent = r.p.toFixed(1) + ' kg·m/s';
  document.getElementById('st-vf').textContent = (r.v1f >= 0 ? '+' : '') + r.v1f.toFixed(1) + ' / ' + (r.v2f >= 0 ? '+' : '') + r.v2f.toFixed(1) + ' m/s';
  document.getElementById('st-loss').textContent = r.lossPct.toFixed(1) + '%';

  const mode = sim.e >= 0.95 ? 'Perfectly Elastic — kinetic energy is fully conserved!' :
    sim.e <= 0.05 ? 'Perfectly Inelastic — spheres lock together moving at ' + r.v1f.toFixed(1) + ' m/s.' :
    'Partially Elastic — ' + r.lossPct.toFixed(1) + '% kinetic energy converts to heat/sound on impact.';
  document.getElementById('sim-insight').textContent = mode;

  chart.data.datasets[0].data = [r.ke1i.toFixed(1), r.ke2i.toFixed(1), (r.ke1i + r.ke2i).toFixed(1), r.p.toFixed(1)];
  chart.data.datasets[1].data = [r.ke1f.toFixed(1), r.ke2f.toFixed(1), (r.ke1f + r.ke2f).toFixed(1), r.p.toFixed(1)];
  chart.update('none');

  resetPositions(true);
  if (window.emitTelemetry) {
    window.emitTelemetry('elasticity', sim.e, { m1: sim.m1, m2: sim.m2, v1: sim.v1Init, v2: sim.v2Init, e: sim.e });
  }
}

studio.start((dt) => {
  const speedScale = document.getElementById('chk-slow').checked ? 0.35 : 0.72;
  const hdt = dt * speedScale;
  if (sim.playing) {
    sim.x1 += sim.v1 * hdt;
    sim.x2 += sim.v2 * hdt;
    // Sphere-to-sphere impact detection
    const minDist = sim.r1 + sim.r2;
    if (!sim.collided && sim.x2 - sim.x1 <= minDist && sim.v1 > sim.v2) {
      const mid = (sim.x1 + sim.x2) * 0.5;
      sim.x1 = mid - minDist * 0.5;
      sim.x2 = mid + minDist * 0.5;
      const res = computePost(sim.m1, sim.m2, sim.v1, sim.v2, sim.e);
      sim.v1 = res.v1f; sim.v2 = res.v2f;
      sim.collided = true;
      triggerImpactFX(mid, 0.25 + (sim.r1 + sim.r2) * 0.5);
    }
    // End bumpers
    if (sim.x1 - sim.r1 < -6.8) { sim.x1 = -6.8 + sim.r1; sim.v1 = Math.abs(sim.v1) * 0.85; }
    if (sim.x2 + sim.r2 > 6.8) { sim.x2 = 6.8 - sim.r2; sim.v2 = -Math.abs(sim.v2) * 0.85; }
    if (sim.collided) {
      sim.postTimer += dt;
      if (sim.postTimer > 4.2) resetPositions(true);
    }
  }
  if (sim.sparkLife > 0) {
    sim.sparkLife = Math.max(0, sim.sparkLife - dt * 1.9);
    const arr = sparkGeo.attributes.position.array;
    for (let i = 0; i < sparkCount; i++) {
      sparkVel[i].y -= 9.8 * dt;
      arr[i * 3] += sparkVel[i].x * dt;
      arr[i * 3 + 1] = Math.max(0.28, arr[i * 3 + 1] + sparkVel[i].y * dt);
      arr[i * 3 + 2] += sparkVel[i].z * dt;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkMat.opacity = sim.sparkLife;
  }
  syncArrows();
});

['in-m1', 'in-m2', 'in-v1', 'in-v2', 'in-e'].forEach(id => {
  document.getElementById(id).addEventListener('input', updateSimulation);
});
document.getElementById('btn-play').addEventListener('click', () => resetPositions(true));
document.getElementById('btn-pause').addEventListener('click', () => { sim.playing = !sim.playing; document.getElementById('btn-pause').textContent = sim.playing ? 'Pause' : 'Resume'; });
document.getElementById('btn-reset').addEventListener('click', () => {
  document.getElementById('in-m1').value = 3; document.getElementById('in-m2').value = 5;
  document.getElementById('in-v1').value = 6; document.getElementById('in-v2').value = -2;
  document.getElementById('in-e').value = 0.85;
  studio.focusCamera([0, 4.4, 11.8], [0, 0.9, 0], 0.7);
  updateSimulation();
});
document.querySelectorAll('[data-cam]').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.cam;
    if (mode === 'front') studio.focusCamera([0, 1.8, 12.8], [0, 0.9, 0], 0.75);
    else if (mode === 'top') studio.focusCamera([0, 13.5, 2.2], [0, 0.4, 0], 0.75);
    else studio.focusCamera([0, 4.4, 11.8], [0, 0.9, 0], 0.75);
  });
});

updateSimulation();
window.JantraKit.animateEntrance('.ctrl-card, .stat-card');
"""

    return analysis, GeneratedApp(
        title="3D Collision Dynamics Track",
        topic=analysis.topic_name,
        explanation="Explore real elastic and inelastic collisions on a precision 3D physics track. Adjust masses, velocities, and restitution to watch live momentum exchange, velocity arrows, shockwaves, and energy conservation.",
        learning_objectives=analysis.learning_objectives,
        variables=[v.model_dump() for v in analysis.important_variables],
        equations=analysis.relevant_equations,
        html=html,
        css=css,
        javascript=js,
        initial_state={"m1": 3, "m2": 5, "v1": 6, "v2": -2, "e": 0.85},
        expected_interactions=analysis.expected_student_interactions,
        challenges=analysis.suggested_learning_challenges,
    )


def _make_ac_transformer_lab(topic: str) -> tuple[TopicAnalysis, GeneratedApp]:
    analysis = TopicAnalysis(
        topic_name="AC Power Transformer (Electrical Engineering)",
        subject_category="Electrical Engineering",
        learning_objectives=[
            "Verify the voltage turns-ratio equation Vs / Vp = Ns / Np",
            "Visualize alternating magnetic flux Φ circulating inside the laminated iron core",
            "Distinguish Step-Up vs Step-Down transformers and their effect on output load glow",
        ],
        concept_difficulty="beginner",
        important_variables=[
            VariableSpec(name="Np", label="Primary Turns", unit="turns", min=100, max=1000, default=400),
            VariableSpec(name="Ns", label="Secondary Turns", unit="turns", min=100, max=1000, default=800),
            VariableSpec(name="Vp", label="Primary Voltage (RMS)", unit="V", min=10, max=240, default=120),
            VariableSpec(name="freq", label="AC Frequency", unit="Hz", min=10, max=100, default=50),
        ],
        relevant_equations=[
            "Vs / Vp = Ns / Np",
            "Ip / Is = Ns / Np",
            "Φ(t) = Φmax · sin(2πft)",
        ],
        expected_student_interactions=[
            "Increase Secondary Turns (Ns) above Primary Turns (Np) to build a Step-Up transformer",
            "Watch the real copper helical coil turns physically grow and the load bulb brighten",
            "Compare Primary Vp(t) and Secondary Vs(t) sine waveforms on the live oscilloscope",
        ],
        suitable_visualization_type="interactive_webgl_3d",
        mathematical_relationships=[
            "Secondary voltage scales directly with the turns ratio Ns / Np.",
            "In an ideal transformer, input power equals output power (Vp·Ip = Vs·Is).",
        ],
        suggested_learning_challenges=[
            "Configure a 2:1 Step-Up transformer producing 240 V from a 120 V input.",
            "Make a 1:2 Step-Down transformer and observe the dimmer bulb and halved sine amplitude.",
        ],
    )

    html = """<div id="simulation-workspace" class="lab-root">
  <div class="lab-header">
    <div>
      <h2>AC Power Transformer 3D Lab</h2>
      <p id="sim-insight" class="lab-insight">Step-UP Transformer: Doubling turns doubles output voltage.</p>
    </div>
    <div class="cam-row">
      <button type="button" data-cam="iso" class="btn-chip">3/4 View</button>
      <button type="button" data-cam="core" class="btn-chip">Core Flux</button>
      <button type="button" data-cam="top" class="btn-chip">Top View</button>
    </div>
  </div>
  <div id="three-container" class="stage-3d"></div>
  <div class="action-bar">
    <button type="button" id="btn-pause" class="btn-primary">Pause AC</button>
    <button type="button" id="btn-reset" class="btn-danger">Reset Defaults</button>
    <span class="badge-mode" id="badge-mode">STEP-UP</span>
  </div>
  <div class="ctrl-grid">
    <label class="ctrl-card"><span>Primary Turns (Nₚ) <b id="lbl-np">400</b></span><input id="in-np" type="range" min="100" max="1000" step="50" value="400"></label>
    <label class="ctrl-card"><span>Secondary Turns (Nₛ) <b id="lbl-ns">800</b></span><input id="in-ns" type="range" min="100" max="1000" step="50" value="800"></label>
    <label class="ctrl-card"><span>Primary Voltage (Vₚ) <b id="lbl-vp">120 V</b></span><input id="in-vp" type="range" min="10" max="240" step="10" value="120"></label>
    <label class="ctrl-card"><span>AC Frequency (f) <b id="lbl-freq">50 Hz</b></span><input id="in-freq" type="range" min="10" max="100" step="5" value="50"></label>
  </div>
  <div class="stats-row">
    <div class="stat-card"><span>Output Voltage (Vₛ)</span><strong id="st-vs">240.0 V</strong></div>
    <div class="stat-card"><span>Turns Ratio (Nₛ/Nₚ)</span><strong id="st-ratio">2.00×</strong></div>
    <div class="stat-card"><span>Current (Iₛ at 240W)</span><strong id="st-is">1.00 A</strong></div>
  </div>
  <div class="chart-box"><canvas id="chart-canvas"></canvas></div>
</div>"""

    css = """
.lab-root{display:flex;flex-direction:column;gap:12px;background:#020814;color:#fff;font-family:system-ui,-apple-system,sans-serif;}
.lab-header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px;}
.lab-header h2{margin:0;font-size:18px;font-weight:700;color:#fff;}
.lab-insight{margin:4px 0 0;font-size:12.5px;color:#80bfff;background:#061b36;border-left:3px solid #4dabff;padding:6px 10px;border-radius:6px;}
.stage-3d{width:100%;height:340px;border:1px solid rgba(77,171,255,0.28);border-radius:12px;overflow:hidden;background:#030c1a;}
.cam-row,.action-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.btn-chip,.btn-primary,.btn-danger{border:1px solid rgba(77,171,255,0.35);border-radius:8px;padding:7px 12px;font-size:12px;font-weight:600;color:#e2e8f0;background:#071b36;cursor:pointer;}
.btn-primary{background:#10b981;border-color:#10b981;color:#022c22;}
.btn-danger{background:#ff4d6d;border-color:#ff4d6d;color:#fff;}
.badge-mode{margin-left:auto;font-family:ui-monospace,monospace;font-size:11.5px;font-weight:700;padding:5px 10px;border-radius:999px;background:rgba(16,185,129,0.2);color:#6ee7b7;border:1px solid #10b981;}
.ctrl-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.ctrl-card{display:flex;flex-direction:column;gap:5px;padding:10px 12px;border-radius:10px;border:1px solid rgba(77,171,255,0.22);background:#041226;font-size:12px;color:#cbd5e1;}
.ctrl-card span{display:flex;justify-content:space-between;}
.ctrl-card b{color:#4dabff;font-family:ui-monospace,monospace;}
.stats-row{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;}
.stat-card{padding:10px;border-radius:10px;border:1px solid rgba(77,171,255,0.22);background:#041226;display:flex;flex-direction:column;gap:3px;}
.stat-card span{font-size:11px;color:#94a3b8;}
.stat-card strong{font-size:14px;font-family:ui-monospace,monospace;color:#ffffff;}
.chart-box{position:relative;width:100%;height:210px;padding:10px;border-radius:12px;border:1px solid rgba(77,171,255,0.22);background:#041226;}
"""

    js = """
const studio = window.JantraKit.createThreeStudio(document.getElementById('three-container'), {
  height: 340, cameraPos: [5.8, 3.8, 7.6], target: [0.3, 1.55, 0], exposure: 1.05
});
const scene = studio.scene;

// Mounting base plate & rubber feet
const plate = new THREE.Mesh(
  new THREE.BoxGeometry(6.6, 0.24, 3.2),
  new THREE.MeshStandardMaterial({ color: 0x111d2e, metalness: 0.65, roughness: 0.42 })
);
plate.position.set(0.3, 0.12, 0); plate.receiveShadow = true; plate.castShadow = true;
scene.add(plate);

// Laminated Silicon-Steel Closed Magnetic Core (4 limbs forming rectangular window!)
const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.85, roughness: 0.30 });
function addLimb(w, h, d, x, y) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steelMat);
  m.position.set(x, y, 0); m.castShadow = true; m.receiveShadow = true;
  scene.add(m); return m;
}
addLimb(4.0, 0.68, 0.92, 0, 0.58);   // Bottom yoke
addLimb(4.0, 0.68, 0.92, 0, 3.06);   // Top yoke
addLimb(0.68, 2.48, 0.92, -1.66, 1.82); // Left limb (Primary)
addLimb(0.68, 2.48, 0.92, 1.66, 1.82);  // Right limb (Secondary)

// Corner clamping bolts
[[-1.8, 0.58], [1.8, 0.58], [-1.8, 3.06], [1.8, 3.06]].forEach(([bx, by]) => {
  const bolt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 1.06, 12),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.92, roughness: 0.2 })
  );
  bolt.rotation.x = Math.PI / 2; bolt.position.set(bx, by, 0);
  scene.add(bolt);
});

// Dynamic Helical 3D Copper Coils
const coilGroup = new THREE.Group();
scene.add(coilGroup);

function buildHelixCoil(centerX, turns, colorHex, emissiveHex) {
  const count = Math.max(4, Math.min(18, Math.round(turns / 55)));
  const pts = [];
  const totalSteps = count * 14;
  const r = 0.66;
  const h = 1.66;
  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps;
    const ang = t * count * Math.PI * 2;
    pts.push(new THREE.Vector3(centerX + Math.cos(ang) * r, 1.82 - h / 2 + t * h, Math.sin(ang) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, Math.max(120, count * 16), 0.055, 8, false),
    new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.86, roughness: 0.22, emissive: emissiveHex, emissiveIntensity: 0.35 })
  );
  tube.castShadow = true;
  return tube;
}

// Secondary Output Load Light Bulb (physically brightens with Vs!)
const bulbBase = new THREE.Mesh(
  new THREE.CylinderGeometry(0.24, 0.30, 0.42, 20),
  new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 })
);
bulbBase.position.set(3.05, 0.45, 0); scene.add(bulbBase);
const bulbMat = new THREE.MeshPhysicalMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.4, roughness: 0.15, metalness: 0.1 });
const bulbGlass = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 20), bulbMat);
bulbGlass.position.set(3.05, 1.02, 0); bulbGlass.castShadow = true; scene.add(bulbGlass);
const bulbLight = new THREE.PointLight(0xfbbf24, 2.0, 9, 2);
bulbLight.position.set(3.05, 1.02, 0.2); scene.add(bulbLight);
// Wire leads connecting secondary coil to load bulb
const leadCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(2.25, 1.1, 0.25), new THREE.Vector3(2.75, 0.65, 0.25), new THREE.Vector3(3.05, 0.55, 0.15)
]);
scene.add(new THREE.Mesh(new THREE.TubeGeometry(leadCurve, 20, 0.04, 8, false), new THREE.MeshStandardMaterial({ color: 0xff4d6d, metalness: 0.5, roughness: 0.3 })));

// Animated glowing magnetic flux particles circulating inside the closed steel core
const fluxPath = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-1.66, 0.58, 0.50),
  new THREE.Vector3(1.66, 0.58, 0.50),
  new THREE.Vector3(1.66, 3.06, 0.50),
  new THREE.Vector3(-1.66, 3.06, 0.50)
], true, 'centripetal', 0.25);

const fluxLine = new THREE.Mesh(
  new THREE.TubeGeometry(fluxPath, 80, 0.025, 6, true),
  new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.45 })
);
scene.add(fluxLine);

const fluxOrbs = [];
for (let i = 0; i < 14; i++) {
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0x34d399 })
  );
  scene.add(orb);
  fluxOrbs.push({ mesh: orb, u: i / 14 });
}

// Crisp floating 3D component labels (well-spaced, zero overlap)
const lblP = studio.addLabel('Primary: 400', [-2.35, 3.85, 0], '#4dabff');
const lblS = studio.addLabel('Secondary: 800', [2.35, 3.85, 0], '#ff4d6d');
const lblF = studio.addLabel('Flux Φ(t)', [0, 0.25, 1.32], '#34d399');
const lblB = studio.addLabel('Load: 240V', [3.25, 1.98, 0], '#fde047');

// Live Chart.js Dual AC Oscilloscope (Vp vs Vs sine waves)
const scopeLabels = Array.from({ length: 48 }, (_, i) => i);
const chart = window.JantraKit.createLiveChart(document.getElementById('chart-canvas'), {
  type: 'line',
  data: {
    labels: scopeLabels,
    datasets: [
      { label: 'Primary Vp(t)', data: [], borderColor: '#4dabff', borderWidth: 2, pointRadius: 0, tension: 0.35 },
      { label: 'Secondary Vs(t)', data: [], borderColor: '#ff4d6d', borderWidth: 2, pointRadius: 0, tension: 0.35 }
    ]
  },
  options: {
    animation: false,
    scales: {
      x: { display: false },
      y: { min: -500, max: 500, ticks: { color: '#94a3b8' }, grid: { color: 'rgba(77,171,255,0.12)' } }
    }
  }
});

const sim = { np: 400, ns: 800, vp: 120, freq: 50, playing: true, phase: 0, frameCount: 0 };

function rebuildCoils() {
  while (coilGroup.children.length) coilGroup.remove(coilGroup.children[0]);
  coilGroup.add(buildHelixCoil(-1.66, sim.np, 0x38bdf8, 0x075985));
  coilGroup.add(buildHelixCoil(1.66, sim.ns, 0xfb7185, 0x9f1239));
}

function updateSimulation() {
  sim.np = parseInt(document.getElementById('in-np').value, 10);
  sim.ns = parseInt(document.getElementById('in-ns').value, 10);
  sim.vp = parseInt(document.getElementById('in-vp').value, 10);
  sim.freq = parseInt(document.getElementById('in-freq').value, 10);

  const ratio = sim.ns / sim.np;
  const vs = sim.vp * ratio;
  const iLoad = Math.min(25, 240 / Math.max(1, vs));

  document.getElementById('lbl-np').textContent = sim.np;
  document.getElementById('lbl-ns').textContent = sim.ns;
  document.getElementById('lbl-vp').textContent = sim.vp + ' V';
  document.getElementById('lbl-freq').textContent = sim.freq + ' Hz';
  document.getElementById('st-vs').textContent = vs.toFixed(1) + ' V';
  document.getElementById('st-ratio').textContent = ratio.toFixed(2) + '×';
  document.getElementById('st-is').textContent = iLoad.toFixed(2) + ' A';

  const badge = document.getElementById('badge-mode');
  if (ratio > 1.05) {
    badge.textContent = 'STEP-UP';
    badge.style.color = '#6ee7b7'; badge.style.borderColor = '#10b981';
    document.getElementById('sim-insight').textContent = 'Step-UP: More secondary turns (' + sim.ns + ' > ' + sim.np + ') boost voltage from ' + sim.vp + ' V to ' + vs.toFixed(1) + ' V.';
  } else if (ratio < 0.95) {
    badge.textContent = 'STEP-DOWN';
    badge.style.color = '#ffb3c1'; badge.style.borderColor = '#ff4d6d';
    document.getElementById('sim-insight').textContent = 'Step-DOWN: Fewer secondary turns (' + sim.ns + ' < ' + sim.np + ') reduce voltage from ' + sim.vp + ' V to ' + vs.toFixed(1) + ' V.';
  } else {
    badge.textContent = 'ISOLATION 1:1';
    badge.style.color = '#80bfff'; badge.style.borderColor = '#4dabff';
    document.getElementById('sim-insight').textContent = 'Isolation Transformer (1:1): Output voltage matches input (' + vs.toFixed(1) + ' V) with electrical isolation.';
  }

  lblP.updateLabel('Primary: ' + sim.np, '#4dabff');
  lblS.updateLabel('Secondary: ' + sim.ns, '#ff4d6d');
  lblB.updateLabel('Load: ' + vs.toFixed(0) + 'V', '#fde047');

  rebuildCoils();
  const maxAmp = Math.max(260, Math.min(800, Math.max(sim.vp, vs) * 1.35));
  chart.options.scales.y.min = -Math.ceil(maxAmp / 50) * 50;
  chart.options.scales.y.max = Math.ceil(maxAmp / 50) * 50;

  if (window.emitTelemetry) {
    window.emitTelemetry('Ns', sim.ns, { Np: sim.np, Ns: sim.ns, Vp: sim.vp, Vs: Number(vs.toFixed(1)), freq: sim.freq });
  }
}

studio.start((dt) => {
  const ratio = sim.ns / sim.np;
  const vs = sim.vp * ratio;
  if (sim.playing) {
    sim.phase += dt * (sim.freq * 0.09);
  }
  const dir = Math.cos(sim.phase);
  const fluxSpeed = dir * (sim.freq / 60) * 0.35 * (sim.vp / 120);
  fluxOrbs.forEach((f) => {
    if (sim.playing) f.u = ((f.u + fluxSpeed * dt) % 1 + 1) % 1;
    f.mesh.position.copy(fluxPath.getPointAt(f.u));
  });
  fluxLine.material.opacity = 0.25 + 0.45 * Math.abs(Math.sin(sim.phase));

  // Real-time load bulb flicker & intensity proportional to Vs
  const glow = Math.max(0.08, Math.min(3.4, (vs / 150) * (0.68 + 0.32 * Math.abs(Math.sin(sim.phase)))));
  bulbMat.emissiveIntensity = glow;
  bulbLight.intensity = glow * 1.15;

  sim.frameCount++;
  if (sim.frameCount % 2 === 0) {
    const vpData = [], vsData = [];
    for (let i = 0; i < scopeLabels.length; i++) {
      const a = sim.phase - (i * 0.22);
      vpData.push(sim.vp * Math.sin(a));
      vsData.push(vs * Math.sin(a));
    }
    chart.data.datasets[0].data = vpData;
    chart.data.datasets[1].data = vsData;
    chart.update('none');
  }
});

['in-np', 'in-ns', 'in-vp', 'in-freq'].forEach(id => {
  document.getElementById(id).addEventListener('input', updateSimulation);
});
document.getElementById('btn-pause').addEventListener('click', () => {
  sim.playing = !sim.playing;
  document.getElementById('btn-pause').textContent = sim.playing ? 'Pause AC' : 'Resume AC';
});
document.getElementById('btn-reset').addEventListener('click', () => {
  document.getElementById('in-np').value = 400; document.getElementById('in-ns').value = 800;
  document.getElementById('in-vp').value = 120; document.getElementById('in-freq').value = 50;
  studio.focusCamera([5.8, 3.8, 7.6], [0.3, 1.55, 0], 0.7);
  updateSimulation();
});
document.querySelectorAll('[data-cam]').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.cam;
    if (mode === 'core') studio.focusCamera([0, 2.0, 5.2], [0, 1.82, 0.3], 0.75);
    else if (mode === 'top') studio.focusCamera([0.2, 8.8, 1.6], [0.2, 1.5, 0], 0.75);
    else studio.focusCamera([5.8, 3.8, 7.6], [0.3, 1.55, 0], 0.75);
  });
});

updateSimulation();
window.JantraKit.animateEntrance('.ctrl-card, .stat-card');
"""

    return analysis, GeneratedApp(
        title="AC Power Transformer 3D Lab",
        topic=analysis.topic_name,
        explanation="Interactive real-world AC transformer with a laminated steel core, helical 3D copper windings that physically scale with turns, circulating magnetic flux, glowing output load bulb, and a live dual-trace oscilloscope.",
        learning_objectives=analysis.learning_objectives,
        variables=[v.model_dump() for v in analysis.important_variables],
        equations=analysis.relevant_equations,
        html=html,
        css=css,
        javascript=js,
        initial_state={"Np": 400, "Ns": 800, "Vp": 120, "freq": 50},
        expected_interactions=analysis.expected_student_interactions,
        challenges=analysis.suggested_learning_challenges,
    )


def _make_self_attention_lab(topic: str) -> tuple[TopicAnalysis, GeneratedApp]:
    analysis = TopicAnalysis(
        topic_name="Transformer Self-Attention (CSE / AI)",
        subject_category="Computer Science & AI",
        learning_objectives=[
            "Understand how Query (Q), Key (K), and Value (V) compute attention weights between tokens",
            "Observe how softmax Temperature sharpens or flattens attention distribution",
            "See how multiple Attention Heads capture parallel relationships across a sentence",
        ],
        concept_difficulty="intermediate",
        important_variables=[
            VariableSpec(name="queryIdx", label="Focus Token", unit="", min=0, max=4, default=2),
            VariableSpec(name="heads", label="Attention Heads", unit="heads", min=1, max=8, default=4),
            VariableSpec(name="temp", label="Temperature (τ)", unit="", min=0.2, max=2.5, default=1.0),
        ],
        relevant_equations=[
            "Attention(Q,K,V) = softmax(Q·Kᵀ / √dₖ) · V",
            "pᵢ = exp(scoreᵢ / τ) / Σ exp(scoreⱼ / τ)",
        ],
        expected_student_interactions=[
            "Click Focus Token slider to watch curved attention beams re-route from token to token",
            "Lower Temperature (τ) toward 0.2 to see sharp winner-take-all attention",
            "Raise Attention Heads to add parallel multi-head glowing arcs in 3D space",
        ],
        suitable_visualization_type="interactive_webgl_3d",
        mathematical_relationships=[
            "All attention weights for a focus token sum strictly to 1.0 (probability distribution).",
            "Lower temperature amplifies the largest Q·K dot product; higher temperature spreads focus evenly.",
        ],
        suggested_learning_challenges=[
            "Focus on token 'it' and lower Temperature to 0.3 to isolate the strongest referent.",
            "Increase Attention Heads to 8 and inspect how multiple parallel pathways connect tokens.",
        ],
    )

    html = """<div id="simulation-workspace" class="lab-root">
  <div class="lab-header">
    <div>
      <h2>Transformer Self-Attention 3D Architecture</h2>
      <p id="sim-insight" class="lab-insight">Token "sat" attends most strongly to nearby context words.</p>
    </div>
    <div class="cam-row">
      <button type="button" data-cam="iso" class="btn-chip">3/4 View</button>
      <button type="button" data-cam="front" class="btn-chip">Arcs View</button>
      <button type="button" data-cam="top" class="btn-chip">Top View</button>
    </div>
  </div>
  <div id="three-container" class="stage-3d"></div>
  <div class="ctrl-grid">
    <label class="ctrl-card"><span>Focus Query Token <b id="lbl-q">"sat" (2)</b></span><input id="in-q" type="range" min="0" max="4" step="1" value="2"></label>
    <label class="ctrl-card"><span>Attention Heads <b id="lbl-h">4 heads</b></span><input id="in-h" type="range" min="1" max="8" step="1" value="4"></label>
    <label class="ctrl-card span-2"><span>Softmax Temperature (τ) <b id="lbl-t">1.00</b></span><input id="in-t" type="range" min="0.2" max="2.5" step="0.1" value="1.0"></label>
  </div>
  <div class="stats-row">
    <div class="stat-card"><span>Top Attended Token</span><strong id="st-top">"cat" (39%)</strong></div>
    <div class="stat-card"><span>Active Signal Arcs</span><strong id="st-arcs">16</strong></div>
    <div class="stat-card"><span>Weight Sum</span><strong id="st-sum">1.00 (100%)</strong></div>
  </div>
  <div class="chart-box"><canvas id="chart-canvas"></canvas></div>
</div>"""

    css = """
.lab-root{display:flex;flex-direction:column;gap:12px;background:#020814;color:#fff;font-family:system-ui,-apple-system,sans-serif;}
.lab-header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px;}
.lab-header h2{margin:0;font-size:18px;font-weight:700;color:#fff;}
.lab-insight{margin:4px 0 0;font-size:12.5px;color:#80bfff;background:#061b36;border-left:3px solid #4dabff;padding:6px 10px;border-radius:6px;}
.stage-3d{width:100%;height:340px;border:1px solid rgba(77,171,255,0.28);border-radius:12px;overflow:hidden;background:#030c1a;}
.cam-row{display:flex;gap:8px;}
.btn-chip{border:1px solid rgba(77,171,255,0.35);border-radius:8px;padding:6px 11px;font-size:12px;font-weight:600;color:#e2e8f0;background:#071b36;cursor:pointer;}
.ctrl-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.ctrl-card{display:flex;flex-direction:column;gap:5px;padding:10px 12px;border-radius:10px;border:1px solid rgba(77,171,255,0.22);background:#041226;font-size:12px;color:#cbd5e1;}
.ctrl-card span{display:flex;justify-content:space-between;}
.ctrl-card b{color:#4dabff;font-family:ui-monospace,monospace;}
.ctrl-card.span-2{grid-column:span 2;}
.stats-row{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;}
.stat-card{padding:10px;border-radius:10px;border:1px solid rgba(77,171,255,0.22);background:#041226;display:flex;flex-direction:column;gap:3px;}
.stat-card span{font-size:11px;color:#94a3b8;}
.stat-card strong{font-size:14px;font-family:ui-monospace,monospace;color:#fff;}
.chart-box{position:relative;width:100%;height:210px;padding:10px;border-radius:12px;border:1px solid rgba(77,171,255,0.22);background:#041226;}
"""

    js = """
const studio = window.JantraKit.createThreeStudio(document.getElementById('three-container'), {
  height: 340, cameraPos: [0, 4.8, 10.6], target: [0, 1.4, 0], exposure: 1.05
});
const scene = studio.scene;
const tokens = ['The', 'cat', 'sat', 'on', 'it'];
const rawScores = [
  [2.2, 1.1, 0.3, 0.2, 0.1],
  [0.8, 2.5, 1.6, 0.4, 1.9],
  [0.3, 2.4, 1.8, 1.2, 0.6],
  [0.2, 0.6, 1.9, 1.5, 2.0],
  [0.4, 2.7, 1.0, 0.9, 1.4]
];
const headColors = [0x4dabff, 0xff4d6d, 0x10b981, 0xf59e0b, 0xa855f7, 0x38bdf8, 0xfb7185, 0x34d399];

const tokenMeshes = [];
const labels = [];
tokens.forEach((tok, i) => {
  const x = (i - 2) * 2.3;
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.24, 1.4),
    new THREE.MeshStandardMaterial({ color: 0x102542, metalness: 0.6, roughness: 0.35 })
  );
  plinth.position.set(x, 0.12, 0); plinth.receiveShadow = true; plinth.castShadow = true;
  scene.add(plinth);

  const tower = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 1, 0.82),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.45, roughness: 0.28, emissive: 0x0c4a6e, emissiveIntensity: 0.4 })
  );
  tower.position.set(x, 0.74, 0); tower.castShadow = true; tower.receiveShadow = true;
  scene.add(tower);
  tokenMeshes.push(tower);
  labels.push(studio.addLabel(tok + ' 00%', [x, 2.6, 0], '#cbd5e1'));
});

const arcGroup = new THREE.Group();
scene.add(arcGroup);
let pulses = [];

const chart = window.JantraKit.createLiveChart(document.getElementById('chart-canvas'), {
  type: 'bar',
  data: {
    labels: tokens,
    datasets: [{ label: 'Softmax Attention Weight', data: [0.2, 0.2, 0.2, 0.2, 0.2], backgroundColor: ['#4dabff', '#4dabff', '#ff4d6d', '#4dabff', '#4dabff'], borderRadius: 6 }]
  },
  options: { scales: { y: { min: 0, max: 1, ticks: { color: '#94a3b8' }, grid: { color: 'rgba(77,171,255,0.12)' } }, x: { ticks: { color: '#e2e8f0' } } } }
});

function softmax(arr, temp) {
  const scaled = arr.map(v => v / Math.max(0.15, temp));
  const m = Math.max(...scaled);
  const exps = scaled.map(v => Math.exp(v - m));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map(v => v / sum);
}

function updateSimulation() {
  const q = parseInt(document.getElementById('in-q').value, 10);
  const heads = parseInt(document.getElementById('in-h').value, 10);
  const temp = parseFloat(document.getElementById('in-t').value);

  document.getElementById('lbl-q').textContent = '"' + tokens[q] + '" (' + q + ')';
  document.getElementById('lbl-h').textContent = heads + (heads === 1 ? ' head' : ' heads');
  document.getElementById('lbl-t').textContent = temp.toFixed(2);

  const weights = softmax(rawScores[q], temp);
  let topIdx = 0;
  weights.forEach((w, i) => { if (w > weights[topIdx]) topIdx = i; });

  document.getElementById('st-top').textContent = '"' + tokens[topIdx] + '" (' + Math.round(weights[topIdx] * 100) + '%)';
  document.getElementById('st-arcs').textContent = heads * tokens.length;
  document.getElementById('st-sum').textContent = weights.reduce((a, b) => a + b, 0).toFixed(2) + ' (100%)';
  document.getElementById('sim-insight').textContent = 'Query "' + tokens[q] + '" routes ' + Math.round(weights[topIdx] * 100) + '% of its attention to "' + tokens[topIdx] + '" across ' + heads + ' parallel head' + (heads > 1 ? 's' : '') + ' (τ = ' + temp.toFixed(1) + ').';

  // Animate 3D tower heights and colors
  tokenMeshes.forEach((m, i) => {
    const h = 0.45 + weights[i] * 3.1;
    if (window.gsap) {
      gsap.to(m.scale, { y: h, duration: 0.45, ease: 'power3.out' });
      gsap.to(m.position, { y: 0.24 + h * 0.5, duration: 0.45, ease: 'power3.out' });
    } else {
      m.scale.y = h; m.position.y = 0.24 + h * 0.5;
    }
    const col = i === q ? 0xff4d6d : i === topIdx ? 0x10b981 : 0x3b82f6;
    m.material.color.setHex(col);
    m.material.emissive.setHex(i === q ? 0x881337 : i === topIdx ? 0x065f46 : 0x1e3a8a);
    labels[i].updateLabel(tokens[i] + ' ' + Math.round(weights[i] * 100) + '%', i === q ? '#ff4d6d' : i === topIdx ? '#10b981' : '#93c5fd');
    labels[i].position.y = 0.85 + h;
  });

  // Rebuild multi-head curved Bezier attention beams & flowing token pulses
  while (arcGroup.children.length) arcGroup.remove(arcGroup.children[0]);
  pulses = [];
  const xQ = (q - 2) * 2.3;
  for (let h = 0; h < heads; h++) {
    const zOff = (h - (heads - 1) * 0.5) * 0.28;
    const hc = headColors[h % headColors.length];
    weights.forEach((w, i) => {
      if (i === q && heads > 3) return;
      const xK = (i - 2) * 2.3;
      const span = Math.abs(xK - xQ);
      const peakY = 1.6 + span * 0.32 + h * 0.16 + w * 1.4;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(xQ, 1.5, zOff),
        new THREE.Vector3((xQ + xK) * 0.5, peakY, zOff * 1.3),
        new THREE.Vector3(xK, 1.5, zOff)
      );
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.02 + w * 0.075, 6, false),
        new THREE.MeshBasicMaterial({ color: hc, transparent: true, opacity: 0.18 + w * 0.78 })
      );
      arcGroup.add(tube);
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.06 + w * 0.08, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      arcGroup.add(pulse);
      pulses.push({ mesh: pulse, curve, u: Math.random(), spd: 0.35 + w * 0.75 });
    });
  }

  chart.data.datasets[0].data = weights.map(w => Number(w.toFixed(3)));
  chart.data.datasets[0].backgroundColor = tokens.map((_, i) => i === q ? '#ff4d6d' : i === topIdx ? '#10b981' : '#4dabff');
  chart.update('none');

  if (window.emitTelemetry) {
    window.emitTelemetry('temp', temp, { queryIdx: q, heads, temp, topToken: tokens[topIdx] });
  }
}

studio.start((dt) => {
  pulses.forEach(p => {
    p.u = (p.u + dt * p.spd) % 1;
    p.mesh.position.copy(p.curve.getPointAt(p.u));
  });
});

['in-q', 'in-h', 'in-t'].forEach(id => document.getElementById(id).addEventListener('input', updateSimulation));
document.querySelectorAll('[data-cam]').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.cam;
    if (mode === 'front') studio.focusCamera([0, 2.2, 11.4], [0, 1.6, 0], 0.75);
    else if (mode === 'top') studio.focusCamera([0, 11.8, 2.0], [0, 0.5, 0], 0.75);
    else studio.focusCamera([0, 4.8, 10.6], [0, 1.4, 0], 0.75);
  });
});

updateSimulation();
window.JantraKit.animateEntrance('.ctrl-card, .stat-card');
"""

    return analysis, GeneratedApp(
        title="Transformer Self-Attention 3D Lab",
        topic=analysis.topic_name,
        explanation="Interactive 3D Multi-Head Self-Attention visualizer showing how Q·Kᵀ softmax weights dynamically route curved attention beams and flowing signal pulses across tokens in a sentence.",
        learning_objectives=analysis.learning_objectives,
        variables=[v.model_dump() for v in analysis.important_variables],
        equations=analysis.relevant_equations,
        html=html,
        css=css,
        javascript=js,
        initial_state={"queryIdx": 2, "heads": 4, "temp": 1.0},
        expected_interactions=analysis.expected_student_interactions,
        challenges=analysis.suggested_learning_challenges,
    )


def match_showcase_lab(topic: str, language: str = "English") -> tuple[TopicAnalysis, GeneratedApp, ValidationReport] | None:
    """Return a flagship Three.js + Chart.js + GSAP lab for core topics (English)."""
    if language and language.strip().lower() not in ("english", "auto", "en"):
        return None
    t = re.sub(r"\s+", " ", (topic or "").strip().lower())

    if any(k in t for k in ("ac power transformer", "electrical engineering", "step-up", "step-down", "step up", "step down", "primary coil", "turns ratio")):
        analysis, app = _make_ac_transformer_lab(topic)
        return analysis, app, validate_generated_app(app)

    if any(k in t for k in ("self-attention", "self attention", "transformer neural", "multi-head", "llm architecture", "attention mechanism")):
        analysis, app = _make_self_attention_lab(topic)
        return analysis, app, validate_generated_app(app)

    if any(k in t for k in ("collision", "elastic vs inelastic", "inelastic collision", "elastic collision", "momentum conservation")):
        if "hash" not in t:
            analysis, app = _make_collision_lab(topic)
            return analysis, app, validate_generated_app(app)

    return None
