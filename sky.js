/**
 * Easter egg: crack the night.
 *
 * Click empty background once and a hairline crack appears; twice, a bigger one.
 * The third time the night shatters, its black shards fall away into a bright sky
 * with clouds and floating islands, and the flecks that are left fly off as boids.
 * "Patch the night" (or Esc) puts it back.
 */
(() => {
    'use strict';

    // Clicks on anything interactive, or on a card, never count as "background".
    const NOT_BACKGROUND = 'a, button, input, textarea, select, label, summary, [role="button"], nav, ' +
        '.case-card, .archive-item, .skill-category, .thesis, .sky-patch';
    const NIGHT = '#0a0a0a';
    const MAX_BOIDS = 160;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    let W = window.innerWidth;
    let H = window.innerHeight;
    let clicks = 0;
    let broken = false;
    let rafId = 0;
    const pointer = { x: -9999, y: -9999 };

    const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

    function layer(cls) {
        const c = document.createElement('canvas');
        c.className = 'egg-layer ' + cls;
        c.setAttribute('aria-hidden', 'true');
        document.body.prepend(c);
        return c;
    }

    function fit(canvas) {
        const d = dpr();
        canvas.width = Math.round(W * d);
        canvas.height = Math.round(H * d);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(d, 0, 0, d, 0, 0);
        return ctx;
    }

    // Small seeded RNG, so the sky looks the same every time it's revealed.
    function rng(seed) {
        return () => {
            seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /* ------------------------------------------------------------------
       Cracks
       ------------------------------------------------------------------ */

    const crackCanvas = layer('egg-cracks');
    let crackCtx = fit(crackCanvas);
    let cracks = [];
    let crackRaf = 0;

    function makeCrack(x, y, scale) {
        const segs = [];
        const branches = 5 + Math.floor(Math.random() * 3);
        const base = Math.random() * Math.PI * 2;

        function grow(px, py, a, len, w, depth) {
            let travelled = 0;
            while (travelled < len) {
                const step = 4 + Math.random() * 6;
                a += (Math.random() - 0.5) * 0.7;
                const nx = px + Math.cos(a) * step;
                const ny = py + Math.sin(a) * step;
                segs.push({
                    x1: px, y1: py, x2: nx, y2: ny,
                    w: Math.max(0.5, w * (1 - travelled / len)),
                    d: Math.hypot(nx - x, ny - y),
                });
                px = nx; py = ny; travelled += step;
                if (depth < 2 && Math.random() < 0.2) {
                    const turn = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6);
                    grow(px, py, a + turn, (len - travelled) * 0.6, w * 0.6, depth + 1);
                }
            }
        }

        for (let b = 0; b < branches; b++) {
            const a = base + b * (Math.PI * 2 / branches) + (Math.random() - 0.5) * 0.6;
            grow(x, y, a, (18 + Math.random() * 26) * scale, 1.3, 0);
        }
        return { x, y, segs, born: performance.now(), reach: Math.max(...segs.map(s => s.d)) };
    }

    function drawCracks(now) {
        crackCtx.clearRect(0, 0, W, H);
        let growing = false;
        for (const c of cracks) {
            const p = reduceMotion.matches ? 1 : Math.min(1, (now - c.born) / 260);
            if (p < 1) growing = true;
            const limit = p * c.reach;

            // Impact pit.
            crackCtx.fillStyle = 'rgba(230, 230, 235, 0.35)';
            crackCtx.beginPath();
            crackCtx.arc(c.x, c.y, 1.6, 0, Math.PI * 2);
            crackCtx.fill();

            crackCtx.lineCap = 'round';
            for (const s of c.segs) {
                if (s.d > limit) continue;
                // A dark offset under a pale line reads as a fracture with depth.
                crackCtx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
                crackCtx.lineWidth = s.w + 1;
                crackCtx.beginPath();
                crackCtx.moveTo(s.x1 + 0.6, s.y1 + 0.8);
                crackCtx.lineTo(s.x2 + 0.6, s.y2 + 0.8);
                crackCtx.stroke();
                crackCtx.strokeStyle = 'rgba(215, 218, 228, 0.6)';
                crackCtx.lineWidth = s.w;
                crackCtx.beginPath();
                crackCtx.moveTo(s.x1, s.y1);
                crackCtx.lineTo(s.x2, s.y2);
                crackCtx.stroke();
            }
        }
        crackRaf = growing ? requestAnimationFrame(drawCracks) : 0;
    }

    function addCrack(x, y, n) {
        cracks.push(makeCrack(x, y, n === 1 ? 1 : 1.6));
        if (!crackRaf) crackRaf = requestAnimationFrame(drawCracks);
    }

    /* ------------------------------------------------------------------
       Sky: gradient, drifting clouds, floating islands
       ------------------------------------------------------------------ */

    const skyCanvas = layer('egg-sky');
    let skyCtx = fit(skyCanvas);
    let backdrop = null;   // cached gradient + sun
    let clouds = [];
    let islands = [];

    function offscreen(w, h) {
        const c = document.createElement('canvas');
        const d = dpr();
        c.width = Math.max(1, Math.ceil(w * d));
        c.height = Math.max(1, Math.ceil(h * d));
        const ctx = c.getContext('2d');
        ctx.setTransform(d, 0, 0, d, 0, 0);
        return { c, ctx, w, h };
    }

    // Blend a colour toward the sky's haze, for distance.
    function haze(rgb, amount) {
        const sky = [150, 200, 245];
        const m = rgb.map((v, i) => Math.round(v + (sky[i] - v) * amount));
        return `rgb(${m[0]}, ${m[1]}, ${m[2]})`;
    }

    function buildBackdrop() {
        const o = offscreen(W, H);
        const g = o.ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#0d5bd8');
        g.addColorStop(0.45, '#2f8bf2');
        g.addColorStop(1, '#b4dcff');
        o.ctx.fillStyle = g;
        o.ctx.fillRect(0, 0, W, H);

        const sun = o.ctx.createRadialGradient(W * 0.82, H * 0.16, 0, W * 0.82, H * 0.16, Math.max(W, H) * 0.45);
        sun.addColorStop(0, 'rgba(255, 255, 240, 0.55)');
        sun.addColorStop(0.15, 'rgba(255, 255, 240, 0.18)');
        sun.addColorStop(1, 'rgba(255, 255, 240, 0)');
        o.ctx.fillStyle = sun;
        o.ctx.fillRect(0, 0, W, H);
        backdrop = o;
    }

    function cloudSprite(rand, w, alpha) {
        const h = w * 0.45;
        const o = offscreen(w, h);
        const puffs = 6 + Math.floor(rand() * 6);
        o.ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        for (let i = 0; i < puffs; i++) {
            const px = w * (0.15 + rand() * 0.7);
            const r = w * (0.08 + rand() * 0.12);
            const py = h * 0.7 - rand() * r * 0.9;
            o.ctx.beginPath();
            o.ctx.ellipse(px, py, r * 1.4, r, 0, 0, Math.PI * 2);
            o.ctx.fill();
        }
        // Flat underside.
        o.ctx.globalCompositeOperation = 'destination-out';
        o.ctx.fillRect(0, h * 0.78, w, h);
        return o;
    }

    function buildClouds() {
        const rand = rng(7);
        clouds = [];
        for (let i = 0; i < 9; i++) {
            const far = rand();
            const w = (90 + rand() * 220) * (1 - far * 0.55) * Math.max(0.6, W / 1400);
            clouds.push({
                sprite: cloudSprite(rand, w, 0.55 + (1 - far) * 0.35),
                x: rand() * (W + w) - w,
                y: H * (0.12 + far * 0.6) + rand() * 30,
                speed: 4 + (1 - far) * 10,
                far,
            });
        }
        clouds.sort((a, b) => b.far - a.far);
    }

    function islandSprite(rand, w, depth) {
        const h = w * 1.15;
        const o = offscreen(w, h + 20);
        const ctx = o.ctx;
        const top = 22;
        const grassH = w * 0.09;

        // Rocky underside: a jagged cone hanging below the grass.
        ctx.beginPath();
        ctx.moveTo(0, top + grassH * 0.4);
        const steps = 9;
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const drop = Math.sin(t * Math.PI) * h * 0.7 * (0.75 + rand() * 0.35);
            ctx.lineTo(w * t + (rand() - 0.5) * w * 0.05, top + grassH + drop);
        }
        ctx.lineTo(w, top + grassH * 0.4);
        ctx.closePath();
        const rock = ctx.createLinearGradient(0, top, 0, top + h * 0.8);
        rock.addColorStop(0, haze([120, 96, 78], depth));
        rock.addColorStop(1, haze([62, 52, 70], depth));
        ctx.fillStyle = rock;
        ctx.fill();

        // Grass cap.
        ctx.beginPath();
        ctx.ellipse(w / 2, top + grassH * 0.5, w / 2, grassH, 0, 0, Math.PI * 2);
        ctx.fillStyle = haze([88, 178, 92], depth);
        ctx.fill();

        // Trees on the nearer islands.
        if (depth < 0.7) {
            const trees = 2 + Math.floor(rand() * 4);
            for (let i = 0; i < trees; i++) {
                const tx = w * (0.18 + rand() * 0.64);
                const th = w * (0.08 + rand() * 0.08);
                ctx.fillStyle = haze([92, 70, 52], depth);
                ctx.fillRect(tx - 1.5, top + grassH * 0.3 - th, 3, th);
                ctx.fillStyle = haze([52, 140, 70], depth);
                ctx.beginPath();
                ctx.arc(tx, top + grassH * 0.3 - th, th * 0.55, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // A thin waterfall off one edge, sometimes.
        if (rand() < 0.5) {
            const fx = w * (0.75 + rand() * 0.15);
            const fall = ctx.createLinearGradient(0, top, 0, top + h);
            fall.addColorStop(0, 'rgba(255, 255, 255, 0.75)');
            fall.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = fall;
            ctx.fillRect(fx, top + grassH * 0.6, 2.5, h);
        }
        return o;
    }

    function buildIslands() {
        const rand = rng(42);
        const layout = [
            { x: 0.80, y: 0.30, w: 0.15, depth: 0.30 },
            { x: 0.12, y: 0.24, w: 0.11, depth: 0.50 },
            { x: 0.56, y: 0.62, w: 0.08, depth: 0.70 },
            { x: 0.30, y: 0.74, w: 0.06, depth: 0.82 },
            { x: 0.93, y: 0.70, w: 0.05, depth: 0.88 },
        ];
        const scale = Math.max(W, 700);
        islands = layout
            .map(l => ({
                sprite: islandSprite(rand, l.w * scale, l.depth),
                x: l.x * W, y: l.y * H, depth: l.depth, phase: rand() * Math.PI * 2,
            }))
            .sort((a, b) => b.depth - a.depth);
    }

    function buildSky() {
        buildBackdrop();
        buildClouds();
        buildIslands();
    }

    function drawSky(t, dt) {
        const still = reduceMotion.matches;
        skyCtx.drawImage(backdrop.c, 0, 0, W, H);

        // Far clouds, then islands, then near clouds.
        const drawCloud = c => {
            if (!still) {
                c.x += c.speed * dt;
                if (c.x > W) c.x = -c.sprite.w;
            }
            skyCtx.drawImage(c.sprite.c, c.x, c.y, c.sprite.w, c.sprite.h);
        };
        clouds.filter(c => c.far >= 0.5).forEach(drawCloud);
        for (const isl of islands) {
            const bob = still ? 0 : Math.sin(t * 0.0005 + isl.phase) * 5 * (1 - isl.depth * 0.6);
            const s = isl.sprite;
            skyCtx.drawImage(s.c, isl.x - s.w / 2, isl.y + bob, s.w, s.h);
        }
        clouds.filter(c => c.far < 0.5).forEach(drawCloud);
    }

    /* ------------------------------------------------------------------
       Shatter: the night breaks into shards that fall away into flecks
       ------------------------------------------------------------------ */

    let shards = [];

    function buildShards(cx, cy) {
        const rays = 22;
        const far = Math.max(
            Math.hypot(cx, cy), Math.hypot(W - cx, cy),
            Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy)
        ) + 40;
        const radii = [0];
        for (let k = 1; radii[radii.length - 1] < far; k++) radii.push(22 * Math.pow(k, 1.55));

        const step = Math.PI * 2 / rays;
        const base = Math.random() * Math.PI * 2;
        const rayAngles = Array.from({ length: rays }, (_, j) => base + j * step + (Math.random() - 0.5) * step * 0.5);

        // Shared points, so neighbouring shards fit together exactly.
        const pts = radii.map((r, k) => rayAngles.map(a => {
            if (k === 0) return [cx, cy];
            const aa = a + (Math.random() - 0.5) * step * 0.35;
            const rr = r * (1 + (Math.random() - 0.5) * 0.22);
            return [cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr];
        }));

        shards = [];
        const add = poly => {
            const mx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
            const my = poly.reduce((s, p) => s + p[1], 0) / poly.length;
            const rel = poly.map(p => [p[0] - mx, p[1] - my]);
            const size = Math.max(...rel.map(p => Math.hypot(p[0], p[1]))) || 1;
            const dist = Math.hypot(mx - cx, my - cy);
            const out = Math.atan2(my - cy, mx - cx);
            const push = 60 + Math.random() * 140;
            shards.push({
                x: mx, y: my, rel, size,
                vx: Math.cos(out) * push,
                vy: Math.sin(out) * push * 0.5 - (40 + Math.random() * 110),
                rot: 0, vr: (Math.random() - 0.5) * 6,
                delay: dist * 0.55 + Math.random() * 90,
                age: 0, alpha: 1, scale: 1, done: false,
            });
        };

        for (let k = 0; k < radii.length - 1; k++) {
            for (let j = 0; j < rays; j++) {
                const j2 = (j + 1) % rays;
                const a = pts[k][j], b = pts[k][j2], c = pts[k + 1][j2], d = pts[k + 1][j];
                if (k === 0) add([a, c, d]);
                else if (k < 3) add([a, b, c, d]);
                else { add([a, b, c]); add([a, c, d]); }
            }
        }
    }

    const SHRINK_MS = 900;

    function updateShards(dtMs) {
        const still = reduceMotion.matches;
        let alive = 0;
        for (const s of shards) {
            if (s.done) continue;
            alive++;
            s.age += dtMs;
            const t = s.age - s.delay;
            if (t <= 0) continue;

            if (still) {
                s.alpha = Math.max(0, 1 - t / 500);
                if (s.alpha === 0) { s.done = true; maybeBoid(s); }
                continue;
            }

            const dt = dtMs / 1000;
            s.vy += 1100 * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.rot += s.vr * dt;
            const p = Math.min(1, t / SHRINK_MS);
            const ease = 1 - Math.pow(1 - p, 3);
            s.scale = 1 + (Math.min(1, 6 / s.size) - 1) * ease;
            if (p >= 1) { s.done = true; maybeBoid(s); }
        }
        return alive;
    }

    function drawShards() {
        for (const s of shards) {
            if (s.done) continue;
            skyCtx.save();
            skyCtx.globalAlpha = s.alpha;
            skyCtx.translate(s.x, s.y);
            skyCtx.rotate(s.rot);
            skyCtx.scale(s.scale, s.scale);
            skyCtx.beginPath();
            skyCtx.moveTo(s.rel[0][0], s.rel[0][1]);
            for (let i = 1; i < s.rel.length; i++) skyCtx.lineTo(s.rel[i][0], s.rel[i][1]);
            skyCtx.closePath();
            skyCtx.fillStyle = NIGHT;
            skyCtx.fill();
            // Hairline fracture edges, visible as soon as the night breaks.
            skyCtx.strokeStyle = 'rgba(220, 225, 235, 0.12)';
            skyCtx.lineWidth = 1 / s.scale;
            skyCtx.stroke();
            skyCtx.restore();
        }
    }

    /* ------------------------------------------------------------------
       Boids
       ------------------------------------------------------------------ */

    let boids = [];

    function maybeBoid(s) {
        if (boids.length >= MAX_BOIDS || s.x < -50 || s.x > W + 50) return;
        const speed = Math.hypot(s.vx, s.vy) || 1;
        const cap = boidMax() / speed;
        boids.push({
            x: Math.min(Math.max(s.x, 10), W - 10),
            y: Math.min(Math.max(s.y, 10), H - 10),
            vx: s.vx * Math.min(1, cap),
            vy: s.vy * Math.min(1, cap),
            gold: Math.random() < 0.12,
        });
    }

    const boidMax = () => (reduceMotion.matches ? 45 : 150);
    const boidMin = () => (reduceMotion.matches ? 20 : 70);

    function updateBoids(dt) {
        const SEE = 48, SEP = 18, MARGIN = 70, TURN = 420, FLEE = 110;
        const maxS = boidMax(), minS = boidMin();

        // Spatial grid keeps neighbour lookups cheap.
        const grid = new Map();
        const key = (x, y) => (Math.floor(x / SEE) << 16) ^ Math.floor(y / SEE);
        for (const b of boids) {
            const k = key(b.x, b.y);
            if (!grid.has(k)) grid.set(k, []);
            grid.get(k).push(b);
        }

        for (const b of boids) {
            let n = 0, ax = 0, ay = 0, cx = 0, cy = 0, sx = 0, sy = 0;
            const gx = Math.floor(b.x / SEE), gy = Math.floor(b.y / SEE);
            for (let i = -1; i <= 1; i++) {
                for (let j = -1; j <= 1; j++) {
                    const cell = grid.get(((gx + i) << 16) ^ (gy + j));
                    if (!cell) continue;
                    for (const o of cell) {
                        if (o === b) continue;
                        const dx = o.x - b.x, dy = o.y - b.y;
                        const d2 = dx * dx + dy * dy;
                        if (d2 > SEE * SEE) continue;
                        n++;
                        ax += o.vx; ay += o.vy;
                        cx += o.x; cy += o.y;
                        if (d2 < SEP * SEP && d2 > 0) {
                            const d = Math.sqrt(d2);
                            sx -= dx / d * (SEP - d);
                            sy -= dy / d * (SEP - d);
                        }
                    }
                }
            }

            let fx = 0, fy = 0;
            if (n) {
                fx += (ax / n - b.vx) * 1.2 + (cx / n - b.x) * 0.9 + sx * 9;
                fy += (ay / n - b.vy) * 1.2 + (cy / n - b.y) * 0.9 + sy * 9;
            }

            // Stay on screen by turning, not by teleporting.
            if (b.x < MARGIN) fx += TURN;
            if (b.x > W - MARGIN) fx -= TURN;
            if (b.y < MARGIN) fy += TURN;
            if (b.y > H - MARGIN) fy -= TURN;

            // Shy of the cursor.
            const px = b.x - pointer.x, py = b.y - pointer.y;
            const pd = Math.hypot(px, py);
            if (pd < FLEE && pd > 0) {
                fx += px / pd * (FLEE - pd) * 14;
                fy += py / pd * (FLEE - pd) * 14;
            }

            b.vx += fx * dt;
            b.vy += fy * dt;
            const sp = Math.hypot(b.vx, b.vy) || 1;
            const clamped = Math.min(maxS, Math.max(minS, sp));
            b.vx *= clamped / sp;
            b.vy *= clamped / sp;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
        }
    }

    function drawBoids() {
        for (const b of boids) {
            const a = Math.atan2(b.vy, b.vx);
            skyCtx.save();
            skyCtx.translate(b.x, b.y);
            skyCtx.rotate(a);
            skyCtx.beginPath();
            skyCtx.moveTo(6, 0);
            skyCtx.lineTo(-4, 3.2);
            skyCtx.lineTo(-2, 0);
            skyCtx.lineTo(-4, -3.2);
            skyCtx.closePath();
            skyCtx.fillStyle = NIGHT;
            skyCtx.fill();
            if (b.gold) {
                skyCtx.strokeStyle = 'rgba(212, 175, 55, 0.9)';
                skyCtx.lineWidth = 1;
                skyCtx.stroke();
            }
            skyCtx.restore();
        }
    }

    function scatter(x, y) {
        for (const b of boids) {
            const dx = b.x - x, dy = b.y - y;
            const d = Math.hypot(dx, dy);
            if (d < 160 && d > 0) {
                b.vx += dx / d * 400;
                b.vy += dy / d * 400;
            }
        }
    }

    /* ------------------------------------------------------------------
       Loop, break, and repair
       ------------------------------------------------------------------ */

    let last = 0;

    function frame(t) {
        const dtMs = Math.min(50, t - (last || t));
        last = t;
        const dt = dtMs / 1000;
        drawSky(t, dt);
        if (shards.length) {
            const alive = updateShards(dtMs);
            drawShards();
            if (!alive) shards = [];
        }
        updateBoids(dt);
        drawBoids();
        rafId = requestAnimationFrame(frame);
    }

    function shatter(x, y) {
        broken = true;
        cancelAnimationFrame(crackRaf);
        crackRaf = 0;
        cracks = [];
        crackCtx.clearRect(0, 0, W, H);

        buildSky();
        buildShards(x, y);
        boids = [];
        // Paint the first frame before the night is hidden, so the sky never flashes.
        last = performance.now();
        drawSky(last, 0);
        drawShards();
        document.body.classList.add('sky-broken');
        patch.hidden = false;
        rafId = requestAnimationFrame(frame);
    }

    function repair() {
        if (!broken) return;
        broken = false;
        clicks = 0;
        cancelAnimationFrame(rafId);
        shards = [];
        boids = [];
        document.body.classList.remove('sky-broken');
        patch.hidden = true;
    }

    const patch = document.createElement('button');
    patch.type = 'button';
    patch.className = 'sky-patch';
    patch.textContent = 'Patch the night';
    patch.hidden = true;
    patch.addEventListener('click', repair);
    document.body.appendChild(patch);

    document.addEventListener('click', e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (e.target.closest(NOT_BACKGROUND)) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && String(sel).trim()) return;

        if (broken) { scatter(e.clientX, e.clientY); return; }
        clicks++;
        if (clicks < 3) addCrack(e.clientX, e.clientY, clicks);
        else shatter(e.clientX, e.clientY);
    });

    document.addEventListener('keydown', e => { if (e.key === 'Escape') repair(); });
    document.addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.x = pointer.y = -9999; });

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            W = window.innerWidth;
            H = window.innerHeight;
            crackCtx = fit(crackCanvas);
            if (cracks.length) drawCracks(performance.now());
            skyCtx = fit(skyCanvas);
            if (broken) {
                buildSky();
                for (const b of boids) {
                    b.x = Math.min(b.x, W - 10);
                    b.y = Math.min(b.y, H - 10);
                }
            }
        }, 120);
    });
})();
