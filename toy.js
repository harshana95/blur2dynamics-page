/* Blur2Dynamics project page: the toy exposure.
   A cartoon street (the paper's Fig. 1 illustration: a car and a falling ball) is rendered at K moments of one exposure.
   The "photo" is the average of those K frames in linear light, computed here in the browser from the frames the toy animates.
   Playing any mover backwards gives another video whose average is the same photo; the page measures that difference
   (integer arithmetic, so the comparison is exact) instead of asserting it.
   The movers' swept areas never overlap: with occlusion a per-object reversal would change the photo. */
(function () {
  "use strict";
  var BW = 480, BH = 270;           // base scene size (units used by the drawing code)
  var K = 48;                       // moments averaged into the photo
  var PHOTO_W = 720, PHOTO_H = 405; // resolution of the computed photo
  var CHECK_W = 240, CHECK_H = 135; // resolution of the all-videos comparison

  // sRGB 8-bit <-> linear 16-bit integer lookup tables (exact sums, order-independent)
  var TO_LIN = new Uint32Array(256), TO_SRGB = new Uint8Array(4096);
  (function () {
    for (var v = 0; v < 256; v++) {
      var c = v / 255;
      TO_LIN[v] = Math.round(65535 * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    }
    for (var i = 0; i < 4096; i++) {
      var l = i / 4095;
      TO_SRGB[i] = Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055));
    }
  })();

  var MOVERS = [
    { id: "car", name: "car", fwd: "left", rev: "right", fwdGlyph: "←", revGlyph: "→" },
    { id: "ball", name: "ball", fwd: "down", rev: "up", fwdGlyph: "↓", revGlyph: "↑" },
    { id: "bird", name: "bird", fwd: "right", rev: "left", fwdGlyph: "→", revGlyph: "←" }
  ];

  /* Position of each mover at exposure fraction u in [0,1] (its own time), for exposure length e in (0,1]. */
  function carX(u, e) { var d = 150 * e; return 205 + d / 2 - d * u; }           // drives left
  function ballY(u, e) { var d = 120 * e; return 52 + d * u * u; }               // falls from rest: y ~ t^2
  function birdP(u, e) { var d = e; return [70 + 120 * d * u, 62 - 26 * d * u]; } // climbs to the right

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  var BUILDINGS = [[-6, 96, 44, "#7f93b3"], [34, 70, 40, "#9db0cc"], [70, 112, 46, "#56657f"], [112, 84, 36, "#8a9dbb"],
                   [146, 60, 50, "#a9bad3"], [194, 100, 44, "#4d5a73"], [236, 78, 40, "#93a6c3"], [272, 118, 34, "#62718c"],
                   [304, 90, 46, "#a3b5cf"], [348, 66, 42, "#7c90b0"], [388, 108, 38, "#55637d"], [424, 82, 62, "#98abc7"]];

  function drawBackground(ctx) {
    var g = ctx.createLinearGradient(0, 0, 0, 190);
    g.addColorStop(0, "#7fb0e6"); g.addColorStop(1, "#dfeaf6");
    ctx.fillStyle = g; ctx.fillRect(0, 0, BW, 190);
    ctx.fillStyle = "#f4e7b0"; ctx.beginPath(); ctx.arc(150, 34, 11, 0, 6.2832); ctx.fill();
    ctx.fillStyle = "#93bbe9"; ctx.beginPath(); ctx.arc(155, 31, 10, 0, 6.2832); ctx.fill();
    for (var i = 0; i < BUILDINGS.length; i++) {
      var b = BUILDINGS[i], top = 186 - b[1];
      ctx.fillStyle = b[3]; ctx.fillRect(b[0], top, b[2], b[1]);
      var dark = b[3] === "#56657f" || b[3] === "#4d5a73" || b[3] === "#62718c" || b[3] === "#55637d";
      if (dark) {
        ctx.fillStyle = "#f6d766";
        for (var y = top + 8; y < 176; y += 12)
          for (var x = b[0] + 6; x < b[0] + b[2] - 6; x += 9)
            if (((x * 7 + y * 13 + i * 5) % 5) !== 0) ctx.fillRect(x, y, 4, 5);
      }
    }
    ctx.fillStyle = "#cfc8b8"; ctx.fillRect(0, 186, BW, 8);      // pavement
    ctx.fillStyle = "#3b3f4a"; ctx.fillRect(0, 194, BW, 76);     // road
    ctx.fillStyle = "#e9e9e9";
    for (var d = 14; d < BW; d += 66) ctx.fillRect(d, 252, 34, 3.5);
  }

  function drawCar(ctx, x) {                // x = left edge; the car faces left
    var y = 196;
    ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.beginPath(); ctx.ellipse(x + 60, y + 46, 62, 5, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = "#d8392f"; rr(ctx, x, y + 16, 120, 24, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 26, y + 17); ctx.lineTo(x + 40, y); ctx.lineTo(x + 86, y); ctx.lineTo(x + 102, y + 17); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#cfe6f5";
    ctx.beginPath(); ctx.moveTo(x + 33, y + 16); ctx.lineTo(x + 43, y + 4); ctx.lineTo(x + 60, y + 4); ctx.lineTo(x + 60, y + 16); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 65, y + 16); ctx.lineTo(x + 65, y + 4); ctx.lineTo(x + 84, y + 4); ctx.lineTo(x + 95, y + 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f7d24a"; ctx.fillRect(x + 1, y + 22, 5, 6);
    ctx.fillStyle = "#8a1d18"; ctx.fillRect(x + 115, y + 22, 4, 7);
    var wheels = [x + 28, x + 92];
    for (var i = 0; i < 2; i++) {
      ctx.fillStyle = "#17181c"; ctx.beginPath(); ctx.arc(wheels[i], y + 40, 11, 0, 6.2832); ctx.fill();
      ctx.fillStyle = "#c9ccd3"; ctx.beginPath(); ctx.arc(wheels[i], y + 40, 4.5, 0, 6.2832); ctx.fill();
    }
  }

  function drawBall(ctx, y) {
    var x = 410, r = 16;
    ctx.fillStyle = "#e8822a"; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = "#7a3b0c"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
    ctx.beginPath(); ctx.arc(x - r * 1.25, y, r, -0.9, 0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + r * 1.25, y, r, 3.1416 - 0.9, 3.1416 + 0.9); ctx.stroke();
  }

  function drawBird(ctx, p) {
    var x = p[0], y = p[1];
    ctx.strokeStyle = "#1f2733"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(x - 13, y - 5); ctx.quadraticCurveTo(x - 6, y - 10, x, y); ctx.quadraticCurveTo(x + 6, y - 10, x + 13, y - 5); ctx.stroke();
    ctx.fillStyle = "#1f2733"; ctx.beginPath(); ctx.ellipse(x, y + 1, 4, 2.6, 0, 0, 6.2832); ctx.fill();
  }

  /* One moment of the scene. u = {car, ball, bird}: each mover's own time in [0,1], or undefined when it is absent. */
  function drawScene(ctx, w, h, u, e) {
    ctx.setTransform(w / BW, 0, 0, h / BH, 0, 0);
    drawBackground(ctx);
    if (u.bird !== undefined) drawBird(ctx, birdP(u.bird, e));
    if (u.ball !== undefined) drawBall(ctx, ballY(u.ball, e));
    if (u.car !== undefined) drawCar(ctx, carX(u.car, e));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* Time of mover m at step k (index arithmetic, so a reversed mover visits exactly the forward mover's moments). */
  function uAt(k, reversed) { return ((reversed ? K - 1 - k : k) + 0.5) / K; }

  function timesAt(k, n, dirs) {
    var u = {};
    for (var i = 0; i < n; i++) u[MOVERS[i].id] = uAt(k, dirs[i] < 0);
    return u;
  }

  /* Sum of the K frames in linear light (Uint32, exact). dirs[i] = +1 as captured, -1 played backwards. */
  function exposureSum(off, w, h, n, dirs, e, upto) {
    var ctx = off.getContext("2d", { willReadFrequently: true });
    var sum = new Uint32Array(w * h * 3), steps = upto === undefined ? K : upto;
    for (var k = 0; k < steps; k++) {
      drawScene(ctx, w, h, timesAt(k, n, dirs), e);
      var d = ctx.getImageData(0, 0, w, h).data;
      for (var p = 0, q = 0; p < d.length; p += 4, q += 3) {
        sum[q] += TO_LIN[d[p]]; sum[q + 1] += TO_LIN[d[p + 1]]; sum[q + 2] += TO_LIN[d[p + 2]];
      }
    }
    return sum;
  }

  function sumToImage(sum, count, w, h) {
    var img = new ImageData(w, h), d = img.data, s = 4095 / (65535 * count);
    for (var p = 0, q = 0; p < d.length; p += 4, q += 3) {
      d[p] = TO_SRGB[Math.round(sum[q] * s)]; d[p + 1] = TO_SRGB[Math.round(sum[q + 1] * s)];
      d[p + 2] = TO_SRGB[Math.round(sum[q + 2] * s)]; d[p + 3] = 255;
    }
    return img;
  }

  function mount(root) {
    var $ = function (s) { return root.querySelector(s); };
    var photo = $("[data-toy=photo]"), overlay = $("[data-toy=overlay]"), grid = $("[data-toy=grid]");
    var readCount = $("[data-toy=count]"), readDiff = $("[data-toy=diff]"), readLeft = $("[data-toy=left]");
    var shutterBtn = $("[data-toy=shutter]"), shutterLab = $("[data-toy=shutterlab]"), clearBtn = $("[data-toy=clear]");
    var expo = $("[data-toy=expo]"), moversSel = root.querySelectorAll("[data-toy-movers]");
    var dirBox = $("[data-toy=dirs]"), hint = $("[data-toy=hint]");
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var st = { n: 2, e: 0.8, arrows: [0, 0, 0], playing: !reduce, visible: false, t0: performance.now(), shutter: null, pick: null };
    var off = document.createElement("canvas"), offCheck = document.createElement("canvas");
    off.width = PHOTO_W; off.height = PHOTO_H; offCheck.width = CHECK_W; offCheck.height = CHECK_H;
    photo.width = PHOTO_W; photo.height = PHOTO_H;
    var pctx = photo.getContext("2d");
    var tiles = [], photoImg = null, checkTimer = 0;

    function combos() {                 // every way to play the n movers: 2^n sign vectors
      var out = [];
      for (var m = 0; m < (1 << st.n); m++) {
        var d = [];
        for (var i = 0; i < st.n; i++) d.push((m >> i) & 1 ? -1 : 1);
        out.push(d);
      }
      return out;
    }
    function fits(d) {
      for (var i = 0; i < st.n; i++) if (st.arrows[i] && st.arrows[i] !== d[i]) return false;
      return true;
    }

    function computePhoto() {
      var ones = []; for (var i = 0; i < st.n; i++) ones.push(1);
      photoImg = sumToImage(exposureSum(off, PHOTO_W, PHOTO_H, st.n, ones, st.e), K, PHOTO_W, PHOTO_H);
      if (!st.shutter) pctx.putImageData(photoImg, 0, 0);
    }

    function checkAll() {               // measure, do not assert: the photos of all 2^n videos against the first
      var cs = combos(), ref = null, worst = 0;
      for (var c = 0; c < cs.length; c++) {
        var img = sumToImage(exposureSum(offCheck, CHECK_W, CHECK_H, st.n, cs[c], st.e), K, CHECK_W, CHECK_H).data;
        if (!ref) { ref = img; continue; }
        for (var p = 0; p < img.length; p++) { var df = Math.abs(img[p] - ref[p]); if (df > worst) worst = df; }
      }
      readDiff.textContent = worst === 0 ? "0" : String(worst);
      readDiff.parentNode.setAttribute("data-ok", worst === 0 ? "1" : "0");
      root.setAttribute("data-toy-diff", String(worst));
    }

    function buildGrid() {
      grid.innerHTML = ""; tiles = [];
      grid.setAttribute("data-n", String(st.n));
      combos().forEach(function (d, idx) {
        var fig = document.createElement("button");
        fig.type = "button"; fig.className = "toy-tile";
        var c = document.createElement("canvas"); c.width = 320; c.height = 180;
        var lab = document.createElement("span"); lab.className = "toy-tag";
        var parts = [];
        for (var i = 0; i < st.n; i++) parts.push(MOVERS[i].name + " " + (d[i] > 0 ? MOVERS[i].fwdGlyph : MOVERS[i].revGlyph));
        lab.textContent = parts.join("  ·  ");
        var out = document.createElement("span"); out.className = "toy-out"; out.textContent = "ruled out";
        fig.appendChild(c); fig.appendChild(lab); fig.appendChild(out);
        fig.setAttribute("aria-label", "Video " + (idx + 1) + ": " + parts.join(", ") + ". Show how its photo forms.");
        fig.addEventListener("click", function () { st.pick = d; openShutter(d); });
        grid.appendChild(fig);
        tiles.push({ el: fig, ctx: c.getContext("2d"), d: d });
      });
      syncFits();
    }

    function syncFits() {
      var left = 0;
      tiles.forEach(function (t) { var ok = fits(t.d); t.el.classList.toggle("out", !ok); if (ok) left++; });
      readCount.textContent = String(1 << st.n);
      readLeft.textContent = String(left);
      root.setAttribute("data-toy-left", String(left));
      var any = st.arrows.slice(0, st.n).some(function (a) { return a !== 0; });
      clearBtn.disabled = !any;
      hint.hidden = any;
      drawArrows(); syncDirButtons();
    }

    /* Arrow overlay: an arrow sits on the mover's streak and only carries a sign; path and length come from the blur. */
    function streak(i) {
      var e = st.e;
      if (i === 0) return [[carX(0, e) + 60, 222], [carX(1, e) + 60, 222]];
      if (i === 1) return [[410, ballY(0, e)], [410, ballY(1, e)]];
      var a = birdP(0, e), b = birdP(1, e); return [[a[0], a[1]], [b[0], b[1]]];
    }
    function drawArrows() {
      var s = "";
      for (var i = 0; i < st.n; i++) {
        var seg = streak(i), a = seg[0], b = seg[1];
        var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
        var ux = dx / L, uy = dy / L, half = Math.max(22, Math.min(46, L * 0.42));
        var pad = i === 0 ? 30 : 20;
        s += '<line class="toy-hit" data-i="' + i + '" x1="' + (a[0] - ux * 8) + '" y1="' + (a[1] - uy * 8) + '" x2="' + (b[0] + ux * 8) + '" y2="' + (b[1] + uy * 8) + '" stroke-width="' + (pad * 2) + '"/>';
        if (!st.arrows[i]) {
          s += '<line class="toy-guide" x1="' + (mx - ux * half) + '" y1="' + (my - uy * half) + '" x2="' + (mx + ux * half) + '" y2="' + (my + uy * half) + '"/>';
          continue;
        }
        var sg = st.arrows[i], x1 = mx - ux * half * sg, y1 = my - uy * half * sg, x2 = mx + ux * half * sg, y2 = my + uy * half * sg;
        var hx = ux * sg, hy = uy * sg, px = -hy, py = hx, hl = 15, hw = 9;
        var head = (x2 + hx * 4) + "," + (y2 + hy * 4) + " " + (x2 - hx * hl + px * hw) + "," + (y2 - hy * hl + py * hw) + " " + (x2 - hx * hl - px * hw) + "," + (y2 - hy * hl - py * hw);
        s += '<g class="toy-arrow"><line class="halo" x1="' + x1 + '" y1="' + y1 + '" x2="' + (x2 - hx * 8) + '" y2="' + (y2 - hy * 8) + '"/><polygon class="halo" points="' + head + '"/>' +
             '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + (x2 - hx * 8) + '" y2="' + (y2 - hy * 8) + '"/><polygon points="' + head + '"/></g>';
      }
      overlay.innerHTML = s;
    }

    function syncDirButtons() {
      dirBox.innerHTML = "";
      for (var i = 0; i < st.n; i++) (function (i) {
        var m = MOVERS[i], row = document.createElement("div");
        row.className = "toy-dir"; row.setAttribute("role", "group"); row.setAttribute("aria-label", "Arrow on the " + m.name);
        var name = document.createElement("span"); name.className = "toy-dir-name"; name.textContent = m.name; row.appendChild(name);
        [[0, "no arrow"], [1, m.fwdGlyph + " " + m.fwd], [-1, m.revGlyph + " " + m.rev]].forEach(function (o) {
          var b = document.createElement("button"); b.type = "button"; b.textContent = o[1];
          if (o[0] === 0) b.className = "none";
          b.setAttribute("aria-pressed", st.arrows[i] === o[0] ? "true" : "false");
          b.addEventListener("click", function () { setArrow(i, o[0]); });
          row.appendChild(b);
        });
        dirBox.appendChild(row);
      })(i);
    }

    function setArrow(i, v) { st.arrows[i] = v; stopShutter(); syncFits(); }

    // drawing on the photo: tap a streak to cycle its arrow, or drag across it to set the direction
    function toScene(ev) {
      var r = overlay.getBoundingClientRect();
      return [(ev.clientX - r.left) / r.width * BW, (ev.clientY - r.top) / r.height * BH];
    }
    function nearest(p) {
      var best = -1, bd = 1e9;
      for (var i = 0; i < st.n; i++) {
        var seg = streak(i), a = seg[0], b = seg[1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
        var t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
        var d = Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
        if (d < bd) { bd = d; best = i; }
      }
      return bd < 46 ? best : -1;
    }
    var drag = null;
    overlay.addEventListener("pointerdown", function (ev) {
      ev.preventDefault();
      drag = { p0: toScene(ev), id: ev.pointerId }; try { overlay.setPointerCapture(ev.pointerId); } catch (e) { /* older browsers */ }
    });
    overlay.addEventListener("pointerup", function (ev) {
      if (!drag) return;
      var p1 = toScene(ev), p0 = drag.p0; drag = null;
      var mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], i = nearest(mid);
      if (i < 0) return;
      var seg = streak(i), ax = seg[1][0] - seg[0][0], ay = seg[1][1] - seg[0][1];
      var vx = p1[0] - p0[0], vy = p1[1] - p0[1];
      if (Math.hypot(vx, vy) < 8) setArrow(i, st.arrows[i] === 0 ? 1 : st.arrows[i] === 1 ? -1 : 0);   // a tap cycles
      else setArrow(i, vx * ax + vy * ay >= 0 ? 1 : -1);                                             // a drag keeps only its sign along the streak
    });
    overlay.addEventListener("pointercancel", function () { drag = null; });

    /* "Open the shutter": the photo of one chosen video forming, as the running average of its frames so far. */
    function stopShutter() {
      if (!st.shutter) return;
      st.shutter = null; shutterLab.textContent = ""; root.classList.remove("is-shutter");
      if (photoImg) pctx.putImageData(photoImg, 0, 0);
      shutterBtn.textContent = "Open the shutter";
      tiles.forEach(function (t) { t.el.classList.remove("sel"); });
    }
    function openShutter(d) {
      if (!d) { var cs = combos(); d = cs[0]; for (var c = 0; c < cs.length; c++) if (fits(cs[c])) { d = cs[c]; break; } }
      st.shutter = { d: d, k: 0, sum: new Uint32Array(PHOTO_W * PHOTO_H * 3), last: 0, hold: 0 };
      shutterBtn.textContent = "Show the finished photo"; root.classList.add("is-shutter");
      tiles.forEach(function (t) { t.el.classList.toggle("sel", t.d.join() === d.join()); });
    }
    function stepShutter(now) {
      var s = st.shutter;
      if (!s) return;
      if (s.k >= K) { if (!s.hold) s.hold = now; if (now - s.hold > 1500) stopShutter(); return; }
      if (now - s.last < 45) return;
      s.last = now;
      var ctx = off.getContext("2d", { willReadFrequently: true });
      drawScene(ctx, PHOTO_W, PHOTO_H, timesAt(s.k, st.n, s.d), st.e);
      var dd = ctx.getImageData(0, 0, PHOTO_W, PHOTO_H).data, sum = s.sum;
      for (var p = 0, q = 0; p < dd.length; p += 4, q += 3) { sum[q] += TO_LIN[dd[p]]; sum[q + 1] += TO_LIN[dd[p + 1]]; sum[q + 2] += TO_LIN[dd[p + 2]]; }
      s.k++;
      pctx.putImageData(sumToImage(sum, s.k, PHOTO_W, PHOTO_H), 0, 0);
      shutterLab.textContent = "shutter open " + Math.round(100 * s.k / K) + "%" + (s.k >= K ? " → the same photo" : "");
    }

    function frame(now) {
      requestAnimationFrame(frame);
      if (!st.visible) return;
      stepShutter(now);
      var T = 1900, H = 650, tau = (now - st.t0) % (T + H);
      var k = st.playing ? Math.min(K - 1, Math.floor(tau / T * K)) : Math.floor(K / 2);
      if (st.shutter) k = Math.min(K - 1, st.shutter.k);
      if (k === st.lastK && !st.dirty) return;
      st.lastK = k; st.dirty = false;
      for (var i = 0; i < tiles.length; i++) {
        var t = tiles[i];
        drawScene(t.ctx, 320, 180, timesAt(k, st.n, t.d), st.e);
      }
    }

    function refresh() {
      stopShutter(); computePhoto(); buildGrid(); st.dirty = true;
      readDiff.textContent = "…";
      clearTimeout(checkTimer); checkTimer = setTimeout(checkAll, 60);
    }

    shutterBtn.addEventListener("click", function () { if (st.shutter) stopShutter(); else openShutter(st.pick && fits(st.pick) ? st.pick : null); });
    clearBtn.addEventListener("click", function () { st.arrows = [0, 0, 0]; stopShutter(); syncFits(); });
    expo.addEventListener("input", function () { st.e = Number(expo.value) / 100; refresh(); });
    Array.prototype.forEach.call(moversSel, function (b) {
      b.addEventListener("click", function () {
        st.n = Number(b.getAttribute("data-toy-movers")); st.pick = null;
        for (var i = st.n; i < 3; i++) st.arrows[i] = 0;
        Array.prototype.forEach.call(moversSel, function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
        refresh();
      });
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { st.visible = es[0].isIntersecting; st.dirty = true; }, { rootMargin: "200px" }).observe(root);
    } else st.visible = true;

    refresh();
    requestAnimationFrame(frame);
    return { state: st, check: checkAll };
  }

  window.B2DToy = { mount: mount };
})();
