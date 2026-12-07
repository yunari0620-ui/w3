(() => {
  "use strict";

  /* =========================================================
     0. Đọc cấu hình từ file config.js (window.BIO_CONFIG)
     ========================================================= */
  const BIO_CONFIG = window.BIO_CONFIG || {
    media: { backgroundMedia: "", bannerMedia: "", bannerTitle: "", bannerSubtitle: "" },
    profile: { avatar: "", name: "Bio", subtitle: "", initialViews: 0, quote: "", location: "Việt Nam" },
    studio: { avatar: "", status: "", title: "", subtitle: "", initialSeconds: 0 },
    donate: { cardTitle: "DONATE", cardDesc: "", modalTitle: "DONATE", modalIntro: "", qrImage: "", bankName: "", accountNumber: "", accountName: "", transferNote: "" },
    hiSeri: { cardTitle: "Hi Seri", cardDesc: "Bộ sưu tập", modalTitle: "Hi Seri", modalIntro: "", modalBoxHtml: "" },
    discordCard: { avatar: "", displayName: "", username: "", url: "https://discord.com", statusText: "", roleText: "", note: "" },
    youtubeCard: { avatar: "", displayName: "", handle: "", url: "https://youtube.com", subscribers: "0", videos: "0", views: "0", contentTags: "", highlight: "", note: "" },
    tiktokCard: { avatar: "", displayName: "", handle: "", url: "https://tiktok.com", topic: "", hashtag: "", note: "" },
    tracks: [{ title: "", artist: "", duration: "0:00", src: "", lyric: "" }],
    weather: { autoSwitch: true, switchIntervalSec: 15, modes: ["rain", "sakura", "leaves"], initialMode: "rain", initialIntensityIdx: 1 },
  };

  /* =========================================================
     0.5. Bộ nhớ tạm (localStorage) lưu bộ đếm thời gian & chỉ số
     ========================================================= */
  const BioStorage = (() => {
    const STORAGE_KEY = "bio_cache_v2";
    const defaults = {
      studioSeconds: BIO_CONFIG.studio?.initialSeconds ?? 5 * 3600 + 20 * 60 + 49,
      views: BIO_CONFIG.profile?.initialViews ?? 3811,
      trackIdx: 0,
      trackProgress: 68,
      isPlaying: true,
      weatherMode: BIO_CONFIG.weather?.initialMode || "rain",
      weatherAuto: BIO_CONFIG.weather?.autoSwitch ?? true,
      weatherIntensityIdx: BIO_CONFIG.weather?.initialIntensityIdx ?? 1,
      moodIdx: 0,
    };

    let state = { ...defaults };
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          state = { ...defaults, ...parsed };
        }
      }
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }

    function save() {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore storage quota / privacy errors
      }
    }

    return {
      get: (key) => state[key],
      set: (key, val) => {
        state[key] = val;
        save();
      },
      patch: (obj) => {
        Object.assign(state, obj);
        save();
      },
      save,
    };
  })();

  /* =========================================================
     1. Photographic Refractive Rain + Flower/Leaf Engine
     ========================================================= */
  class RainEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;

      this.enabled = true;
      this.mode = BIO_CONFIG.weather.initialMode || "rain";
      this.intensities = [
        { label: "Nhẹ", count: 65, petalCount: 22, speedMin: 5.5, speedMax: 8.5 },
        { label: "Vừa", count: 120, petalCount: 38, speedMin: 7.5, speedMax: 11.5 },
        { label: "Nặng", count: 195, petalCount: 58, speedMin: 10, speedMax: 14.5 },
      ];
      this.intensityIdx = 1;

      this.drops = [];
      this.sprays = [];     // Tiny fast micro-spray on impact
      this.edgeGlints = []; // Crisp 1px specular glints on card top borders
      this.glassDrops = []; // Realistic refractive water drops on cards
      this.petals = [];     // Falling flowers & autumn leaves
      this.restingItems = []; // Flowers/leaves resting gently on card top edges
      this.surfaces = [];
      this.surfaceHitTimers = new WeakMap();

      this.mouse = { x: -9999, y: -9999, vx: 0, active: false };
      this.time = 0;

      this.resize();
      this.populateParticles();
      this.updateSurfaces();
      if (this.mode === "rain") this.seedInitialGlassDrops();
      this.bindEvents();
      this.loop();
    }

    bindEvents() {
      window.addEventListener("resize", () => {
        this.resize();
        this.updateSurfaces();
      });

      window.addEventListener(
        "scroll",
        () => {
          this.updateSurfaces();
        },
        { passive: true }
      );

      window.addEventListener("pointermove", (e) => {
        const dx = e.clientX - this.mouse.x;
        this.mouse.vx = Math.max(-5, Math.min(5, dx * 0.14));
        this.mouse.x = e.clientX;
        this.mouse.y = e.clientY;
        this.mouse.active = true;

        // Disturb resting glass drops near cursor so they start sliding
        for (let i = 0; i < this.glassDrops.length; i++) {
          const g = this.glassDrops[i];
          if (!g.sliding && Math.hypot(g.x - this.mouse.x, g.y - this.mouse.y) < 28) {
            if (Math.random() < 0.22) {
              g.sliding = true;
              g.vy = 0.45 + Math.random() * 0.5;
            }
          }
        }
      });

      window.addEventListener("pointerleave", () => {
        this.mouse.active = false;
      });

      window.addEventListener("pointerdown", (e) => {
        if (!this.enabled) return;
        this.spawnImpact(e.clientX, e.clientY, null, 1.2);
      });
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    updateSurfaces() {
      const els = document.querySelectorAll(".rain-surface");
      const list = [];
      els.forEach((el) => {
        if (el.offsetParent === null) return;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < this.height) {
          list.push({
            el,
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          });
        }
      });
      this.surfaces = list;
    }

    seedInitialGlassDrops() {
      // Seed subtle condensation/raindrops on visible cards
      for (let s = 0; s < this.surfaces.length; s++) {
        const surf = this.surfaces[s];
        if (surf.height < 36) continue;
        const n = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) {
          this.glassDrops.push({
            surfaceEl: surf.el,
            relX: 10 + Math.random() * Math.max(10, surf.width - 20),
            relY: 2 + Math.random() * Math.min(18, surf.height * 0.3),
            x: 0,
            y: 0,
            r: 1.2 + Math.random() * 1.4,
            vy: 0,
            vx: 0,
            sliding: false,
            trail: [],
            life: 0.7 + Math.random() * 0.3,
          });
        }
      }
    }

    getWind() {
      return -0.85 + Math.sin(this.time * 0.008) * 0.35 + Math.cos(this.time * 0.018) * 0.18;
    }

    createDrop(randomY = false) {
      const cfg = this.intensities[this.intensityIdx];
      const depth = 0.35 + Math.random() * 0.65;
      const speed =
        (cfg.speedMin + Math.random() * (cfg.speedMax - cfg.speedMin)) * (0.65 + depth * 0.42);

      // Focus ~55% of drops over the central bio column so more drops hit the cards
      const focusCenter = Math.random() < 0.55;
      const x = focusCenter
        ? this.width * 0.5 + (Math.random() - 0.5) * 480
        : Math.random() * (this.width + 220) - 110;

      return {
        x,
        y: randomY ? Math.random() * this.height : -30 - Math.random() * 140,
        len: (14 + Math.random() * 18) * depth,
        speed,
        vx: 0,
        depth,
        alpha: 0.18 + depth * 0.28,
        thickness: 0.75 + depth * 0.85,
        collides: depth > 0.38,
        // Distribute hits across upper AND lower content cards
        skipHits: Math.floor(Math.random() * Math.max(1, this.surfaces.length)),
      };
    }

    populateDrops() {
      this.populateParticles();
    }

    createPetal(kind, randomY = false) {
      const isSakura = kind === "sakura";
      const sakuraColors = ["#fbcfe8", "#f9a8d4", "#fdf2f8", "#f472b6"];
      const leafColors = ["#d97706", "#dc2626", "#ea580c", "#f59e0b", "#b45309"];
      const palette = isSakura ? sakuraColors : leafColors;
      return {
        kind,
        x: Math.random() * (this.width + 120) - 60,
        y: randomY ? Math.random() * this.height : -20 - Math.random() * 80,
        size: isSakura ? 4.5 + Math.random() * 4 : 5.5 + Math.random() * 5,
        vy: (isSakura ? 0.9 : 1.15) + Math.random() * 1.1,
        vx: -0.4 - Math.random() * 0.6,
        swayAmp: 0.4 + Math.random() * 0.7,
        swayFreq: 0.02 + Math.random() * 0.02,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.04,
        flip: Math.random() * Math.PI * 2,
        vFlip: 0.03 + Math.random() * 0.04,
        color: palette[Math.floor(Math.random() * palette.length)],
        alpha: 0.68 + Math.random() * 0.28,
        skipHits: Math.floor(Math.random() * Math.max(1, this.surfaces.length)),
      };
    }

    populateParticles() {
      const cfg = this.intensities[this.intensityIdx];
      if (this.mode === "rain") {
        while (this.drops.length < cfg.count) {
          this.drops.push(this.createDrop(true));
        }
        if (this.drops.length > cfg.count) this.drops.length = cfg.count;
      } else {
        while (this.petals.length < cfg.petalCount) {
          this.petals.push(this.createPetal(this.mode, true));
        }
        if (this.petals.length > cfg.petalCount) this.petals.length = cfg.petalCount;
      }
    }

    setMode(newMode) {
      this.mode = newMode;
      if (newMode === "rain") {
        this.populateParticles();
      } else {
        const cfg = this.intensities[this.intensityIdx];
        // Spawn fresh petals/leaves from the top for a smooth transition
        while (this.petals.length < cfg.petalCount) {
          this.petals.push(this.createPetal(newMode, false));
        }
      }
    }

    setIntensity(idx) {
      this.intensityIdx = idx % this.intensities.length;
      this.populateParticles();
      return this.intensities[this.intensityIdx].label;
    }

    setEnabled(val) {
      this.enabled = val;
      if (!val) {
        this.ctx.clearRect(0, 0, this.width, this.height);
      }
    }

    spawnImpact(x, y, surface, power = 1) {
      // Soft, gentle micro-droplets on impact
      const count = Math.floor((2 + Math.random() * 2) * power);
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * (0.18 + Math.random() * 0.64);
        const spd = (0.7 + Math.random() * 1.35) * power;
        this.sprays.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          r: 0.8 + Math.random() * 0.7,
          life: 1,
          decay: 0.036 + Math.random() * 0.024,
        });
      }

      if (surface) {
        // Soft expanding specular glint along the top edge
        if (this.edgeGlints.length < 30) {
          this.edgeGlints.push({
            surfaceEl: surface.el,
            relX: x - surface.left,
            w: 12 + Math.random() * 16,
            life: 1,
          });
        }

        // Accumulate or merge refractive water drop on the card
        const relX = x - surface.left;
        let merged = false;
        for (let i = 0; i < this.glassDrops.length; i++) {
          const g = this.glassDrops[i];
          if (g.surfaceEl === surface.el && !g.sliding && Math.abs(g.relX - relX) < 12 && g.relY < 10) {
            g.r = Math.min(3.1, g.r + 0.45);
            g.life = 1;
            if (g.r > 1.55 && Math.random() < 0.8) {
              g.sliding = true;
              g.vy = 0.25 + Math.random() * 0.35;
            }
            merged = true;
            break;
          }
        }
        if (!merged && this.glassDrops.length < 64 && Math.random() < 0.72) {
          const startSliding = Math.random() < 0.35;
          this.glassDrops.push({
            surfaceEl: surface.el,
            relX,
            relY: 1.5,
            x,
            y: surface.top + 1.5,
            r: 1.15 + Math.random() * 0.95,
            vy: startSliding ? 0.22 + Math.random() * 0.28 : 0,
            vx: 0,
            sliding: startSliding,
            trail: [],
            life: 1,
          });
        }

        if (surface.el) {
          surface.el.style.setProperty("--wet-opacity", "0.62");
          surface.el.style.setProperty("--wet-bevel", "0.18");
          clearTimeout(this.surfaceHitTimers.get(surface.el));
          const timer = setTimeout(() => {
            surface.el.style.setProperty("--wet-opacity", "0.16");
            surface.el.style.setProperty("--wet-bevel", "0.08");
          }, 180);
          this.surfaceHitTimers.set(surface.el, timer);
        }
      }
    }

    update() {
      if (!this.enabled) return;
      this.time++;

      const wind = this.getWind();
      const mouseWind = this.mouse.active ? this.mouse.vx * 0.2 : 0;

      // Update raindrops (when in rain mode, or let remaining drops fall out smoothly)
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        const prevY = d.y;
        const vx = (wind + mouseWind) * d.depth;
        d.vx = vx;
        d.x += vx;
        d.y += d.speed;

        if (this.mouse.active) {
          const dx = d.x - this.mouse.x;
          const dy = d.y - this.mouse.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 4600 && distSq > 1) {
            const dist = Math.sqrt(distSq);
            d.x += ((68 - dist) / 68) * (dx / dist) * 2.8;
          }
        }

        let hit = false;
        if (d.collides) {
          for (let s = 0; s < this.surfaces.length; s++) {
            const surf = this.surfaces[s];
            if (
              prevY <= surf.top &&
              d.y >= surf.top &&
              d.x >= surf.left + 2 &&
              d.x <= surf.right - 2
            ) {
              if (d.skipHits > 0) {
                d.skipHits--;
                continue;
              }
              this.spawnImpact(d.x, surf.top, surf, 0.7 + d.depth * 0.35);
              if (this.mode === "rain") {
                this.drops[i] = this.createDrop(false);
              } else {
                this.drops.splice(i, 1);
              }
              hit = true;
              break;
            }
          }
        }

        if (!hit && (d.y > this.height + 50 || d.x < -160 || d.x > this.width + 160)) {
          if (this.mode === "rain") {
            this.drops[i] = this.createDrop(false);
          } else {
            this.drops.splice(i, 1);
          }
        }
      }

      // Update falling flowers & leaves
      for (let i = this.petals.length - 1; i >= 0; i--) {
        const p = this.petals[i];
        const prevY = p.y;
        p.phase += p.swayFreq;
        p.x += p.vx + Math.sin(p.phase) * p.swayAmp + mouseWind * 0.35;
        p.y += p.vy;
        p.rot += p.vRot;
        p.flip += p.vFlip;

        // Cursor breeze pushes petals/leaves gently
        if (this.mouse.active) {
          const dx = p.x - this.mouse.x;
          const dy = p.y - this.mouse.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 64 && dist > 1) {
            p.x += (dx / dist) * 1.8;
            p.y += (dy / dist) * 0.8;
          }
        }

        // Land gently on top edge of .rain-surface cards
        let landed = false;
        for (let s = 0; s < this.surfaces.length; s++) {
          const surf = this.surfaces[s];
          if (
            prevY <= surf.top &&
            p.y >= surf.top &&
            p.x >= surf.left + 8 &&
            p.x <= surf.right - 8
          ) {
            if (p.skipHits > 0) {
              p.skipHits--;
              continue;
            }
            if (Math.random() < 0.55) {
              if (this.restingItems.length < 28) {
                this.restingItems.push({
                  surfaceEl: surf.el,
                  relX: p.x - surf.left,
                  size: p.size,
                  rot: p.rot,
                  color: p.color,
                  kind: p.kind,
                  life: 1,
                });
              }
              if (this.mode === "sakura" || this.mode === "leaves") {
                this.petals[i] = this.createPetal(this.mode, false);
              } else {
                this.petals.splice(i, 1);
              }
              landed = true;
              break;
            }
          }
        }

        if (!landed && (p.y > this.height + 30 || p.x < -60 || p.x > this.width + 60)) {
          if (this.mode === "sakura" || this.mode === "leaves") {
            this.petals[i] = this.createPetal(this.mode, false);
          } else {
            this.petals.splice(i, 1);
          }
        }
      }

      // Update resting flowers/leaves on card top borders
      for (let i = this.restingItems.length - 1; i >= 0; i--) {
        const item = this.restingItems[i];
        const surf = this.surfaces.find((s) => s.el === item.surfaceEl);
        if (!surf) {
          this.restingItems.splice(i, 1);
          continue;
        }
        item.x = surf.left + item.relX;
        item.y = surf.top;
        item.life -= 0.004;
        if (item.life <= 0) this.restingItems.splice(i, 1);
      }

      // Update gentle micro-droplets
      for (let i = this.sprays.length - 1; i >= 0; i--) {
        const p = this.sprays[i];
        p.vx *= 0.96;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.11;
        p.life -= p.decay;
        if (p.life <= 0) this.sprays.splice(i, 1);
      }

      // Update soft edge glints (linger longer)
      for (let i = this.edgeGlints.length - 1; i >= 0; i--) {
        this.edgeGlints[i].life -= 0.018;
        if (this.edgeGlints[i].life <= 0) this.edgeGlints.splice(i, 1);
      }

      // Update refractive water drops on cards
      for (let i = this.glassDrops.length - 1; i >= 0; i--) {
        const g = this.glassDrops[i];
        const surf = this.surfaces.find((s) => s.el === g.surfaceEl);
        if (!surf) {
          this.glassDrops.splice(i, 1);
          continue;
        }

        if (g.sliding) {
          // Organic meandering gravity slide (stick-slip)
          if (Math.random() < 0.08) {
            g.vx = (Math.random() - 0.5) * 0.35;
          }
          g.vy = Math.min(1.35, g.vy + 0.012);
          const stall = Math.sin(this.time * 0.14 + i) > 0.78 ? 0.25 : 1;
          g.relX += g.vx * stall;
          g.relY += g.vy * stall;

          // Keep inside card bounds
          g.relX = Math.max(4, Math.min(surf.width - 4, g.relX));

          if (this.time % 2 === 0 && g.relY < surf.height - 4) {
            g.trail.push({ relX: g.relX, relY: g.relY, a: 0.85 });
            if (g.trail.length > 36) g.trail.shift();
          }

          if (g.relY >= surf.height - 4) {
            g.relY = surf.height - 4;
            g.life -= 0.012;
          }
        } else {
          g.life -= 0.0007;
        }

        for (let t = 0; t < g.trail.length; t++) {
          g.trail[t].a *= 0.992;
        }

        g.x = surf.left + g.relX;
        g.y = surf.top + g.relY;

        if (g.life <= 0) {
          this.glassDrops.splice(i, 1);
        }
      }
    }

    draw() {
      if (!this.enabled) return;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      // 1. Crisp motion-blurred rain streaks + droplet tip
      ctx.lineCap = "round";
      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i];
        const tailX = d.x - (d.vx || -1.5) * (d.len / d.speed);
        const tailY = d.y - d.len;

        const grad = ctx.createLinearGradient(tailX, tailY, d.x, d.y);
        grad.addColorStop(0, "rgba(210, 232, 255, 0)");
        grad.addColorStop(0.55, `rgba(218, 236, 255, ${d.alpha * 0.5})`);
        grad.addColorStop(1, `rgba(242, 248, 255, ${d.alpha})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = d.thickness;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();

        // Small bright raindrop head
        ctx.fillStyle = `rgba(245, 250, 255, ${Math.min(0.85, d.alpha * 1.25)})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.thickness * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Crisp 1px top-border impact glints
      for (let i = 0; i < this.edgeGlints.length; i++) {
        const eg = this.edgeGlints[i];
        const surf = this.surfaces.find((s) => s.el === eg.surfaceEl);
        if (!surf) continue;
        const gx = surf.left + eg.relX;
        const gy = surf.top;
        const gGrad = ctx.createLinearGradient(gx - eg.w, gy, gx + eg.w, gy);
        gGrad.addColorStop(0, "rgba(255, 245, 235, 0)");
        gGrad.addColorStop(0.5, `rgba(255, 250, 245, ${eg.life * 0.35})`);
        gGrad.addColorStop(1, "rgba(255, 245, 235, 0)");
        ctx.strokeStyle = gGrad;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(gx - eg.w, gy);
        ctx.lineTo(gx + eg.w, gy);
        ctx.stroke();
      }

      // 3. Soft gentle micro-droplets arcing from card edge
      for (let i = 0; i < this.sprays.length; i++) {
        const p = this.sprays[i];
        ctx.fillStyle = `rgba(225, 240, 255, ${p.life * 0.65})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Realistic refractive water droplets on the glass cards
      for (let i = 0; i < this.glassDrops.length; i++) {
        const g = this.glassDrops[i];
        const surf = this.surfaces.find((s) => s.el === g.surfaceEl);
        if (!surf) continue;

        // Clear, glossy water trail on glass
        if (g.trail.length > 1) {
          for (let t = 1; t < g.trail.length; t++) {
            const p0 = g.trail[t - 1];
            const p1 = g.trail[t];
            const x0 = surf.left + p0.relX;
            const y0 = surf.top + p0.relY;
            const x1 = surf.left + p1.relX;
            const y1 = surf.top + p1.relY;
            const a = p1.a * g.life;

            // Soft translucent outer wet channel
            ctx.strokeStyle = `rgba(205, 232, 255, ${a * 0.16})`;
            ctx.lineWidth = Math.max(1.0, g.r * 0.85);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();

            // Subtle inner specular sheen
            ctx.strokeStyle = `rgba(255, 255, 255, ${a * 0.22})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(x0 - 0.3, y0);
            ctx.lineTo(x1 - 0.3, y1);
            ctx.stroke();
          }
        }

        // Subtle drop shadow under water bead
        ctx.fillStyle = `rgba(0, 0, 0, ${0.18 * g.life})`;
        ctx.beginPath();
        ctx.arc(g.x + 0.5, g.y + 0.8, g.r * 1.02, 0, Math.PI * 2);
        ctx.fill();

        // Translucent refractive interior
        ctx.fillStyle = `rgba(28, 22, 20, ${0.2 * g.life})`;
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
        ctx.fill();

        // Bottom-right warm refracted crescent
        ctx.strokeStyle = `rgba(255, 225, 195, ${0.24 * g.life})`;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r * 0.88, 0.15, Math.PI * 0.85);
        ctx.stroke();

        // Delicate top-left specular pinpoint
        ctx.fillStyle = `rgba(255, 255, 255, ${0.45 * g.life})`;
        ctx.beginPath();
        ctx.arc(g.x - g.r * 0.34, g.y - g.r * 0.34, Math.max(0.32, g.r * 0.22), 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Falling flowers (sakura) & autumn leaves
      for (let i = 0; i < this.petals.length; i++) {
        const p = this.petals[i];
        this.drawPetalShape(ctx, p.x, p.y, p.size, p.rot, Math.cos(p.flip), p.color, p.alpha, p.kind);
      }

      // 6. Resting flowers/leaves on top edge of cards
      for (let i = 0; i < this.restingItems.length; i++) {
        const item = this.restingItems[i];
        this.drawPetalShape(
          ctx,
          item.x,
          item.y,
          item.size * 0.85,
          item.rot,
          0.75,
          item.color,
          item.life * 0.82,
          item.kind
        );
      }
    }

    drawPetalShape(ctx, x, y, size, rot, flipScale, color, alpha, kind) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(1, Math.max(0.28, Math.abs(flipScale)));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      if (kind === "sakura") {
        // Soft notched cherry blossom petal
        ctx.moveTo(0, -size);
        ctx.bezierCurveTo(size * 0.85, -size * 0.6, size * 0.75, size * 0.7, 0, size);
        ctx.bezierCurveTo(-size * 0.75, size * 0.7, -size * 0.85, -size * 0.6, 0, -size);
      } else {
        // Pointed autumn leaf
        ctx.moveTo(0, -size * 1.15);
        ctx.quadraticCurveTo(size * 0.9, 0, 0, size * 1.15);
        ctx.quadraticCurveTo(-size * 0.9, 0, 0, -size * 1.15);
      }
      ctx.fill();
      ctx.restore();
    }

    loop() {
      this.update();
      this.draw();
      requestAnimationFrame(() => this.loop());
    }
  }

  /* =========================================================
     3. UI Interactions, Timer, Music Player & Synced Lyrics
     ========================================================= */
  const rainCanvas = document.getElementById("rain-canvas");
  const rainEngine = new RainEngine(rainCanvas);

  const weatherModes = BIO_CONFIG.weather?.modes || ["rain", "sakura", "leaves"];
  const savedMode = BioStorage.get("weatherMode");
  let modeIdx = Math.max(0, weatherModes.indexOf(savedMode));
  const autoSwitchEnabled = Boolean(BioStorage.get("weatherAuto"));
  let autoSwitchTimer = null;

  const savedIntensity = Number(BioStorage.get("weatherIntensityIdx"));
  if (!Number.isNaN(savedIntensity)) {
    rainEngine.setIntensity(savedIntensity);
  }

  function applyWeatherMode(mode) {
    rainEngine.setMode(mode);
    BioStorage.set("weatherMode", mode);
  }

  function startAutoSwitch() {
    clearInterval(autoSwitchTimer);
    if (!autoSwitchEnabled) return;
    const ms = Math.max(3, BIO_CONFIG.weather?.switchIntervalSec || 15) * 1000;
    autoSwitchTimer = setInterval(() => {
      modeIdx = (modeIdx + 1) % weatherModes.length;
      applyWeatherMode(weatherModes[modeIdx]);
    }, ms);
  }

  applyWeatherMode(weatherModes[modeIdx]);
  startAutoSwitch();

  // Toast helper
  const toastEl = document.getElementById("toast");
  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2200);
  }

  // Live Studio Timer (persisted in BioStorage)
  const studioTimerEl = document.getElementById("studio-timer");
  let totalSeconds = Number(BioStorage.get("studioSeconds")) || 5 * 3600 + 20 * 60 + 49;
  function formatHMS(sec) {
    const h = Math.floor(sec / 3600);
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${h}:${m}:${s}`;
  }
  studioTimerEl.textContent = formatHMS(totalSeconds);
  setInterval(() => {
    totalSeconds++;
    studioTimerEl.textContent = formatHMS(totalSeconds);
    BioStorage.set("studioSeconds", totalSeconds);
  }, 1000);

  // Copy Discord username
  const discordUser = BIO_CONFIG.discordCard?.username || "";
  document.getElementById("copy-discord-btn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(discordUser);
      showToast(`Đã sao chép Discord: ${discordUser}`);
    } catch {
      showToast(`Discord: ${discordUser}`);
    }
  });

  // Share button
  document.getElementById("share-btn").addEventListener("click", async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, url });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast("Đã sao chép liên kết trang bio!");
    } catch {
      showToast("Sẵn sàng chia sẻ trang bio!");
    }
  });

  // Music Player Controls + Real Audio + Expandable Playlist
  const tracks = Array.isArray(BIO_CONFIG.tracks) && BIO_CONFIG.tracks.length
    ? BIO_CONFIG.tracks
    : [{ title: "Chưa có bài hát", artist: "", duration: "0:00", src: "", lyric: "" }];

  function resolveDefaultTrackIdx() {
    const def = BIO_CONFIG.defaultTrack;
    if (typeof def === "number" && Number.isFinite(def)) {
      return Math.max(0, Math.min(tracks.length - 1, Math.floor(def)));
    }
    if (typeof def === "string" && def.trim()) {
      const target = def.trim().toLowerCase();
      const found = tracks.findIndex((t) => String(t.title || "").trim().toLowerCase() === target);
      if (found !== -1) return found;
    }
    return 0;
  }

  const defaultTrackIdx = resolveDefaultTrackIdx();
  const alwaysDefault = BIO_CONFIG.alwaysStartWithDefault !== false;
  const autoPlayOnVisit = BIO_CONFIG.autoPlayOnVisit !== false;

  let trackIdx = alwaysDefault
    ? defaultTrackIdx
    : Math.max(0, Math.min(tracks.length - 1, Number(BioStorage.get("trackIdx")) || defaultTrackIdx));
  let isPlaying = autoPlayOnVisit ? true : BioStorage.get("isPlaying") !== false;
  let progress = alwaysDefault
    ? (tracks[trackIdx]?.src ? 0 : 8)
    : Number(BioStorage.get("trackProgress"));
  if (Number.isNaN(progress)) progress = tracks[trackIdx]?.src ? 0 : 8;

  const audioEl = new Audio();
  audioEl.preload = "metadata";

  const playerCard = document.getElementById("music-floating-dock");
  const trackTitleEl = document.getElementById("track-title");
  const trackArtistEl = document.getElementById("track-artist");
  const progressFill = document.getElementById("player-progress-fill");
  const progressTrack = document.getElementById("player-progress-track");
  const playBtn = document.getElementById("player-play-btn");
  const playIcon = document.getElementById("play-icon");
  const pauseIcon = document.getElementById("pause-icon");
  const prevBtn = document.getElementById("player-prev-btn");
  const nextBtn = document.getElementById("player-next-btn");
  const muteBtn = document.getElementById("player-mute-btn");
  const volumeOnIcon = document.getElementById("volume-on-icon");
  const volumeOffIcon = document.getElementById("volume-off-icon");
  const listBtn = document.getElementById("player-list-btn");
  const playlistItemsEl = document.getElementById("playlist-items");
  const lyricBarEl = document.getElementById("lyric-bar");
  const lyricTextEl = document.getElementById("lyric-text");

  const activityCard = document.querySelector(".activity-card");
  const activityStatusEl = document.querySelector(".activity-status");
  const activityTitleEl = document.querySelector(".activity-title");
  const activitySubEl = document.querySelector(".activity-sub");
  const activityAlbumEl = document.querySelector(".activity-album");
  const rpcProgressTrack = document.getElementById("rpc-progress-track");
  const rpcProgressFill = document.getElementById("rpc-progress-fill");
  const rpcElapsedEl = document.getElementById("rpc-elapsed");
  const rpcDurationEl = document.getElementById("rpc-duration");

  function formatMS(sec) {
    const safe = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(safe / 60);
    const s = String(safe % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function syncRpcProgress(currentSec, totalSec, pctOverride) {
    const dur = Math.max(1, Number(totalSec) || parseDurationSec(tracks[trackIdx]?.duration));
    const cur = Math.max(0, Math.min(dur, Number(currentSec) || 0));
    const pct = pctOverride !== undefined ? pctOverride : Math.max(0, Math.min(100, (cur / dur) * 100));
    if (rpcProgressFill) rpcProgressFill.style.width = `${pct}%`;
    if (rpcElapsedEl) rpcElapsedEl.textContent = formatMS(cur);
    if (rpcDurationEl) rpcDurationEl.textContent = formatMS(dur);
  }

  function syncActivityWithTrack() {
    if (BIO_CONFIG.studio?.syncWithMusic === false) return;
    const t = tracks[trackIdx];
    if (activityCard) activityCard.classList.toggle("paused", !isPlaying);
    if (activityStatusEl) {
      activityStatusEl.textContent = isPlaying
        ? (BIO_CONFIG.studio?.status || "ĐANG NGHE SPOTIFY")
        : "TẠM DỪNG · SPOTIFY";
    }
    if (activityTitleEl && t) activityTitleEl.textContent = t.title || "Spotify";
    if (activitySubEl && t) {
      activitySubEl.textContent = t.artist ? `bởi ${t.artist}` : "Spotify";
    }
    if (activityAlbumEl) {
      const albumName = BIO_CONFIG.studio?.album || "Chill Playlist";
      activityAlbumEl.textContent = `trên Spotify · ${albumName}`;
    }
    const dur = t?.src && audioEl.duration ? audioEl.duration : parseDurationSec(t?.duration);
    const cur = t?.src && audioEl.duration ? audioEl.currentTime : (progress / 100) * dur;
    syncRpcProgress(cur, dur, progress);
  }

  function syncPlayStateUI() {
    if (playerCard) playerCard.classList.toggle("paused", !isPlaying);
    if (lyricBarEl) lyricBarEl.classList.toggle("paused", !isPlaying);
    if (playIcon) playIcon.classList.toggle("hidden", isPlaying);
    if (pauseIcon) pauseIcon.classList.toggle("hidden", !isPlaying);
    syncActivityWithTrack();
  }

  function loadCurrentAudio(autoPlay = false) {
    const t = tracks[trackIdx];
    if (t && t.src) {
      if (audioEl.src !== new URL(t.src, window.location.href).href) {
        audioEl.src = t.src;
      }
      if (autoPlay) {
        audioEl.play().catch(() => {
          // Browser blocked autoplay before user interaction
        });
      }
    } else {
      audioEl.pause();
      audioEl.removeAttribute("src");
    }
  }

  let activeCues = [];
  let lastLyricShown = "";
  const softLoadTimers = new WeakMap();

  function renderSoftChars(el, str, stepMs) {
    el.innerHTML = "";
    el.style.setProperty("--char-step", `${stepMs}ms`);
    const frag = document.createDocumentFragment();
    const chars = Array.from(str);
    for (let i = 0; i < chars.length; i++) {
      const span = document.createElement("span");
      span.className = "soft-char in";
      span.style.setProperty("--i", i);
      span.textContent = chars[i];
      frag.appendChild(span);
    }
    el.appendChild(frag);
  }

  function softLoadText(el, text, stepMs = 16, animateOut = true) {
    if (!el) return;
    clearTimeout(softLoadTimers.get(el));
    const str = String(text || "");

    const hasExisting = animateOut && el.textContent.trim().length > 0;
    if (hasExisting) {
      el.classList.add("soft-text-out");
      const timer = setTimeout(() => {
        el.classList.remove("soft-text-out");
        renderSoftChars(el, str, stepMs);
      }, 220);
      softLoadTimers.set(el, timer);
    } else {
      el.classList.remove("soft-text-out");
      renderSoftChars(el, str, stepMs);
    }
  }

  function parseSrtTime(str) {
    // Supports HH:MM:SS,mmm or HH:MM:SS.mmm
    const m = str.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
    if (!m) return 0;
    return (
      Number(m[1]) * 3600 +
      Number(m[2]) * 60 +
      Number(m[3]) +
      Number(m[4].padEnd(3, "0")) / 1000
    );
  }

  function parseSRT(srtContent) {
    if (!srtContent || typeof srtContent !== "string") return [];
    const blocks = srtContent.replace(/\r\n/g, "\n").trim().split(/\n\s*\n/);
    const cues = [];
    for (const block of blocks) {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      const timeIdx = lines.findIndex((l) => l.includes("-->"));
      if (timeIdx === -1) continue;
      const [startStr, endStr] = lines[timeIdx].split("-->");
      const text = lines.slice(timeIdx + 1).join(" · ");
      if (!text) continue;
      cues.push({
        start: parseSrtTime(startStr),
        end: parseSrtTime(endStr),
        text,
      });
    }
    return cues.sort((a, b) => a.start - b.start);
  }

  function parseDurationSec(durStr) {
    const parts = String(durStr || "3:30").split(/[:.]/).map(Number);
    if (parts.some((n) => Number.isNaN(n))) return 210;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 210;
  }

  function updateLyricDisplay(currentTimeSec) {
    if (!lyricTextEl) return;
    const t = tracks[trackIdx];
    const fallback = t ? `♪ ${t.title} — ${t.artist}` : "♪ ...";
    let nextText = fallback;
    let cuePct = 0;

    for (let i = 0; i < activeCues.length; i++) {
      const cue = activeCues[i];
      if (currentTimeSec >= cue.start && currentTimeSec <= cue.end) {
        nextText = cue.text;
        const span = Math.max(0.1, cue.end - cue.start);
        cuePct = Math.max(0, Math.min(100, ((currentTimeSec - cue.start) / span) * 100));
        break;
      }
    }

    if (lyricBarEl) {
      lyricBarEl.style.setProperty("--lyric-progress", `${cuePct.toFixed(1)}%`);
    }

    if (nextText !== lastLyricShown) {
      const isFirst = lastLyricShown === "";
      lastLyricShown = nextText;
      softLoadText(lyricTextEl, nextText, 16, !isFirst);
    }
  }

  async function loadTrackLyrics(track) {
    activeCues = [];
    if (!track) return;
    const lyricPath = track.lyric !== undefined ? track.lyric : "lyric/file.srt";
    if (lyricPath) {
      try {
        const res = await fetch(lyricPath);
        if (res.ok) {
          const raw = await res.text();
          activeCues = parseSRT(raw);
        }
      } catch {
        // Ignore fetch error under file://
      }
    }
    const simSec = track.src
      ? audioEl.currentTime || 0
      : (progress / 100) * parseDurationSec(track.duration);
    updateLyricDisplay(simSec);
  }

  audioEl.addEventListener("loadedmetadata", () => {
    if (audioEl.duration && !Number.isNaN(audioEl.duration)) {
      syncRpcProgress(audioEl.currentTime, audioEl.duration);
    }
  });

  audioEl.addEventListener("timeupdate", () => {
    if (!audioEl.duration || Number.isNaN(audioEl.duration)) return;
    progress = (audioEl.currentTime / audioEl.duration) * 100;
    progressFill.style.width = `${progress}%`;
    syncRpcProgress(audioEl.currentTime, audioEl.duration, progress);
    BioStorage.set("trackProgress", Number(progress.toFixed(1)));
    updateLyricDisplay(audioEl.currentTime);
  });

  audioEl.addEventListener("ended", () => {
    selectTrack(trackIdx + 1, true);
  });

  function renderPlaylist() {
    if (!playlistItemsEl) return;
    playlistItemsEl.innerHTML = tracks
      .map(
        (t, idx) => `
        <div class="playlist-item ${idx === trackIdx ? "active" : ""}" data-track-idx="${idx}">
          <div class="playlist-item-info">
            <span class="playlist-item-title">${t.title}</span>
            <span class="playlist-item-artist">${t.artist}</span>
          </div>
          <span class="playlist-item-dur">${t.duration}</span>
        </div>
      `
      )
      .join("");
  }

  function selectTrack(idx, autoPlay = isPlaying) {
    trackIdx = ((idx % tracks.length) + tracks.length) % tracks.length;
    trackTitleEl.textContent = tracks[trackIdx].title;
    trackArtistEl.textContent = tracks[trackIdx].artist;
    progress = tracks[trackIdx].src ? 0 : 8;
    progressFill.style.width = `${progress}%`;
    BioStorage.patch({ trackIdx, trackProgress: progress });
    renderPlaylist();
    loadCurrentAudio(autoPlay);
    loadTrackLyrics(tracks[trackIdx]);
    syncActivityWithTrack();
    showToast(`Đang phát: ${tracks[trackIdx].title}`);
  }

  trackTitleEl.textContent = tracks[trackIdx].title;
  trackArtistEl.textContent = tracks[trackIdx].artist;
  progressFill.style.width = `${progress}%`;
  syncPlayStateUI();
  renderPlaylist();
  loadCurrentAudio(isPlaying);
  loadTrackLyrics(tracks[trackIdx]);

  if (autoPlayOnVisit && isPlaying && tracks[trackIdx]?.src) {
    const resumeOnFirstInteract = () => {
      if (isPlaying && audioEl.paused && tracks[trackIdx]?.src) {
        audioEl.play().catch(() => {});
      }
      window.removeEventListener("pointerdown", resumeOnFirstInteract);
      window.removeEventListener("keydown", resumeOnFirstInteract);
    };
    window.addEventListener("pointerdown", resumeOnFirstInteract, { once: true });
    window.addEventListener("keydown", resumeOnFirstInteract, { once: true });
  }

  // Click on floating music dock to expand/collapse playlist
  if (playerCard) {
    playerCard.addEventListener("click", (e) => {
      if (
        e.target.closest("button") ||
        e.target.closest("#player-progress-track") ||
        e.target.closest(".playlist-item")
      ) {
        return;
      }
      const expanded = playerCard.classList.toggle("expanded");
      if (listBtn) listBtn.classList.toggle("active", expanded);
      setTimeout(() => rainEngine.updateSurfaces(), 340);
    });
  }

  if (playlistItemsEl) {
    playlistItemsEl.addEventListener("click", (e) => {
      const item = e.target.closest(".playlist-item");
      if (!item) return;
      const idx = Number(item.getAttribute("data-track-idx"));
      isPlaying = true;
      BioStorage.set("isPlaying", true);
      syncPlayStateUI();
      selectTrack(idx, true);
    });
  }

  if (playBtn) {
    playBtn.addEventListener("click", () => {
      isPlaying = !isPlaying;
      BioStorage.set("isPlaying", isPlaying);
      syncPlayStateUI();
      if (tracks[trackIdx]?.src) {
        if (isPlaying) {
          loadCurrentAudio(true);
        } else {
          audioEl.pause();
        }
      }
    });
  }

  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      selectTrack(trackIdx - 1, isPlaying);
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      selectTrack(trackIdx + 1, isPlaying);
    });
  }

  if (muteBtn) {
    muteBtn.addEventListener("click", () => {
      audioEl.muted = !audioEl.muted;
      muteBtn.classList.toggle("active", audioEl.muted);
      if (volumeOnIcon) volumeOnIcon.classList.toggle("hidden", audioEl.muted);
      if (volumeOffIcon) volumeOffIcon.classList.toggle("hidden", !audioEl.muted);
      showToast(audioEl.muted ? "Đã tắt tiếng trình phát" : "Đã bật tiếng trình phát");
    });
  }

  if (listBtn && playerCard) {
    listBtn.addEventListener("click", () => {
      const expanded = playerCard.classList.toggle("expanded");
      listBtn.classList.toggle("active", expanded);
      setTimeout(() => rainEngine.updateSurfaces(), 340);
    });
  }

  function seekToPercent(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    progress = clamped;
    progressFill.style.width = `${progress}%`;
    if (tracks[trackIdx]?.src && audioEl.duration) {
      audioEl.currentTime = (clamped / 100) * audioEl.duration;
      syncRpcProgress(audioEl.currentTime, audioEl.duration, progress);
      updateLyricDisplay(audioEl.currentTime);
    } else {
      const dur = parseDurationSec(tracks[trackIdx]?.duration);
      const cur = (clamped / 100) * dur;
      syncRpcProgress(cur, dur, progress);
      updateLyricDisplay(cur);
    }
    BioStorage.set("trackProgress", progress);
  }

  progressTrack.addEventListener("click", (e) => {
    const rect = progressTrack.getBoundingClientRect();
    seekToPercent(((e.clientX - rect.left) / rect.width) * 100);
  });

  if (rpcProgressTrack) {
    rpcProgressTrack.addEventListener("click", (e) => {
      const rect = rpcProgressTrack.getBoundingClientRect();
      seekToPercent(((e.clientX - rect.left) / rect.width) * 100);
    });
  }

  setInterval(() => {
    if (!isPlaying || tracks[trackIdx]?.src) return;
    progress += 0.4;
    if (progress > 100) {
      selectTrack(trackIdx + 1, true);
    } else {
      const dur = parseDurationSec(tracks[trackIdx]?.duration);
      const cur = (progress / 100) * dur;
      BioStorage.set("trackProgress", Number(progress.toFixed(1)));
      syncRpcProgress(cur, dur, progress);
      updateLyricDisplay(cur);
    }
    progressFill.style.width = `${progress}%`;
  }, 500);

  // Expandable Discord, YouTube, TikTok cards
  document.querySelectorAll(".platform-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("a") || e.target.closest("button")) return;
      card.classList.toggle("expanded");
      setTimeout(() => rainEngine.updateSurfaces(), 340);
    });
  });

  // Modals for DONATE, Hi Seri
  const modalOverlay = document.getElementById("modal-overlay");
  const modalTitle = document.getElementById("modal-title");
  const modalBody = document.getElementById("modal-body");
  const modalCloseBtn = document.getElementById("modal-close-btn");

  const donateCfg = BIO_CONFIG.donate || {};
  const defaultQrSvg = `
    <svg class="donate-qr-svg" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="QR Code">
      <rect width="100" height="100" fill="#fff"/>
      <rect x="6" y="6" width="26" height="26" rx="3" fill="#111"/>
      <rect x="10" y="10" width="18" height="18" rx="2" fill="#fff"/>
      <rect x="14" y="14" width="10" height="10" rx="1" fill="#111"/>
      <rect x="68" y="6" width="26" height="26" rx="3" fill="#111"/>
      <rect x="72" y="10" width="18" height="18" rx="2" fill="#fff"/>
      <rect x="76" y="14" width="10" height="10" rx="1" fill="#111"/>
      <rect x="6" y="68" width="26" height="26" rx="3" fill="#111"/>
      <rect x="10" y="72" width="18" height="18" rx="2" fill="#fff"/>
      <rect x="14" y="76" width="10" height="10" rx="1" fill="#111"/>
      <rect x="38" y="8" width="6" height="6" fill="#111"/>
      <rect x="50" y="8" width="10" height="6" fill="#111"/>
      <rect x="38" y="20" width="12" height="6" fill="#111"/>
      <rect x="56" y="22" width="6" height="10" fill="#111"/>
      <rect x="8" y="40" width="8" height="6" fill="#111"/>
      <rect x="22" y="42" width="10" height="8" fill="#111"/>
      <rect x="38" y="38" width="24" height="24" rx="4" fill="#111"/>
      <rect x="43" y="43" width="14" height="14" rx="2" fill="#fff"/>
      <rect x="47" y="47" width="6" height="6" fill="#e59866"/>
      <rect x="68" y="40" width="10" height="6" fill="#111"/>
      <rect x="84" y="40" width="10" height="12" fill="#111"/>
      <rect x="68" y="54" width="16" height="8" fill="#111"/>
      <rect x="8" y="56" width="12" height="6" fill="#111"/>
      <rect x="38" y="68" width="8" height="10" fill="#111"/>
      <rect x="52" y="68" width="10" height="6" fill="#111"/>
      <rect x="68" y="68" width="10" height="10" fill="#111"/>
      <rect x="84" y="68" width="10" height="6" fill="#111"/>
      <rect x="50" y="82" width="14" height="12" fill="#111"/>
      <rect x="70" y="84" width="24" height="10" fill="#111"/>
    </svg>
  `;
  const qrVisualHtml = donateCfg.qrImage
    ? `<img class="donate-qr-img" src="${donateCfg.qrImage}" alt="QR Donate" />`
    : defaultQrSvg;

  const modalContent = {
    donate: {
      title: donateCfg.modalTitle || "DONATE",
      html: `
        <p>${donateCfg.modalIntro || ""}</p>
        <div class="donate-qr-wrap">
          <div class="donate-qr-frame">${qrVisualHtml}</div>
          <span class="donate-qr-caption">Quét mã QR để chuyển khoản nhanh</span>
        </div>
        <div class="donate-info-list">
          ${donateCfg.bankName ? `<div class="donate-info-row"><span class="donate-info-label">Ngân hàng</span><span class="donate-info-val">${donateCfg.bankName}</span></div>` : ""}
          ${donateCfg.accountNumber ? `<div class="donate-info-row"><span class="donate-info-label">Số tài khoản</span><span class="donate-info-val"><span>${donateCfg.accountNumber}</span><button type="button" class="donate-copy-btn" data-copy-stk="${donateCfg.accountNumber}">Copy</button></span></div>` : ""}
          ${donateCfg.accountName ? `<div class="donate-info-row"><span class="donate-info-label">Chủ tài khoản</span><span class="donate-info-val">${donateCfg.accountName}</span></div>` : ""}
          ${donateCfg.transferNote ? `<div class="donate-info-row"><span class="donate-info-label">Nội dung</span><span class="donate-info-val">${donateCfg.transferNote}</span></div>` : ""}
        </div>
      `,
    },
    hiseri: {
      title: BIO_CONFIG.hiSeri?.modalTitle || "Hi Seri",
      html: `
        <p>${BIO_CONFIG.hiSeri?.modalIntro || ""}</p>
        <div class="donate-box">${BIO_CONFIG.hiSeri?.modalBoxHtml || "Đang cập nhật nội dung..."}</div>
      `,
    },
  };

  modalBody.addEventListener("click", async (e) => {
    const copyBtn = e.target.closest("[data-copy-stk]");
    if (!copyBtn) return;
    const stk = copyBtn.getAttribute("data-copy-stk");
    try {
      await navigator.clipboard.writeText(stk);
      showToast(`Đã sao chép STK: ${stk}`);
    } catch {
      showToast(`STK: ${stk}`);
    }
  });

  document.querySelectorAll("[data-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-modal");
      const data = modalContent[key];
      if (!data) return;
      modalTitle.textContent = data.title;
      modalBody.innerHTML = data.html;
      modalOverlay.classList.remove("hidden");
      rainEngine.updateSurfaces();
    });
  });

  function closeModal() {
    modalOverlay.classList.add("hidden");
    rainEngine.updateSurfaces();
  }

  modalCloseBtn.addEventListener("click", closeModal);
  modalOverlay.addEventListener("click", (e) => {
    if (e.target === modalOverlay) closeModal();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modalOverlay.classList.contains("hidden")) {
      closeModal();
    }
  });

  /* =========================================================
     4. 3D Card Tilt, Spotlight & Reactions
     ========================================================= */
  // Card Spotlight, subtle 3D Tilt & Click Ripple
  document.querySelectorAll(".glass-card").forEach((card) => {
    if (card.closest(".modal-overlay")) return;

    const spot = document.createElement("span");
    spot.className = "card-spotlight";
    card.appendChild(spot);

    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      card.style.setProperty("--mx", `${x}px`);
      card.style.setProperty("--my", `${y}px`);

      const rx = ((y - r.height / 2) / (r.height / 2)) * -2.2;
      const ry = ((x - r.width / 2) / (r.width / 2)) * 2.2;
      card.style.transform = `perspective(800px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-1px)`;
    });

    card.addEventListener("pointerleave", () => {
      card.style.transform = "";
    });

    card.addEventListener("pointerdown", (e) => {
      const r = card.getBoundingClientRect();
      const ripple = document.createElement("span");
      ripple.className = "click-ripple";
      const size = Math.max(r.width, r.height) * 0.4;
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - r.left - size / 2}px`;
      ripple.style.top = `${e.clientY - r.top - size / 2}px`;
      card.appendChild(ripple);
      setTimeout(() => ripple.remove(), 580);
    });
  });

  // Floating reaction helper
  function spawnFloatText(x, y, text) {
    const el = document.createElement("span");
    el.className = "float-particle";
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  // Avatar click bounce + particle burst + zoom lightbox
  const avatarRing = document.querySelector(".avatar-ring");
  const avatarLightbox = document.getElementById("avatar-lightbox");
  const avatarLightboxStage = document.getElementById("avatar-lightbox-stage");
  const avatarLightboxName = document.getElementById("avatar-lightbox-name");
  const avatarLightboxClose = document.getElementById("avatar-lightbox-close");
  const avatarReactions = ["✨", "🍁", "♡", "☕", "🌧️"];

  function closeAvatarLightbox() {
    if (avatarLightbox) avatarLightbox.classList.add("hidden");
  }

  function openAvatarLightbox() {
    if (!avatarLightbox || !avatarLightboxStage || !avatarRing) return;
    avatarLightboxStage.innerHTML = "";
    const avSrc = BIO_CONFIG.profile?.avatar;
    const frameSrc = BIO_CONFIG.profile?.avatarFrame;
    avatarLightboxStage.classList.toggle("square", !frameSrc && !BIO_CONFIG.profile?.discordBorder);

    if (avSrc && typeof avSrc === "string" && avSrc.trim()) {
      const img = document.createElement("img");
      img.src = avSrc.trim();
      img.alt = BIO_CONFIG.profile?.name || "Avatar";
      img.className = "avatar-lightbox-img";
      avatarLightboxStage.appendChild(img);
    } else {
      const svg = avatarRing.querySelector("svg");
      if (svg) avatarLightboxStage.appendChild(svg.cloneNode(true));
    }

    if (frameSrc && typeof frameSrc === "string" && frameSrc.trim()) {
      const frameImg = document.createElement("img");
      frameImg.src = frameSrc.trim();
      frameImg.alt = "";
      frameImg.setAttribute("aria-hidden", "true");
      frameImg.className = "avatar-discord-frame";
      avatarLightboxStage.appendChild(frameImg);
    }

    if (avatarLightboxName) {
      avatarLightboxName.textContent = BIO_CONFIG.profile?.name || "";
    }
    avatarLightbox.classList.remove("hidden");
  }

  if (avatarLightbox) {
    avatarLightbox.addEventListener("click", (e) => {
      if (e.target === avatarLightbox) closeAvatarLightbox();
    });
  }
  if (avatarLightboxClose) {
    avatarLightboxClose.addEventListener("click", closeAvatarLightbox);
  }
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && avatarLightbox && !avatarLightbox.classList.contains("hidden")) {
      closeAvatarLightbox();
    }
  });

  if (avatarRing) {
    avatarRing.addEventListener("click", (e) => {
      avatarRing.classList.remove("pop");
      void avatarRing.offsetWidth;
      avatarRing.classList.add("pop");

      const r = avatarRing.getBoundingClientRect();
      const cx = e.clientX || r.left + r.width / 2;
      const cy = e.clientY || r.top + r.height / 2;
      for (let i = 0; i < 4; i++) {
        const icon = avatarReactions[Math.floor(Math.random() * avatarReactions.length)];
        spawnFloatText(cx + (Math.random() - 0.5) * 44, cy - 10 + (Math.random() - 0.5) * 20, icon);
      }

      openAvatarLightbox();
    });
  }

  // Animated view counter + click to +1 (persisted in BioStorage)
  const viewCountEl = document.getElementById("view-count");
  const viewWrap = document.querySelector(".profile-views");
  let currentViews = (Number(BioStorage.get("views")) || 3811) + 1;
  BioStorage.set("views", currentViews);
  let animStart = Math.max(0, currentViews - 60);
  const countUp = setInterval(() => {
    animStart += 3;
    if (animStart >= currentViews) {
      animStart = currentViews;
      clearInterval(countUp);
    }
    viewCountEl.textContent = animStart.toLocaleString("vi-VN");
  }, 24);

  if (viewWrap) {
    viewWrap.title = "Nhấn để thả tim lượt ghé thăm";
    viewWrap.addEventListener("click", (e) => {
      currentViews++;
      BioStorage.set("views", currentViews);
      viewCountEl.textContent = currentViews.toLocaleString("vi-VN");
      spawnFloatText(e.clientX, e.clientY - 12, "+1 ♡");
    });
  }

  /* =========================================================
     5. Animated Background & Animated Autumn Banner
     ========================================================= */
  // Animated Warm Night Ambient Bokeh (skip if custom backgroundMedia is set)
  const bgCanvas = document.getElementById("bg-canvas");
  if (bgCanvas && !BIO_CONFIG.media?.backgroundMedia) {
    const bCtx = bgCanvas.getContext("2d");
    let bw = 0;
    let bh = 0;
    const orbs = [];

    function resizeBg() {
      bw = bgCanvas.width = window.innerWidth;
      bh = bgCanvas.height = window.innerHeight;
    }
    resizeBg();
    window.addEventListener("resize", resizeBg);

    for (let i = 0; i < 28; i++) {
      orbs.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: i < 8 ? 60 + Math.random() * 90 : 1.5 + Math.random() * 3.5,
        vx: (Math.random() - 0.5) * (i < 8 ? 0.18 : 0.35),
        vy: i < 8 ? (Math.random() - 0.5) * 0.14 : -0.15 - Math.random() * 0.3,
        hue: 16 + Math.random() * 24,
        alpha: i < 8 ? 0.05 + Math.random() * 0.06 : 0.18 + Math.random() * 0.35,
        isBokeh: i < 8,
      });
    }

    function drawBg() {
      bCtx.clearRect(0, 0, bw, bh);
      for (let i = 0; i < orbs.length; i++) {
        const o = orbs[i];
        o.x += o.vx;
        o.y += o.vy;
        if (o.x < -120) o.x = bw + 120;
        if (o.x > bw + 120) o.x = -120;
        if (o.y < -120) o.y = bh + 120;
        if (o.y > bh + 120) o.y = -120;

        if (o.isBokeh) {
          const g = bCtx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
          g.addColorStop(0, `hsla(${o.hue}, 78%, 54%, ${o.alpha})`);
          g.addColorStop(1, "transparent");
          bCtx.fillStyle = g;
          bCtx.beginPath();
          bCtx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
          bCtx.fill();
        } else {
          bCtx.fillStyle = `hsla(${o.hue}, 90%, 68%, ${o.alpha})`;
          bCtx.beginPath();
          bCtx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
          bCtx.fill();
        }
      }
      requestAnimationFrame(drawBg);
    }
    drawBg();
  }

  // Animated Autumn Leaves & Warm Lanterns inside Banner (skip if custom bannerMedia is set)
  const bannerCanvas = document.getElementById("banner-canvas");
  if (bannerCanvas && !BIO_CONFIG.media?.bannerMedia) {
    const bnCtx = bannerCanvas.getContext("2d");
    let bnw = 0;
    let bnh = 0;
    const leaves = [];

    function resizeBanner() {
      const rect = bannerCanvas.parentElement.getBoundingClientRect();
      bnw = bannerCanvas.width = Math.max(1, Math.floor(rect.width));
      bnh = bannerCanvas.height = Math.max(1, Math.floor(rect.height));
    }
    resizeBanner();
    window.addEventListener("resize", resizeBanner);

    for (let i = 0; i < 24; i++) {
      leaves.push({
        x: Math.random() * 440,
        y: Math.random() * 140,
        size: 3 + Math.random() * 4.5,
        vx: -0.25 - Math.random() * 0.45,
        vy: 0.25 + Math.random() * 0.45,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.04,
        color: ["#d97706", "#dc2626", "#ea580c", "#f59e0b", "#b45309"][i % 5],
        alpha: 0.45 + Math.random() * 0.4,
      });
    }

    let bt = 0;
    function drawBanner() {
      bt += 0.02;
      bnCtx.clearRect(0, 0, bnw, bnh);

      // Swaying warm lantern glow
      const gx = bnw * 0.28 + Math.sin(bt) * 14;
      const gy = bnh * 0.42 + Math.cos(bt * 0.8) * 6;
      const g1 = bnCtx.createRadialGradient(gx, gy, 0, gx, gy, 110);
      g1.addColorStop(0, "rgba(245, 158, 11, 0.26)");
      g1.addColorStop(1, "transparent");
      bnCtx.fillStyle = g1;
      bnCtx.fillRect(0, 0, bnw, bnh);

      const gx2 = bnw * 0.76 + Math.cos(bt * 0.9) * 12;
      const g2 = bnCtx.createRadialGradient(gx2, bnh * 0.55, 0, gx2, bnh * 0.55, 95);
      g2.addColorStop(0, "rgba(220, 68, 42, 0.24)");
      g2.addColorStop(1, "transparent");
      bnCtx.fillStyle = g2;
      bnCtx.fillRect(0, 0, bnw, bnh);

      // Drifting autumn leaves
      for (let i = 0; i < leaves.length; i++) {
        const lf = leaves[i];
        lf.x += lf.vx + Math.sin(bt + i) * 0.18;
        lf.y += lf.vy;
        lf.rot += lf.vRot;

        if (lf.y > bnh + 10 || lf.x < -12) {
          lf.x = Math.random() * (bnw + 40);
          lf.y = -10;
        }

        bnCtx.save();
        bnCtx.translate(lf.x, lf.y);
        bnCtx.rotate(lf.rot);
        bnCtx.globalAlpha = lf.alpha;
        bnCtx.fillStyle = lf.color;
        bnCtx.beginPath();
        bnCtx.ellipse(0, 0, lf.size, lf.size * 0.55, 0, 0, Math.PI * 2);
        bnCtx.fill();
        bnCtx.restore();
      }
      requestAnimationFrame(drawBanner);
    }
    drawBanner();
  }

  // Apply BIO_CONFIG from config.js
  const setText = (sel, val) => {
    const el = document.querySelector(sel);
    if (el && val !== undefined) el.textContent = val;
  };

  const setAvatar = (sel, src, alt = "Avatar") => {
    const el = document.querySelector(sel);
    if (!el || !src || typeof src !== "string" || !src.trim()) return;
    const img = document.createElement("img");
    img.src = src.trim();
    img.alt = alt;
    img.className = "custom-avatar-img";
    el.innerHTML = "";
    el.appendChild(img);
  };

  const setAvatarFrame = (wrapSel, frameSrc, innerSel) => {
    const wrap = document.querySelector(wrapSel);
    if (!wrap || !frameSrc || typeof frameSrc !== "string" || !frameSrc.trim()) return;
    const img = document.createElement("img");
    img.src = frameSrc.trim();
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.className = "avatar-discord-frame";
    wrap.appendChild(img);
    if (innerSel) {
      const inner = wrap.querySelector(innerSel);
      if (inner) inner.classList.add("has-frame");
    }
  };

  setAvatar(".avatar-ring", BIO_CONFIG.profile?.avatar, BIO_CONFIG.profile?.name || "Avatar");
  if (BIO_CONFIG.profile?.discordBorder) {
    const mainRing = document.querySelector(".avatar-ring");
    if (mainRing) mainRing.classList.add("discord-ring");
  }
  setAvatarFrame(".avatar-wrap", BIO_CONFIG.profile?.avatarFrame, ".avatar-ring");
  setAvatar(".activity-thumb", BIO_CONFIG.studio?.avatar, BIO_CONFIG.studio?.title || "Activity");

  setText(".scatter-row", BIO_CONFIG.media?.bannerTitle);
  setText(".scatter-script", BIO_CONFIG.media?.bannerSubtitle);
  setText(".profile-name", BIO_CONFIG.profile?.name);
  if (BIO_CONFIG.profile?.name) {
    document.title = `${BIO_CONFIG.profile.name} — Bio`;
  }
  setText(".profile-subtitle", BIO_CONFIG.profile?.subtitle);
  const quoteEl = document.querySelector(".quote-box p");
  if (quoteEl && BIO_CONFIG.profile?.quote !== undefined) {
    softLoadText(quoteEl, BIO_CONFIG.profile.quote, 10, false);
  }
  setText(".footer-location span", BIO_CONFIG.profile?.location);

  // Social row links (TikTok, Discord, Facebook, Spotify, Email)
  const socialCfg = BIO_CONFIG.profile?.socialLinks || {};
  const setSocialLink = (key, url) => {
    const el = document.querySelector(`.social-btn[data-social="${key}"]`);
    if (!el || !url || !String(url).trim()) return;
    const val = String(url).trim();
    if (key === "email") {
      el.href = val.startsWith("mailto:") ? val : `mailto:${val}`;
    } else {
      el.href = val;
      el.target = "_blank";
      el.rel = "noopener noreferrer";
    }
  };
  setSocialLink("tiktok", socialCfg.tiktok || BIO_CONFIG.tiktokCard?.url);
  setSocialLink("discord", socialCfg.discord || BIO_CONFIG.discordCard?.url);
  setSocialLink("facebook", socialCfg.facebook || BIO_CONFIG.facebookCard?.url);
  setSocialLink("spotify", socialCfg.spotify);
  setSocialLink("email", socialCfg.email);

  if (BIO_CONFIG.studio?.syncWithMusic === false) {
    setText(".activity-status", BIO_CONFIG.studio?.status);
    setText(".activity-title", BIO_CONFIG.studio?.title);
    setText(".activity-sub", BIO_CONFIG.studio?.subtitle);
  } else {
    syncActivityWithTrack();
  }

  setText('[data-modal="donate"] .card-title', BIO_CONFIG.donate?.cardTitle);
  setText('[data-modal="donate"] .card-desc', BIO_CONFIG.donate?.cardDesc);
  setText('[data-modal="hiseri"] .card-title', BIO_CONFIG.hiSeri?.cardTitle);
  setText('[data-modal="hiseri"] .card-desc', BIO_CONFIG.hiSeri?.cardDesc);

  // Helper to populate expandable platform card details
  function renderPlatformDetails(cardSel, items, note, url, linkText) {
    const detailsEl = document.querySelector(`${cardSel} .platform-details`);
    if (!detailsEl) return;
    const gridEl = detailsEl.querySelector(".detail-grid");
    if (gridEl) {
      gridEl.innerHTML = "";
      items.forEach(({ label, value }) => {
        if (!value || !String(value).trim()) return;
        const item = document.createElement("div");
        item.className = "detail-item";
        const lbl = document.createElement("span");
        lbl.className = "detail-label";
        lbl.textContent = label;
        const val = document.createElement("span");
        val.className = "detail-val";
        val.textContent = String(value).trim();
        item.append(lbl, val);
        gridEl.appendChild(item);
      });
    }
    const noteEl = detailsEl.querySelector(".detail-note");
    if (noteEl) {
      noteEl.textContent = note || "";
      noteEl.classList.toggle("hidden", !note || !String(note).trim());
    }
    const existingLink = detailsEl.querySelector(".detail-footer-link");
    if (existingLink) existingLink.remove();
    if (url && String(url).trim()) {
      const a = document.createElement("a");
      a.className = "detail-footer-link";
      a.href = String(url).trim();
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = linkText || "Mở liên kết ↗";
      detailsEl.appendChild(a);
    }
  }

  // Discord, Facebook, TikTok cards from config
  if (BIO_CONFIG.discordCard) {
    const d = BIO_CONFIG.discordCard;
    setAvatar("#discord-profile .platform-avatar", d.avatar, d.displayName || "Discord");
    setAvatarFrame("#discord-profile .platform-avatar-wrap", d.avatarFrame, ".platform-avatar");
    setText("#discord-profile .platform-name", d.displayName);
    setText("#discord-profile .platform-handle", d.username);
    renderPlatformDetails(
      "#discord-profile",
      [
        { label: "Trạng thái", value: d.statusText },
        { label: "Vai trò", value: d.roleText },
        { label: "Máy chủ", value: d.server },
        { label: "Hoạt động", value: d.activity },
      ],
      d.note,
      d.url,
      "Mở hồ sơ Discord ↗"
    );
    const dLink = document.querySelector("#discord-profile .platform-actions a");
    if (dLink && d.url) dLink.href = d.url;
  }

  if (BIO_CONFIG.facebookCard) {
    const f = BIO_CONFIG.facebookCard;
    setAvatar("#facebook .platform-avatar", f.avatar, f.displayName || "Facebook");
    setText("#facebook .platform-name", f.displayName);
    setText("#facebook .platform-handle", f.handle);
    const fbStatValues = [f.followers, f.friends, f.posts];
    document.querySelectorAll("#facebook .fb-stats > span").forEach((span, idx) => {
      const val = fbStatValues[idx];
      if (val === undefined) return;
      const svg = span.querySelector("svg");
      span.textContent = ` ${val}`;
      if (svg) span.prepend(svg);
    });
    renderPlatformDetails(
      "#facebook",
      [
        { label: "Đến từ", value: f.hometown },
        { label: "Sở thích", value: f.hobby },
        { label: "Tình trạng", value: f.relationship },
        { label: "Tiểu sử", value: f.bio },
      ],
      f.note,
      f.url,
      "Mở trang Facebook ↗"
    );
    const fLink = document.querySelector("#facebook .platform-actions a");
    if (fLink && f.url) fLink.href = f.url;
  }

  if (BIO_CONFIG.tiktokCard) {
    const t = BIO_CONFIG.tiktokCard;
    setAvatar("#tiktok .platform-avatar", t.avatar, t.displayName || "TikTok");
    setText("#tiktok .platform-name", t.displayName);
    setText("#tiktok .platform-handle", t.handle);
    renderPlatformDetails(
      "#tiktok",
      [
        { label: "Chủ đề", value: t.topic },
        { label: "Hashtag", value: t.hashtag },
        { label: "Follower", value: t.followers },
        { label: "Lịch đăng", value: t.schedule },
      ],
      t.note,
      t.url,
      "Mở kênh TikTok ↗"
    );
    const tLink = document.querySelector("#tiktok .platform-actions a");
    if (tLink && t.url) tLink.href = t.url;
  }

  const customBgImg = document.getElementById("custom-bg-img");
  const customBgVideo = document.getElementById("custom-bg-video");
  const bgGradient = document.querySelector(".bg-gradient");
  const bgPixelGrid = document.querySelector(".bg-pixel-grid");
  const bgSrc = BIO_CONFIG.media?.backgroundMedia;
  if (bgSrc) {
    if (bgGradient) bgGradient.classList.add("hidden");
    if (bgCanvas) bgCanvas.classList.add("hidden");
    if (bgPixelGrid) bgPixelGrid.classList.add("hidden");
    if (/\.(mp4|webm|ogg)(\?|$)/i.test(bgSrc) && customBgVideo) {
      customBgVideo.src = bgSrc;
      customBgVideo.classList.remove("hidden");
    } else if (customBgImg) {
      customBgImg.src = bgSrc;
      customBgImg.classList.remove("hidden");
    }
  }

  const customBannerImg = document.getElementById("custom-banner-img");
  const customBannerVideo = document.getElementById("custom-banner-video");
  const bannerSrc = BIO_CONFIG.media?.bannerMedia;
  if (bannerSrc) {
    if (bannerCanvas) bannerCanvas.classList.add("hidden");
    if (/\.(mp4|webm|ogg)(\?|$)/i.test(bannerSrc) && customBannerVideo) {
      customBannerVideo.src = bannerSrc;
      customBannerVideo.classList.remove("hidden");
    } else if (customBannerImg) {
      customBannerImg.src = bannerSrc;
      customBannerImg.classList.remove("hidden");
    }
  }

  /* =========================================================
     Page Load Splash & Staggered Entrance
     ========================================================= */
  const pageLoader = document.getElementById("page-loader");
  const loaderTitle = document.getElementById("loader-title");
  const loaderBarFill = document.getElementById("loader-bar-fill");

  if (loaderTitle && BIO_CONFIG.profile?.name) {
    loaderTitle.textContent = BIO_CONFIG.profile.name;
  }

  if (loaderBarFill) {
    requestAnimationFrame(() => {
      loaderBarFill.style.width = "72%";
    });
  }

  const startTime = performance.now();
  let pageRevealed = false;

  function revealPage() {
    if (pageRevealed) return;
    pageRevealed = true;

    const elapsed = performance.now() - startTime;
    const minWait = Math.max(0, 520 - elapsed);

    setTimeout(() => {
      if (loaderBarFill) loaderBarFill.style.width = "100%";

      setTimeout(() => {
        document.body.classList.remove("is-loading");
        document.body.classList.add("is-loaded");

        if (pageLoader) {
          pageLoader.classList.add("is-done");
          setTimeout(() => pageLoader.classList.add("hidden"), 700);
        }

        // Re-sync rain drop collision surfaces after staggered entrance settles
        setTimeout(() => rainEngine.updateSurfaces(), 850);
      }, 180);
    }, minWait);
  }

  if (document.readyState === "complete") {
    revealPage();
  } else {
    window.addEventListener("load", revealPage, { once: true });
    setTimeout(revealPage, 2200);
  }
})();
