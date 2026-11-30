(() => {
  const html = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const hasIO = "IntersectionObserver" in window;

  // If any part of this throws, drop back to the finished, unanimated page.
  const run = (fn) => {
    try { fn(); } catch (err) { html.classList.remove("js"); console.error(err); }
  };

  // Fonts first, then the headline wipes in.
  let ready = false;
  const whenReady = [];
  const go = () => {
    if (ready) return;
    ready = true;
    html.classList.add("is-ready");
    whenReady.forEach((fn) => fn());
  };
  const fail = setTimeout(go, 1400);
  const fonts = document.fonts && document.fonts.load
    ? Promise.all([document.fonts.load('500 1em "Geist"'), document.fonts.load('400 1em "Geist"')])
    : Promise.resolve();
  fonts.then(() => { clearTimeout(fail); go(); }, go);

  // The header frosts over once the page has moved under it.
  run(() => {
    if (!hasIO) { html.classList.add("is-scrolled"); return; }
    const top = document.createElement("div");
    top.setAttribute("aria-hidden", "true");
    top.style.cssText = "position:absolute;top:0;left:0;width:1px;height:28px;pointer-events:none";
    document.body.prepend(top);
    new IntersectionObserver(([entry]) => {
      html.classList.toggle("is-scrolled", !entry.isIntersecting);
    }).observe(top);
  });

  // The contour field. One engine draws it wherever a scene asks for it: behind the hero, where
  // the lens shows it heavy inside a frame, and behind the footer, where it cuts through the
  // wordmark. It bulges toward the pointer.
  const CELL = 12;
  // Every weight shares these levels, so each thin line runs on as a heavy one.
  const STEP = 0.036;
  const INK = "#f1f1f1";
  const GROUND = "#121212";
  const PUSH = 0.1, REACH = 150;

  function hash(x, y, z) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const sm = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  function noise(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = sm(x - xi), yf = sm(y - yi), zf = sm(z - zi);
    const n0 = lerp(
      lerp(hash(xi, yi, zi), hash(xi + 1, yi, zi), xf),
      lerp(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), xf), yf);
    const n1 = lerp(
      lerp(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), xf),
      lerp(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), xf), yf);
    return lerp(n0, n1, zf);
  }
  // Noise laid over a steady slope: the slope keeps the lines running in bands, like the mark,
  // and letting it sink with time makes them travel.
  function field(px, py, t) {
    return 0.8 * noise(px * 0.0026, py * 0.0032, t) + 0.2 * noise(px * 0.006 + 11, py * 0.007 + 5, t * 1.4 + 3)
      + px * 0.00036 + py * 0.00044 - t * 0.09;
  }

  // edges: 0 top, 1 right, 2 bottom, 3 left
  const SEG = {
    1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[0, 1]], 5: [[0, 3], [2, 1]],
    6: [[0, 2]], 7: [[0, 3]], 8: [[0, 3]], 9: [[0, 2]], 10: [[0, 1], [3, 2]],
    11: [[0, 1]], 12: [[3, 1]], 13: [[2, 1]], 14: [[3, 2]],
  };

  // A scene has layout(g, place), run whenever the canvas is measured, and paint(g, k), run every
  // frame, where k is how far the opening wipe has travelled from 0 to 1. A scene can set origin
  // to look at a different part of the field.
  function contour(canvas, scene) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const host = canvas.parentElement;
    const [ox, oy] = scene.origin || [0, 0];
    const g = { ctx, W: 0, H: 0 };
    const pt = [[0, 0], [0, 0], [0, 0], [0, 0]];
    const bump = { x: 0, y: 0, a: 0 };
    let cols = 0, rows = 0, vals;

    // Layout offsets, not client rects: these ignore the scroll-driven transforms.
    const place = (node) => {
      if (!node || !node.offsetWidth) return null;
      let x = 0, y = 0;
      for (let el = node; el && el !== host; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
      return { x, y, w: node.offsetWidth, h: node.offsetHeight };
    };

    function measure() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      g.W = host.clientWidth;
      g.H = host.clientHeight;
      canvas.width = Math.round(g.W * dpr);
      canvas.height = Math.round(g.H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(g.W / CELL) + 1;
      rows = Math.ceil(g.H / CELL) + 1;
      vals = new Float32Array(cols * rows);
      scene.layout(g, place);
    }

    // Stroke one contour every STEP of height, all in a single path. Pass a box to trace only
    // there, and a spacing above 1 to keep only every second or third line.
    g.trace = (box, spacing = 1) => {
      const step = STEP * spacing;
      const x0 = box ? Math.max(0, Math.floor(box.x / CELL) - 1) : 0;
      const y0 = box ? Math.max(0, Math.floor(box.y / CELL) - 1) : 0;
      const x1 = box ? Math.min(cols - 1, Math.ceil((box.x + box.w) / CELL) + 1) : cols - 1;
      const y1 = box ? Math.min(rows - 1, Math.ceil((box.y + box.h) / CELL) + 1) : rows - 1;
      ctx.beginPath();
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const a = vals[y * cols + x], b = vals[y * cols + x + 1];
          const c = vals[(y + 1) * cols + x + 1], d = vals[(y + 1) * cols + x];
          const top = Math.floor(Math.max(a, b, c, d) / step);
          for (let n = Math.ceil(Math.min(a, b, c, d) / step); n <= top; n++) {
            const L = n * step;
            const idx = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0);
            if (!idx || idx === 15) continue;
            const px = x * CELL, py = y * CELL;
            pt[0][0] = px + CELL * ((L - a) / (b - a)); pt[0][1] = py;
            pt[1][0] = px + CELL; pt[1][1] = py + CELL * ((L - b) / (c - b));
            pt[2][0] = px + CELL * ((L - d) / (c - d)); pt[2][1] = py + CELL;
            pt[3][0] = px; pt[3][1] = py + CELL * ((L - a) / (d - a));
            for (const [e0, e1] of SEG[idx]) {
              ctx.moveTo(pt[e0][0], pt[e0][1]);
              ctx.lineTo(pt[e1][0], pt[e1][1]);
            }
          }
        }
      }
      ctx.stroke();
    };

    function draw(t, k) {
      const inv = 1 / (2 * REACH * REACH);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          let v = field(x * CELL + ox, y * CELL + oy, t);
          if (bump.a > 0.002) {
            const dx = x * CELL - bump.x, dy = y * CELL - bump.y;
            v += bump.a * Math.exp(-(dx * dx + dy * dy) * inv);
          }
          vals[y * cols + x] = v;
        }
      }
      ctx.clearRect(0, 0, g.W, g.H);
      if (k > 0) scene.paint(g, k);
    }

    measure();

    if (reduce) {
      const still = () => { measure(); draw(0.3, 1); };
      draw(0.3, 1);
      if ("ResizeObserver" in window) new ResizeObserver(still).observe(host);
      return { open() {}, refresh: still };
    }

    const ptr = { x: 0, y: 0, on: false };
    const ease = (p) => (p < 0.5 ? 8 * p * p * p * p : 1 - Math.pow(-2 * p + 2, 4) / 2);
    let raf = 0, visible = true, openedAt = Infinity;

    function frame(now) {
      raf = requestAnimationFrame(frame);
      bump.x += (ptr.x - bump.x) * 0.09;
      bump.y += (ptr.y - bump.y) * 0.09;
      bump.a += ((ptr.on ? PUSH : 0) - bump.a) * 0.06;
      draw(0.3 + now / 24000, ease(Math.min(1, Math.max(0, (now - openedAt) / 1300))));
    }
    const sync = () => {
      const want = visible && !document.hidden;
      if (want && !raf) raf = requestAnimationFrame(frame);
      if (!want && raf) { cancelAnimationFrame(raf); raf = 0; }
    };

    if ("ResizeObserver" in window) new ResizeObserver(measure).observe(host);
    if (hasIO) {
      new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(host);
    }
    document.addEventListener("visibilitychange", sync);

    if (fine) {
      host.addEventListener("pointermove", (e) => {
        const r = host.getBoundingClientRect();
        ptr.x = e.clientX - r.left;
        ptr.y = e.clientY - r.top;
        if (!ptr.on && bump.a < 0.01) { bump.x = ptr.x; bump.y = ptr.y; }
        ptr.on = true;
      }, { passive: true });
      host.addEventListener("pointerleave", () => { ptr.on = false; });
    }

    sync();
    return {
      open() { if (openedAt === Infinity) openedAt = performance.now() + 200; },
      refresh: measure,
    };
  }

  // Hero: the field runs thin across the section and heavy inside the lens. The mark, alive.
  run(() => {
    const canvas = document.querySelector(".hero canvas.contour");
    if (!canvas) return;
    const hero = canvas.parentElement;
    const lensEl = hero.querySelector(".lens");
    const copyEl = hero.querySelector(".hero-copy");
    let lens = null, copy = null;

    const scene = contour(canvas, {
      layout(g, place) {
        lens = place(lensEl);
        copy = place(copyEl);
      },
      paint({ ctx, W, H, trace }, k) {
        ctx.save();
        if (lens) {
          ctx.beginPath();
          ctx.rect(0, 0, W, H);
          ctx.rect(lens.x, lens.y, lens.w, lens.w);
          ctx.clip("evenodd");
        }
        ctx.globalAlpha = k;
        ctx.lineWidth = 1;
        ctx.lineCap = "butt";
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        trace();
        if (copy) {
          // Thin the field out behind the copy so the words sit on clear ground.
          const cx = copy.x + copy.w / 2, cy = copy.y + copy.h / 2;
          const reach = Math.hypot(copy.w, copy.h) * 0.85;
          const fade = ctx.createRadialGradient(cx, cy, reach * 0.3, cx, cy, reach);
          fade.addColorStop(0, "rgba(0,0,0,0.8)");
          fade.addColorStop(1, "rgba(0,0,0,0)");
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = "destination-out";
          ctx.fillStyle = fade;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.restore();
        if (!lens) return;

        const f = Math.max(3, lens.w * 0.017);
        const inner = lens.w - f;
        ctx.save();
        ctx.beginPath();
        ctx.rect(lens.x - 1, lens.y - 1, (lens.w + 2) * k, lens.w + 2);
        ctx.clip();
        ctx.strokeStyle = INK;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.lineWidth = f;
        ctx.save();
        ctx.beginPath();
        ctx.rect(lens.x + f / 2, lens.y + f / 2, inner, inner);
        ctx.clip();
        trace({ x: lens.x, y: lens.y, w: lens.w, h: lens.w });
        ctx.restore();
        ctx.strokeRect(lens.x + f / 2, lens.y + f / 2, inner, inner);
        ctx.restore();
      },
    });
    if (!scene) return;
    if (lensEl) lensEl.classList.add("live");
    if (ready) scene.open(); else whenReady.push(scene.open);
  });

  // Footer: the site's name set as wide as the page, with the field cutting through the letters.
  run(() => {
    const canvas = document.querySelector(".site-foot canvas.contour");
    const markEl = document.querySelector(".foot-mark");
    if (!canvas || !markEl) return;
    const foot = canvas.parentElement;
    const text = markEl.textContent.trim();
    let box = null, size = 0, inset = 0;

    const setType = (ctx, px) => {
      ctx.font = `500 ${px}px Geist, ui-sans-serif, system-ui, sans-serif`;
      if ("letterSpacing" in ctx) ctx.letterSpacing = `${-0.06 * px}px`;
      ctx.textBaseline = "alphabetic";
    };

    const scene = contour(canvas, {
      origin: [4200, 900],
      layout({ ctx }, place) {
        box = place(markEl);
        if (!box) return;
        // Size the type so its ink runs exactly from one gutter to the other.
        setType(ctx, 100);
        const m = ctx.measureText(text);
        size = (box.w / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight)) * 100;
        inset = (m.actualBoundingBoxLeft * size) / 100;
        const rise = Math.ceil((m.actualBoundingBoxAscent * size) / 100);
        markEl.style.fontSize = `${size}px`;
        markEl.style.height = `${rise}px`;
        box.h = rise;
      },
      paint({ ctx, W, H, trace }, k) {
        if (!box) return;
        const base = box.y + box.h;
        ctx.save();
        ctx.beginPath();
        ctx.rect(box.x - 2, 0, (box.w + 4) * k, H);
        ctx.clip();
        setType(ctx, size);
        ctx.fillStyle = INK;
        ctx.fillText(text, box.x + inset, base);
        // Only where the letters are: the same contours, cut out of them.
        ctx.globalCompositeOperation = "source-atop";
        ctx.strokeStyle = GROUND;
        ctx.lineWidth = Math.max(2, size * 0.011);
        ctx.lineCap = "round";
        trace({ x: box.x, y: box.y, w: box.w, h: box.h }, 2);
        ctx.restore();

        // Behind the letters: the thin field, fading out toward the links above.
        ctx.save();
        ctx.globalCompositeOperation = "destination-over";
        ctx.globalAlpha = k;
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        trace();
        ctx.restore();
        ctx.save();
        const fade = ctx.createLinearGradient(0, 0, 0, box.y);
        fade.addColorStop(0, "rgba(0,0,0,1)");
        fade.addColorStop(0.55, "rgba(0,0,0,0.85)");
        fade.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, W, box.y);
        ctx.restore();
      },
    });
    if (!scene) return;
    markEl.classList.add("live");

    // Geist changes the measurements, so lay out again once it has loaded.
    if (ready) scene.refresh(); else whenReady.push(scene.refresh);
    if (!hasIO) { scene.open(); return; }
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      if (ready) scene.open(); else whenReady.push(scene.open);
    }, { threshold: 0.4 });
    io.observe(foot);
  });

  // Sections come in as they scroll into view.
  run(() => {
    const soft = [...document.querySelectorAll(".reveal, .wipe")];
    const held = [...document.querySelectorAll(".pitch, .shot, .statement")];
    if (reduce || !hasIO) {
      [...soft, ...held].forEach((el) => el.classList.add("in"));
      return;
    }
    const watch = (els, options) => {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        });
      }, options);
      els.forEach((el) => io.observe(el));
    };
    watch(soft, { rootMargin: "0px 0px -10% 0px", threshold: 0.15 });
    // These tell a small story, so wait until most of the element is on screen.
    watch(held, { threshold: 0.55 });
  });

  // Numbers count up to the value the build wrote into the page.
  run(() => {
    if (reduce || !hasIO) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        const el = entry.target;
        const final = el.textContent;
        const raw = final.trim().replace(/,/g, "");
        const end = Number(raw);
        if (!raw || !Number.isFinite(end)) return;
        const places = (raw.split(".")[1] || "").length;
        const show = (n) => n.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });
        el.style.minWidth = el.getBoundingClientRect().width + "px";
        const start = performance.now();
        const span = 1500;
        const tick = (now) => {
          const p = Math.min(1, (now - start) / span);
          if (p < 1) {
            el.textContent = show(end * (1 - Math.pow(1 - p, 4)));
            requestAnimationFrame(tick);
          } else {
            el.textContent = final;
            el.style.minWidth = "";
          }
        };
        requestAnimationFrame(tick);
      });
    }, { rootMargin: "0px 0px -10% 0px", threshold: 0.6 });
    document.querySelectorAll("[data-count]").forEach((el) => io.observe(el));
  });

  // Split the statement into words so they can light up one at a time.
  run(() => {
    const p = document.querySelector(".statement");
    if (!p || reduce) return;
    let i = 0;
    const lit = (el) => { el.classList.add("w"); el.style.setProperty("--i", i++); return el; };
    [...p.childNodes].forEach((node) => {
      // The mark, or a phrase that must not break: light it as one piece.
      if (node.nodeType === 1) { lit(node); return; }
      if (node.nodeType !== 3) return;
      const piece = document.createDocumentFragment();
      node.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (!part.trim()) { piece.append(" "); return; }
        const span = document.createElement("span");
        span.textContent = part;
        piece.append(lit(span));
      });
      node.replaceWith(piece);
    });
    p.classList.add("split");
  });

  // Tell the terminal frame where the pointer is, for the light on its edge.
  run(() => {
    if (!fine) return;
    document.querySelectorAll(".shot").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      }, { passive: true });
    });
  });

  // Legal pages: mark the section being read in the table of contents.
  run(() => {
    const links = [...document.querySelectorAll(".toc a")];
    if (!links.length || !hasIO) return;
    const heads = links.map((a) => document.getElementById(a.hash.slice(1)));
    if (heads.some((h) => !h)) return;
    const set = (i) => links.forEach((a, n) => {
      if (n === i) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
    // The section being read is the last heading above a line 38% down the screen.
    // The observer only tells us when a heading crosses that line.
    const mark = () => {
      const line = window.innerHeight * 0.38 + 1;
      let current = 0;
      heads.forEach((h, i) => { if (h.getBoundingClientRect().top <= line) current = i; });
      set(current);
    };
    const io = new IntersectionObserver(mark, { rootMargin: "0px 0px -62% 0px" });
    heads.forEach((h) => io.observe(h));
  });
})();
