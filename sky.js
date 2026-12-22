/**
 * Easter egg: crack the night.
 *
 * Click empty background once and a hairline crack appears; twice, a bigger one
 * with daylight leaking through. The third time the night shatters, its black
 * shards fall away into a bright sky with clouds and floating islands, and the
 * flecks that are left fly off as boids. "Patch the night" (or Esc) pieces the
 * dark back together.
 *
 * From the keyboard, "Crack the night" does the same: a button at the end of
 * the page that shows itself only when it has focus.
 */
(() => {
    'use strict';

    // Clicks on anything interactive, or on a card, never count as "background".
    const NOT_BACKGROUND = 'a, button, input, textarea, select, label, summary, [role="button"], nav, ' +
        '.case-card, .archive-item, .skill-category, .thesis, .sky-patch';
    const NIGHT = '#0a0a0a';
    const MAX_BOIDS = 170;
    const FORGET_MS = 5000;  // stray clicks further apart than this don't add up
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

    function clearCracks() {
        clearTimeout(fadeTimer);
        cancelAnimationFrame(crackRaf);
        crackRaf = 0;
        cracks = [];
        crackCtx.clearRect(0, 0, W, H);
        crackCanvas.style.transition = '';
        crackCanvas.style.opacity = '';
    }

    // Left alone, the cracks fade and the count starts over.
    let forgetTimer = 0;
    let fadeTimer = 0;
    function forgetCracks() {
        clicks = 0;
        crackCanvas.style.transition = 'opacity 0.6s ease';
        crackCanvas.style.opacity = '0';
        fadeTimer = setTimeout(clearCracks, 600);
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

    // Five kinds of island, so no two read alike. Falls: u is where along the
    // front edge (-1..1), wd the width and len the drop, as fractions of the island.
    const KINDS = {
        temple: { aspect: 1.05, span: 1, pad: 0.5, trees: 8, treeScale: 1, vines: 9,
                  falls: [{ u: -0.62, wd: 0.05, len: 1.5 }, { u: 0.9, wd: 0.024, len: 1.1 }] },
        mesa:   { aspect: 0.5, span: 1, pad: 0.3, trees: 13, treeScale: 0.9, vines: 4, ridged: true,
                  falls: [{ u: -0.35, wd: 0.05, len: 2.0 }, { u: 0.55, wd: 0.028, len: 1.5 }] },
        spire:  { aspect: 2.3, span: 1, pad: 0.6, trees: 3, treeScale: 2.2, vines: 3,
                  falls: [{ u: 0.35, wd: 0.08, len: 1.0 }] },
        hill:   { aspect: 1.0, span: 1, pad: 0.55, trees: 9, treeScale: 1.5, vines: 0, mound: true,
                  falls: [{ u: -0.5, wd: 0.06, len: 1.4 }] },
        shard:  { aspect: 1.3, span: 0.62, pad: 0.2, trees: 0, vines: 0, boulders: true, falls: [] },
    };

    function drawVine(ctx, x, y, len, rand, depth, lw) {
        ctx.strokeStyle = haze([44, 128, 60], depth);
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        const pts = [];
        let px = x;
        for (let d = 4; d <= len; d += 4) {
            px += (rand() - 0.5) * 2.6;
            ctx.lineTo(px, y + d);
            pts.push([px, y + d]);
        }
        ctx.stroke();
        ctx.fillStyle = haze([96, 182, 88], depth);
        pts.forEach((pt, i) => {
            if (i % 2) return;
            ctx.beginPath();
            ctx.ellipse(pt[0] + (i % 4 ? -1 : 1) * lw * 1.2, pt[1], lw * 1.5, lw, 0, 0, Math.PI * 2);
            ctx.fill();
        });
    }

    function drawTree(ctx, tx, ty, th, depth) {
        const cr = th * 0.6;
        ctx.fillStyle = haze([88, 66, 50], depth);
        ctx.fillRect(tx - th * 0.07, ty - th, th * 0.14, th);
        ctx.fillStyle = haze([40, 120, 66], depth);
        ctx.beginPath();
        ctx.arc(tx, ty - th, cr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = haze([78, 168, 86], depth);
        ctx.beginPath();
        ctx.arc(tx + cr * 0.22, ty - th - cr * 0.22, cr * 0.68, 0, Math.PI * 2);
        ctx.fill();
    }

    // A ruined colonnade: three columns still carry a broken beam and a corner of
    // the pediment, three are stumps, one has fallen, and vines are taking it all.
    function drawTemple(ctx, cx, baseY, w, depth, rand) {
        const stone = haze([216, 206, 186], depth);
        const shade = haze([156, 148, 136], depth);
        const moss = haze([84, 160, 84], depth);
        const tw = w * 0.5;
        const x0 = cx - tw / 2;
        const lw = Math.max(1, w * 0.008);

        // Steps.
        ctx.fillStyle = shade;
        ctx.fillRect(x0 - w * 0.03, baseY - w * 0.02, tw + w * 0.06, w * 0.022);
        ctx.fillStyle = stone;
        ctx.fillRect(x0 - w * 0.012, baseY - w * 0.04, tw + w * 0.024, w * 0.022);
        const floor = baseY - w * 0.04;

        const cw = w * 0.034;
        const full = w * 0.21;
        const heights = [1, 1, 1, 0.55, 0.8, 0.3];
        const colX = i => x0 + cw / 2 + i * (tw - cw) / (heights.length - 1);

        heights.forEach((hf, i) => {
            const x = colX(i);
            const hh = full * hf;
            ctx.fillStyle = stone;
            ctx.beginPath();
            ctx.moveTo(x - cw / 2, floor);
            ctx.lineTo(x - cw / 2, floor - hh);
            if (hf < 1) {
                // Snapped off.
                ctx.lineTo(x - cw * 0.1, floor - hh * 0.92);
                ctx.lineTo(x + cw * 0.15, floor - hh * 1.05);
                ctx.lineTo(x + cw / 2, floor - hh * 0.9);
            } else {
                ctx.lineTo(x + cw / 2, floor - hh);
            }
            ctx.lineTo(x + cw / 2, floor);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = shade;
            ctx.fillRect(x - cw / 2, floor - hh * 0.9, cw * 0.3, hh * 0.9);
            ctx.fillStyle = stone;
            ctx.fillRect(x - cw * 0.7, floor - w * 0.008, cw * 1.4, w * 0.008);
            if (hf === 1) ctx.fillRect(x - cw * 0.75, floor - hh - w * 0.01, cw * 1.5, w * 0.01);
            else {
                ctx.fillStyle = moss;
                ctx.beginPath();
                ctx.ellipse(x, floor - hh * 0.97, cw * 0.5, cw * 0.22, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        });

        // Beam over the three standing columns, broken at its right end.
        const ex0 = x0 - cw * 0.3;
        const ex1 = colX(2) + cw * 0.9;
        const beamY = floor - full - w * 0.01;
        const beamH = w * 0.032;
        ctx.fillStyle = stone;
        ctx.beginPath();
        ctx.moveTo(ex0, beamY);
        ctx.lineTo(ex0, beamY - beamH);
        ctx.lineTo(ex1 - w * 0.01, beamY - beamH);
        ctx.lineTo(ex1 + w * 0.012, beamY - beamH * 0.4);
        ctx.lineTo(ex1 - w * 0.004, beamY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = shade;
        ctx.fillRect(ex0, beamY - beamH * 0.3, ex1 - ex0 - w * 0.01, beamH * 0.3);

        // What's left of the pediment.
        const pTop = beamY - beamH;
        const slope = (w * 0.09) / (cx - ex0);
        const cutX = ex1 - w * 0.02;
        ctx.fillStyle = stone;
        ctx.beginPath();
        ctx.moveTo(ex0 - w * 0.01, pTop);
        ctx.lineTo(cutX, pTop);
        ctx.lineTo(cutX - w * 0.012, pTop - slope * (cutX - ex0) * 0.6);
        ctx.lineTo(cutX - w * 0.035, pTop - slope * (cutX - w * 0.035 - ex0));
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = moss;
        ctx.beginPath();
        ctx.ellipse(ex0 + (ex1 - ex0) * 0.35, pTop - slope * (ex1 - ex0) * 0.36, w * 0.03, w * 0.008, -Math.atan(slope), 0, Math.PI * 2);
        ctx.fill();

        // A fallen column and some rubble.
        ctx.save();
        ctx.translate(x0 + tw + w * 0.075, baseY - w * 0.006);
        ctx.rotate(-0.1);
        ctx.fillStyle = stone;
        ctx.fillRect(-w * 0.07, -cw / 2, w * 0.14, cw);
        ctx.fillStyle = shade;
        ctx.fillRect(-w * 0.07, cw * 0.2, w * 0.14, cw * 0.3);
        ctx.restore();
        for (let i = 0; i < 4; i++) {
            ctx.fillStyle = i % 2 ? stone : shade;
            const bx = colX(3) + rand() * (tw * 0.42);
            const bs = w * (0.012 + rand() * 0.014);
            ctx.fillRect(bx, floor - bs, bs * 1.4, bs);
        }

        // Vines: hanging from the beam, winding up columns, spilling off the steps.
        for (let i = 0; i < 6; i++) {
            drawVine(ctx, ex0 + rand() * (ex1 - ex0), beamY - beamH * (rand() < 0.5 ? 1 : 0), w * (0.05 + rand() * 0.11), rand, depth, lw);
        }
        for (const i of [1, 4]) {
            const x = colX(i);
            const hh = full * heights[i];
            ctx.strokeStyle = haze([44, 128, 60], depth);
            ctx.lineWidth = lw * 1.2;
            ctx.beginPath();
            for (let yy = 0; yy <= hh; yy += 2) {
                const vx = x + Math.sin(yy / (w * 0.016)) * cw * 0.5;
                if (yy === 0) ctx.moveTo(vx, floor); else ctx.lineTo(vx, floor - yy);
            }
            ctx.stroke();
            ctx.fillStyle = haze([96, 182, 88], depth);
            for (let yy = 4; yy <= hh; yy += w * 0.022) {
                ctx.beginPath();
                ctx.ellipse(x + Math.sin(yy / (w * 0.016)) * cw * 0.6, floor - yy, lw * 1.6, lw, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        for (let i = 0; i < 4; i++) {
            drawVine(ctx, x0 + rand() * tw, baseY - w * 0.03, w * (0.03 + rand() * 0.03), rand, depth, lw);
        }
    }

    function islandSprite(rand, w, depth, kind) {
        const k = KINDS[kind];
        const h = w * k.aspect;            // height of the hanging rock
        const pad = w * k.pad;             // headroom for whatever stands on top
        const grassH = w * 0.085 * Math.sqrt(k.span);
        const o = offscreen(w, pad + grassH * 2 + h * 0.9);
        const ctx = o.ctx;
        const top = pad;
        const near = 1 - depth;
        const cx = w / 2;
        const rx = w * 0.5 * k.span;
        const gy = top + grassH * 0.45;
        const X = u => cx + u * rx;
        const edgeY = u => gy + Math.sqrt(Math.max(0, 1 - u * u)) * grassH;

        if (k.boulders) {
            for (const [bx, by, br] of [[0.1, 0.35, 0.075], [0.9, 0.12, 0.055]]) {
                const px = w * bx, py = top + h * by, r = w * br;
                ctx.fillStyle = haze([104, 86, 80], depth);
                ctx.beginPath();
                for (let i = 0; i < 7; i++) {
                    const a = i / 7 * Math.PI * 2;
                    const rr = r * (0.75 + rand() * 0.4);
                    ctx.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr * 1.2);
                }
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = haze([74, 160, 84], depth);
                ctx.beginPath();
                ctx.ellipse(px, py - r * 0.8, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Rocky underside hanging below the grass.
        const rockPath = new Path2D();
        rockPath.moveTo(X(-0.96), top + grassH * 0.4);
        const steps = 11;
        const tip = 0.4 + rand() * 0.25;
        const phase = rand() * Math.PI;
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const shape = k.ridged
                ? Math.pow(Math.sin(t * Math.PI), 0.35) * (0.5 + 0.5 * Math.abs(Math.sin(t * Math.PI * 2.5 + phase)))
                : Math.pow(t < tip ? t / tip : (1 - t) / (1 - tip), 0.75);
            const drop = shape * h * 0.74 * (0.8 + rand() * 0.25);
            rockPath.lineTo(X(-0.96 + 1.92 * t) + (rand() - 0.5) * rx * 0.1, top + grassH + drop);
        }
        rockPath.lineTo(X(0.96), top + grassH * 0.4);
        rockPath.closePath();

        const rock = ctx.createLinearGradient(0, top, 0, top + h * 0.85);
        rock.addColorStop(0, haze([136, 108, 86], depth));
        rock.addColorStop(1, haze([58, 50, 74], depth));
        ctx.fillStyle = rock;
        ctx.fill(rockPath);

        ctx.save();
        ctx.clip(rockPath);
        ctx.strokeStyle = `rgba(20, 10, 30, ${0.16 * near})`;
        const bands = Math.ceil(h * 0.8 / (w * 0.12));
        for (let b = 1; b <= bands; b++) {
            let y = top + grassH + b * w * 0.12 + rand() * 6;
            ctx.lineWidth = 2 + rand() * 3;
            ctx.beginPath();
            ctx.moveTo(0, y);
            for (let x = 0; x <= w; x += w / 8) {
                y += (rand() - 0.5) * w * 0.03;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        // Sunlit on the right, in shadow on the left.
        const light = ctx.createLinearGradient(X(-1), 0, X(1), 0);
        light.addColorStop(0, `rgba(0, 0, 30, ${0.3 * near})`);
        light.addColorStop(0.55, 'rgba(0, 0, 30, 0)');
        light.addColorStop(1, `rgba(255, 238, 205, ${0.22 * near})`);
        ctx.fillStyle = light;
        ctx.fillRect(0, top, w, h + grassH * 2);
        ctx.restore();

        // Soil lip, then the grass cap with tufts hanging over its front edge.
        ctx.fillStyle = haze([98, 74, 58], depth);
        ctx.beginPath();
        ctx.ellipse(cx, gy + grassH * 0.45, rx * 0.98, grassH * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = haze([74, 160, 84], depth);
        ctx.beginPath();
        ctx.ellipse(cx, gy, rx, grassH, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 12; i++) {
            const u = -0.92 + (i / 11) * 1.84 + (rand() - 0.5) * 0.08;
            const r = rx * (0.044 + rand() * 0.04);
            ctx.beginPath();
            ctx.ellipse(X(u), edgeY(u), r, r * 1.3, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = haze([118, 200, 108], depth);
        ctx.beginPath();
        ctx.ellipse(cx + rx * 0.1, gy - grassH * 0.2, rx * 0.76, grassH * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();

        // A grassy rise on top of the hill island.
        const mound = k.mound ? { x: cx - rx * 0.08, rx: rx * 0.62, ry: w * 0.15 } : null;
        if (mound) {
            ctx.fillStyle = haze([66, 150, 80], depth);
            ctx.beginPath();
            ctx.ellipse(mound.x, gy - grassH * 0.05, mound.rx, mound.ry, 0, Math.PI, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = haze([112, 194, 104], depth);
            ctx.beginPath();
            ctx.ellipse(mound.x + mound.rx * 0.15, gy - grassH * 0.05, mound.rx * 0.7, mound.ry * 0.8, 0, Math.PI * 1.05, Math.PI * 1.95);
            ctx.fill();
        }
        // v runs from the back of the grass (-1) to the front (1).
        const groundY = (x, v) => {
            let y = gy + v * grassH * 0.6;
            if (mound) {
                const n = (x - mound.x) / mound.rx;
                if (Math.abs(n) < 1) y -= mound.ry * Math.sqrt(1 - n * n) * 0.85;
            }
            return y;
        };

        // Trees scattered over the whole top, back to front, in loose clumps.
        const trees = [];
        let clump = 0;
        for (let i = 0; i < k.trees; i++) {
            let v = -0.85 + rand() * 1.25;
            const room = Math.sqrt(1 - v * v) * 0.88;
            if (i % 3 === 0) clump = (rand() * 2 - 1) * room;
            let u = Math.max(-room, Math.min(room, clump + (rand() - 0.5) * 0.45));
            // The temple keeps the middle: its trees stand behind it or at either end.
            if (kind === 'temple' && v > -0.45 && Math.abs(u) < 0.66) {
                if (i % 2) v = -0.85 + rand() * 0.35;
                else u = (u < 0 ? -1 : 1) * (0.68 + rand() * 0.18);
            }
            // Smaller toward the back.
            const th = w * (0.07 + rand() * 0.1) * (k.treeScale || 1) * (0.8 + (v + 1) * 0.16);
            trees.push({ u, v, th });
        }
        trees.sort((a, b) => a.v - b.v);
        const plant = t => drawTree(ctx, X(t.u), groundY(X(t.u), t.v), t.th, depth);
        const behindTemple = t => kind === 'temple' && t.v <= -0.45;
        trees.filter(behindTemple).forEach(plant);
        if (kind === 'temple') drawTemple(ctx, cx, gy - grassH * 0.05, w, depth, rand);
        trees.filter(t => !behindTemple(t)).forEach(plant);

        // Vines trailing down the rock face.
        for (let i = 0; i < k.vines; i++) {
            const u = -0.85 + rand() * 1.7;
            const len = Math.min(w * 0.5, h * (0.12 + rand() * 0.3));
            drawVine(ctx, X(u), edgeY(u), len, rand, depth, Math.max(1, w * 0.008));
        }

        // Waterfalls are drawn live (see drawFalls); the sprite only says where.
        const falls = k.falls.map(f => ({
            dx: X(f.u), dy: edgeY(f.u) - grassH * 0.15,
            len: f.len * h, wd: Math.max(2.5, f.wd * w), phase: rand(),
        }));
        return Object.assign(o, { falls, pad, grassH, rockH: h });
    }

    function buildIslands() {
        const rand = rng(42);
        const layout = [
            { kind: 'temple', x: 0.80, y: 0.13, w: 0.17, depth: 0.30 },
            { kind: 'mesa',   x: 0.50, y: 0.05, w: 0.15, depth: 0.50 },
            { kind: 'spire',  x: 0.57, y: 0.40, w: 0.05, depth: 0.66 },
            { kind: 'hill',   x: 0.66, y: 0.60, w: 0.07, depth: 0.80 },
            { kind: 'shard',  x: 0.06, y: 0.70, w: 0.05, depth: 0.88 },
        ];
        // Clouds that cling: u across the island, v down its rock, size against its width.
        const mistPlan = {
            temple: [{ behind: true, u: -0.6, v: 0.3, size: 1.0 }, { u: 0.55, v: 0.7, size: 0.6 }],
            spire: [{ u: 0.3, v: 0.55, size: 1.7 }],
            hill: [{ behind: true, u: 0.55, v: 0.3, size: 1.1 }],
            mesa: [{ u: -0.35, v: 1.0, size: 0.55 }],
        };
        const drifting = { temple: 0.2, mesa: 0.1, spire: 0.25 };
        const scale = Math.max(W, 700);
        islands = layout
            .map(l => {
                const sprite = islandSprite(rand, l.w * scale, l.depth, l.kind);
                const rockTop = sprite.pad + sprite.grassH;
                const mists = (mistPlan[l.kind] || []).map(m => {
                    const cloud = cloudSprite(rand, Math.max(70, sprite.w * m.size));
                    return {
                        sprite: cloud, behind: !!m.behind, phase: rand() * Math.PI * 2,
                        dx: m.u * sprite.w / 2,
                        dy: rockTop + m.v * sprite.rockH - cloud.h * 0.6,
                    };
                });
                // Clouds that drift past in front, and linger while they cross.
                const drifters = l.kind in drifting ? [0].map(() => {
                    const cloud = cloudSprite(rand, Math.max(110, sprite.w * 1.1));
                    const base = 13 * (1 - l.depth * 0.5);
                    return {
                        sprite: cloud, x: rand() * W, base, v: base,
                        dy: rockTop + drifting[l.kind] * sprite.rockH - cloud.h * 0.6,
                    };
                }) : [];
                return { sprite, mists, drifters, x: l.x * W, y: l.y * H, depth: l.depth, phase: rand() * Math.PI * 2 };
            })
            .sort((a, b) => b.depth - a.depth);
    }

    function buildSky() {
        buildBackdrop();
        buildBank();
        buildClouds();
        buildIslands();
    }

    function drawFalls(falls, ox, oy, t, fade, still) {
        for (const f of falls) {
            const x = ox + f.dx, y0 = oy + f.dy;
            // Spray around the column, then the column itself.
            for (const [wide, alpha] of [[2.2, 0.22], [1, 0.95]]) {
                const g = skyCtx.createLinearGradient(0, y0, 0, y0 + f.len);
                g.addColorStop(0, `rgba(255, 255, 255, ${alpha * fade})`);
                g.addColorStop(0.55, `rgba(240, 250, 255, ${alpha * 0.6 * fade})`);
                g.addColorStop(1, 'rgba(240, 250, 255, 0)');
                skyCtx.fillStyle = g;
                skyCtx.fillRect(x - f.wd * wide / 2, y0, f.wd * wide, f.len);
            }
            // Brighter streaks running down it.
            const run = still ? f.phase : t * 0.00045 + f.phase;
            for (let i = 0; i < 6; i++) {
                const p = (run + i / 6) % 1;
                skyCtx.fillStyle = `rgba(255, 255, 255, ${(1 - p) * 0.9 * fade})`;
                skyCtx.fillRect(x - f.wd * 0.42 + (i % 3) * f.wd * 0.3, y0 + p * f.len * 0.8, f.wd * 0.24, f.len * 0.1);
            }
            // Foam where it leaves the edge.
            skyCtx.fillStyle = `rgba(255, 255, 255, ${fade})`;
            skyCtx.beginPath();
            skyCtx.ellipse(x, y0, f.wd * 0.85, f.wd * 0.4, 0, 0, Math.PI * 2);
            skyCtx.fill();
            // Mist where it thins out.
            for (let i = 0; i < 3; i++) {
                const pulse = still ? 0 : Math.sin(t * 0.0016 + f.phase * 9 + i * 2.1);
                const r = f.wd * (2.4 + i * 0.9 + pulse * 0.4);
                const mx = x + (i - 1) * f.wd * 0.9, my = y0 + f.len * (0.72 + i * 0.06);
                const g = skyCtx.createRadialGradient(mx, my, 0, mx, my, r);
                g.addColorStop(0, `rgba(255, 255, 255, ${0.4 * fade})`);
                g.addColorStop(1, 'rgba(255, 255, 255, 0)');
                skyCtx.fillStyle = g;
                skyCtx.fillRect(mx - r, my - r, r * 2, r * 2);
            }
        }
    }

    function drawIsland(isl, t, dt, still, lift) {
        const s = isl.sprite;
        const bob = still ? 0 : Math.sin(t * 0.0005 + isl.phase) * 5 * (1 - isl.depth * 0.6);
        const ox = isl.x - s.w / 2;
        const oy = isl.y + bob + lift(isl.depth);
        const fade = 1 - isl.depth * 0.45;
        const drawMist = m => {
            const sway = still ? 0 : Math.sin(t * 0.0003 + m.phase) * s.w * 0.05;
            skyCtx.globalAlpha = 0.9 * fade;
            skyCtx.drawImage(m.sprite.c, isl.x + m.dx - m.sprite.w / 2 + sway, oy + m.dy, m.sprite.w, m.sprite.h);
            skyCtx.globalAlpha = 1;
        };

        isl.mists.filter(m => m.behind).forEach(drawMist);
        skyCtx.drawImage(s.c, ox, oy, s.w, s.h);
        drawFalls(s.falls, ox, oy, t, fade, still);
        isl.mists.filter(m => !m.behind).forEach(drawMist);

        for (const d of isl.drifters) {
            if (!still) {
                // Slow right down while crossing the island, as if snagged on it.
                const mid = d.x + d.sprite.w / 2;
                const crossing = Math.abs(mid - isl.x) < s.w * 0.5 + d.sprite.w * 0.35;
                d.v += ((crossing ? d.base * 0.12 : d.base) - d.v) * Math.min(1, dt * 1.5);
                d.x += d.v * dt;
                if (d.x > W) d.x = -d.sprite.w;
            }
            skyCtx.globalAlpha = 0.92 * fade;
            skyCtx.drawImage(d.sprite.c, d.x, isl.y + lift(isl.depth) + d.dy, d.sprite.w, d.sprite.h);
            skyCtx.globalAlpha = 1;
        }
    }

    function drawSky(t, dt) {
        const still = reduceMotion.matches;
        const scroll = window.scrollY || 0;
        // Nearer things slide further as the page scrolls.
        const lift = d => (still ? 0 : -scroll * 0.05 * (1 - d));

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

        const drawCloud = c => {
            if (!still) {
                c.x += c.speed * dt;
                if (c.x > W) c.x = -c.sprite.w;
            }
            skyCtx.globalAlpha = c.alpha;
            skyCtx.drawImage(c.sprite.c, c.x, c.y + lift(c.far) * 0.6, c.sprite.w, c.sprite.h);
            skyCtx.globalAlpha = 1;
        };

        // Back to front. The flock is threaded through: each bird is drawn
        // before the first island that is nearer than it, so it passes behind.
        boidCursor = 0;
        clouds.filter(c => c.far >= 0.5).forEach(drawCloud);
        for (const isl of islands) {
            drawBoidsBeyond(isl.depth);
            drawIsland(isl, t, dt, still, lift);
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
        const age = Math.max(0, now - flash.t0);    // a busy frame's clock can trail the click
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
    let boidCursor = 0;
    let ripples = [];
    const ZD = 420;          // depth of the flock's airspace, in world units
    const PERSP = 1.3;       // how much smaller the far end of it looks

    // Project a boid from the world onto the screen.
    function place(b) {
        b.s = 1 / (1 + PERSP * b.z / ZD);
        b.sx = W / 2 + (b.x - W / 2) * b.s;
        b.sy = H / 2 + (b.y - H / 2) * b.s;
    }

    function maybeBoid(s) {
        if (boids.length >= MAX_BOIDS || s.x < -50 || s.x > W + 50) return;
        const speed = Math.hypot(s.vx, s.vy) || 1;
        const cap = Math.min(1, BOID_MAX / speed);
        // Born at the surface the night broke from, heading into the sky.
        const b = {
            x: Math.min(Math.max(s.x, 10), W - 10),
            y: Math.min(Math.max(s.y, 10), H - 10),
            z: Math.random() * 30,
            vx: s.vx * cap,
            vy: s.vy * cap,
            vz: 30 + Math.random() * 90,
            heading: Math.atan2(s.vy, s.vx),
            size: 0.8 + Math.random() * 0.55,
            phase: Math.random() * Math.PI * 2,
            gold: Math.random() < 0.12,
            lane: 0.08 + Math.random() * 0.84,
            pace: 0.5 + Math.random() * 0.6,     // some hurry, some dawdle
            burst: 0, burstLen: 1, climb: false, effort: 0,
        };
        if (reduceMotion.matches) {
            // A flock that holds still: spread over the sky, facing the way it would fly.
            b.x = Math.random() * W;
            b.y = b.lane * H;
            b.z = Math.random() * ZD;
            b.heading = (Math.random() - 0.5) * 0.5;
        }
        place(b);
        boids.push(b);
        boids.sort((p, q) => q.z - p.z);
    }

    const BOID_MAX = 150;
    const BOID_MIN = 70;

    function updateBoids(dt) {
        const SEE = 60, SEP = 20, TURN = 420, FLEE = 110, WRAP = 16;
        const maxS = BOID_MAX, minS = BOID_MIN;
        const CRUISE = maxS * 0.8;    // rightward, with the clouds

        // Spatial grid (on x and y) keeps neighbour lookups cheap.
        const grid = new Map();
        const key = (gx, gy) => (gx << 16) ^ (gy & 0xffff);
        for (const b of boids) {
            const k = key(Math.floor(b.x / SEE), Math.floor(b.y / SEE));
            if (!grid.has(k)) grid.set(k, []);
            grid.get(k).push(b);
        }

        for (const b of boids) {
            let n = 0, ax = 0, ay = 0, az = 0, cx = 0, cy = 0, cz = 0, sx = 0, sy = 0, sz = 0;
            const gx = Math.floor(b.x / SEE), gy = Math.floor(b.y / SEE);
            for (let i = -1; i <= 1; i++) {
                for (let j = -1; j <= 1; j++) {
                    const cell = grid.get(key(gx + i, gy + j));
                    if (!cell) continue;
                    for (const o of cell) {
                        if (o === b) continue;
                        const dx = o.x - b.x, dy = o.y - b.y, dz = o.z - b.z;
                        const d2 = dx * dx + dy * dy + dz * dz;
                        if (d2 > SEE * SEE) continue;
                        n++;
                        ax += o.vx; ay += o.vy; az += o.vz;
                        cx += o.x; cy += o.y; cz += o.z;
                        if (d2 < SEP * SEP && d2 > 0) {
                            const d = Math.sqrt(d2);
                            sx -= dx / d * (SEP - d);
                            sy -= dy / d * (SEP - d);
                            sz -= dz / d * (SEP - d);
                        }
                    }
                }
            }

            let fx = 0, fy = 0, fz = 0;
            if (n) {
                fx += (ax / n - b.vx) * 1.2 + (cx / n - b.x) * 0.9 + sx * 9;
                fy += (ay / n - b.vy) * 1.2 + (cy / n - b.y) * 0.9 + sy * 9;
                fz += (az / n - b.vz) * 1.2 + (cz / n - b.z) * 0.9 + sz * 9;
            }

            // The grand migration: everyone leans the same way across the sky,
            // levels out, and rises and dips a little on a long swell.
            fx += (CRUISE * b.pace - b.vx) * 0.7;
            fy += -b.vy * 0.9 + Math.sin(b.phase * 0.07 + b.size * 30) * 26;
            // Each keeps loosely to its own altitude, so the migration fills the sky.
            fy += (b.lane * H - b.y) * 0.35;

            // Now and then one puts in a burst of hard flapping: to catch up
            // when its group has pulled ahead, or to climb for a moment.
            if (b.burst > 0) {
                b.burst -= dt;
                b.effort = Math.sin(Math.PI * clamp01(b.burst / b.burstLen));   // eases in and out
                if (b.climb) fy -= 170 * b.effort;
                else fx += 180 * b.effort;
            } else {
                b.effort = 0;
                const lagging = n > 0 && cx / n - b.x > 22;
                if (Math.random() < dt * (lagging ? 0.5 : 0.05)) {
                    b.burstLen = b.burst = 0.9 + Math.random() * 0.8;
                    b.climb = !lagging && Math.random() < 0.6;
                }
            }

            // The screen wraps (see below); only depth has walls to turn from.
            if (b.z < 30) fz += TURN * 0.5;
            if (b.z > ZD - 30) fz -= TURN * 0.5;

            // Shy of the cursor.
            const px = b.sx - pointer.x, py = b.sy - pointer.y;
            const pd = Math.hypot(px, py);
            if (pd < FLEE && pd > 0) {
                fx += px / pd * (FLEE - pd) * 14;
                fy += py / pd * (FLEE - pd) * 14;
            }

            b.vx += fx * dt;
            b.vy += fy * dt;
            b.vz += fz * dt;
            const sp = Math.hypot(b.vx, b.vy, b.vz) || 1;
            const clamped = Math.min(maxS, Math.max(minS, sp));
            b.vx *= clamped / sp;
            b.vy *= clamped / sp;
            // Mostly across the view; never straight at it or away from it.
            b.vz = Math.max(-clamped * 0.5, Math.min(clamped * 0.5, b.vz * clamped / sp));
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.z = Math.max(0, Math.min(ZD, b.z + b.vz * dt));
            place(b);
            // Pac-Man rules: fly fully off one edge, come back in at the other.
            if (b.sx < -WRAP) b.x += (W + WRAP * 2) / b.s;
            else if (b.sx > W + WRAP) b.x -= (W + WRAP * 2) / b.s;
            if (b.sy < -WRAP) b.y += (H + WRAP * 2) / b.s;
            else if (b.sy > H + WRAP) b.y -= (H + WRAP * 2) / b.s;
            place(b);

            // Ease the heading, so a jostled boid doesn't flicker.
            let turn = Math.atan2(b.vy, b.vx) - b.heading;
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            b.heading += turn * Math.min(1, dt * 10);
            b.phase += dt * (3.2 + clamped * 0.012) * (1 + 2.4 * b.effort);
        }
        // Farthest first, ready to be drawn back to front.
        boids.sort((p, q) => q.z - p.z);
    }

    // One fin of a sky fish: from the nose, out along the leading edge to the
    // tip, round the rear lobe and back in to the notch. `tip` is how far the
    // fin tip sits from the body line on screen (negative is up).
    function finPath(ctx, tip) {
        ctx.beginPath();
        ctx.moveTo(5.5, 0);
        ctx.quadraticCurveTo(1.0, tip * 0.42, -1.0, tip);
        ctx.bezierCurveTo(-5.4, tip * 0.62, -5.8, tip * 0.05, -3.2, 0);
        ctx.closePath();
    }

    function drawBoid(b) {
        const d = b.z / ZD;
        // A sky fish is a heart flying point-first, wide like a manta ray, and
        // we watch it from the side and a little above. So its two fins beat up
        // and down together, the far one showing just past the near one.
        const TILT = 0.36;       // how far above side-on we are, in radians
        const REACH = 6.2;       // body line to fin tip
        const glide = clamp01((Math.sin(b.phase * 0.17 + b.size * 40) - 0.05) * 3);
        // A burst means no gliding and deeper strokes.
        const e = b.effort;
        const held = glide * (1 - e);
        const stroke = 0.12 + (0.8 + 0.3 * e) * Math.sin(b.phase);   // fin angle above level
        const angle = stroke + (0.24 - stroke) * held;               // gliding holds a shallow V
        const lift = REACH * Math.sin(angle) * Math.cos(TILT);
        const spread = REACH * Math.cos(angle) * Math.sin(TILT);

        const k = b.size * b.s * 1.4;
        skyCtx.save();
        skyCtx.translate(b.sx, b.sy);
        skyCtx.rotate(b.heading);
        // Keep the back uppermost when it flies right to left.
        skyCtx.scale(k, Math.cos(b.heading) < 0 ? -k : k);

        // Distance fades the night-black toward sky blue.
        const shade = m => `rgb(${Math.round(10 + 105 * m)}, ${Math.round(10 + 150 * m)}, ${Math.round(10 + 200 * m)})`;
        const m = d * 0.55;
        const edge = () => {
            if (!b.gold) return;
            skyCtx.strokeStyle = `rgba(212, 175, 55, ${0.95 - d * 0.4})`;
            skyCtx.lineWidth = 0.9;
            skyCtx.stroke();
        };

        // Far fin, a touch paler; then the body; then the near fin.
        finPath(skyCtx, -spread - lift);
        skyCtx.fillStyle = shade(m + 0.16);
        skyCtx.fill();
        edge();
        skyCtx.fillStyle = shade(m);
        skyCtx.beginPath();
        skyCtx.ellipse(0.9, 0, 4.4, 0.75, 0, 0, Math.PI * 2);
        skyCtx.fill();
        finPath(skyCtx, spread - lift);
        skyCtx.fill();
        edge();
        skyCtx.restore();
    }

    // Draw the sky fish that are farther away than this depth (0 near .. 1 far).
    function drawBoidsBeyond(depth) {
        while (boidCursor < boids.length && boids[boidCursor].z / ZD > depth) drawBoid(boids[boidCursor++]);
    }

    function scatter(x, y) {
        if (reduceMotion.matches) return;
        ripples.push({ x, y, t0: performance.now() });
        for (const b of boids) {
            const dx = b.sx - x, dy = b.sy - y;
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
            const p = clamp01((now - r.t0) / 600);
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
        // Don't drop the keyboard's place on the page when its button goes away.
        const held = document.activeElement === patch || document.activeElement === nonsense;
        crack.hidden = false;
        if (held) crack.focus({ preventScroll: true });
        patch.hidden = true;
        nonsense.hidden = true;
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
        setNonsense(false);
        say('The night is patched.');
    }

    /* ------------------------------------------------------------------
       Loop and wiring
       ------------------------------------------------------------------ */

    let last = 0;

    function frame(t) {
        const dtMs = Math.min(50, t - (last || t));
        last = t;
        const dt = dtMs / 1000;
        if (!reduceMotion.matches) updateBoids(dt);
        drawSky(t, dt);
        if (shards.length) {
            const alive = updateShards(dtMs);
            drawShards();
            if (!alive) shards = [];
        }
        drawFlash(t);
        drawBoidsBeyond(-1);    // whoever is nearer than every island
        drawRipples(t);
        if (mending && drawMend(t)) { finishMend(); return; }
        rafId = requestAnimationFrame(frame);
    }

    function shatter(x, y) {
        broken = true;
        impact.x = x;
        impact.y = y;
        clearCracks();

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
        nonsense.hidden = false;
        if (document.activeElement === crack) patch.focus({ preventScroll: true });
        crack.hidden = true;
        say('The night shattered into a bright sky. Press Escape to patch it.');
        rafId = requestAnimationFrame(frame);
    }

    // Tells screen readers what the canvases show.
    const status = document.createElement('div');
    status.className = 'sky-status';
    status.setAttribute('role', 'status');
    document.body.appendChild(status);
    const say = text => { status.textContent = text; };

    function strike(x, y) {
        clearTimeout(forgetTimer);
        if (!clicks) clearCracks();     // the last ones may still be fading
        clicks++;
        if (clicks < 3) {
            addCrack(x, y, clicks);
            say(clicks === 1 ? 'A crack in the night.' : 'Daylight leaks through the cracks.');
        } else shatter(x, y);
    }

    // The keyboard's way in. Its presses are never strays, so they aren't forgotten.
    const crack = document.createElement('button');
    crack.type = 'button';
    crack.className = 'sky-patch sky-crack';
    crack.textContent = 'Crack the night';
    crack.addEventListener('click', () => {
        if (!broken && !mending) strike(W * 0.7, H * 0.4);
    });
    document.body.appendChild(crack);

    const patch = document.createElement('button');
    patch.type = 'button';
    patch.className = 'sky-patch';
    patch.textContent = 'Patch the night';
    patch.hidden = true;
    patch.addEventListener('click', startMend);
    document.body.appendChild(patch);

    // "No nonsense" clears the page's content away so only the sky is left;
    // "Yes nonsense" brings it back.
    const nonsense = document.createElement('button');
    nonsense.type = 'button';
    nonsense.className = 'sky-patch sky-nonsense';
    nonsense.hidden = true;
    const nonsenseHelp = document.createElement('span');
    nonsenseHelp.id = 'sky-nonsense-help';
    nonsenseHelp.hidden = true;
    nonsense.setAttribute('aria-describedby', nonsenseHelp.id);
    function setNonsense(cleared) {
        document.body.classList.toggle('sky-clear', cleared);
        nonsense.textContent = cleared ? 'Yes nonsense' : 'No nonsense';
        nonsenseHelp.textContent = cleared
            ? 'Brings the page back.'
            : 'Hides the page and leaves only the sky.';
    }
    setNonsense(false);
    nonsense.addEventListener('click', () => setNonsense(!document.body.classList.contains('sky-clear')));
    document.body.append(nonsense, nonsenseHelp);

    document.addEventListener('click', e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (mending || e.target.closest(NOT_BACKGROUND)) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && String(sel).trim()) return;

        if (broken) { scatter(e.clientX, e.clientY); return; }
        strike(e.clientX, e.clientY);
        if (!broken) forgetTimer = setTimeout(forgetCracks, FORGET_MS);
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
            }
        }, 120);
    });
})();
