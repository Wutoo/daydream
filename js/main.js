/* DAYDREAM · 互动庭院 交互逻辑
 *
 * 场景 = 一张底图 + 若干可独立响应的图层（数据来自 assets/layers.js）。
 * 每个图层有自己的“深度”：镜头轻微移动时，远的走得少、近的走得多。
 * 所有画面内容在 js/content.js，素材在 assets/，这个文件一般不用改。
 */
(function () {
  "use strict";

  // 出错时写在 <html data-js-error> 上，方便排查，不影响画面
  window.addEventListener("error", function (e) {
    document.documentElement.setAttribute("data-js-error", String(e.message));
  });

  /* ------------------------------------------------------------ 常量 */
  var A = window.DAYDREAM_ASSETS;
  var C = window.DAYDREAM_CONTENT || {};
  var PAD = A.pad, IW = A.w, IH = A.h, PW = IW + PAD * 2, PH = IH + PAD * 2;
  var K = 24;         // 视差强度：镜头偏到头时，深度为 1 的图层移动的场景像素
  var CROP = 0.03;    // 为了铺满屏幕，最多允许裁掉画面边缘的比例
  var LIGHT = { x: 380, y: 250 };                                   // 天光的位置（柳树后的亮处）
  var PHOTO = { x: 978, y: 770, depth: 0.36, rot: -7 };             // 茶桌上拍立得的位置
  var HOVER_LIFT = { book: 1, cup: 1, teapot: 1, cat: 1, chime: 1, bird: 1, dove: 1 };

  function mq(q) { return window.matchMedia(q).matches; }
  var reduced = mq("(prefers-reduced-motion: reduce)");
  var coarse = mq("(pointer: coarse)");
  // 性能较弱的设备：减少动效、粒子和阴影负担
  var low = reduced || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sm(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function el(tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }
  // 射线法：判断点是否在多边形里（p = [x, y, x, y, ...]）
  function pip(x, y, p) {
    var inside = false;
    for (var i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      var xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function near(x, y, p, r) {
    return pip(x, y, p) || pip(x - r, y, p) || pip(x + r, y, p) || pip(x, y - r, p) || pip(x, y + r, p);
  }

  document.body.classList.toggle("reduced", reduced);
  document.body.classList.toggle("low", low);

  /* ------------------------------------------------------------ 状态 */
  var scene = $("scene"), stage = $("stage"), light = $("light"), dust = $("dust");
  var shade = $("shade"), hint = $("hint"), brand = $("brand"), soundBtn = $("sound"), curtain = $("curtain");
  var panels = { photos: $("photoPanel") };

  var view = { w: 0, h: 0, s: 1, cur: 1, rx: 0, ry: 0, pano: false };
  var cam = { lx: 0, ly: 0, tx: 0, ty: 0, px: 0, py: 0, qx: 0, qy: 0 };   // l/t = 细微视角 当前/目标，p/q = 平移 当前/目标
  var pointer = { down: false, id: -1, sx: 0, sy: 0, qx0: 0, qy0: 0, moved: 0 };
  var layers = [], byId = {}, hot = [], anchors = [], patches = [];
  var PATCH_ALWAYS = { dove: 1, bird: 1, chime: 1 };
  var hovered = null, reading = false, readingName = null;
  var ready = false, intro = 0, lastT = 0;
  var lightX = -999, lightY = -999, lightAt = 0;

  /* ------------------------------------------------------------ 搭建场景 */
  function image(src, x, y, w, h, z) {
    var n = el("img", null, stage);
    n.alt = "";
    n.draggable = false;
    n.width = w;
    n.height = h;
    n.style.left = x + "px";
    n.style.top = y + "px";
    n.style.zIndex = z;
    n.src = src;
    return n;
  }
  // 跟着场景一起视差移动的小元素（热气、纸条、拍立得）
  function anchor(n, x, y, depth, z, post) {
    n.style.left = (PAD + x) + "px";
    n.style.top = (PAD + y) + "px";
    n.style.zIndex = z;
    stage.appendChild(n);
    var a = { el: n, depth: depth, post: post || "", tr: "" };
    anchors.push(a);
    return a;
  }
  function drop(n) {
    for (var i = anchors.length - 1; i >= 0; i--) {
      if (anchors[i].el === n) anchors.splice(i, 1);
    }
    if (n.parentNode) n.parentNode.removeChild(n);
  }

  var baseImg = image(A.base, 0, 0, PW, PH, 1);

  A.layers.forEach(function (d) {
    var n = image(d.f, PAD + d.x, PAD + d.y, d.w, d.h, d.z);
    if (d.kind === "patch") n.style.opacity = 0;   // 补底图层平时藏在本体下面
    if (d.origin) n.style.transformOrigin = (d.origin[0] - d.x) + "px " + (d.origin[1] - d.y) + "px";
    var o = {
      d: d, el: n, dx: 0, dy: 0, tr: "", op: 1,
      hover: 0, hoverT: 0, fx: null, fly: null, open: 0,
      next: 0, hopT: -1e9, small: d.hit && d.w < 130 && d.h < 130
    };
    layers.push(o);
    byId[d.id] = o;
    if (d.kind === "patch") { o.pv = 0; patches.push(o); }
    if (d.hit) hot.push(o);
  });

  function steam(x, y, depth) {
    var n = el("div", "steam");
    for (var i = 0; i < 3; i++) el("i", null, n);
    anchor(n, x, y, depth, 19);
    return n;
  }
  var steamCup = steam(823, 508, 0.26);
  var steamPot = steam(1196, 592, 0.33);

  var polaroid = el("div", null);
  polaroid.id = "polaroid";
  polaroid.appendChild(function () { var i = new Image(); i.src = "assets/polaroid.webp"; i.alt = "茶桌上的照片"; i.draggable = false; return i; }());
  var polCaption = el("span", null, polaroid);
  polCaption.textContent = "庭院";
  var pol = anchor(polaroid, PHOTO.x, PHOTO.y, PHOTO.depth, 18);
  pol.hover = 0; pol.hoverT = 0;

  (C.photos || []).forEach(function (p) {
    var f = el("figure", null, $("photos"));
    var im = el("img", null, f);
    im.src = p.src;
    im.alt = p.caption || "";
    im.loading = "lazy";
    var c = el("figcaption", null, f);
    c.textContent = p.caption || "";
  });

  /* ------------------------------------------------------------ 布局 */
  function layout() {
    var w = window.innerWidth, h = window.innerHeight;
    // 优先完整呈现构图：最多裁掉 3% 边缘，再宽就露出底图的柔焦延展边
    var s = Math.max(w / (IW * (1 + CROP)), h / (IH * (1 + CROP)), w / PW, h / PH);
    view.w = w; view.h = h; view.s = s;
    view.rx = Math.max(0, (IW * s - w) / 2);     // 画面比屏幕宽时，允许左右平移的范围
    view.ry = Math.max(0, (IH * s - h) / 2);
    view.pano = view.rx > 80;                     // 竖屏手机：拖动 = 在庭院里左右走动
    cam.qx = clamp(cam.qx, -view.rx, view.rx);
    cam.qy = clamp(cam.qy, -view.ry, view.ry);
    stage.style.width = PW + "px";
    stage.style.height = PH + "px";
    stage.style.marginLeft = (-PW / 2) + "px";
    stage.style.marginTop = (-PH / 2) + "px";
    stage.style.setProperty("--inv", (1 / s).toFixed(4));
    if (ready && !hintDismissed) hint.textContent = view.pano
      ? "左右拖动逛逛庭院 · 点一点小东西"
      : "轻轻拖动看看四周 · 点一点庭院里的小东西";
  }

  /* ------------------------------------------------------------ 每帧更新 */
  function pose(L, now, t) {
    var d = L.d, k = d.kind;
    var dx = cam.lx * K * d.depth, dy = cam.ly * K * 0.8 * d.depth;
    var rot = 0, sx = 1, sy = 1, skew = 0, op = 1;
    var f = L.fx, u = f ? (now - f.t) / 1000 : 0, e;

    if (!reduced) {
      if (k === "person") {                       // 呼吸
        sy = 1 + 0.0045 * Math.sin(t * 1.37);
        sx = 1 + 0.0015 * Math.sin(t * 1.37 - 0.6);
      } else if (k === "dog") {                   // 呼吸 + 点击后开心地抖两下
        var b = 0.004 * Math.sin(t * 2.6);
        if (f) {
          if (u < 1.7) b += 0.014 * Math.sin(u * 12) * (1 - u / 1.7);
          else L.fx = null;
        }
        sx = sy = 1 + b;
      } else if (k === "doghead") {               // 点击后抬头、歪头
        if (f) {
          if (u < 0.5) rot = 5 * sm(u / 0.5);
          else if (u < 1.0) rot = 5 - 8 * sm((u - 0.5) / 0.5);
          else if (u < 1.7) rot = -3 + 3 * sm((u - 1) / 0.7);
          else L.fx = null;
        }
      } else if (k === "cat") {                   // 呼吸 + 点击后伸个懒腰
        var s = 0;
        if (f) {
          if (u < 0.9) s = sm(u / 0.9);
          else if (u < 1.5) s = 1;
          else if (u < 2.7) s = 1 - sm((u - 1.5) / 1.2);
          else L.fx = null;
        }
        var br = Math.sin(t * 1.95) * (1 - s);
        sx = 1 + 0.007 * br + 0.05 * s;
        sy = 1 + 0.011 * br - 0.035 * s;
      } else if (k === "canopy") {                // 柳条随风
        skew = 0.55 * Math.sin(t * 0.42) + 0.3 * Math.sin(t * 0.93 + 1.1);
        dx += 1.2 * Math.sin(t * 0.31);
      } else if (k === "sway") {                  // 花草
        rot = d.amp * Math.sin(t * 0.55 + d.z * 1.7 + d.x * 0.01) + d.amp * 0.5 * Math.sin(t * 1.3 + d.y * 0.02);
      } else if (k === "dove") {                  // 悬飞 + 点击后扑一下翅膀
        dx += 5 * Math.sin(t * 0.5 + d.float * 2.1);
        dy += 4 * Math.sin(t * 0.9 + d.float);
        rot = 1.5 * Math.sin(t * 0.9 + d.float);
        if (f) {
          if (u < 0.8) { dy -= 18 * Math.sin(Math.PI * u / 0.8); rot += 6 * Math.sin(Math.PI * u / 0.8); }
          else L.fx = null;
        }
      } else if (k === "chime") {                 // 轻晃 + 点击后摆动
        rot = 0.9 * Math.sin(t * 0.7);
        if (f) {
          if (u < 5) rot += 9 * Math.sin(u * 3.6) * Math.exp(-u * 0.85);
          else L.fx = null;
        }
      } else if (k === "teapot") {                // 点击后轻轻倾一下壶
        if (f) {
          if (u < 0.6) rot = -7 * sm(u / 0.6);
          else if (u < 1.4) rot = -7;
          else if (u < 2.2) rot = -7 * (1 - sm((u - 1.4) / 0.8));
          else L.fx = null;
        }
      } else if (k === "cup") {                   // 点击后举一举
        if (f) {
          if (u < 0.9) dy -= 5 * Math.sin(Math.PI * u / 0.9);
          else L.fx = null;
        }
      } else if (k === "book") {                  // 面板打开时轻轻浮起
        dy -= 5 * L.open;
        sx = sy = 1 + 0.035 * L.open;
      } else if (k === "bird") {                  // 偶尔跳一下；点击后飞走，过一会儿飞回来
        var fl = L.fly;
        if (fl) {
          u = (now - fl.t) / 1000;
          if (fl.ph === "out") {
            if (u >= 2.4) { fl.ph = "away"; fl.t = now; }
            else {
              e = u / 2.4;
              dx += 660 * e * e; dy += -470 * e + 26 * Math.sin(e * 7);
              sx = sy = 1 - 0.5 * e; rot = -14 * e; op = 1 - sm((e - 0.72) / 0.28);
            }
          } else if (fl.ph === "away") {
            op = 0;
            if (u >= 9) { fl.ph = "in"; fl.t = now; }
          } else if (u >= 1.8) {
            L.fly = null;
          } else {
            e = 1 - u / 1.8;
            dx += 660 * e * e; dy += -470 * e + 26 * Math.sin(e * 7);
            sx = sy = 1 - 0.5 * e; rot = -14 * e; op = sm(1 - e * 1.25);
          }
        } else {
          if (now >= L.next) { L.hopT = now; L.next = now + 6000 + Math.random() * 8000; }
          var hu = (now - L.hopT) / 1000;
          if (hu < 0.55) { dy -= 7 * Math.sin(Math.PI * hu / 0.55); rot = 7 * Math.sin(Math.PI * hu / 0.55); }
        }
      }
    }

    if (L.hover > 0.002) {                        // 鼠标悬停：轻轻抬起
      var lift = (HOVER_LIFT[k] ? 0.032 : 0.012) * L.hover;
      sx *= 1 + lift; sy *= 1 + lift;
    }

    var tr = "translate3d(" + dx.toFixed(2) + "px," + dy.toFixed(2) + "px,0)";
    if (rot) tr += " rotate(" + rot.toFixed(3) + "deg)";
    if (skew) tr += " skewX(" + skew.toFixed(3) + "deg)";
    if (sx !== 1 || sy !== 1) tr += " scale(" + sx.toFixed(4) + "," + sy.toFixed(4) + ")";
    if (tr !== L.tr) { L.el.style.transform = tr; L.tr = tr; }
    if (op !== L.op) { L.el.style.opacity = op; L.op = op; }
    L.dx = dx; L.dy = dy;
  }

  function frame(now) {
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
    lastT = now;
    var t = now / 1000;
    var ka = 1 - Math.exp(-dt * 3.2), kp = 1 - Math.exp(-dt * 5), kh = 1 - Math.exp(-dt * 9);

    var tx = cam.tx, ty = cam.ty;
    if (view.pano) {                              // 竖屏：视角跟着平移位置轻微变化
      tx = view.rx ? -(cam.px / view.rx) * 0.55 : 0;
      ty = cam.ty * 0.5;
    } else if (!reduced && !reading) {            // 没人动的时候，镜头极轻微地呼吸
      tx += 0.05 * Math.sin(t * 0.37);
      ty += 0.04 * Math.sin(t * 0.29 + 1.3);
    }
    if (reading) { tx = 0; ty = 0; }
    cam.lx += (tx - cam.lx) * ka;
    cam.ly += (ty - cam.ly) * ka;
    cam.px += (cam.qx - cam.px) * kp;
    cam.py += (cam.qy - cam.py) * kp;

    if (ready && intro < 1) intro = Math.min(1, intro + dt / 2.8);
    view.cur = view.s * (1 + 0.045 * (1 - sm(intro)));
    stage.style.transform = "translate(" + cam.px.toFixed(2) + "px," + cam.py.toFixed(2) + "px) scale(" + view.cur.toFixed(5) + ")";

    var s = view.cur;
    // 光束位置跟着镜头走；渐变重绘有开销，所以只在移动超过 2px 且间隔 90ms 以上时更新
    var lx = view.w / 2 + cam.px + (LIGHT.x - IW / 2) * s, ly = view.h / 2 + cam.py + (LIGHT.y - IH / 2) * s;
    if (now - lightAt > 90 && (Math.abs(lx - lightX) > 2 || Math.abs(ly - lightY) > 2)) {
      lightAt = now; lightX = lx; lightY = ly;
      light.style.setProperty("--lx", lx.toFixed(1) + "px");
      light.style.setProperty("--ly", ly.toFixed(1) + "px");
    }

    var bookOpen = reading && readingName === "book";
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i];
      L.hover += (L.hoverT - L.hover) * kh;
      if (L.d.kind === "book") L.open += ((bookOpen ? 1 : 0) - L.open) * ka;
      pose(L, now, t);
    }
    // 补底：本体动起来时显示；一直在轻轻活动的小物件（鸽子、小鸟、风铃）常驻
    for (var p = 0; p < patches.length; p++) {
      var Q = patches[p], owner = byId[Q.d.for];
      var want = (owner.fx || owner.fly || PATCH_ALWAYS[owner.d.kind]) ? 1 : 0;
      var v = Q.pv + (want - Q.pv) * kh;
      if (Math.abs(v - Q.pv) > 0.002 || v !== want) {
        Q.pv = v;
        Q.el.style.opacity = v <= 0.004 ? 0 : v.toFixed(3);
      }
    }
    for (var j = 0; j < anchors.length; j++) {
      var a = anchors[j];
      var ax = (cam.lx * K * a.depth).toFixed(2), ay = (cam.ly * K * 0.8 * a.depth).toFixed(2);
      var tr = "translate3d(" + ax + "px," + ay + "px,0)" + a.post;
      if (tr !== a.tr) { a.el.style.transform = tr; a.tr = tr; }
    }
    // 拍立得：悬停时抬起、转正
    pol.hover += (pol.hoverT - pol.hover) * kh;
    var ph = pol.hover, ptr = "translate3d(" + (cam.lx * K * pol.depth).toFixed(2) + "px," +
      (cam.ly * K * 0.8 * pol.depth - 5 * ph).toFixed(2) + "px,0) rotate(" + (PHOTO.rot + 4 * ph).toFixed(3) + "deg) scale(" + (1 + 0.07 * ph).toFixed(4) + ")";
    if (ptr !== pol.tr) { polaroid.style.transform = ptr; pol.tr = ptr; }

    drawDust(t, dt);
    window.requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------ 光尘 */
  var dctx = dust.getContext("2d"), dots = [], dpr = 1, dustTick = 0;
  var sprite = document.createElement("canvas");
  (function () {
    sprite.width = sprite.height = 32;
    var g = sprite.getContext("2d");
    var r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, "rgba(255,244,214,1)");
    r.addColorStop(0.35, "rgba(255,238,200,.55)");
    r.addColorStop(1, "rgba(255,236,196,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
  })();
  function seedDots() {
    dots.length = 0;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    dust.width = Math.round(view.w * dpr);
    dust.height = Math.round(view.h * dpr);
    if (low) return;
    var n = coarse || view.w < 700 ? 14 : 30;
    for (var i = 0; i < n; i++) {
      var z = 0.4 + Math.random() * 1.1;
      dots.push({ x: Math.random(), y: Math.random(), z: z, r: (3 + Math.random() * 7) * z,
                  v: (0.012 + Math.random() * 0.02) * z, ph: Math.random() * 6.28 });
    }
  }
  function drawDust(t, dt) {
    if (!dots.length) return;
    if ((dustTick++ % 2) || reading) return;      // 30fps 足够；面板打开时暂停
    dctx.clearRect(0, 0, dust.width, dust.height);
    var s = view.cur;
    for (var i = 0; i < dots.length; i++) {
      var p = dots[i];
      p.y -= p.v * dt * 2;
      p.x += Math.sin(t * 0.4 + p.ph) * 0.006 * dt * 2;
      if (p.y < -0.03) { p.y = 1.02; p.x = Math.random(); }
      var x = view.w / 2 + cam.px + (p.x * IW - IW / 2) * s + cam.lx * K * p.z * s;
      var y = view.h / 2 + cam.py + (p.y * IH - IH / 2) * s + cam.ly * K * 0.8 * p.z * s;
      var r = p.r * s;
      dctx.globalAlpha = 0.3 + 0.24 * Math.sin(t * 0.9 + p.ph);
      dctx.drawImage(sprite, (x - r) * dpr, (y - r) * dpr, r * 2 * dpr, r * 2 * dpr);
    }
    dctx.globalAlpha = 1;
  }

  /* ------------------------------------------------------------ 点击与悬停 */
  function toImage(cx, cy) {
    var s = view.cur;
    return {
      x: (cx - view.w / 2 - cam.px) / s + IW / 2,
      y: (cy - view.h / 2 - cam.py) / s + IH / 2
    };
  }
  function overPolaroid(p) {
    var x = p.x - cam.lx * K * pol.depth, y = p.y - cam.ly * K * 0.8 * pol.depth;
    return x > PHOTO.x - 6 && x < PHOTO.x + 96 + 6 && y > PHOTO.y - 6 && y < PHOTO.y + 110 + 6;
  }
  function pickAt(cx, cy) {
    var p = toImage(cx, cy);
    var best = null, z = -1;
    if (!byId.bird.fly && overPolaroid(p)) return "photo";
    for (var i = 0; i < hot.length; i++) {
      var L = hot[i], d = L.d;
      if (L.op < 0.5) continue;
      var x = p.x - L.dx, y = p.y - L.dy;
      if ((L.small ? near(x, y, d.hit, 7) : pip(x, y, d.hit)) && d.z > z) { best = d; z = d.z; }
    }
    if (!best) return null;
    return { dog: "dog", doghead: "dog", dove: "dove", dove2: "dove" }[best.kind] || best.kind;
  }
  function setHover(kind) {
    if (kind === hovered) return;
    hovered = kind;
    scene.classList.toggle("hot", !!kind);
    polaroid.classList.toggle("hot", kind === "photo");
    for (var i = 0; i < hot.length; i++) {
      var L = hot[i], k = L.d.kind;
      var on = !!kind && ({ dog: "dog", doghead: "dog", dove: "dove", dove2: "dove" }[k] || k) === kind;
      L.hoverT = on ? 1 : 0;
      L.el.classList.toggle("hot", on);
    }
  }
  function dismissHint() {
    if (hintDismissed) return;
    hintDismissed = true;
    hint.classList.remove("show");
    hint.classList.add("gone");
  }
  function say(lines, x, y, depth) {
    if (!lines || !lines.length) return;
    var n = el("div", "note");
    n.textContent = pick(lines);
    anchor(n, x, y, depth, 40, " translate(-50%,-100%)");
    // 纸条别跑出屏幕：物件太靠边时，把纸条往屏幕里挪
    var s = view.cur, half = n.offsetWidth / 2 * s + 10;
    var lo = Math.min(half, view.w / 2), hi = Math.max(view.w - half, view.w / 2);
    var cx = view.w / 2 + cam.qx + (x - IW / 2) * s + cam.lx * K * depth * s;
    if (cx < lo || cx > hi) {
      x = (clamp(cx, lo, hi) - view.w / 2 - cam.qx) / s + IW / 2;
      n.style.left = (PAD + x) + "px";
    }
    window.setTimeout(function () { drop(n); }, 4200);
  }
  function burst(n) {
    n.classList.remove("burst");
    void n.offsetWidth;
    n.classList.add("burst");
    window.setTimeout(function () { n.classList.remove("burst"); }, 2800);
  }

  function activate(kind) {
    var now = performance.now();
    dismissHint();
    if (kind === "photo") { openPanel("photos"); return; }
    if (kind === "book") { openPanel("book"); return; }
    if (kind === "cup") {
      byId.cup.fx = { t: now };
      burst(steamCup);
      say(C.teaLines, 836, 560, 0.26);
    } else if (kind === "teapot") {
      byId.teapot.fx = { t: now };
      burst(steamPot);
      say(C.teaLines, 1300, 612, 0.33);
    } else if (kind === "cat") {
      byId.cat.fx = { t: now };
      say(C.catLines, 150, 744, 0.45);
    } else if (kind === "dog") {
      byId.dog.fx = { t: now };
      byId.doghead.fx = { t: now };
    } else if (kind === "chime") {
      byId.chime.fx = { t: now };
      ringChime(3);
    } else if (kind === "bird") {
      if (!byId.bird.fly) byId.bird.fly = { ph: "out", t: now };
    } else if (kind === "dove") {
      var p = toImagePointer();
      var target = nearestDove(p);
      target.fx = { t: now };
    }
  }
  // 两只白鸽共用一种行为：找离点击位置近的那只
  var pointerNow = { x: 0, y: 0 };
  function toImagePointer() { return toImage(pointerNow.x, pointerNow.y); }
  function nearestDove(p) {
    var a = byId.dove, b = byId.dove2;
    var da = Math.hypot(p.x - 1272 - a.dx, p.y - 68 - a.dy), db = Math.hypot(p.x - 1044 - b.dx, p.y - 123 - b.dy);
    return da <= db ? a : b;
  }

  scene.addEventListener("pointerdown", function (e) {
    if (reading) return;
    pointer.down = true;
    pointer.id = e.pointerId;
    pointer.sx = e.clientX;
    pointer.sy = e.clientY;
    pointer.moved = 0;
    pointer.qx0 = cam.qx;
    pointer.qy0 = cam.qy;
    scene.classList.add("dragging");
    if (scene.setPointerCapture) {
      try { scene.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    }
  });
  scene.addEventListener("pointermove", function (e) {
    pointerNow.x = e.clientX;
    pointerNow.y = e.clientY;
    if (pointer.down && e.pointerId === pointer.id) {
      var dx = e.clientX - pointer.sx, dy = e.clientY - pointer.sy;
      pointer.moved = Math.max(pointer.moved, Math.hypot(dx, dy));
      if (view.pano) {
        cam.qx = clamp(pointer.qx0 + dx, -view.rx, view.rx);
        cam.qy = clamp(pointer.qy0 + dy * 0.6, -view.ry, view.ry);
        cam.ty = clamp(dy / 150, -1, 1);
      } else {
        cam.tx = clamp(dx / 110, -1, 1);
        cam.ty = clamp(dy / 150, -1, 1);
      }
    } else if (!coarse && !reading) {
      setHover(pickAt(e.clientX, e.clientY));
      if (!view.pano) {                           // 鼠标移动时，视角非常轻地跟着走
        cam.tx = ((e.clientX / view.w) - 0.5) * 0.84;
        cam.ty = ((e.clientY / view.h) - 0.5) * 0.6;
      }
    }
  });
  function release(e) {
    if (!pointer.down || e.pointerId !== pointer.id) return;
    pointer.down = false;
    scene.classList.remove("dragging");
    if (pointer.moved < 7) {
      var kind = pickAt(e.clientX, e.clientY);
      if (kind) activate(kind);
    } else {
      dismissHint();
    }
    if (view.pano) {
      cam.ty = 0;
    } else if (coarse) {
      cam.tx = 0; cam.ty = 0;
    } else {
      var h = pickAt(e.clientX, e.clientY);
      setHover(h);
      cam.tx = ((e.clientX / view.w) - 0.5) * 0.84;
      cam.ty = ((e.clientY / view.h) - 0.5) * 0.6;
    }
  }
  scene.addEventListener("pointerup", release);
  scene.addEventListener("pointercancel", function () {
    pointer.down = false;
    scene.classList.remove("dragging");
    if (!view.pano) { cam.tx = 0; cam.ty = 0; }
  });
  scene.addEventListener("pointerleave", function () {
    if (!pointer.down && !view.pano) { cam.tx = 0; cam.ty = 0; }
    setHover(null);
  });

  /* ------------------------------------------------------------ 面板开关 */
  function openPanel(name) {
    var p = panels[name];
    if (reading || (!p && name !== "book")) return;
    reading = true;
    readingName = name;
    dismissHint();
    document.body.classList.add("reading");
    shade.hidden = false;
    void shade.offsetWidth;                       // 先显示再淡入
    shade.classList.add("show");
    if (name === "book") { window.DAYDREAM_BOOK.open(); return; }   // 小书有自己的一套翻页
    p.classList.add("open");
    p.setAttribute("aria-hidden", "false");
    var body = p.querySelector(".paper-body");
    if (body) body.scrollTop = 0;
    var close = p.querySelector(".close");
    if (close) close.focus({ preventScroll: true });
  }
  function closePanel() {
    if (!reading) return;
    if (window.DAYDREAM_BOOK) window.DAYDREAM_BOOK.close();
    reading = false;
    readingName = null;
    shade.classList.remove("show");
    Object.keys(panels).forEach(function (k) {
      panels[k].classList.remove("open");
      panels[k].setAttribute("aria-hidden", "true");
    });
    window.setTimeout(function () {
      if (!reading) { shade.hidden = true; document.body.classList.remove("reading"); }
    }, 480);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  shade.addEventListener("click", closePanel);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" || e.key === "Esc") closePanel();
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-close]"), function (b) {
    b.addEventListener("click", closePanel);
  });

  /* ------------------------------------------------------------ 声音（默认关闭） */
  var audio = { ctx: null, master: null, on: false, timer: 0 };
  function audioInit() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    var ctx = new AC();
    var master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // 风：很轻的棕噪声，音量随时间缓慢起伏
    var len = Math.floor(ctx.sampleRate * 3), buf = ctx.createBuffer(1, len, ctx.sampleRate), ch = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; ch[i] = last * 2.6; }
    var src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    var lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 420;
    var wind = ctx.createGain();
    wind.gain.value = 0.5;
    var lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    var lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.3;
    lfo.connect(lfoGain); lfoGain.connect(wind.gain);
    src.connect(lp); lp.connect(wind); wind.connect(master);
    src.start(); lfo.start();

    audio.ctx = ctx;
    audio.master = master;
    return true;
  }
  function bell(f, when, v) {
    var ctx = audio.ctx;
    [[1, 1], [2.76, 0.22], [5.4, 0.06]].forEach(function (p) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f * p[0];
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(v * p[1], when + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.5 + 2.2 / p[0]);
      o.connect(g); g.connect(audio.master);
      o.start(when); o.stop(when + 3);
    });
  }
  function ringChime(n) {
    if (!audio.on || !audio.ctx) return;
    var notes = [1046.5, 1174.66, 1318.51, 1567.98, 1760], t = audio.ctx.currentTime + 0.02;
    for (var i = 0; i < n; i++) bell(pick(notes), t + i * 0.27 + Math.random() * 0.08, 0.1);
  }
  function scheduleChime() {
    window.clearTimeout(audio.timer);
    if (!audio.on) return;
    audio.timer = window.setTimeout(function () {
      if (audio.on) { ringChime(1 + (Math.random() < 0.4 ? 1 : 0)); scheduleChime(); }
    }, 9000 + Math.random() * 14000);
  }
  soundBtn.addEventListener("click", function () {
    if (!audio.ctx && !audioInit()) return;
    audio.ctx.resume();
    audio.on = !audio.on;
    var t = audio.ctx.currentTime;
    audio.master.gain.cancelScheduledValues(t);
    audio.master.gain.setTargetAtTime(audio.on ? 0.5 : 0, t, 0.6);
    soundBtn.classList.toggle("on", audio.on);
    soundBtn.setAttribute("aria-pressed", audio.on ? "true" : "false");
    soundBtn.setAttribute("aria-label", audio.on ? "关闭声音" : "打开声音");
    if (audio.on) { ringChime(2); scheduleChime(); }
  });

  /* ------------------------------------------------------------ 启动 */
  var hintDismissed = false;
  function begin() {
    if (ready) return;
    ready = true;
    curtain.classList.add("lift");
    window.setTimeout(function () {
      if (hintDismissed) return;
      hint.textContent = view.pano ? "左右拖动逛逛庭院 · 点一点小东西" : "轻轻拖动看看四周 · 点一点庭院里的小东西";
      hint.classList.add("show");
    }, 1500);
    window.setTimeout(function () { brand.classList.add("quiet"); }, 7000);
    window.setTimeout(function () { if (!hintDismissed) { hintDismissed = true; hint.classList.add("gone"); } }, 12000);
  }
  baseImg.complete ? begin() : (baseImg.onload = begin);
  window.setTimeout(begin, 3000);                 // 图片加载特别慢时也不让观众一直等着

  window.addEventListener("resize", function () { layout(); seedDots(); });
  layout();
  seedDots();
  byId.bird.next = performance.now() + 5000 + Math.random() * 4000;
  window.requestAnimationFrame(frame);
})();
