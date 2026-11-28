/* DAYDREAM · 小书：带卷页的翻页引擎
 *
 * 书 = 一叠“纸”，每张纸有正面和背面。翻页时，正在翻的这张纸被切成 N 条首尾相接的竖条：
 * 贴书脊的那一条带着整张纸绕书脊转动，后面每条再多弯一点点，纸就微微鼓起一道弧，
 * 像真的纸被手指带起来；正反面另有随角度变化的明暗。
 * 翻完就换回一张普通的平面页面，文字保持清晰。
 */
(function () {
  "use strict";

  var root = document.getElementById("book");
  var faces = window.DAYDREAM_PAGES || [];
  if (!root || !faces.length) return;

  function q(s) { return root.querySelector(s); }
  var clip = q(".bk-clip"), stage = q(".bk-stage");
  var boardL = q(".board-l"), edgeL = q(".edges-l"), edgeR = q(".edges-r");
  var faceL = q(".face-l"), faceU = q(".face-u"), faceT = q(".face-top");
  var overL = q(".over-l"), castL = q(".cast-l"), castR = q(".cast-r");
  var flipEl = q(".bk-flip"), btnPrev = q(".bk-prev"), btnNext = q(".bk-next"), count = q(".bk-count");
  var closeBtn = root.querySelector("[data-book-close]");

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var coarse = window.matchMedia("(pointer: coarse)").matches;
  var low = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;

  var W = 0, single = false, N = 16, DUR = 1350;
  var pos = 0;            // 已经翻过去的纸数：0 = 合着（只见封面）
  var flip = null;        // 正在翻的那张纸
  var strips = [];
  var ptr = null, timer = 0;
  var n = faces.length;

  function easeInOut(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
  function easeOut(u) { return 1 - Math.pow(1 - u, 3); }
  function ghost(html) { return '<div class="pg ghost">' + html + "</div>"; }

  /* ------------------------------------------------------------ 页面内容 */
  function setFace(el, idx) {
    var html = idx >= 0 && idx < n ? faces[idx] : "";
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    el.style.visibility = html ? "visible" : "hidden";
  }
  function canNext() { return single ? pos + 1 < n : 2 * pos + 1 < n; }
  function canBack() { return single ? pos > 0 : pos > 0; }

  // 把左右两页、底下那页、书壳和纸堆厚度摆成当前状态
  function render() {
    var hasL = false, thR = 0, thL = 0, leaves = Math.ceil(n / 2);
    if (single) {
      if (!(flip && flip.dir > 0)) setFace(faceT, pos);
      setFace(faceL, -1);
      setFace(faceU, pos + 1);
      thR = Math.max(0, n - 1 - pos) * 0.45;
      boardL.style.visibility = "hidden";
      edgeL.style.visibility = "hidden";
      edgeR.style.visibility = pos + 1 < n ? "visible" : "hidden";
    } else {
      setFace(faceL, 2 * pos - 1);
      setFace(faceU, 2 * pos + 2);
      if (!(flip && flip.dir > 0)) setFace(faceT, 2 * pos);   // 往后翻时，这页正卷在手里
      hasL = pos >= 1;
      thR = Math.max(0, leaves - pos) * 0.45;
      thL = Math.min(pos, leaves) * 0.45;
      boardL.style.visibility = (hasL || (flip && flip.dir > 0)) ? "visible" : "hidden";
      edgeL.style.visibility = hasL ? "visible" : "hidden";
      edgeR.style.visibility = "visible";
    }
    if (flip && flip.dir > 0) { hasL = true; thL += 0.45; thR = Math.max(0, thR - 0.45); }
    if (flip && flip.dir < 0) { thL = Math.max(0, thL - 0.45); thR += 0.45; }
    root.style.setProperty("--thr", thR.toFixed(1) + "px");
    root.style.setProperty("--thl", thL.toFixed(1) + "px");
    overL.style.visibility = hasL ? "visible" : "hidden";
    count.textContent = single ? (pos === 0 ? "封面" : pos + " / " + (n - 1)) : "";
    btnPrev.toggleAttribute("disabled", !canBack());
    btnNext.toggleAttribute("disabled", !canNext());
  }

  /* ------------------------------------------------------------ 翻页 */
  // 开始翻：dir = 1 往后翻，-1 往回翻
  function begin(dir) {
    if (flip || (dir > 0 ? !canNext() : !canBack())) return false;
    var front, back;
    if (single) {
      var i = dir > 0 ? pos : pos - 1;
      front = faces[i];
      back = ghost(faces[i]);
    } else if (dir > 0) {
      front = faces[2 * pos];
      back = faces[2 * pos + 1];
      setFace(faceU, 2 * pos + 2);
      faceT.style.visibility = "hidden";
    } else {
      front = faces[2 * pos - 2];
      back = faces[2 * pos - 1];
      setFace(faceL, 2 * pos - 3);
    }
    build(front, back);
    flip = { dir: dir, next: pos + dir, R: dir > 0 ? 0 : 180, from: 0, target: 0, t0: 0, dur: 0, ease: easeInOut, drag: false };
    apply(flip.R);
    render();
    return true;
  }

  // 把一张纸切成 N 条：第 i 条是纸面上 [i*w, (i+1)*w] 那一块
  function build(front, back) {
    var w = W / N, parent = flipEl, i;
    flipEl.innerHTML = "";
    strips = [];
    for (i = 0; i < N; i++) {
      var st = document.createElement("div");
      st.className = "strip";
      st.style.width = w.toFixed(3) + "px";
      st.style.left = i ? "100%" : "0";
      st.appendChild(piece("front", front, i, w));
      st.appendChild(piece("back", back, i, w));
      parent.appendChild(st);
      strips.push({ el: st, fw: st.children[0], bw: st.children[1], f: st.children[0].lastChild, b: st.children[1].lastChild, fv: -1, bv: -1, sb: null });
      parent = st;
    }
  }
  // 每一面是一个“只有一条宽”的小窗口（不裁切，所以不会和别的条在空间里穿插），
  // 窗口里放整页内容，平移到这一条对应的位置；背面看到的是镜像
  function piece(kind, html, i, w) {
    var win = document.createElement("div");
    win.className = "win " + kind;
    // 窗口比这一条宽出重叠量（每边 overlap/2）：每块单独渲染时边缘有半透明的抗锯齿边，
    // 让相邻两块多叠一些，这条边就被邻居的实心部分盖住了；重叠处两边内容相同，看不出来
    var overlap = 4, half = overlap / 2;
    win.style.width = (w + overlap).toFixed(3) + "px";
    var c = document.createElement("div");
    c.className = "pgc";
    c.style.left = (kind === "front" ? -i * w - half : W - i * w).toFixed(3) + "px";
    c.innerHTML = html + '<div class="sp"></div>';
    var sh = document.createElement("div");
    sh.className = "sh";
    sh.style.width = w.toFixed(3) + "px";                      // 明暗层只占自己这一条，不在缝上叠两次
    var sp = c.lastChild;                                      // 书脊阴影同理：只占自己这一条
    sp.style.width = w.toFixed(3) + "px";
    sp.style.left = (kind === "front" ? 0 : -w).toFixed(3) + "px";
    if (kind === "back") c.style.transform = "scaleX(-1)";
    win.appendChild(c);
    win.appendChild(sh);
    return win;
  }

  // R = 这张纸转过的角度（0 度躺在右边，180 度躺在左边）
  function apply(R) {
    if (!flip) return;
    flip.R = R;
    var rad = R * Math.PI / 180, lift = Math.sin(rad);
    // 整张纸绕书脊转 R 度：贴书脊的那一条转掉大部分角度，后面每条再多弯一点点，
    // 纸就是一面轻微鼓起的弧。弯曲量在翻到一半时最大，平放时为 0（否则纸会翘出纸面）。
    var bow = 34 * Math.pow(Math.max(0, lift), 0.75);
    var step = bow / (N - 1), i, d, v, cum = 0, showBack;
    for (i = 0; i < N; i++) {
      d = i === 0 ? R - bow / 2 : step;
      cum += d;                                     // 这一条纸累计转过的角度
      strips[i].el.style.transform = "rotateY(" + (-d).toFixed(3) + "deg)";
      // 转过 90° 之后，这一条露出的是背面：直接切换显示哪一面（每条在自己翻过 90° 的那一刻切换）
      showBack = cum >= 90;
      if (showBack !== strips[i].sb) {
        strips[i].sb = showBack;
        strips[i].fw.style.visibility = showBack ? "hidden" : "visible";
        strips[i].bw.style.visibility = showBack ? "visible" : "hidden";
      }
      v = d < 90 ? (d / 90) * (d / 90) * 0.42 : 0;             // 正面：抬起来越来越暗
      if (Math.abs(v - strips[i].fv) > 0.004) { strips[i].fv = v; strips[i].f.style.opacity = v.toFixed(3); }
      v = d > 90 ? (1 - (d - 90) / 90) * 0.34 : 0;             // 背面：刚翻过来时暗，落下时变亮
      if (Math.abs(v - strips[i].bv) > 0.004) { strips[i].bv = v; strips[i].b.style.opacity = v.toFixed(3); }
    }
    castR.style.opacity = R < 90 ? (lift * 0.5).toFixed(3) : "0";   // 纸投在下面那页上的影子
    castL.style.opacity = R > 90 ? (lift * 0.5).toFixed(3) : "0";
  }

  function tick(now) {
    if (!flip || flip.drag) return;
    var u = Math.min(1, (now - flip.t0) / flip.dur);
    apply(flip.from + (flip.target - flip.from) * flip.ease(u));
    if (u >= 1) finish(); else window.requestAnimationFrame(tick);
  }
  function animateTo(target, loose) {
    flip.from = flip.R;
    flip.target = target;
    var dist = Math.abs(target - flip.from);
    if (dist < 0.5) { finish(); return; }
    flip.t0 = performance.now();
    flip.dur = Math.max(260, DUR * dist / 180 * (loose ? 0.8 : 1));
    flip.ease = loose ? easeOut : easeInOut;
    window.requestAnimationFrame(tick);
  }
  function start(dir) {
    if (reduced) {                                   // 减弱动效：不卷页，直接换页
      if (flip || (dir > 0 ? !canNext() : !canBack())) return;
      pos += dir; render(); return;
    }
    if (!begin(dir)) return;
    flip.t0 = performance.now();
    flip.dur = DUR;
    flip.target = dir > 0 ? 180 : 0;
    window.requestAnimationFrame(tick);
  }
  function finish() {
    if (!flip) return;
    flipEl.innerHTML = "";
    strips = [];
    pos = flip.next;
    flip = null;
    castL.style.opacity = "0";
    castR.style.opacity = "0";
    render();
  }

  /* ------------------------------------------------------------ 尺寸 */
  function layout() {
    var vw = window.innerWidth, vh = window.innerHeight;
    single = vw < 700 || (vw < vh && vw < 980);      // 窄屏：一次看一页
    W = single ? Math.min(vw - 40, 400, (vh - 170) * 0.72)
               : Math.min(Math.min(vh - 130, 730) * 0.72, (vw - 150) / 2);
    W = Math.max(210, W);
    root.style.setProperty("--pw", W.toFixed(1) + "px");
    root.style.setProperty("--ph", (W / 0.72).toFixed(1) + "px");
    root.classList.toggle("single", single);
    N = single || coarse || low ? 10 : 16;
    if (flip) finish();
    render();
  }

  /* ------------------------------------------------------------ 操作 */
  clip.addEventListener("pointerdown", function (e) {
    if (flip || e.button) return;
    ptr = { id: e.pointerId, x0: e.clientX, y0: e.clientY, drag: false };
    if (clip.setPointerCapture) { try { clip.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ } }
  });
  clip.addEventListener("pointermove", function (e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    var dx = e.clientX - ptr.x0, dy = e.clientY - ptr.y0;
    if (!ptr.drag) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      if (reduced || !begin(dx < 0 ? 1 : -1)) { ptr = null; return; }
      ptr.drag = true;
      flip.drag = true;
    }
    var r = Math.abs(dx) / (W * 1.5) * 180;          // 手指拖多远，纸就转多少
    apply(flip.dir > 0 ? Math.min(180, r) : Math.max(0, 180 - r));
  });
  function release(e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    var dragged = ptr.drag, x = e.clientX;
    ptr = null;
    if (dragged) {
      flip.drag = false;
      var onward = flip.dir > 0 ? flip.R > 90 : flip.R < 90;   // 翻过一半就翻过去，没过一半就回来
      animateTo(onward ? (flip.dir > 0 ? 180 : 0) : (flip.dir > 0 ? 0 : 180), true);
    } else {
      // 单击：双页时点右页往后、点左页往回；单页时点最左侧往回，其余往后
      var back = single ? x < window.innerWidth / 2 - W / 2 + W * 0.22 : x < window.innerWidth / 2;
      start(back ? -1 : 1);
    }
  }
  clip.addEventListener("pointerup", release);
  clip.addEventListener("pointercancel", function () { ptr = null; });
  clip.addEventListener("dragstart", function (e) { e.preventDefault(); });

  btnNext.addEventListener("click", function () { start(1); });
  btnPrev.addEventListener("click", function () { start(-1); });
  closeBtn.addEventListener("click", function () { close(); });
  root.addEventListener("pointerdown", function (e) {       // 点到书外面：合上
    if (e.target === root) close();
  });
  document.addEventListener("keydown", function (e) {
    if (!api.isOpen || (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) return;
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " " || e.key === "Spacebar") { e.preventDefault(); start(1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); start(-1); }
  });
  window.addEventListener("resize", layout);

  function close() {
    var shade = document.getElementById("shade");
    if (shade) shade.click();                         // 交给外面的面板逻辑统一收尾
  }

  /* ------------------------------------------------------------ 开合 */
  var api = {
    isOpen: false,
    open: function () {
      if (api.isOpen) return;
      api.isOpen = true;
      if (flip) finish();
      pos = 0;
      root.classList.add("open");
      root.setAttribute("aria-hidden", "false");
      layout();
      stage.style.transition = "none";               // 入场：从茶桌上的小书放大成一本大书
      stage.style.transform = "scale(.88)";
      void stage.offsetWidth;
      stage.style.transition = "";
      stage.style.transform = "";
      if (closeBtn) closeBtn.focus({ preventScroll: true });
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {         // 稍等一下，封面自己卷开
        if (api.isOpen && pos === 0) start(1);
      }, reduced ? 0 : 900);
    },
    close: function () {
      if (!api.isOpen) return;
      api.isOpen = false;
      window.clearTimeout(timer);
      if (flip) finish();
      root.classList.remove("open");
      root.setAttribute("aria-hidden", "true");
    }
  };
  window.DAYDREAM_BOOK = api;
})();
