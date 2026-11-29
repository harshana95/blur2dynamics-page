/* Blur2Dynamics project page: viewers.
   Every clip is a sprite sheet of its frames (media/manifest.js, written by build_media.py). A viewer draws the current
   frame of each of its clips onto canvases from one shared clock, so methods stay frame-exact, can be stepped, and only
   animate while on screen. Nothing loads until its viewer is near the viewport. */
(function () {
  "use strict";
  var M = window.B2D_MEDIA || {}, CFG = window.B2D_CONFIG || {};
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ------------------------------------------------------------ images and tiles */
  var IMG = {};
  function loadImg(src) {
    if (!IMG[src]) IMG[src] = new Promise(function (res, rej) {
      var im = new Image(); im.decoding = "async";
      im.onload = function () { res(im); }; im.onerror = function () { rej(new Error("could not load " + src)); };
      im.src = src;
    });
    return IMG[src];
  }

  function Tile(canvas) { this.c = canvas; this.ctx = canvas.getContext("2d"); this.spec = null; this.img = null; this.i = 0; this.n = 9; }
  Tile.prototype.set = function (spec) {
    var self = this;
    if (this.spec === spec) return;
    this.spec = spec;
    if (!spec) return;
    this.c.style.aspectRatio = spec.w + " / " + spec.h;
    this.c.classList.add("is-loading");
    loadImg(spec.src).then(function (im) {
      if (self.spec !== spec) return;
      if (self.c.width !== spec.w || self.c.height !== spec.h) { self.c.width = spec.w; self.c.height = spec.h; }
      self.img = im; self.c.classList.remove("is-loading"); self.draw();
    }, function () { self.c.classList.remove("is-loading"); self.c.setAttribute("data-error", "1"); });
  };
  Tile.prototype.show = function (i, n) { this.i = i; this.n = n; this.draw(); };
  Tile.prototype.draw = function () {
    var s = this.spec, im = this.img;
    if (!s || !im || this.c.width !== s.w) return;
    var m = s.n || 1, cols = s.cols || 1;
    var j = m === 1 ? 0 : m === this.n ? this.i : Math.min(m - 1, Math.floor((this.i + 0.5) / this.n * m));
    this.ctx.drawImage(im, (j % cols) * s.w, Math.floor(j / cols) * s.h, s.w, s.h, 0, 0, s.w, s.h);
  };

  /* ------------------------------------------------------------ one clock per viewer */
  var SYNCS = [];
  var ICON = {
    play: '<svg viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M2.5 1.2v9.6L10.5 6z"/></svg>',
    pause: '<svg viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M2.5 1.5h2.6v9H2.5zM6.9 1.5h2.6v9H6.9z"/></svg>'
  };
  function Sync(root, n) {
    var self = this;
    this.root = root; this.n = n || 9; this.tiles = []; this.pos = 0; this.playing = !reduce; this.speed = 1;
    this.loop = 1.8;                    // seconds per exposure: 9 frames at 5 fps; 5 or 17 frames of the same photo take the same time
    this.fps = this.n / this.loop; this.hold = 0.7; this.visible = false; this.i = -1; this.ui = null;
    SYNCS.push(this);
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { self.visible = es[0].isIntersecting; }, { rootMargin: "100px" }).observe(root);
    else this.visible = true;
    root.addEventListener("keydown", function (ev) {
      var t = ev.target;
      if (t !== root && !(t.classList && t.classList.contains("tl-track"))) return;
      if (ev.key === "ArrowRight") { self.step(1); ev.preventDefault(); }
      else if (ev.key === "ArrowLeft") { self.step(-1); ev.preventDefault(); }
      else if (ev.key === " " || ev.key === "Enter") { self.toggle(); ev.preventDefault(); }
    });
  }
  Sync.prototype.frame = function () { return Math.max(0, Math.min(this.n - 1, Math.floor(this.pos))); };
  Sync.prototype.paint = function (force) {
    var i = this.frame();
    if (i === this.i && !force) return;
    this.i = i;
    for (var k = 0; k < this.tiles.length; k++) this.tiles[k].show(i, this.n);
    if (this.ui) this.ui();
  };
  Sync.prototype.add = function (t) { this.tiles.push(t); t.show(this.frame(), this.n); return t; };
  Sync.prototype.keep = function (count) { this.tiles.length = count; };
  Sync.prototype.tick = function (dt) {
    if (!this.playing || !this.visible) return;
    this.pos += dt * this.fps * this.speed;
    if (this.pos >= this.n + this.hold * this.fps) this.pos = 0;      // the last frame is held, then the exposure starts again
    this.paint(false);
  };
  Sync.prototype.seek = function (i) { this.playing = false; this.pos = Math.max(0, Math.min(this.n - 1, i)) + 0.01; this.paint(true); };
  Sync.prototype.step = function (d) { this.seek((this.frame() + d + this.n) % this.n); };
  Sync.prototype.toggle = function () { this.playing = !this.playing; if (this.playing && this.pos >= this.n - 1) this.pos = 0; this.paint(true); };
  Sync.prototype.restart = function () { this.pos = 0; this.paint(true); };
  Sync.prototype.setN = function (n) { this.n = n; this.fps = n / this.loop; this.pos = 0; if (this.ticks) this.ticks(); this.paint(true); };
  Sync.prototype.mount = function (box) {
    var self = this;
    box.innerHTML = "";
    var play = h("button"); play.type = "button";
    var prev = h("button", null, "‹"); prev.type = "button"; prev.setAttribute("aria-label", "Previous frame");
    var next = h("button", null, "›"); next.type = "button"; next.setAttribute("aria-label", "Next frame");
    var track = h("div", "tl-track"); track.tabIndex = 0; track.setAttribute("role", "slider");
    track.setAttribute("aria-label", "Frame of the exposure"); track.setAttribute("aria-valuemin", "1");
    var lab = h("span", "tl-lab");
    var speed = h("button", null, "1×"); speed.type = "button"; speed.setAttribute("aria-label", "Playback speed");
    [play, prev, track, next, lab, speed].forEach(function (e) { box.appendChild(e); });
    var ticks = [];
    this.ticks = function () {
      track.innerHTML = ""; ticks = [];
      for (var k = 0; k < self.n; k++) { var t = h("i"); track.appendChild(t); ticks.push(t); }
      track.setAttribute("aria-valuemax", String(self.n));
    };
    this.ticks();
    this.ui = function () {
      var i = self.frame();
      for (var k = 0; k < ticks.length; k++) ticks[k].className = k === i ? "now" : k < i ? "done" : "";
      lab.textContent = "t" + (i + 1) + " / " + self.n;
      track.setAttribute("aria-valuenow", String(i + 1));
      play.innerHTML = self.playing ? ICON.pause : ICON.play;
      play.setAttribute("aria-label", self.playing ? "Pause" : "Play");
    };
    play.addEventListener("click", function () { self.toggle(); });
    prev.addEventListener("click", function () { self.step(-1); });
    next.addEventListener("click", function () { self.step(1); });
    speed.addEventListener("click", function () {
      self.speed = self.speed === 1 ? 2 : self.speed === 2 ? 0.5 : 1;
      speed.textContent = (self.speed === 0.5 ? "0.5" : String(self.speed)) + "×";
    });
    var down = false;
    function at(ev) { var r = track.getBoundingClientRect(); self.seek(Math.floor((ev.clientX - r.left) / r.width * self.n)); }
    track.addEventListener("pointerdown", function (ev) { down = true; try { track.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } at(ev); });
    track.addEventListener("pointermove", function (ev) { if (down) at(ev); });
    track.addEventListener("pointerup", function () { down = false; });
    track.addEventListener("pointercancel", function () { down = false; });
    this.paint(true);
  };
  var last = performance.now();
  function loop(now) {
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (var k = 0; k < SYNCS.length; k++) SYNCS[k].tick(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  /* a viewer's pictures load when it comes near the viewport */
  function lazy(root, fn) {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: "700px" });
    io.observe(root);
  }

  /* ------------------------------------------------------------ small builders */
  function chips(box, labels, onPick, cls, start) {
    box.innerHTML = "";
    var btns = labels.map(function (lab, i) {
      var b = h("button", "chip" + (cls ? " " + cls : "")); b.type = "button";
      if (typeof lab === "string") b.textContent = lab;
      else { b.appendChild(document.createTextNode(lab[0])); b.appendChild(h("small", null, lab[1])); }
      b.addEventListener("click", function () { set(i); onPick(i); });
      box.appendChild(b); return b;
    });
    function set(i) { btns.forEach(function (b, k) { b.setAttribute("aria-pressed", k === i ? "true" : "false"); }); }
    set(start || 0);
    return set;
  }

  /* arrows: normalised stroke points -> an SVG polyline with a head; a flipped arrow is cyan */
  function drawArrows(svg, strokes, spec) {
    var H = 1000 * spec.h / spec.w, s = "";
    svg.setAttribute("viewBox", "0 0 1000 " + H.toFixed(1));
    (strokes || []).forEach(function (st) {
      var p = st.pts.map(function (q) { return [q[0] * 1000, q[1] * H]; }), n = p.length;
      if (n < 2) return;
      var tip = p[n - 1], back = p[Math.max(0, n - 5)], dx = tip[0] - back[0], dy = tip[1] - back[1], L = Math.hypot(dx, dy) || 1;
      dx /= L; dy /= L;
      var len = 0; for (var k = 1; k < n; k++) len += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]);
      var hl = Math.max(14, Math.min(30, len * 0.38)), hw = hl * 0.52;
      var bx = tip[0] - dx * hl, by = tip[1] - dy * hl, body = [];
      for (k = 0; k < n; k++) { if ((p[k][0] - bx) * dx + (p[k][1] - by) * dy < 0) body.push(p[k]); }
      body.push([bx, by]);
      var line = body.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" ");
      var head = [[tip[0] + dx * 5, tip[1] + dy * 5], [bx - dy * hw, by + dx * hw], [bx + dy * hw, by - dx * hw]]
        .map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" ");
      s += '<g class="' + (st.cls || (st.flipped ? "flip" : "cue")) + '"><polyline class="halo" points="' + line + '"/><polygon class="halo" points="' + head + '"/>' +
           '<polyline points="' + line + '"/><polygon points="' + head + '"/></g>';
    });
    svg.innerHTML = s;
  }

  function tileFigure(title, sub, cls, withArrows) {
    var fig = h("figure"), frame = h("div", "frame"), c = h("canvas");
    frame.appendChild(c);
    var svg = null;
    if (withArrows) { svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("class", "arrows"); svg.setAttribute("aria-hidden", "true"); frame.appendChild(svg); }
    fig.appendChild(frame);
    var cap = h("div", "cap"); fig.appendChild(cap);
    setCap(cap, title, sub, cls);
    return { fig: fig, canvas: c, svg: svg, cap: cap, tile: new Tile(c) };
  }
  function setCap(cap, title, sub, cls, rev) {
    cap.innerHTML = "";
    cap.appendChild(h("span", "t" + (cls ? " " + cls : ""), title));
    if (sub) cap.appendChild(h("span", "s", sub));
    if (rev) cap.appendChild(h("span", "s rev", "reversed"));
  }
  function epe(p) { return p.epe != null ? "EPE " + p.epe.toFixed(2) + " px" : ""; }
  function short(w) { return w.replace(/^(gopro|adobe|xtest|rbi|i2)_/, function (m) { return m; }); }

  /* ------------------------------------------------------------ header: venue, authors, links */
  var LINK_ICON = {
    paper: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" d="M4 1.7h5.2L12.3 5v9.3H4zM9 1.9V5.2h3.1M6 8h4.3M6 10.6h4.3"/></svg>',
    code: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/></svg>',
    weights: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" d="M8 1.6 13.6 4.8v6.4L8 14.4 2.4 11.2V4.8zM2.6 4.9 8 8l5.4-3.1M8 8v6.2"/></svg>'
  };
  function initHeader() {
    var L = CFG.links || {};
    $("#venue").innerHTML = "<b>" + (CFG.venue || "") + "</b>";
    var by = $("#byline"), A = CFG.authors || [];
    if (!A.length) by.textContent = "Anonymous authors";
    else {
      A.forEach(function (a, i) {
        var e = a.url ? h("a", null, a.name) : h("span", null, a.name);
        if (a.url) e.href = a.url;
        by.appendChild(e);
        if (a.aff) by.appendChild(h("sup", null, String(a.aff)));
        if (i < A.length - 1) by.appendChild(document.createTextNode(", "));
      });
      if ((CFG.affiliations || []).length) {
        by.appendChild(h("br"));
        CFG.affiliations.forEach(function (f, i) { by.appendChild(h("sup", null, String(i + 1))); by.appendChild(document.createTextNode(f + (i < CFG.affiliations.length - 1 ? "   " : ""))); });
      }
    }
    var box = $("#links");
    [["paper", "Paper", "paper", true], ["supplement", "Supplement", "paper"], ["arxiv", "arXiv", "paper"], ["code", "Code", "code"], ["weights", "Weights", "weights"]].forEach(function (d) {
      var url = L[d[0]];
      var why = (CFG.unavailable || {})[d[0]];
      if (!url && !why && (d[0] === "arxiv" || d[0] === "supplement")) return;
      var b = url ? h("a", "btn" + (d[3] ? " primary" : "")) : h("span", "btn soon");
      b.innerHTML = LINK_ICON[d[2]];
      b.appendChild(document.createTextNode(d[1]));
      if (url) { b.href = url; if (/^https?:/.test(url)) { b.target = "_blank"; b.rel = "noopener"; } }
      else { b.appendChild(h("span", "tag", why || "coming soon")); b.setAttribute("aria-disabled", "true"); }
      box.appendChild(b);
    });
    $("#bibtex").textContent = CFG.bibtex || "";
    $("#copybib").addEventListener("click", function () {
      var btn = this, txt = CFG.bibtex || "";
      function done() { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy"; }, 1600); }
      function select() { var r = document.createRange(); r.selectNodeContents($("#bibtex")); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, select); else select();
    });
    $("#theme").addEventListener("click", function () {
      var root = document.documentElement, cur = root.getAttribute("data-theme");
      if (!cur) cur = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
      var nxt = cur === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", nxt);
      try { localStorage.setItem("b2d-theme", nxt); } catch (e) { /* private window */ }
    });
  }

  /* ------------------------------------------------------------ the stage: best examples */
  function initStage() {
    var root = $("#stage"), EX = M.hero;
    if (!EX) return;
    var q = function (k) { return root.querySelector("[data-s=" + k + "]"); };
    var sync = new Sync(root, 9); sync.mount(q("tl"));
    var tin = new Tile(q("in")), tout = sync.add(new Tile(q("out")));
    var st = { e: 0, c: 0, v: 0 }, thumbBtns = [];
    function render() {
      var e = EX[st.e], cmd = e.commands[st.c], gt = st.v === 1 && e.gt;
      tin.set(e.input);
      drawArrows(q("arrows"), cmd.strokes, e.input);
      tout.set(gt ? e.gt : cmd.clip);
      q("innote").textContent = e.note;
      q("outtitle").textContent = gt ? "Ground truth" : "Our video";
      q("outtitle").className = "t" + (gt ? "" : " ours");
      var note = gt ? "the true frames of this exposure" : cmd.strokes.length ? "9 frames, following the arrows" : "9 frames, no arrows given";
      if (!gt && cmd.epe != null) note += " · EPE " + cmd.epe.toFixed(2) + " px";
      q("outnote").textContent = note;
    }
    function pick(i) {
      st.e = i; st.c = 0; st.v = 0;
      var e = EX[i];
      chips(q("cmds"), e.commands.map(function (c) { return c.label; }), function (k) { st.c = k; st.v = 0; setView(0); render(); sync.restart(); }, "cue");
      var setView = chips(q("views"), e.gt ? ["Our video", "Ground truth"] : ["Our video"], function (k) { st.v = k; render(); });
      thumbBtns.forEach(function (b, k) { b.setAttribute("aria-pressed", k === i ? "true" : "false"); });
      render(); sync.restart();
      if (!reduce) sync.playing = true;
      sync.paint(true);
    }
    var box = q("thumbs");
    EX.forEach(function (e, i) {
      var b = h("button", "thumb"); b.type = "button";
      var im = h("img"); im.alt = ""; im.loading = i < 4 ? "eager" : "lazy"; im.src = e.thumb.src; im.width = e.thumb.w; im.height = e.thumb.h;
      var lab = h("span", null, e.title);
      if (e.commands.some(function (c) { return c.strokes.length; })) { lab.appendChild(document.createTextNode(" ")); lab.appendChild(h("span", "has-arrow", "→ arrows")); }
      b.appendChild(im); b.appendChild(lab);
      b.addEventListener("click", function () { pick(i); });
      box.appendChild(b); thumbBtns.push(b);
    });
    var start = 0, hash = (location.hash || "").replace(/^#ex-/, "");
    EX.forEach(function (e, i) { if (location.hash.indexOf("#ex-") === 0 && e.id === hash) start = i; });
    pick(start);
  }

  /* ------------------------------------------------------------ blind comparison (paper Table 1 methods) */
  function initBlind() {
    var root = $("#blind"), W = M.blind;
    if (!W) return;
    var q = function (k) { return root.querySelector("[data-b=" + k + "]"); };
    var sync = new Sync(root, 9); sync.mount(q("tl"));
    var left = sync.add(new Tile(q("left"))), right = sync.add(new Tile(q("right")));
    var st = { w: 0, sel: "tedla" }, live = false, picks = [];
    var seen = {}, labels = W.map(function (w) {
      var base = w.set.replace(" (real camera blur)", ", real blur");
      seen[base] = (seen[base] || 0) + 1;
      return [base, seen[base] > 1 ? " " + seen[base] : ""];
    });
    function panel(w, key) { for (var k = 0; k < w.panels.length; k++) if (w.panels[k].key === key) return w.panels[k]; return null; }
    function showSel() {
      var w = W[st.w], ours = panel(w, "ours");
      left.set(ours.clip);
      setCap(q("leftcap"), "Ours (blind)", epe(ours), "ours", ours.reversed);
      if (st.sel === "input") { right.set(w.input); setCap(q("rightcap"), "Blurred input", "the only thing each method sees"); }
      else { var p = panel(w, st.sel) || panel(w, "tedla"); right.set(p.clip); setCap(q("rightcap"), p.title, epe(p), p.key === "arrows" ? "ours" : "", p.reversed); }
      picks.forEach(function (x) { x.btn.setAttribute("aria-pressed", x.key === st.sel ? "true" : "false"); });
      q("unscored").hidden = !!w.scored;
    }
    function build() {
      if (!live) return;
      var w = W[st.w], strip = q("strip");
      strip.innerHTML = ""; picks = []; sync.keep(2);
      [{ key: "input", title: "Blurred input", clip: w.input }].concat(w.panels.filter(function (p) { return p.key !== "ours"; })).forEach(function (p) {
        var b = h("button", "pick"); b.type = "button";
        var fr = h("div", "frame"), c = h("canvas"); fr.appendChild(c); b.appendChild(fr);
        var cap = h("div", "cap"); setCap(cap, p.title, p.epe != null ? p.epe.toFixed(2) : "", p.key === "arrows" ? "ours" : ""); b.appendChild(cap);
        b.addEventListener("click", function () { st.sel = p.key; showSel(); });
        strip.appendChild(b);
        var t = new Tile(c); t.set(p.clip); sync.add(t);
        picks.push({ key: p.key, btn: b });
      });
      showSel();
    }
    chips(q("wins"), labels, function (i) { st.w = i; build(); sync.restart(); });
    lazy(root, function () { live = true; build(); });
  }

  /* ------------------------------------------------------------ arrow control against trajectory-controlled generators */
  function initControl() {
    var root = $("#ctrl"), C = M.control;
    if (!C) return;
    var q = function (k) { return root.querySelector("[data-c=" + k + "]"); };
    var sync = new Sync(root, 9); sync.mount(q("tl"));
    var grid = q("grid"), live = false, cur = 0;
    var inp = tileFigure("Blurred photo + arrows", "", "", true);
    var cells = [inp];
    grid.appendChild(inp.fig);
    for (var k = 0; k < 4; k++) { var f = tileFigure("", ""); grid.appendChild(f.fig); cells.push(f); sync.add(f.tile); }
    var none = tileFigure("Ours, no arrows", "the default order", "ours"); grid.insertBefore(none.fig, cells[2].fig); sync.add(none.tile);
    function render() {
      if (!live) return;
      var cmd = C.commands[cur];
      inp.tile.set(C.input); drawArrows(inp.svg, cmd.strokes, C.input);
      none.tile.set(C.none);
      cmd.panels.forEach(function (p, i) {
        cells[i + 1].tile.set(p.clip);
        setCap(cells[i + 1].cap, p.title, "error " + p.err.toFixed(1) + " px", p.title === "Ours" ? "ours" : "");
      });
    }
    chips(q("cmds"), C.commands.map(function (c) { return c.label; }), function (i) { cur = i; render(); sync.restart(); }, "cue");
    lazy(root, function () { live = true; render(); });
  }

  /* ------------------------------------------------------------ arrows drawn by people */
  function initPeople() {
    var root = $("#people"), P = M.people;
    if (!P) return;
    var q = function (k) { return root.querySelector("[data-p=" + k + "]"); };
    var sync = new Sync(root, 9); sync.mount(q("tl"));
    var grid = q("grid"), live = false, st = { w: 0, c: 0 };
    var inp = tileFigure("Blurred photo + arrows", "", "", true), ours = tileFigure("Ours", "", "ours"), gt = tileFigure("Ground truth", "");
    [inp, ours, gt].forEach(function (f) { grid.appendChild(f.fig); });
    sync.add(ours.tile); sync.add(gt.tile);
    var names = { i2_00006: "Two cars", xtest_TEST13_133_f4593_c005: "Trees, camera pan", gopro_00551_test_GOPR0384_11_05_c44406: "People in a crowd", i2_00008: "Limousine" };
    function render() {
      if (!live) return;
      var w = P[st.w], cmd = w.commands[st.c];
      inp.tile.set(w.input); drawArrows(inp.svg, cmd.strokes, w.input);
      setCap(inp.cap, "Blurred photo + arrows", "drawn by " + w.by + " · " + w.set);
      ours.tile.set(cmd.hero); setCap(ours.cap, "Ours", cmd.label.toLowerCase(), "ours");
      gt.tile.set(w.gt);
    }
    function cmds() { chips(q("cmds"), P[st.w].commands.map(function (c) { return c.label; }), function (i) { st.c = i; render(); sync.restart(); }, "cue"); }
    chips(q("wins"), P.map(function (w) { return names[w.window] || w.set; }), function (i) { st.w = i; st.c = 0; cmds(); render(); sync.restart(); });
    cmds();
    lazy(root, function () { live = true; render(); });
  }

  /* ------------------------------------------------------------ interventions on the features */
  function initFeatures() {
    var root = $("#feat"), F = M.features;
    if (!F) return;
    var sync = new Sync(root, 9); sync.mount(root.querySelector("[data-f=tl]"));
    var grid = root.querySelector("[data-f=grid]"), figs = [];
    F.panels.forEach(function (p) {
      var f = tileFigure(p.title, p.role === "gt" ? "true video" : "rendered", p.role === "ours" ? "ours" : "");
      grid.appendChild(f.fig); sync.add(f.tile); figs.push([f, p]);
    });
    lazy(root, function () { figs.forEach(function (x) { x[0].tile.set(x[1].clip); }); });
  }

  /* ------------------------------------------------------------ same photo, same renderer, different features */
  function initFeatRows() {
    var root = $("#featrows"), W = M.featrows;
    if (!W) return;
    var q = function (k) { return root.querySelector("[data-r=" + k + "]"); };
    var sync = new Sync(root, 9); sync.mount(q("tl"));
    var grid = q("grid"), live = false, cur = 0;
    var KIND = { swap: "swap, not retrained", trained: "trained control", oracle: "needs the true video", ours: "" };
    var inp = tileFigure("Blurred input", "the same photo for every panel"), cells = [];
    grid.appendChild(inp.fig);
    W[0].panels.forEach(function () { var f = tileFigure("", ""); grid.appendChild(f.fig); cells.push(f); sync.add(f.tile); });
    var gt = tileFigure("Ground truth", ""); grid.appendChild(gt.fig); sync.add(gt.tile);
    grid.appendChild(h("p", "cell-note", "Swap: our renderer given other features at test time, without retraining. Trained control: a renderer finetuned the same way with no features. The numbers are this photo's own error; the table below has the four test sets."));
    function render() {
      if (!live) return;
      var w = W[cur];
      inp.tile.set(w.input); gt.tile.set(w.gt);
      w.panels.forEach(function (p, i) {
        cells[i].tile.set(p.clip);
        setCap(cells[i].cap, p.title, epe(p), p.kind === "ours" ? "ours" : "", p.reversed);
        if (KIND[p.kind]) cells[i].cap.appendChild(h("span", "kind", KIND[p.kind]));
      });
    }
    chips(q("wins"), W.map(function (w) { return w.set; }), function (i) { cur = i; render(); sync.restart(); });
    lazy(root, function () { live = true; render(); });
  }

  /* ------------------------------------------------------------ PCA view of the features (selected clips, from the stored study) */
  function initPCA() {
    var root = $("#pca"), A = M.pca;
    if (!A || !A.clips) return;
    var q = function (k) { return root.querySelector("[data-a=" + k + "]"); };
    var sync = new Sync(root, A.steps);
    sync.loop = A.steps * 1.0; sync.fps = A.steps / sync.loop; sync.hold = 0;      // one step per second: slow enough to read each step
    sync.mount(q("tl"));
    var grid = q("grid"), figs = [], live = false, cur = 0;
    var inp = tileFigure("Blurred input", "what ours and frozen read"); grid.appendChild(inp.fig);
    A.clips[0].panels.forEach(function (p) {
      var f = tileFigure(p.title, p.sub || "", p.role === "ours" ? "ours" : "");
      grid.appendChild(f.fig); sync.add(f.tile); figs.push(f);
    });
    function render() {
      var c = A.clips[cur], e = c.energy;
      q("facts").textContent = c.title + " (" + c.source + "; " + c.figure + "). Change energy on this clip, on ours' scale: ours " + e.ours.toFixed(3) +
        ", frozen V-JEPA " + e.frozen.toFixed(3) + ", teacher " + e.teacher.toFixed(3) + ". It ranks " + c.rank + " of " + A.n_windows +
        " real windows by ours minus frozen; ours is above frozen on " + A.ours_above_frozen + " of the " + A.n_windows + ".";
      if (!live) return;
      inp.tile.set(c.input);
      c.panels.forEach(function (p, i) { figs[i].tile.set(p.clip); });
    }
    chips(q("clips"), A.clips.map(function (c) { return c.title; }), function (i) { cur = i; render(); sync.restart(); });
    render();
    lazy(root, function () { live = true; render(); });
  }

  /* ------------------------------------------------------------ any number of frames */
  function initFrames() {
    var root = $("#frames"), F = M.frames;
    if (!F) return;
    var q = function (k) { return root.querySelector("[data-n=" + k + "]"); };
    var sync = new Sync(root, 9); sync.mount(q("tl"));
    var grid = q("grid"), live = false, cur = 1;
    var inp = tileFigure("Blurred input + arrow", "one photo"), ours = tileFigure("Ours", "", "ours"), gt = tileFigure("Ground truth", "");
    [inp, ours, gt].forEach(function (f) { grid.appendChild(f.fig); });
    sync.add(ours.tile); sync.add(gt.tile);
    function render() {
      var r = F.runs[cur];
      sync.setN(r.n);
      if (!live) return;
      inp.tile.set(F.input); ours.tile.set(r.ours); gt.tile.set(r.gt);
      setCap(ours.cap, "Ours", r.n + " frames · the encoder reads " + r.K + " copies", "ours");
      setCap(gt.cap, "Ground truth", r.n + " frames");
    }
    chips(q("chips"), F.runs.map(function (r) { return r.n + " frames"; }), function (i) { cur = i; render(); }, "", 1);
    render();
    lazy(root, function () { live = true; render(); });
  }

  /* ------------------------------------------------------------ failure cases and samples chosen by list position */
  function initSamples() {
    var root = $("#samples");
    if (!M.failures || !M.uncurated) return;
    var q = function (k) { return root.querySelector("[data-u=" + k + "]"); };
    var sync = new Sync(root, 9); sync.mount(q("tl"));
    var MODES = [["Highest error", M.failures, "The three windows of each test set on which ours (blind) has the highest EPE, worst first."],
                 ["Chosen by list position", M.uncurated, "Six windows per test set, evenly spaced in the sorted test list. They were chosen by list position only, before any output was looked at."]];
    var sets = []; M.failures.forEach(function (f) { if (sets.indexOf(f.set) < 0) sets.push(f.set); });
    var st = { m: 0, s: 0 }, live = false;
    function build() {
      q("rule").textContent = MODES[st.m][2];
      if (!live) return;
      var rows = q("rows"); rows.innerHTML = ""; sync.keep(0);
      MODES[st.m][1].filter(function (w) { return w.set === sets[st.s]; }).forEach(function (w) {
        var row = h("div"); row.appendChild(h("div", "row-head", w.window));
        var grid = h("div", "grid c5"); row.appendChild(grid);
        var inp = tileFigure("Blurred input", ""); grid.appendChild(inp.fig); inp.tile.set(w.input);
        var order = ["ours", "arrows", "tedla", "gt"], names = { ours: "Ours (blind)", arrows: "Ours + arrows", tedla: "Tedla et al.", gt: "Ground truth" };
        order.forEach(function (key) {
          var p = null; w.panels.forEach(function (x) { if (x.key === key) p = x; });
          if (!p) return;
          var f = tileFigure(names[key], epe(p), key === "ours" || key === "arrows" ? "ours" : "");
          if (p.reversed) setCap(f.cap, names[key], epe(p), key === "ours" ? "ours" : "", true);
          grid.appendChild(f.fig); f.tile.set(p.clip); sync.add(f.tile);
        });
        rows.appendChild(row);
      });
      sync.restart();
    }
    chips(q("mode"), MODES.map(function (m) { return m[0]; }), function (i) { st.m = i; build(); });
    chips(q("sets"), sets.map(function (s) { return s.replace(" (real camera blur)", ", real blur"); }), function (i) { st.s = i; build(); });
    build();
    lazy(root, function () { live = true; build(); });
  }

  /* ------------------------------------------------------------ test on your own photo (A609) */
  function initTry() {
    var root = $("#tryit");
    if (!root) return;
    var q = function (k) { return root.querySelector("[data-t=" + k + "]"); };
    var EP = (window.B2D_DEMO || {}).endpoint || "";
    q("off").hidden = !!EP; q("on").hidden = !EP;
    if (!EP) return;                                              // a static copy of the page: nothing to talk to
    var FW = 1280, FH = 736, MAXA = 4, MINPX = 12;
    var st = { blob: null, arrows: [], live: null, job: null, timer: 0, busy: false, stale: false, t0: 0 };
    var cin = q("in"), ictx = cin.getContext("2d"), pad = q("pad"), svg = q("arrows"), go = q("go"), bar = q("bar");
    cin.width = FW; cin.height = FH;
    var sync = new Sync(root, 9); sync.mount(q("tl"));
    var tout = sync.add(new Tile(q("out")));
    q("tl").hidden = true;

    function say(msg, bad) { var e = q("status"); e.textContent = msg; e.style.color = bad ? "var(--cue)" : ""; }
    function pill() {
      fetch(EP + "/status").then(function (r) { return r.json(); }).then(function (j) {
        var w = j.worker || {}, e = q("pill");
        e.setAttribute("data-s", w.state);
        e.textContent = (w.mock ? "mock " : "") + ({ ready: "GPU ready", busy: "GPU busy", loading: "model loading", off: "GPU worker off" }[w.state] || w.state) +
          (j.waiting ? " \u00b7 " + j.waiting + " waiting" : "");
      }, function () { q("pill").textContent = "server not reachable"; });
    }
    function paint() {
      var list = st.arrows.map(function (a) { return { pts: [[a[0], a[1]], [a[2], a[3]]] }; });
      if (st.live) list.push({ pts: [[st.live[0], st.live[1]], [st.live[2], st.live[3]]], cls: "live" });
      drawArrows(svg, list, { w: FW, h: FH });
      var box = q("alist"); box.innerHTML = "";
      if (!st.arrows.length) box.appendChild(h("span", "muted", "none: the model decides"));
      st.arrows.forEach(function (a, i) {
        var c = h("span", "chip arrow-chip"); c.appendChild(document.createTextNode("Arrow " + (i + 1)));
        var f = h("button", null, "\u21c4"); f.type = "button"; f.title = "Flip this arrow"; f.setAttribute("aria-label", "Flip arrow " + (i + 1));
        f.addEventListener("click", function () { st.arrows[i] = [a[2], a[3], a[0], a[1]]; changed(); });
        var x = h("button", null, "\u00d7"); x.type = "button"; x.title = "Remove this arrow"; x.setAttribute("aria-label", "Remove arrow " + (i + 1));
        x.addEventListener("click", function () { st.arrows.splice(i, 1); changed(); });
        c.appendChild(f); c.appendChild(x); box.appendChild(c);
      });
      go.disabled = !st.blob || st.busy;
    }
    function changed() {
      paint();
      if (st.job && !st.busy && !st.stale) { st.stale = true; say("The arrows changed since this video. Press Generate video to run again."); }
    }
    function setPhoto(blob) {
      var done = function (im, w, hh) {
        var sw = w, sh = hh, sx = 0, sy = 0;
        if (w * FH > hh * FW) { sw = Math.round(hh * FW / FH); sx = Math.floor((w - sw) / 2); } else { sh = Math.round(w * FH / FW); sy = Math.floor((hh - sh) / 2); }
        ictx.imageSmoothingQuality = "high";
        ictx.drawImage(im, sx, sy, sw, sh, 0, 0, FW, FH);
        st.blob = blob; st.arrows = []; st.job = null; st.stale = false;
        q("drop").hidden = true; q("dl").hidden = true; q("tl").hidden = true; q("wait").hidden = false; q("wait").textContent = "The video appears here";
        tout.spec = null; tout.img = null; tout.ctx.clearRect(0, 0, tout.c.width, tout.c.height);
        q("incap").textContent = "preview of the crop to 1280 \u00d7 736 (" + w + " \u00d7 " + hh + " uploaded)";
        say("Drag on the photo from where an object was to where it went to draw an arrow (up to four), or press Generate video with none.");
        paint();
      };
      var fail = function () { say("This file could not be read as an image. Use a JPEG, PNG or WebP photo.", true); };
      if (blob.size > 25 * 1048576) return say("The file is larger than 25 MB.", true);
      if (window.createImageBitmap) createImageBitmap(blob, { imageOrientation: "from-image" }).then(function (b) { done(b, b.width, b.height); }, fail);
      else { var im = new Image(); im.onload = function () { done(im, im.naturalWidth, im.naturalHeight); }; im.onerror = fail; im.src = URL.createObjectURL(blob); }
    }

    // arrows: press where the object was, release where it went
    function at(ev) { var r = pad.getBoundingClientRect(); return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))]; }
    pad.addEventListener("pointerdown", function (ev) {
      if (!st.blob || st.busy) return;
      ev.preventDefault();
      if (st.arrows.length >= MAXA) return say("Four arrows at most (the model was trained with up to about four). Remove one to draw another.", true);
      var p = at(ev); st.live = [p[0], p[1], p[0], p[1]];
      try { pad.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    });
    pad.addEventListener("pointermove", function (ev) { if (!st.live) return; var p = at(ev); st.live[2] = p[0]; st.live[3] = p[1]; paint(); });
    function endDrag() {
      if (!st.live) return;
      var a = st.live; st.live = null;
      if (Math.hypot((a[2] - a[0]) * FW, (a[3] - a[1]) * FH) >= MINPX) { st.arrows.push(a); changed(); } else paint();
    }
    pad.addEventListener("pointerup", endDrag);
    pad.addEventListener("pointercancel", function () { st.live = null; paint(); });

    // choosing a photo: file input, drop, or one of the page's own test photos
    $("#try-file").addEventListener("change", function () { if (this.files && this.files[0]) setPhoto(this.files[0]); this.value = ""; });
    pad.addEventListener("dragover", function (ev) { ev.preventDefault(); pad.classList.add("is-over"); });
    pad.addEventListener("dragleave", function () { pad.classList.remove("is-over"); });
    pad.addEventListener("drop", function (ev) {
      ev.preventDefault(); pad.classList.remove("is-over");
      var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (f) setPhoto(f);
    });
    var samples = (M.hero || []).filter(function (e) { return ["crossing", "two-cars", "clock"].indexOf(e.id) >= 0; });
    var sbox = q("samples");
    samples.forEach(function (e) {
      var b = h("button", "chip", e.title); b.type = "button";
      b.addEventListener("click", function () { fetch(e.input.src).then(function (r) { return r.blob(); }).then(setPhoto, function () { say("Could not load that photo.", true); }); });
      sbox.appendChild(b);
    });

    // running a job: upload, then follow its status file through the server
    function finish(ok) { st.busy = false; bar.hidden = true; paint(); pill(); if (!ok) q("wait").textContent = "No video"; }
    function poll() {
      fetch(EP + "/job/" + st.job).then(function (r) { return r.json(); }).then(function (s) {
        if (s.state === "queued") {
          say(s.worker === "loading" ? "The model is still loading on the GPU (about 10 minutes after a start). Your photo is in the queue."
            : s.worker === "off" ? "The GPU worker is not running right now. Your photo waits in the queue."
            : "Waiting in the queue, position " + s.position + ".");
        } else if (s.state === "running") {
          bar.hidden = false; bar.firstElementChild.style.width = Math.round(100 * (s.step || 0) / (s.steps || 50)) + "%";
          say("Sampling: step " + (s.step || 0) + " of " + (s.steps || 50) + ".");
        } else if (s.state === "done") {
          var base = EP + "/job/" + st.job + "/";
          q("wait").hidden = true; q("tl").hidden = false;
          tout.set({ src: base + "result.webp", w: s.sprite.w, h: s.sprite.h, n: s.sprite.n, cols: s.sprite.cols });
          loadImg(base + "input.webp").then(function (im) { ictx.drawImage(im, 0, 0, FW, FH); });
          q("incap").textContent = "the image the model received (1280 \u00d7 736)";
          q("dl").href = base + "result.mkv"; q("dl").hidden = !!s.mock;           // the mock writes no video file q("dl").setAttribute("download", "blur2dynamics_" + st.job + ".mkv");
          var secs = Math.round((Date.now() - st.t0) / 1000);
          q("outcap").textContent = "9 frames \u00b7 " + (s.n_strokes ? s.n_strokes + (s.n_strokes === 1 ? " arrow" : " arrows") : "no arrows") + " \u00b7 seed " + s.seed + " \u00b7 " + secs + " s" + (s.mock ? " \u00b7 MOCK, not a model output" : "");
          say((s.mock ? "This is the mock worker: the frames are a test pattern, not a model output. " : "") + "Done. Flip or redraw an arrow and generate again to compare." +
            (s.arrows_dropped_short ? " " + s.arrows_dropped_short + " arrow(s) shorter than 12 px were ignored." : ""));
          sync.restart(); if (!reduce) sync.playing = true; sync.paint(true);
          return finish(true);
        } else {
          say("The run failed: " + (s.message || s.error || "unknown error") + ".", true);
          return finish(false);
        }
        st.timer = setTimeout(poll, 1000);
      }, function () { st.timer = setTimeout(poll, 3000); });
    }
    go.addEventListener("click", function () {
      if (!st.blob || st.busy) return;
      var seed = Math.max(0, Math.min(99999, parseInt($("#try-seed").value, 10) || 1));
      st.busy = true; st.stale = false; st.t0 = Date.now(); paint();
      q("dl").hidden = true; bar.hidden = false; bar.firstElementChild.style.width = "0%";
      q("wait").hidden = false; q("wait").textContent = "Working\u2026";
      say("Uploading the photo.");
      var arrows = st.arrows.map(function (a) { return a.map(function (v) { return Math.round(v * 10000) / 10000; }); });
      fetch(EP + "/submit?seed=" + seed + "&arrows=" + encodeURIComponent(JSON.stringify(arrows)), { method: "POST", body: st.blob, credentials: "same-origin" })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (!res.ok) throw new Error(res.j.error || "the upload was refused");
          st.job = res.j.job; poll();
        }).catch(function (e) { say("Could not start: " + (e.message || e) + ".", true); finish(false); });
    });
    paint(); pill();
  }

  /* ------------------------------------------------------------ tables (numbers copied from the paper's Tables 1 and 2) */
  var T1_SETS = ["GoPro", "Adobe240", "I2-2000FPS", "RBI (real blur)"];
  var T1 = [
    ["Motion-ETR", "", "25.96 0.171 1.00 25.87 0.160 1.55 27.26 0.230 3.58 24.06 0.250 2.20", "--s---------"],
    ["Animation from Blur", "", "22.67 0.302 2.23 23.58 0.263 2.35 25.28 0.294 4.41 22.49 0.296 4.14", "------------"],
    ["Jin et al.", "", "25.87 0.188 1.61 26.61 0.168 1.77 27.35 0.222 3.83 24.55 0.237 3.47", "------------"],
    ["Tedla et al.", "", "26.23 0.129 1.10 26.81 0.099 1.29 27.60 0.147 2.22 26.34 0.193 1.97", "ss-" + "bss" + "sss" + "s-s"],
    ["Deblur + I2V", "", "25.72 0.130 2.14 26.78 0.093 2.24 26.57 0.164 4.40 24.47 0.192 3.20", "----b-----s-"],
    ["Blur2Dynamics (blind)", "ours", "26.41 0.121 0.57 26.80 0.115 0.69 29.93 0.116 1.58 26.54 0.164 1.09", "bbbs-bbbbbbb"],
    ["With motion guidance, scored in the commanded order", "sep"],
    ["Animation from Blur + true-motion guide", "", "20.64 0.338 1.53 20.90 0.318 1.89 23.81 0.326 3.56 22.55 0.287 3.33", "------------"],
    ["Blur2Dynamics + arrow cues", "ours", "26.71 0.117 0.46 27.14 0.110 0.56 30.26 0.112 1.43 26.63 0.162 1.03", "bbbbbbbbbbbb"],
    ["Not ranked: control, oracle diagnostic and ablations", "sep"],
    ["Blur copy", "plain", "24.46 0.291 2.42 25.70 0.243 2.47 27.00 0.257 4.55 24.00 0.265 3.12", "------------"],
    ["Blur2Dynamics + oracle features", "plain", "27.07 0.104 0.34 27.79 0.097 0.42 31.00 0.092 1.15 27.10 0.136 0.83", "------------"],
    ["Blur2Dynamics, frozen encoder", "plain", "24.38 0.277 2.29 25.25 0.238 2.37 26.98 0.257 4.48 24.14 0.268 3.09", "------------"],
    ["Blur2Dynamics, features zeroed", "plain", "25.17 0.222 1.75 25.84 0.183 1.58 27.78 0.205 3.34 25.17 0.232 2.22", "------------"],
    ["Wan2.2 (finetuned)", "plain", "25.68 0.138 0.88 26.48 0.124 0.69 29.19 0.134 1.74 26.09 0.174 1.09", "------------"]
  ];
  var T2 = [
    ["Wan-Move 14B", "", "58.3% 4.58 33.3% 5.96", "----"],
    ["Tora", "", "35.0% 4.63 22.7% 8.99", "----"],
    ["Go-with-the-Track", "", "93.3% 1.75 65.2% 3.33", "ssss"],
    ["Animation from Blur", "", "83.3% 1.85 27.3% 4.44", "----"],
    ["Blur2Dynamics", "ours", "96.7% 1.27 93.9% 1.64", "bbbb"]
  ];
  var TF = [
    ["Reference rows", "sep"],
    ["Blur copy (the photo repeated)", "plain", "24.46 2.42 25.70 2.47 27.00 4.55 24.00 3.12", "--------"],
    ["Features of the true video (diagnostic)", "plain", "27.07 0.34 27.79 0.42 31.00 1.15 27.10 0.83", "--------"],
    ["Our renderer, features swapped at test time", "sep"],
    ["Frozen V-JEPA reads the blur", "", "24.38 2.29 25.25 2.37 26.98 4.48 24.14 3.09", "--------"],
    ["No features (zeroed)", "", "25.17 1.75 25.84 1.58 27.78 3.34 25.17 2.22", "--------"],
    ["Trained", "sep"],
    ["Wan2.2 finetuned without features", "", "25.68 0.88 26.48 0.69 29.19 1.74 26.09 1.09", "--------"],
    ["Blur2Dynamics (blind)", "ours", "26.41 0.57 26.80 0.69 29.93 1.58 26.54 1.09", "--------"]
  ];
  function table(box, sets, cols, rows, caption) {
    var per = cols.length, t = h("table"), th = h("thead"), r1 = h("tr", "sets"), r2 = h("tr", "cols");
    r1.appendChild(h("th", null, "")); r2.appendChild(h("th", null, "Method"));
    sets.forEach(function (s) { var c = h("th", null, s); c.colSpan = per; r1.appendChild(c); cols.forEach(function (n, k) { r2.appendChild(h("th", k === 0 ? "g" : "", n)); }); });
    th.appendChild(r1); th.appendChild(r2); t.appendChild(th);
    var tb = h("tbody");
    rows.forEach(function (row) {
      var tr = h("tr", row[1]);
      if (row[1] === "sep") { var c = h("td", null, row[0]); c.colSpan = 1 + per * sets.length; tr.appendChild(c); tb.appendChild(tr); return; }
      tr.appendChild(h("td", null, row[0]));
      row[2].split(" ").forEach(function (v, k) {
        var m = row[3].charAt(k), cls = (k % per === 0 ? "g " : "") + (m === "b" ? "best" : m === "s" ? "second" : "");
        tr.appendChild(h("td", cls.trim(), v));
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb); box.appendChild(t);
    box.parentNode.insertBefore(h("p", "table-cap", caption), box.nextSibling);
  }
  function initTables() {
    table($("#table-main"), T1_SETS, ["PSNR↑", "LPIPS↓", "EPE↓"], T1,
      "Held-out comparison, one sampler seed (paper Table 1). EPE: optical-flow end-point error in pixels. Blind rows take the better time order per clip, guided rows the commanded order. RBI is real camera blur. Bold: best; underlined: second best within each ranked block.");
    table($("#table-features"), T1_SETS, ["PSNR\u2191", "EPE\u2193"], TF,
      "Same rows as paper Table 1 (its unranked block and our blind row), PSNR and EPE only; no row here is ranked. The two swap rows reuse our renderer without retraining. Wan2.2 (finetuned) is trained the same way without features.");
    table($("#table-control"), ["Two movers (60 commands)", "One region reversed (66 trials)"], ["Follow↑", "Error↓"], T2,
      "Local control on real held-out clips (paper Table 2): two movers with opposite arrows (30 clips, 60 commands) and one region reversed against the rest (66 trials, 19 recordings). Follow: every commanded part moves as commanded. Error: median track error in pixels to the commanded motion. The other generators receive each arrow as a point track.");
  }

  function boot() {
    initHeader(); initTables();
    if (!window.B2D_MEDIA) { var w = h("p", "note", "The media manifest (media/manifest.js) is missing, so the clips cannot be shown."); $("#stage").appendChild(w); }
    initStage(); initFeatRows(); initPCA(); initBlind(); initControl(); initPeople(); initFeatures(); initFrames(); initSamples();
    initTry();
    if (window.B2DToy) window.__toy = window.B2DToy.mount($("#toy"));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
