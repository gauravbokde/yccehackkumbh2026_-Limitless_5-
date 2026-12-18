/**
 * jantra.AI — High-Speed Realistic Pure-Canvas 3D Simulation Engine & Built-in 3D Labs
 * Zero external dependencies. Drag to orbit (with inertia), scroll to zoom. +Y points UP.
 * Optimizations: ResizeObserver (zero layout thrash), hidden/offscreen loop pausing,
 * cached studio backdrop gradient, layered soft bloom (avoids slow shadowBlur).
 */
(function () {
  function hexToRgb(hex) {
    if (!hex || typeof hex !== "string") return null;
    let h = hex.trim();
    if (h.startsWith("#")) h = h.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return null;
    const n = parseInt(h, 16);
    if (Number.isNaN(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function shadeHex(color, factor, alpha) {
    const rgb = hexToRgb(color);
    if (!rgb) return color;
    const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
    const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
    const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
    return alpha !== undefined ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  function createColorWithAlpha(color, alpha) {
    const rgb = hexToRgb(color);
    if (!rgb) return color;
    return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
  }

  // Normalized key light (upper front-left studio softbox)
  const KEY_LIGHT = [-0.48, 0.78, 0.40];
  const FILL_LIGHT = [0.62, 0.32, -0.71];

  function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function norm3(v) {
    const m = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / m, v[1] / m, v[2] / m];
  }

  function createScene(canvas, opts) {
    const options = opts || {};
    const ctx = canvas.getContext("2d", { alpha: false });
    const state = {
      yaw: options.yaw !== undefined ? options.yaw : -0.68,
      pitch: options.pitch !== undefined ? options.pitch : 0.40,
      targetYaw: options.yaw !== undefined ? options.yaw : -0.68,
      targetPitch: options.pitch !== undefined ? options.pitch : 0.40,
      distance: options.distance !== undefined ? options.distance : 12,
      targetDistance: options.distance !== undefined ? options.distance : 12,
      fov: options.fov !== undefined ? options.fov : 480,
      target: options.target || [0, 1.2, 0],
      dragging: false,
      lastX: 0,
      lastY: 0,
      w: 560,
      h: 260,
      dpr: 1,
      autoRotate: Boolean(options.autoRotate),
      dirtySize: true,
      bgGrad: null,
      horizonGrad: null,
      bgKey: "",
    };

    // Subtle fixed star/depth-dust particles (precomputed once for zero allocation per frame)
    const dust = [];
    for (let i = 0; i < 28; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const rad = 0.08 + ((i * 0.37) % 0.88);
      dust.push({
        u: 0.5 + Math.cos(a) * rad * 0.52,
        v: 0.06 + ((i * 0.19) % 0.52),
        r: 0.7 + (i % 3) * 0.45,
        op: 0.08 + (i % 4) * 0.045,
      });
    }

    function applySize(width, height) {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const w = Math.max(240, Math.round(width || 560));
      const h = Math.max(180, Math.round(height || 260));
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph || state.w !== w || state.h !== h) {
        canvas.width = pw;
        canvas.height = ph;
        state.w = w;
        state.h = h;
        state.dpr = dpr;
        state.bgGrad = null;
        state.horizonGrad = null;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      state.dirtySize = false;
    }

    function resize() {
      if (!state.dirtySize && state.w > 0 && state.h > 0) return;
      const rect = canvas.getBoundingClientRect();
      applySize(rect.width || canvas.clientWidth || 560, rect.height || canvas.clientHeight || 260);
    }

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const cr = entry.contentRect;
        if (cr.width > 10 && cr.height > 10) applySize(cr.width, cr.height);
      });
      ro.observe(canvas);
    } else {
      window.addEventListener("resize", () => { state.dirtySize = true; }, { passive: true });
    }

    function bindOrbit() {
      if (canvas.dataset.jantraOrbit === "1") return;
      canvas.dataset.jantraOrbit = "1";
      canvas.style.cursor = "grab";
      canvas.addEventListener("pointerdown", (e) => {
        state.dragging = true;
        state.lastX = e.clientX;
        state.lastY = e.clientY;
        state.autoRotate = false;
        canvas.style.cursor = "grabbing";
        try { canvas.setPointerCapture(e.pointerId); } catch {}
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!state.dragging) return;
        const dx = e.clientX - state.lastX;
        const dy = e.clientY - state.lastY;
        state.lastX = e.clientX;
        state.lastY = e.clientY;
        state.targetYaw += dx * 0.0085;
        state.targetPitch = Math.max(0.08, Math.min(1.42, state.targetPitch + dy * 0.0075));
      });
      const endDrag = () => {
        state.dragging = false;
        canvas.style.cursor = "grab";
      };
      canvas.addEventListener("pointerup", endDrag);
      canvas.addEventListener("pointercancel", endDrag);
      canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        state.targetDistance = Math.max(5.0, Math.min(28, state.targetDistance + e.deltaY * 0.01));
      }, { passive: false });
    }

    function project(x, y, z) {
      const tx = x - state.target[0];
      const ty = y - state.target[1];
      const tz = z - state.target[2];
      const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
      const rx = tx * cy - tz * sy;
      const rz0 = tx * sy + tz * cy;
      const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
      const ry = ty * cp - rz0 * sp;
      const rz = ty * sp + rz0 * cp + state.distance;
      if (rz <= 0.4) return { x: 0, y: 0, z: rz, scale: 0, visible: false };
      const scale = state.fov / rz;
      return {
        x: state.w * 0.5 + rx * scale,
        y: state.h * 0.5 - ry * scale,
        z: rz,
        scale,
        visible: true,
      };
    }

    function clear(bgTop, bgBottom) {
      resize();
      if (state.autoRotate && !state.dragging) state.targetYaw += 0.0028;
      // Smooth damped camera inertia
      const ease = state.dragging ? 0.36 : 0.16;
      state.yaw += (state.targetYaw - state.yaw) * ease;
      state.pitch += (state.targetPitch - state.pitch) * ease;
      state.distance += (state.targetDistance - state.distance) * ease;

      const key = `${bgTop || ""}_${bgBottom || ""}_${state.w}_${state.h}`;
      if (!state.bgGrad || state.bgKey !== key) {
        state.bgKey = key;
        const g = ctx.createRadialGradient(
          state.w * 0.46, state.h * 0.18, 12,
          state.w * 0.5, state.h * 0.55, Math.max(state.w, state.h) * 0.85
        );
        g.addColorStop(0, bgTop || "#07254d");
        g.addColorStop(0.45, "#031126");
        g.addColorStop(1, bgBottom || "#01050d");
        state.bgGrad = g;

        const hg = ctx.createRadialGradient(
          state.w * 0.5, state.h * 0.66, 8,
          state.w * 0.5, state.h * 0.66, state.w * 0.55
        );
        hg.addColorStop(0, "rgba(77,171,255,0.13)");
        hg.addColorStop(0.6, "rgba(16,185,129,0.03)");
        hg.addColorStop(1, "rgba(0,0,0,0)");
        state.horizonGrad = hg;
      }

      ctx.fillStyle = state.bgGrad;
      ctx.fillRect(0, 0, state.w, state.h);

      // Soft studio floor horizon glow
      ctx.fillStyle = state.horizonGrad;
      ctx.fillRect(0, 0, state.w, state.h);

      // Subtle atmospheric depth dust
      ctx.fillStyle = "rgba(186,224,255,0.9)";
      for (let i = 0; i < dust.length; i++) {
        const d = dust[i];
        ctx.globalAlpha = d.op;
        ctx.beginPath();
        ctx.arc(d.u * state.w, d.v * state.h, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function drawLine3D(a, b, color, width, glow) {
      const p1 = project(a[0], a[1], a[2]);
      const p2 = project(b[0], b[1], b[2]);
      if (!p1.visible || !p2.visible) return;
      const w = width || 1.5;
      ctx.lineCap = "round";
      // Fast layered soft bloom instead of expensive shadowBlur
      if (glow && glow > 0) {
        const gAlpha = Math.min(0.28, 0.09 + glow * 0.012);
        ctx.strokeStyle = createColorWithAlpha(color || "#4dabff", gAlpha);
        ctx.lineWidth = w + Math.min(9, glow * 0.55);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      ctx.strokeStyle = color || "#4dabff";
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    function drawGrid(size, step, y, color) {
      const half = (size || 10) * 0.5;
      const s = step || 1;
      const yy = y || 0;
      const majorRgb = color ? hexToRgb(color) : null;
      const rgb = majorRgb || [77, 171, 255];

      // Subtle glossy studio floor plane
      const corners = [
        project(-half, yy, -half),
        project(half, yy, -half),
        project(half, yy, half),
        project(-half, yy, half),
      ];
      if (corners.every((c) => c.visible)) {
        const fg = ctx.createRadialGradient(
          state.w * 0.5, state.h * 0.62, 10,
          state.w * 0.5, state.h * 0.62, state.w * 0.58
        );
        fg.addColorStop(0, "rgba(18,52,98,0.22)");
        fg.addColorStop(1, "rgba(2,10,24,0.0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(corners[0].x, corners[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
        ctx.closePath();
        ctx.fill();
      }

      // Distance-faded major/minor grid lines
      for (let i = -half; i <= half; i += s) {
        const edgeFade = 1 - Math.min(1, Math.abs(i) / (half + 0.001));
        const isMajor = Math.abs(i % (s * 2)) < 0.001;
        const isCenter = Math.abs(i) < 0.001;
        const alpha = isCenter ? 0.30 : (isMajor ? 0.19 : 0.10) * (0.42 + edgeFade * 0.58);
        const lineColor = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
        drawLine3D([i, yy, -half], [i, yy, half], lineColor, isCenter ? 1.4 : 1, 0);
        drawLine3D([-half, yy, i], [half, yy, i], lineColor, isCenter ? 1.4 : 1, 0);
      }
    }

    function drawShadow(pos, radius, height) {
      const sp = project(pos[0], pos[1] || 0, pos[2]);
      if (!sp.visible) return;
      const h = Math.max(0, height || 0);
      const scaleFade = Math.max(0.28, 1 - h * 0.09);
      const opacity = Math.max(0.08, 0.52 * scaleFade);
      const rx = Math.max(3, (radius || 0.35) * sp.scale * (1.2 + h * 0.06));
      const ry = Math.max(1.8, rx * (0.28 + Math.sin(state.pitch) * 0.38));

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.scale(1, ry / rx);
      const sg = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      sg.addColorStop(0, `rgba(0,0,0,${opacity.toFixed(3)})`);
      sg.addColorStop(0.55, `rgba(0,0,0,${(opacity * 0.42).toFixed(3)})`);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawRing(center, radius, color, optsR) {
      const o = optsR || {};
      const segs = o.segments || 32;
      const tiltX = o.tiltX || 0;
      const tiltZ = o.tiltZ || 0;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const lx = Math.cos(a) * radius;
        const lz = Math.sin(a) * radius;
        const ly = Math.sin(a) * radius * tiltX + Math.cos(a) * radius * tiltZ;
        const p = project(center[0] + lx, center[1] + ly, center[2] + lz);
        if (!p.visible) return;
        pts.push(p);
      }
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      if (o.fill) {
        ctx.fillStyle = o.fill;
        ctx.fill();
      }
      if (o.dash) ctx.setLineDash(o.dash);
      if (o.glow) {
        ctx.strokeStyle = createColorWithAlpha(color || "#4dabff", 0.22);
        ctx.lineWidth = (o.width || 1.6) + 5;
        ctx.stroke();
      }
      ctx.strokeStyle = color || "#4dabff";
      ctx.lineWidth = o.width || 1.6;
      ctx.stroke();
      ctx.restore();
    }

    function drawCylinder(a, b, radius, color, optsC) {
      const o = optsC || {};
      const p1 = project(a[0], a[1], a[2]);
      const p2 = project(b[0], b[1], b[2]);
      if (!p1.visible || !p2.visible) return;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.5) return;
      const nx = -dy / len;
      const ny = dx / len;
      const avgScale = (p1.scale + p2.scale) * 0.5;
      const w = Math.max(1.5, (radius || 0.08) * 2 * avgScale);
      const base = color || "#94a3b8";

      ctx.save();
      const lg = ctx.createLinearGradient(
        p1.x - nx * w * 0.5, p1.y - ny * w * 0.5,
        p1.x + nx * w * 0.5, p1.y + ny * w * 0.5
      );
      lg.addColorStop(0, shadeHex(base, 0.42));
      lg.addColorStop(0.32, shadeHex(base, 1.38));
      lg.addColorStop(0.55, base);
      lg.addColorStop(1, shadeHex(base, 0.32));

      if (o.glow) {
        ctx.strokeStyle = createColorWithAlpha(base, 0.20);
        ctx.lineWidth = w + 6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      ctx.strokeStyle = lg;
      ctx.lineWidth = w;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    }

    function drawTrail(points, color, width) {
      if (!Array.isArray(points) || points.length < 2) return;
      const base = color || "#4dabff";
      const maxW = width || 3.2;
      ctx.lineCap = "round";
      for (let i = 1; i < points.length; i++) {
        const t = i / (points.length - 1);
        const p1 = project(points[i - 1][0], points[i - 1][1], points[i - 1][2]);
        const p2 = project(points[i][0], points[i][1], points[i][2]);
        if (!p1.visible || !p2.visible) continue;
        ctx.strokeStyle = createColorWithAlpha(base, (t * t * 0.65).toFixed(3));
        ctx.lineWidth = Math.max(0.8, maxW * t);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    }

    function drawAxes(len) {
      const L = len || 3.5;
      drawArrow3D([0, 0, 0], [L, 0, 0], "#ff4d6d", "X");
      drawArrow3D([0, 0, 0], [0, L, 0], "#10b981", "Y");
      drawArrow3D([0, 0, 0], [0, 0, L], "#4dabff", "Z");
    }

    function drawSphere(pos, radius, color, optsS) {
      const o = optsS || {};
      const p = project(pos[0], pos[1], pos[2]);
      if (!p.visible) return;
      const r = Math.max(2, (radius || 0.35) * p.scale);
      const base = color || "#4dabff";

      if (o.shadow) {
        drawShadow([pos[0], o.shadowY || 0, pos[2]], (radius || 0.35) * 1.15, pos[1] - (o.shadowY || 0));
      }

      // Fast outer bloom halo (replaces slow shadowBlur)
      if (o.glow) {
        const glowR = r * (typeof o.glow === "number" ? Math.min(2.6, 1.35 + o.glow * 0.06) : 2.1);
        const hg = ctx.createRadialGradient(p.x, p.y, r * 0.65, p.x, p.y, glowR);
        hg.addColorStop(0, createColorWithAlpha(base, 0.36));
        hg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Core 3D Lambertian + specular sphere body
      const lx = p.x - r * 0.36;
      const ly = p.y - r * 0.38;
      const g = ctx.createRadialGradient(lx, ly, r * 0.04, p.x, p.y, r);
      if (o.metallic) {
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.18, shadeHex(base, 1.48));
        g.addColorStop(0.48, base);
        g.addColorStop(0.78, shadeHex(base, 0.28));
        g.addColorStop(1, shadeHex(base, 0.58)); // subtle bounce rim
      } else {
        g.addColorStop(0, "#f8fbff");
        g.addColorStop(0.24, shadeHex(base, 1.25));
        g.addColorStop(0.62, base);
        g.addColorStop(1, shadeHex(base, 0.24));
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Crisp specular glint + Fresnel rim light arc
      if (r >= 6) {
        ctx.save();
        ctx.fillStyle = "rgba(255,255,255,0.68)";
        ctx.beginPath();
        ctx.ellipse(p.x - r * 0.32, p.y - r * 0.34, r * 0.22, r * 0.13, -0.58, 0, Math.PI * 2);
        ctx.fill();

        const rimColor = o.rim || "rgba(147,210,255,0.52)";
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = Math.max(0.8, r * 0.055);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.94, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawPoly(points, fill, stroke, lineWidth) {
      const proj = points.map((pt) => project(pt[0], pt[1], pt[2]));
      if (proj.some((p) => !p.visible)) return;
      ctx.beginPath();
      ctx.moveTo(proj[0].x, proj[0].y);
      for (let i = 1; i < proj.length; i++) ctx.lineTo(proj[i].x, proj[i].y);
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth || 1;
        ctx.stroke();
      }
    }

    function drawBox(center, size, colors) {
      const cx = center[0], cy = center[1], cz = center[2];
      const hx = size[0] * 0.5, hy = size[1] * 0.5, hz = size[2] * 0.5;
      const c = colors || {};

      if (c.shadow) {
        drawShadow([cx, c.shadowY || 0, cz], Math.max(hx, hz) * 1.45, Math.max(0, cy - hy - (c.shadowY || 0)));
      }

      const v = [
        [cx - hx, cy - hy, cz - hz],
        [cx + hx, cy - hy, cz - hz],
        [cx + hx, cy + hy, cz - hz],
        [cx - hx, cy + hy, cz - hz],
        [cx - hx, cy - hy, cz + hz],
        [cx + hx, cy - hy, cz + hz],
        [cx + hx, cy + hy, cz + hz],
        [cx - hx, cy + hy, cz + hz],
      ];
      const pv = v.map((pt) => project(pt[0], pt[1], pt[2]));
      if (pv.some((p) => !p.visible)) return;

      const base = c.color || c.top || "#4dabff";
      const faces = [
        { idx: [0, 1, 2, 3], n: [0, 0, -1], override: c.back },
        { idx: [4, 5, 6, 7], n: [0, 0, 1], override: c.front },
        { idx: [0, 3, 7, 4], n: [-1, 0, 0], override: c.left },
        { idx: [1, 2, 6, 5], n: [1, 0, 0], override: c.right },
        { idx: [3, 2, 6, 7], n: [0, 1, 0], override: c.top },
        { idx: [0, 4, 5, 1], n: [0, -1, 0], override: c.bottom },
      ];

      faces.forEach((f) => {
        f.depth = f.idx.reduce((s, i) => s + pv[i].z, 0) * 0.25;
        const n = norm3(f.n);
        const key = Math.max(0, dot3(n, KEY_LIGHT));
        const fill = Math.max(0, dot3(n, FILL_LIGHT));
        f.light = 0.34 + key * 0.68 + fill * 0.22;
      });
      faces.sort((a, b) => b.depth - a.depth);

      const stroke = c.stroke || "rgba(210,235,255,0.24)";
      faces.forEach((f) => {
        const p0 = pv[f.idx[0]], p1 = pv[f.idx[1]], p2 = pv[f.idx[2]], p3 = pv[f.idx[3]];
        const faceColor = f.override || shadeHex(base, f.light);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();

        // Subtle face gradient sheen for realistic bevel feel
        const fg = ctx.createLinearGradient(p0.x, p0.y, p2.x, p2.y);
        fg.addColorStop(0, f.override ? shadeHex(f.override, 1.16) : shadeHex(base, f.light * 1.14));
        fg.addColorStop(1, f.override ? shadeHex(f.override, 0.78) : shadeHex(base, f.light * 0.76));
        ctx.fillStyle = fg;
        ctx.fill();

        if (f.override && !hexToRgb(f.override)) {
          ctx.fillStyle = faceColor;
          ctx.fill();
        }
        ctx.strokeStyle = stroke;
        ctx.lineWidth = c.lineWidth || 0.9;
        ctx.stroke();
      });
    }

    function drawArrow3D(from, to, color, label) {
      const p1 = project(from[0], from[1], from[2]);
      const p2 = project(to[0], to[1], to[2]);
      if (!p1.visible || !p2.visible) return;
      const col = color || "#10b981";
      drawLine3D(from, to, col, 2.3, 6);

      // True directional arrowhead triangle
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len >= 4) {
        const ux = dx / len;
        const uy = dy / len;
        const headLen = Math.min(13, Math.max(7, len * 0.28));
        const headW = headLen * 0.48;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(p2.x, p2.y);
        ctx.lineTo(p2.x - ux * headLen - uy * headW, p2.y - uy * headLen + ux * headW);
        ctx.lineTo(p2.x - ux * headLen + uy * headW, p2.y - uy * headLen - ux * headW);
        ctx.closePath();
        ctx.fill();
      }
      if (label) drawLabel([to[0], to[1] + 0.34, to[2]], label, col);
    }

    function drawLabel(pos, text, color) {
      const p = project(pos[0], pos[1], pos[2]);
      if (!p.visible) return;
      const txt = String(text);
      ctx.save();
      ctx.font = "600 10.5px 'Fira Code', ui-monospace, monospace";
      const metrics = ctx.measureText(txt);
      const pw = metrics.width + 10;
      const ph = 16;
      const rx = p.x - pw * 0.5;
      const ry = p.y - ph * 0.5;
      ctx.fillStyle = "rgba(1,10,24,0.72)";
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(rx, ry, pw, ph, 5);
      } else {
        ctx.rect(rx, ry, pw, ph);
      }
      ctx.fill();
      ctx.strokeStyle = createColorWithAlpha(color || "#80bfff", 0.35);
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = color || "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(txt, p.x, p.y + 0.5);
      ctx.restore();
    }

    function isVisible() {
      if (document.hidden) return false;
      if (!canvas.isConnected) return false;
      return canvas.offsetParent !== null;
    }

    bindOrbit();
    resize();

    return {
      ctx, state, resize, project, clear, drawGrid, drawAxes,
      drawLine3D, drawShadow, drawRing, drawCylinder, drawTrail,
      drawSphere, drawPoly, drawBox, drawArrow3D, drawLabel, isVisible,
    };
  }

  window.Jantra3D = { createScene };

  // =========================================================
  // Built-in Realistic 3D Simulations (Landing + Workspace)
  // =========================================================

  function startSmartLoop(canvas, renderFn) {
    let inView = true;
    if (typeof IntersectionObserver !== "undefined") {
      const io = new IntersectionObserver((entries) => {
        inView = entries.some((e) => e.isIntersecting);
      }, { threshold: 0.05 });
      io.observe(canvas);
    }
    let lastTs = 0;
    function tick(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000));
      lastTs = ts;
      if (inView && !document.hidden && canvas.isConnected && canvas.offsetParent !== null) {
        renderFn(dt, ts * 0.001);
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function mountLandingPidDrone3D() {
    const svg = document.getElementById("pid-curve");
    const kpEl = document.getElementById("slider-kp");
    const kiEl = document.getElementById("slider-ki");
    const kdEl = document.getElementById("slider-kd");
    if (!svg || !kpEl || !kiEl || !kdEl) return;
    if (document.getElementById("jantra-landing-drone-canvas")) return;

    const svgWrap = svg.closest("svg")?.parentElement;
    if (!svgWrap) return;

    const box = document.createElement("div");
    box.className = "rounded-lg border border-outline-strong overflow-hidden mb-3";
    const canvas = document.createElement("canvas");
    canvas.id = "jantra-landing-drone-canvas";
    canvas.className = "jantra-3d-sim-canvas";
    canvas.style.height = "225px";
    const hud = document.createElement("div");
    hud.className = "jantra-3d-sim-hud";
    hud.innerHTML = '<span>3D PID Quadcopter · Drag to orbit</span><span id="drone-3d-readout">ALT 0.00m</span>';
    box.appendChild(canvas);
    box.appendChild(hud);
    svgWrap.parentElement.insertBefore(box, svgWrap);

    const scene = createScene(canvas, { yaw: -0.72, pitch: 0.34, distance: 10.2, target: [0, 1.85, 0], autoRotate: true });
    let y = 0.25, v = 0, integral = 0, prevErr = 2.0, spin = 0;
    let lastParams = "";
    const altTrail = [];
    const vortex = [];
    for (let i = 0; i < 4; i++) vortex.push({ phase: i * 0.25 });

    startSmartLoop(canvas, (dt, now) => {
      const kp = parseFloat(kpEl.value) || 1.2;
      const ki = parseFloat(kiEl.value) || 0.35;
      const kd = parseFloat(kdEl.value) || 0.55;
      const key = `${kp.toFixed(2)}_${ki.toFixed(2)}_${kd.toFixed(2)}`;
      if (key !== lastParams) {
        lastParams = key;
        y = 0.25; v = 0; integral = 0; prevErr = 2.0;
        altTrail.length = 0;
      }
      const targetAlt = 2.2;
      const stepDt = Math.min(0.032, dt * 1.15);
      const err = targetAlt - y;
      integral = Math.max(-4, Math.min(4, integral + err * stepDt));
      const deriv = (err - prevErr) / stepDt;
      const u = kp * err + ki * integral + kd * deriv;
      const accel = u - 1.45 * v;
      v += accel * stepDt;
      y = Math.max(0.28, Math.min(4.4, y + v * stepDt));
      prevErr = err;
      spin += 0.65 + Math.min(1.0, Math.abs(u) * 0.14);

      altTrail.push([0, y, 0]);
      if (altTrail.length > 26) altTrail.shift();

      scene.clear("#092c58", "#01050d");
      scene.drawGrid(9, 1, 0, "#4dabff");

      // Vertical laser reference pole + altitude ticks
      scene.drawLine3D([0, 0, 0], [0, 4.0, 0], "rgba(77,171,255,0.22)", 1, 0);
      for (let h = 1; h <= 3; h++) {
        scene.drawLine3D([-0.18, h, 0], [0.18, h, 0], "rgba(128,191,255,0.3)", 1, 0);
      }

      // Holographic target altitude ring
      const pulse = 0.5 + 0.5 * Math.sin(now * 3.0);
      scene.drawRing([0, targetAlt, 0], 2.05, `rgba(16,185,129,${(0.45 + pulse * 0.25).toFixed(2)})`, {
        width: 1.7, dash: [6, 5], glow: true,
      });

      // Soft ground contact shadow & downwash airflow ring
      scene.drawShadow([0, 0.01, 0], 1.55, y);
      const washR = 0.6 + ((now * 1.4) % 1) * 1.65;
      const washOp = Math.max(0, 0.28 * (1 - ((now * 1.4) % 1)) * Math.max(0.3, 1 - y * 0.18));
      scene.drawRing([0, 0.02, 0], washR, `rgba(128,191,255,${washOp.toFixed(3)})`, { width: 1.2 });

      // Smooth vertical trail behind center
      scene.drawTrail(altTrail, "rgba(77,171,255,0.7)", 2.2);

      // Drone tilt driven smoothly by vertical velocity + gentle hover sway
      const tilt = Math.max(-0.24, Math.min(0.24, v * 0.09)) + Math.sin(now * 2.2) * 0.015;
      const roll = Math.cos(now * 1.7) * 0.018;
      const arm = 1.48;
      const corners = [
        [-arm, y + tilt * 0.45 + roll * 0.4, -arm],
        [arm, y - tilt * 0.45 + roll * 0.4, -arm],
        [arm, y + tilt * 0.45 - roll * 0.4, arm],
        [-arm, y - tilt * 0.45 - roll * 0.4, arm],
      ];

      // Landing skids under fuselage
      scene.drawCylinder([-0.55, y - 0.34, -0.58], [-0.55, y - 0.34, 0.58], 0.04, "#64748b");
      scene.drawCylinder([0.55, y - 0.34, -0.58], [0.55, y - 0.34, 0.58], 0.04, "#64748b");
      scene.drawCylinder([-0.42, y - 0.12, -0.35], [-0.55, y - 0.34, -0.35], 0.032, "#94a3b8");
      scene.drawCylinder([0.42, y - 0.12, -0.35], [0.55, y - 0.34, -0.35], 0.032, "#94a3b8");
      scene.drawCylinder([-0.42, y - 0.12, 0.35], [-0.55, y - 0.34, 0.35], 0.032, "#94a3b8");
      scene.drawCylinder([0.42, y - 0.12, 0.35], [0.55, y - 0.34, 0.35], 0.032, "#94a3b8");

      // Carbon-fiber diagonal arms (lit cylinders)
      scene.drawCylinder(corners[0], corners[2], 0.068, "#475569");
      scene.drawCylinder(corners[1], corners[3], 0.068, "#475569");

      // Central fuselage + battery canopy + glowing gimbal camera
      scene.drawBox([0, y, 0], [1.05, 0.24, 1.15], { color: "#1e3a5f", top: "#38bdf8", stroke: "rgba(186,230,253,0.45)" });
      scene.drawBox([0, y + 0.18, -0.05], [0.68, 0.15, 0.72], { color: "#0f294a", top: "#60a5fa", stroke: "rgba(186,230,253,0.35)" });
      scene.drawSphere([0, y - 0.18, 0.56], 0.14, "#38bdf8", { metallic: true, glow: 8 });

      // Motor bells, spinning translucent rotor blur discs, blades & thrust plumes
      corners.forEach((c, idx) => {
        const isFront = idx >= 2;
        const accent = isFront ? "#ff4d6d" : "#4dabff";
        const thrust = Math.max(0.2, Math.min(1.0, (u * 0.16) + 0.38));

        // Downwash thrust stream
        scene.drawCylinder([c[0], c[1] - 0.06, c[2]], [c[0], Math.max(0.04, c[1] - thrust * 0.95), c[2]], 0.08, accent, { glow: true });

        // Motor bell
        scene.drawCylinder([c[0], c[1] - 0.08, c[2]], [c[0], c[1] + 0.12, c[2]], 0.16, "#94a3b8");

        // Translucent high-speed rotor motion-blur disc
        scene.drawRing([c[0], c[1] + 0.14, c[2]], 0.64, createColorWithAlpha(accent, 0.58), {
          fill: createColorWithAlpha(accent, 0.14), width: 1.5, glow: true, segments: 24,
        });

        // Two blurred spinning blade bars
        const r = 0.62;
        const ang = spin + idx * 1.3;
        scene.drawLine3D(
          [c[0] + Math.cos(ang) * r, c[1] + 0.14, c[2] + Math.sin(ang) * r],
          [c[0] - Math.cos(ang) * r, c[1] + 0.14, c[2] - Math.sin(ang) * r],
          "rgba(240,248,255,0.85)", 2.4, 4
        );
        scene.drawLine3D(
          [c[0] - Math.sin(ang) * r, c[1] + 0.14, c[2] + Math.cos(ang) * r],
          [c[0] + Math.sin(ang) * r, c[1] + 0.14, c[2] - Math.cos(ang) * r],
          createColorWithAlpha(accent, 0.65), 1.8, 3
        );

        // Navigation LED
        scene.drawSphere([c[0], c[1] - 0.02, c[2]], 0.09, accent, { glow: 10 });
      });

      scene.drawLabel([0, targetAlt + 0.58, 2.08], "TARGET 2.2m", "#10b981");
      const ro = document.getElementById("drone-3d-readout");
      if (ro) ro.textContent = `ALT ${y.toFixed(2)}m · ERR ${err.toFixed(2)}m`;
    });
  }

  function mountWorkspaceBuiltIn3D() {
    if (!document.getElementById("workspace-center")) return;
    if (document.getElementById("jantra-sandbox-iframe")) return;

    // 1. Ohm's Law 3D PCB Circuit
    const simOhms = document.getElementById("sim-ohms");
    if (simOhms && !document.getElementById("jantra-3d-ohms")) {
      const wrap = document.createElement("div");
      wrap.className = "rounded-lg border border-outline-strong overflow-hidden mb-3";
      const canvas = document.createElement("canvas");
      canvas.id = "jantra-3d-ohms";
      canvas.className = "jantra-3d-sim-canvas";
      canvas.style.height = "240px";
      const hud = document.createElement("div");
      hud.className = "jantra-3d-sim-hud";
      hud.innerHTML = '<span>3D Electron Flow Lab · Drag to orbit</span><span id="ohms-3d-hud">I = 0.90 A</span>';
      wrap.appendChild(canvas);
      wrap.appendChild(hud);
      simOhms.prepend(wrap);

      const scene = createScene(canvas, { yaw: -0.58, pitch: 0.50, distance: 10.6, target: [0, 0.45, 0] });
      const loopPts = [[-3, 0.36, -2], [3, 0.36, -2], [3, 0.36, 2], [-3, 0.36, 2]];
      let phase = 0;

      function sampleLoop(t) {
        const u = ((t % 4) + 4) % 4;
        const i = Math.floor(u);
        const f = u - i;
        const a = loopPts[i], b = loopPts[(i + 1) % 4];
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      }

      startSmartLoop(canvas, (dt) => {
        const v = parseFloat(document.getElementById("slider-voltage")?.value || 9);
        const r = parseFloat(document.getElementById("slider-resistance")?.value || 10);
        const closed = document.getElementById("toggle-switch")?.checked ?? true;
        const curr = closed ? v / Math.max(1, r) : 0;
        const pwr = v * curr;
        const hot = Math.min(1, pwr / 25);
        phase += curr * dt * 2.1;

        scene.clear("#08264e", "#01050d");
        scene.drawGrid(9, 1, 0, "#4dabff");

        // Matte slate PCB board with metallic standoffs
        scene.drawBox([0, 0.14, 0], [7.4, 0.16, 5.2], {
          color: "#0b2239", top: "#103252", stroke: "rgba(96,165,250,0.34)", shadow: true,
        });
        [[-3.35, -2.25], [3.35, -2.25], [3.35, 2.25], [-3.35, 2.25]].forEach(([sx, sz]) => {
          scene.drawCylinder([sx, 0, sz], [sx, 0.16, sz], 0.12, "#94a3b8");
        });

        // 3D cylindrical copper/energized bus bars
        for (let i = 0; i < 4; i++) {
          scene.drawCylinder(loopPts[i], loopPts[(i + 1) % 4], 0.085, closed ? "#38bdf8" : "#475569", { glow: closed });
        }

        // Battery pack (left) with terminals & charge bar
        scene.drawBox([-3, 0.85, 0], [0.95, 1.32, 1.5], {
          color: "#0e3b73", top: "#4dabff", stroke: "rgba(186,230,253,0.45)", shadow: true,
        });
        scene.drawCylinder([-3, 1.52, -0.35], [-3, 1.72, -0.35], 0.13, "#ff4d6d");
        scene.drawCylinder([-3, 1.52, 0.35], [-3, 1.72, 0.35], 0.13, "#94a3b8");
        scene.drawLabel([-3, 2.15, 0], `${v.toFixed(1)}V`, "#4dabff");

        // Ceramic axial resistor (right) with thermal aura glow
        const resColor = hot > 0.4 ? "#ff4d6d" : "#f59e0b";
        scene.drawBox([3, 0.68, 0], [0.88, 0.72, 1.75], {
          color: hot > 0.4 ? "#9f1239" : "#92400e",
          top: resColor,
          stroke: "rgba(255,220,225,0.42)",
          shadow: true,
        });
        if (pwr > 3) {
          scene.drawRing([3, 0.68, 0], 1.15 + hot * 0.3, createColorWithAlpha(resColor, 0.25 + hot * 0.35), {
            width: 2.0, glow: true,
          });
        }
        scene.drawLabel([3, 1.58, 0], `${r}Ω · ${pwr.toFixed(1)}W`, resColor);

        // Glowing 3D ammeter ring (front)
        scene.drawRing([0, 0.42, 2.0], 0.44, closed ? "#10b981" : "#64748b", {
          fill: "rgba(0,26,38,0.8)", width: 2.2, glow: closed,
        });
        scene.drawLabel([0, 1.12, 2.0], `${curr.toFixed(2)}A`, closed ? "#10b981" : "#94a3b8");

        // Animated lit electron carrier spheres
        const count = 16;
        for (let i = 0; i < count; i++) {
          const pt = sampleLoop(phase + (i / count) * 4);
          scene.drawSphere(pt, 0.125, closed ? "#bae6fd" : "#64748b", {
            metallic: true, glow: closed ? 10 : 0,
          });
        }

        const hudEl = document.getElementById("ohms-3d-hud");
        if (hudEl) hudEl.textContent = closed ? `I = ${curr.toFixed(2)} A · P = ${pwr.toFixed(1)} W` : "OPEN CIRCUIT";
      });
    }

    // 2. Projectile Motion 3D Cannon & Trajectory Lab
    const simProj = document.getElementById("sim-projectile");
    if (simProj && !document.getElementById("jantra-3d-proj")) {
      const wrap = document.createElement("div");
      wrap.className = "rounded-lg border border-outline-strong overflow-hidden mb-3";
      const canvas = document.createElement("canvas");
      canvas.id = "jantra-3d-proj";
      canvas.className = "jantra-3d-sim-canvas";
      canvas.style.height = "240px";
      const hud = document.createElement("div");
      hud.className = "jantra-3d-sim-hud";
      hud.innerHTML = '<span>3D Ballistics Lab · Drag to orbit</span><span id="proj-3d-hud">t = 0.00s</span>';
      wrap.appendChild(canvas);
      wrap.appendChild(hud);
      simProj.prepend(wrap);

      const scene = createScene(canvas, { yaw: -0.44, pitch: 0.30, distance: 11.8, target: [0, 1.55, 0] });
      let simT = 0;
      const trail = [];

      startSmartLoop(canvas, (dt) => {
        const angDeg = parseFloat(document.getElementById("slider-angle")?.value || 45);
        const v0 = parseFloat(document.getElementById("slider-velocity")?.value || 25);
        const th = (angDeg * Math.PI) / 180;
        const g = 9.81;
        const tFlight = Math.max(0.2, (2 * v0 * Math.sin(th)) / g);
        const range = Math.max(1, (v0 * v0 * Math.sin(2 * th)) / g);
        const scale = 8.4 / Math.max(30, range);
        const prevT = simT;
        simT = (simT + dt * 1.65) % (tFlight + 0.75);
        if (simT < prevT) trail.length = 0;
        const t = Math.min(simT, tFlight);

        scene.clear("#092a54", "#01050d");
        scene.drawGrid(11, 1, 0, "#4dabff");

        const startX = -4.2;
        // Parabolic 3D path + apex vertical marker
        let maxY = 0, apexPt = [startX, 0, 0];
        for (let i = 0; i < 36; i++) {
          const t1 = (i / 36) * tFlight;
          const t2 = ((i + 1) / 36) * tFlight;
          const p1 = [startX + v0 * Math.cos(th) * t1 * scale, Math.max(0, (v0 * Math.sin(th) * t1 - 0.5 * g * t1 * t1) * scale), 0];
          const p2 = [startX + v0 * Math.cos(th) * t2 * scale, Math.max(0, (v0 * Math.sin(th) * t2 - 0.5 * g * t2 * t2) * scale), 0];
          if (p1[1] > maxY) { maxY = p1[1]; apexPt = p1; }
          scene.drawLine3D(p1, p2, "rgba(56,189,248,0.48)", 1.9, 5);
        }
        scene.drawLine3D([apexPt[0], 0, 0], apexPt, "rgba(16,185,129,0.28)", 1.1, 0);
        scene.drawLabel([apexPt[0], apexPt[1] + 0.48, 0], `H=${((v0 * v0 * Math.sin(th) * Math.sin(th)) / (2 * g)).toFixed(1)}m`, "#10b981");

        // Target landing ring
        const landX = startX + v0 * Math.cos(th) * tFlight * scale;
        scene.drawRing([landX, 0.02, 0], 0.48, "rgba(255,77,109,0.68)", { width: 1.8, glow: true });

        // Angled 3D launcher pedestal & cannon barrel
        scene.drawBox([startX, 0.22, 0], [0.85, 0.44, 0.85], { color: "#1e3a5f", top: "#4dabff", shadow: true });
        scene.drawCylinder(
          [startX, 0.42, 0],
          [startX + Math.cos(th) * 0.95, 0.42 + Math.sin(th) * 0.95, 0],
          0.16, "#94a3b8"
        );

        // Moving metallic projectile + fading trail + velocity vectors
        const px = startX + v0 * Math.cos(th) * t * scale;
        const py = Math.max(0, (v0 * Math.sin(th) * t - 0.5 * g * t * t) * scale);
        trail.push([px, py + 0.24, 0]);
        if (trail.length > 20) trail.shift();
        scene.drawTrail(trail, "#ff4d6d", 4.0);

        scene.drawSphere([px, py + 0.24, 0], 0.26, "#ff4d6d", { shadow: true, glow: 14, metallic: true, rim: "#ffc2ce" });
        const vx = v0 * Math.cos(th) * 0.046;
        const vy = (v0 * Math.sin(th) - g * t) * 0.046;
        scene.drawArrow3D([px, py + 0.24, 0], [px + vx, py + 0.24 + vy, 0], "#10b981", "v");
        scene.drawArrow3D([px, py + 0.24, 0], [px + vx, py + 0.24, 0], "rgba(77,171,255,0.75)", "");

        const hudEl = document.getElementById("proj-3d-hud");
        if (hudEl) hudEl.textContent = `θ=${angDeg}° · R=${range.toFixed(1)}m · t=${t.toFixed(2)}s`;
      });
    }

    // 3. Binary Search 3D Extruded Glass/Metallic Array
    const simBin = document.getElementById("sim-binary");
    if (simBin && !document.getElementById("jantra-3d-binary")) {
      const wrap = document.createElement("div");
      wrap.className = "rounded-lg border border-outline-strong overflow-hidden mb-3";
      const canvas = document.createElement("canvas");
      canvas.id = "jantra-3d-binary";
      canvas.className = "jantra-3d-sim-canvas";
      canvas.style.height = "240px";
      const hud = document.createElement("div");
      hud.className = "jantra-3d-sim-hud";
      hud.innerHTML = '<span>3D Binary Search · Drag to orbit</span><span>O(log n)</span>';
      wrap.appendChild(canvas);
      wrap.appendChild(hud);
      simBin.prepend(wrap);

      const scene = createScene(canvas, { yaw: -0.34, pitch: 0.36, distance: 11.4, target: [0, 1.35, 0] });
      const arr = [4, 11, 18, 25, 32, 42, 56, 68, 79, 91];
      const lifts = arr.map(() => 0);
      let stepT = 0;

      startSmartLoop(canvas, (dt, now) => {
        stepT += dt * 0.62;
        const phase = Math.floor(stepT) % 4;
        const ranges = [[0, 9, 4], [5, 9, 7], [5, 6, 5], [5, 5, 5]];
        const [low, high, mid] = ranges[phase];

        scene.clear("#08264e", "#01050d");
        scene.drawGrid(11, 1, 0, "#4dabff");

        // Active search range floor spotlight bar
        const lx = (low - 4.5) * 0.94 - 0.42;
        const hx = (high - 4.5) * 0.94 + 0.42;
        scene.drawBox([(lx + hx) * 0.5, 0.02, 0], [hx - lx, 0.04, 1.35], {
          color: phase === 3 ? "#10b981" : "#4dabff",
          stroke: phase === 3 ? "rgba(110,231,183,0.7)" : "rgba(128,191,255,0.5)",
        });

        arr.forEach((val, idx) => {
          const x = (idx - 4.5) * 0.94;
          const h = 0.5 + (val / 95) * 2.75;
          const isMid = idx === mid;
          const inRange = idx >= low && idx <= high;
          const isFound = phase === 3 && idx === 5;
          const targetLift = isFound ? 0.42 + Math.sin(now * 5) * 0.08 : isMid ? 0.30 : 0;
          lifts[idx] += (targetLift - lifts[idx]) * 0.14;

          const baseColor = isFound ? "#10b981" : isMid ? "#ff4d6d" : inRange ? "#3b82f6" : "#334155";
          scene.drawBox([x, h * 0.5 + lifts[idx], 0], [0.68, h, 0.68], {
            color: baseColor,
            stroke: inRange ? "rgba(240,248,255,0.28)" : "rgba(148,163,184,0.12)",
            shadow: true,
          });
          scene.drawLabel([x, h + lifts[idx] + 0.42, 0], String(val), isFound ? "#6ee7b7" : isMid ? "#ffb3c1" : "#cbd5e1");
          if (isMid) {
            scene.drawArrow3D([x, h + lifts[idx] + 1.48, 0], [x, h + lifts[idx] + 0.72, 0], isFound ? "#10b981" : "#ff4d6d", "");
          }
        });
        scene.drawLabel(
          [0, 4.25, 0],
          phase === 3 ? "TARGET 42 FOUND!" : `LOW=${low}  MID=${mid}  HIGH=${high}`,
          phase === 3 ? "#10b981" : "#80bfff"
        );
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    mountLandingPidDrone3D();
    mountWorkspaceBuiltIn3D();
  });
})();
