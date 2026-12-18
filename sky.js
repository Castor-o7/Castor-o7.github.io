/**
 * Easter egg: crack the night.
 *
 * Click empty background once and a hairline crack appears; twice, a bigger one
 * with daylight leaking through. The third time the night shatters, its black
 * shards fall away into a bright sky with clouds and floating islands, and the
 * flecks that are left fly off as boids. "Patch the night" (or Esc) pieces the
 * dark back together.
 */
(() => {
    'use strict';

    // Clicks on anything interactive, or on a card, never count as "background".
    const NOT_BACKGROUND = 'a, button, input, textarea, select, label, summary, [role="button"], nav, ' +
        '.case-card, .archive-item, .skill-category, .thesis, .sky-patch';
    const NIGHT = '#0a0a0a';
    const MAX_BOIDS = 170;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    let W = window.innerWidth;
    let H = window.innerHeight;
    let clicks = 0;
    let broken = false;
    let mending = null;      // { pieces, start, length } while the night is being patched
    let rafId = 0;
    const impact = { x: W / 2, y: H / 2 };
    const pointer = { x: -9999, y: -9999 };

    const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
    const clamp01 = v => Math.min(1, Math.max(0, v));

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
            grow(x, y, a, (18 + Math.random() * 26) * scale, 1.3 + scale * 0.2, 0);
        }
        return { x, y, segs, scale, born: performance.now(), reach: Math.max(...segs.map(s => s.d)) };
    }

    function drawCracks(now) {
        crackCtx.clearRect(0, 0, W, H);
        let growing = false;
        // From the second click on, daylight leaks through every crack.
        const leaking = cracks.length > 1;
        const leakAge = leaking ? now - cracks[cracks.length - 1].born : 0;
        const leak = leaking ? (reduceMotion.matches ? 1 : clamp01(leakAge / 600)) : 0;
        if (leaking && leak < 1) growing = true;

        for (const c of cracks) {
            const p = reduceMotion.matches ? 1 : clamp01((now - c.born) / 280);
            if (p < 1) growing = true;
            const limit = p * c.reach;
            const shown = c.segs.filter(s => s.d <= limit);
            crackCtx.lineCap = 'round';

            if (leak > 0) {
                crackCtx.save();
                crackCtx.globalCompositeOperation = 'lighter';
                const halo = crackCtx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.reach * 0.9);
                halo.addColorStop(0, `rgba(90, 170, 255, ${0.16 * leak})`);
                halo.addColorStop(1, 'rgba(90, 170, 255, 0)');
                crackCtx.fillStyle = halo;
                crackCtx.fillRect(c.x - c.reach, c.y - c.reach, c.reach * 2, c.reach * 2);
                crackCtx.strokeStyle = `rgba(70, 160, 255, ${0.22 * leak})`;
                for (const s of shown) {
                    crackCtx.lineWidth = s.w + 5;
                    crackCtx.beginPath();
                    crackCtx.moveTo(s.x1, s.y1);
                    crackCtx.lineTo(s.x2, s.y2);
                    crackCtx.stroke();
                }
                crackCtx.restore();
            }

            for (const s of shown) {
                // A dark offset under a pale line reads as a fracture with depth.
                crackCtx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
                crackCtx.lineWidth = s.w + 1;
                crackCtx.beginPath();
                crackCtx.moveTo(s.x1 + 0.6, s.y1 + 0.8);
                crackCtx.lineTo(s.x2 + 0.6, s.y2 + 0.8);
                crackCtx.stroke();
                crackCtx.strokeStyle = leak > 0
                    ? `rgba(${215 - 25 * leak}, ${218 + 12 * leak}, ${228 + 27 * leak}, ${0.6 + 0.25 * leak})`
                    : 'rgba(215, 218, 228, 0.6)';
                crackCtx.lineWidth = s.w;
                crackCtx.beginPath();
                crackCtx.moveTo(s.x1, s.y1);
                crackCtx.lineTo(s.x2, s.y2);
                crackCtx.stroke();
            }

            // Impact pit.
            crackCtx.fillStyle = leak > 0 ? `rgba(200, 230, 255, ${0.5 + 0.4 * leak})` : 'rgba(230, 230, 235, 0.4)';
            crackCtx.beginPath();
            crackCtx.arc(c.x, c.y, 1.6 + leak * 0.6, 0, Math.PI * 2);
            crackCtx.fill();
        }
        crackRaf = growing ? requestAnimationFrame(drawCracks) : 0;
    }

    function addCrack(x, y, n) {
        cracks.push(makeCrack(x, y, n === 1 ? 1 : 2));
        if (!crackRaf) crackRaf = requestAnimationFrame(drawCracks);
    }

    /* ------------------------------------------------------------------
       Sky: gradient, sun, a distant cloud bank, clouds, floating islands
       ------------------------------------------------------------------ */

    const skyCanvas = layer('egg-sky');
    let skyCtx = fit(skyCanvas);
    let backdrop = null;   // cached gradient + sun
    let bank = null;       // distant cloud bank, tiles horizontally
    let bankX = 0;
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
        const ctx = o.ctx;
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#0a4fcf');
        g.addColorStop(0.42, '#2b86f0');
        g.addColorStop(0.8, '#9dd1ff');
        g.addColorStop(1, '#dcf0ff');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);

        const sx = W * 0.82, sy = H * 0.17;
        const reach = Math.max(W, H);

        // Soft rays.
        const rand = rng(3);
        ctx.save();
        ctx.translate(sx, sy);
        for (let i = 0; i < 14; i++) {
            const a = i * (Math.PI * 2 / 14) + rand() * 0.25;
            const half = 0.03 + rand() * 0.05;
            const len = reach * (0.35 + rand() * 0.35);
            const ray = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
            ray.addColorStop(0, 'rgba(255, 255, 240, 0.10)');
            ray.addColorStop(1, 'rgba(255, 255, 240, 0)');
            ctx.fillStyle = ray;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a - half) * len, Math.sin(a - half) * len);
            ctx.lineTo(Math.cos(a + half) * len, Math.sin(a + half) * len);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();

        // Glow and disc.
        const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, reach * 0.45);
        glow.addColorStop(0, 'rgba(255, 255, 240, 0.6)');
        glow.addColorStop(0.12, 'rgba(255, 255, 240, 0.2)');
        glow.addColorStop(1, 'rgba(255, 255, 240, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);
        const disc = ctx.createRadialGradient(sx, sy, 0, sx, sy, 30);
        disc.addColorStop(0, 'rgba(255, 255, 250, 1)');
        disc.addColorStop(0.7, 'rgba(255, 255, 245, 0.95)');
        disc.addColorStop(1, 'rgba(255, 255, 240, 0)');
        ctx.fillStyle = disc;
        ctx.beginPath();
        ctx.arc(sx, sy, 30, 0, Math.PI * 2);
        ctx.fill();
        backdrop = o;
    }

    // Tint the lower part of whatever is already drawn, for a shaded underside.
    function shadeBelow(ctx, w, from, to, colour) {
        ctx.globalCompositeOperation = 'source-atop';
        const g = ctx.createLinearGradient(0, from, 0, to);
        g.addColorStop(0, 'rgba(255, 255, 255, 0)');
        g.addColorStop(1, colour);
        ctx.fillStyle = g;
        ctx.fillRect(0, from, w, to - from + 2);
        ctx.globalCompositeOperation = 'source-over';
    }

    function buildBank() {
        const rand = rng(11);
        const h = Math.max(120, H * 0.22);
        const o = offscreen(W, h);
        const ctx = o.ctx;
        ctx.fillStyle = '#fff';
        const unit = Math.max(W, 900) / 1400;
        for (let i = 0; i < 44; i++) {
            const px = rand() * W;
            const r = (22 + rand() * 46) * unit;
            const py = h * (0.5 + rand() * 0.45);
            // Drawn three times so the bank tiles without a seam.
            for (const dx of [-W, 0, W]) {
                ctx.beginPath();
                ctx.ellipse(px + dx, py, r * 1.5, r, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        shadeBelow(ctx, W, h * 0.3, h, 'rgba(150, 195, 240, 0.55)');
        bank = o;
    }

    function cloudSprite(rand, w) {
        const h = w * 0.5;
        const o = offscreen(w, h);
        const ctx = o.ctx;
        const base = h * 0.74;
        const puffs = 7 + Math.floor(rand() * 6);
        ctx.fillStyle = '#fff';
        for (let i = 0; i < puffs; i++) {
            const px = w * (0.16 + rand() * 0.68);
            const mid = 1 - Math.abs(px / w - 0.5) * 1.5;
            const r = w * (0.05 + rand() * 0.06) * (0.6 + mid);
            ctx.beginPath();
            ctx.ellipse(px, base - r * 0.55, r * 1.35, r, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        // Flat underside with a slightly rounded belly.
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillRect(0, base, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath();
        ctx.ellipse(w / 2, base, w * 0.36, h * 0.07, 0, 0, Math.PI * 2);
        ctx.fill();
        shadeBelow(ctx, w, base - h * 0.42, base + h * 0.07, 'rgba(120, 160, 220, 0.6)');
        return o;
    }

    function buildClouds() {
        const rand = rng(7);
        clouds = [];
        for (let i = 0; i < 10; i++) {
            const far = rand();
            const w = (110 + rand() * 230) * (1 - far * 0.55) * Math.max(0.6, W / 1400);
            clouds.push({
                sprite: cloudSprite(rand, w),
                x: rand() * (W + w) - w,
                y: H * (0.1 + far * 0.55) + rand() * 30,
                speed: 4 + (1 - far) * 10,
                alpha: 0.5 + (1 - far) * 0.45,
                far,
            });
        }
        clouds.sort((a, b) => b.far - a.far);
    }

    function islandSprite(rand, w, depth) {
        const h = w * 1.2;
        const pad = w * 0.32;              // headroom for trees
        const o = offscreen(w, h + pad);
        const ctx = o.ctx;
        const top = pad;
        const grassH = w * 0.085;
        const near = 1 - depth;

        // Rocky underside: a jagged cone hanging below the grass.
        const rockPath = new Path2D();
        rockPath.moveTo(w * 0.02, top + grassH * 0.4);
        const steps = 11;
        const tip = 0.4 + rand() * 0.25;
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const shape = t < tip ? t / tip : (1 - t) / (1 - tip);
            const drop = Math.pow(shape, 0.75) * h * 0.74 * (0.8 + rand() * 0.25);
            rockPath.lineTo(w * t + (rand() - 0.5) * w * 0.05, top + grassH + drop);
        }
        rockPath.lineTo(w * 0.98, top + grassH * 0.4);
        rockPath.closePath();

        const rock = ctx.createLinearGradient(0, top, 0, top + h * 0.85);
        rock.addColorStop(0, haze([136, 108, 86], depth));
        rock.addColorStop(1, haze([58, 50, 74], depth));
        ctx.fillStyle = rock;
        ctx.fill(rockPath);

        ctx.save();
        ctx.clip(rockPath);
        // Strata.
        ctx.strokeStyle = `rgba(20, 10, 30, ${0.16 * near})`;
        for (let k = 1; k <= 5; k++) {
            let y = top + grassH + k * h * 0.11 + rand() * 6;
            ctx.lineWidth = 2 + rand() * 3;
            ctx.beginPath();
            ctx.moveTo(0, y);
            for (let x = 0; x <= w; x += w / 8) {
                y += (rand() - 0.5) * h * 0.03;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        // Sunlit on the right, in shadow on the left.
        const light = ctx.createLinearGradient(0, 0, w, 0);
        light.addColorStop(0, `rgba(0, 0, 30, ${0.3 * near})`);
        light.addColorStop(0.55, 'rgba(0, 0, 30, 0)');
        light.addColorStop(1, `rgba(255, 238, 205, ${0.22 * near})`);
        ctx.fillStyle = light;
        ctx.fillRect(0, top, w, h);
        ctx.restore();

        // Soil lip, then the grass cap with tufts hanging over its front edge.
        const gy = top + grassH * 0.45;
        ctx.fillStyle = haze([98, 74, 58], depth);
        ctx.beginPath();
        ctx.ellipse(w / 2, gy + grassH * 0.45, w * 0.49, grassH * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = haze([74, 160, 84], depth);
        ctx.beginPath();
        ctx.ellipse(w / 2, gy, w / 2, grassH, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 12; i++) {
            const u = -0.92 + (i / 11) * 1.84 + (rand() - 0.5) * 0.08;
            const ex = w / 2 + u * (w / 2);
            const ey = gy + Math.sqrt(Math.max(0, 1 - u * u)) * grassH;
            const r = w * (0.022 + rand() * 0.02);
            ctx.beginPath();
            ctx.ellipse(ex, ey, r, r * 1.3, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = haze([118, 200, 108], depth);
        ctx.beginPath();
        ctx.ellipse(w * 0.55, gy - grassH * 0.2, w * 0.38, grassH * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();

        // Trees on the nearer islands.
        if (depth < 0.75) {
            const trees = 2 + Math.floor(rand() * 4);
            for (let i = 0; i < trees; i++) {
                const tx = w * (0.2 + rand() * 0.6);
                const th = w * (0.09 + rand() * 0.09);
                const ty = gy - grassH * 0.15;
                const cr = th * 0.6;
                ctx.fillStyle = haze([88, 66, 50], depth);
                ctx.fillRect(tx - w * 0.008, ty - th, w * 0.016, th);
                ctx.fillStyle = haze([40, 120, 66], depth);
                ctx.beginPath();
                ctx.arc(tx, ty - th, cr, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = haze([78, 168, 86], depth);
                ctx.beginPath();
                ctx.arc(tx + cr * 0.22, ty - th - cr * 0.22, cr * 0.68, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // A thin waterfall off one edge, sometimes.
        if (rand() < 0.6) {
            const fx = w * (0.74 + rand() * 0.14);
            const fall = ctx.createLinearGradient(0, top, 0, top + h);
            fall.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
            fall.addColorStop(0.7, 'rgba(255, 255, 255, 0.25)');
            fall.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = fall;
            ctx.fillRect(fx, gy + grassH * 0.7, Math.max(2, w * 0.014), h);
        }
        return o;
    }

    function buildIslands() {
        const rand = rng(42);
        const layout = [
            { x: 0.80, y: 0.22, w: 0.15, depth: 0.30 },
            { x: 0.12, y: 0.16, w: 0.11, depth: 0.50 },
            { x: 0.56, y: 0.56, w: 0.08, depth: 0.70 },
            { x: 0.30, y: 0.70, w: 0.06, depth: 0.82 },
            { x: 0.93, y: 0.66, w: 0.05, depth: 0.88 },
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
        buildBank();
        buildClouds();
        buildIslands();
    }

    function drawSky(t, dt) {
        const still = reduceMotion.matches;
        const scroll = window.scrollY || 0;
        // Nearer things slide further as the page scrolls.
        const lift = d => -scroll * 0.05 * (1 - d);

        skyCtx.drawImage(backdrop.c, 0, 0, W, H);

        // The distant bank, twice: higher and fainter, then lower and brighter.
        if (!still) bankX = (bankX + dt * 3) % W;
        for (const [alpha, yOff, speed] of [[0.3, 0.0, 0.5], [0.6, 0.2, 1]]) {
            const x = -((bankX * speed) % W);
            const y = H - bank.h + bank.h * yOff + 20;
            skyCtx.globalAlpha = alpha;
            skyCtx.drawImage(bank.c, x, y, bank.w, bank.h);
            skyCtx.drawImage(bank.c, x + W, y, bank.w, bank.h);
        }
        skyCtx.globalAlpha = 1;

        // Far clouds, then islands, then near clouds.
        const drawCloud = c => {
            if (!still) {
                c.x += c.speed * dt;
                if (c.x > W) c.x = -c.sprite.w;
            }
            skyCtx.globalAlpha = c.alpha;
            skyCtx.drawImage(c.sprite.c, c.x, c.y + lift(c.far) * 0.6, c.sprite.w, c.sprite.h);
            skyCtx.globalAlpha = 1;
        };
        clouds.filter(c => c.far >= 0.5).forEach(drawCloud);
        for (const isl of islands) {
            const bob = still ? 0 : Math.sin(t * 0.0005 + isl.phase) * 5 * (1 - isl.depth * 0.6);
            const s = isl.sprite;
            skyCtx.drawImage(s.c, isl.x - s.w / 2, isl.y + bob + lift(isl.depth), s.w, s.h);
        }
        clouds.filter(c => c.far < 0.5).forEach(drawCloud);
    }

    /* ------------------------------------------------------------------
       Fracture: one set of pieces serves both the shatter and the repair
       ------------------------------------------------------------------ */

    function fracture(cx, cy) {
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

        // Shared points, so neighbouring pieces fit together exactly.
        const pts = radii.map((r, k) => rayAngles.map(a => {
            if (k === 0) return [cx, cy];
            const aa = a + (Math.random() - 0.5) * step * 0.35;
            const rr = r * (1 + (Math.random() - 0.5) * 0.22);
            return [cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr];
        }));

        const pieces = [];
        const add = poly => {
            const x = poly.reduce((s, p) => s + p[0], 0) / poly.length;
            const y = poly.reduce((s, p) => s + p[1], 0) / poly.length;
            const rel = poly.map(p => [p[0] - x, p[1] - y]);
            const size = Math.max(...rel.map(p => Math.hypot(p[0], p[1]))) || 1;
            pieces.push({ x, y, rel, size, dist: Math.hypot(x - cx, y - cy), out: Math.atan2(y - cy, x - cx) });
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
        return pieces;
    }

    function tracePiece(p) {
        skyCtx.beginPath();
        skyCtx.moveTo(p.rel[0][0], p.rel[0][1]);
        for (let i = 1; i < p.rel.length; i++) skyCtx.lineTo(p.rel[i][0], p.rel[i][1]);
        skyCtx.closePath();
    }

    /* ------------------------------------------------------------------
       Shatter: the night breaks into shards that fall away into flecks
       ------------------------------------------------------------------ */

    let shards = [];
    let flash = null;
    const SHRINK_MS = 950;

    function buildShards(cx, cy) {
        shards = fracture(cx, cy).map(p => {
            const push = 60 + Math.random() * 150;
            return Object.assign(p, {
                vx: Math.cos(p.out) * push,
                vy: Math.sin(p.out) * push * 0.5 - (40 + Math.random() * 120),
                rot: 0, vr: (Math.random() - 0.5) * 6,
                glint: Math.random() * Math.PI * 2,
                delay: p.dist * 0.55 + Math.random() * 90,
                age: 0, alpha: 1, scale: 1, done: false,
            });
        });
    }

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
            tracePiece(s);
            // Tumbling shards catch the light like dark glass.
            const moving = s.age > s.delay;
            const g = moving ? Math.max(0, Math.sin(s.rot * 2.2 + s.glint)) : 0;
            const l = Math.round(10 + g * g * 30);
            skyCtx.fillStyle = `rgb(${l}, ${l + Math.round(g * 4)}, ${l + Math.round(g * 12)})`;
            skyCtx.fill();
            skyCtx.strokeStyle = `rgba(220, 230, 245, ${0.14 + g * 0.3})`;
            skyCtx.lineWidth = 1 / s.scale;
            skyCtx.stroke();
            skyCtx.restore();
        }
    }

    function drawFlash(now) {
        if (!flash) return;
        const age = now - flash.t0;
        const a = 1 - age / 520;
        if (a <= 0 || reduceMotion.matches) { flash = null; return; }
        const r = 70 + age * 1.5;
        const g = skyCtx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, r);
        g.addColorStop(0, `rgba(255, 255, 255, ${0.9 * a})`);
        g.addColorStop(0.35, `rgba(200, 230, 255, ${0.35 * a})`);
        g.addColorStop(1, 'rgba(200, 230, 255, 0)');
        skyCtx.fillStyle = g;
        skyCtx.fillRect(flash.x - r, flash.y - r, r * 2, r * 2);
        skyCtx.strokeStyle = `rgba(255, 255, 255, ${0.5 * a})`;
        skyCtx.lineWidth = 2;
        skyCtx.beginPath();
        skyCtx.arc(flash.x, flash.y, r * 0.8, 0, Math.PI * 2);
        skyCtx.stroke();
    }

    /* ------------------------------------------------------------------
       Boids
       ------------------------------------------------------------------ */

    let boids = [];
    let ripples = [];

    function maybeBoid(s) {
        if (boids.length >= MAX_BOIDS || s.x < -50 || s.x > W + 50) return;
        const speed = Math.hypot(s.vx, s.vy) || 1;
        const cap = Math.min(1, boidMax() / speed);
        boids.push({
            x: Math.min(Math.max(s.x, 10), W - 10),
            y: Math.min(Math.max(s.y, 10), H - 10),
            vx: s.vx * cap,
            vy: s.vy * cap,
            heading: Math.atan2(s.vy, s.vx),
            size: 0.8 + Math.random() * 0.55,
            phase: Math.random() * Math.PI * 2,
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

            // Ease the heading, so a jostled boid doesn't flicker.
            let turn = Math.atan2(b.vy, b.vx) - b.heading;
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            b.heading += turn * Math.min(1, dt * 10);
            b.phase += dt * (7 + clamped * 0.06);
        }
    }

    function drawBoids() {
        for (const b of boids) {
            // Wings beat: the silhouette's span opens and closes.
            const span = 1.4 + 3.6 * Math.abs(Math.sin(b.phase));
            skyCtx.save();
            skyCtx.translate(b.x, b.y);
            skyCtx.rotate(b.heading);
            skyCtx.scale(b.size, b.size);
            skyCtx.beginPath();
            skyCtx.moveTo(6.5, 0);
            skyCtx.lineTo(1, 1.1);
            skyCtx.lineTo(-2.2, span);
            skyCtx.lineTo(-1.6, 1);
            skyCtx.lineTo(-5.5, 0);
            skyCtx.lineTo(-1.6, -1);
            skyCtx.lineTo(-2.2, -span);
            skyCtx.lineTo(1, -1.1);
            skyCtx.closePath();
            skyCtx.fillStyle = NIGHT;
            skyCtx.fill();
            if (b.gold) {
                skyCtx.strokeStyle = 'rgba(212, 175, 55, 0.95)';
                skyCtx.lineWidth = 0.9;
                skyCtx.stroke();
            }
            skyCtx.restore();
        }
    }

    function scatter(x, y) {
        ripples.push({ x, y, t0: performance.now() });
        for (const b of boids) {
            const dx = b.x - x, dy = b.y - y;
            const d = Math.hypot(dx, dy);
            if (d < 170 && d > 0) {
                b.vx += dx / d * 420;
                b.vy += dy / d * 420;
            }
        }
    }

    function drawRipples(now) {
        ripples = ripples.filter(r => now - r.t0 < 600);
        for (const r of ripples) {
            const p = (now - r.t0) / 600;
            skyCtx.strokeStyle = `rgba(255, 255, 255, ${0.55 * (1 - p)})`;
            skyCtx.lineWidth = 1.5;
            skyCtx.beginPath();
            skyCtx.arc(r.x, r.y, 8 + p * 70, 0, Math.PI * 2);
            skyCtx.stroke();
        }
    }

    /* ------------------------------------------------------------------
       Repair: the night is pieced back together from the edges inward
       ------------------------------------------------------------------ */

    function startMend() {
        if (!broken || mending) return;
        const still = reduceMotion.matches;
        const pieces = fracture(impact.x, impact.y);
        const far = Math.max(...pieces.map(p => p.dist)) || 1;
        for (const p of pieces) p.at = still ? 0 : (1 - p.dist / far) * 700 + Math.random() * 140;
        mending = { pieces, start: performance.now(), fade: still ? 400 : 170, length: still ? 450 : 1050 };
        patch.hidden = true;
    }

    // Returns true once the night is whole again.
    function drawMend(now) {
        const t = now - mending.start;
        for (const p of mending.pieces) {
            const a = clamp01((t - p.at) / mending.fade);
            if (a <= 0) continue;
            skyCtx.save();
            skyCtx.translate(p.x, p.y);
            tracePiece(p);
            skyCtx.globalAlpha = a;
            skyCtx.fillStyle = NIGHT;
            skyCtx.fill();
            // A pale seam while a piece settles, then sealed dark.
            skyCtx.globalAlpha = 1;
            skyCtx.strokeStyle = a < 1 ? `rgba(200, 225, 255, ${0.5 * a})` : NIGHT;
            skyCtx.lineWidth = 1.2;
            skyCtx.stroke();
            skyCtx.restore();
        }
        return t >= mending.length;
    }

    function finishMend() {
        broken = false;
        mending = null;
        clicks = 0;
        cancelAnimationFrame(rafId);
        shards = [];
        boids = [];
        ripples = [];
        flash = null;
        document.body.classList.remove('sky-broken');
    }

    /* ------------------------------------------------------------------
       Loop and wiring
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
        drawFlash(t);
        updateBoids(dt);
        drawBoids();
        drawRipples(t);
        if (mending && drawMend(t)) { finishMend(); return; }
        rafId = requestAnimationFrame(frame);
    }

    function shatter(x, y) {
        broken = true;
        impact.x = x;
        impact.y = y;
        cancelAnimationFrame(crackRaf);
        crackRaf = 0;
        cracks = [];
        crackCtx.clearRect(0, 0, W, H);

        buildSky();
        buildShards(x, y);
        boids = [];
        flash = { x, y, t0: performance.now() };
        // Paint the first frame before the night is hidden, so the sky never flashes.
        last = performance.now();
        drawSky(last, 0);
        drawShards();
        document.body.classList.add('sky-broken');
        patch.hidden = false;
        rafId = requestAnimationFrame(frame);
    }

    const patch = document.createElement('button');
    patch.type = 'button';
    patch.className = 'sky-patch';
    patch.textContent = 'Patch the night';
    patch.hidden = true;
    patch.addEventListener('click', startMend);
    document.body.appendChild(patch);

    document.addEventListener('click', e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (mending || e.target.closest(NOT_BACKGROUND)) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && String(sel).trim()) return;

        if (broken) { scatter(e.clientX, e.clientY); return; }
        clicks++;
        if (clicks < 3) addCrack(e.clientX, e.clientY, clicks);
        else shatter(e.clientX, e.clientY);
    });

    document.addEventListener('keydown', e => { if (e.key === 'Escape') startMend(); });
    document.addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.x = pointer.y = -9999; });

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            W = window.innerWidth;
            H = window.innerHeight;
            crackCtx = fit(crackCanvas);
            if (cracks.length && !crackRaf) drawCracks(performance.now());
            skyCtx = fit(skyCanvas);
            if (broken) {
                buildSky();
                impact.x = Math.min(impact.x, W);
                impact.y = Math.min(impact.y, H);
                for (const b of boids) {
                    b.x = Math.min(b.x, W - 10);
                    b.y = Math.min(b.y, H - 10);
                }
            }
        }, 120);
    });
})();
