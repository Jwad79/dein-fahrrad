(() => {
  "use strict";

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ========================================================================
     1. STICKY HEADER & MOBILE DRAWER
     ======================================================================== */
  const header = document.getElementById("site-header");
  const menuToggle = document.getElementById("menu-toggle");
  const mobileDrawer = document.getElementById("mobile-drawer");

  const updateHeaderState = () => {
    if (header) {
      header.classList.toggle("is-scrolled", window.scrollY > 24);
    }
  };

  window.addEventListener("scroll", updateHeaderState, { passive: true });
  updateHeaderState();

  if (menuToggle && mobileDrawer) {
    const setMenuOpen = (open) => {
      menuToggle.setAttribute("aria-expanded", String(open));
      menuToggle.setAttribute("aria-label", open ? "Menü schließen" : "Menü öffnen");
      mobileDrawer.hidden = !open;
    };

    menuToggle.addEventListener("click", () => {
      const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
      setMenuOpen(!isOpen);
    });

    mobileDrawer.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => setMenuOpen(false));
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
        setMenuOpen(false);
        menuToggle.focus();
      }
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 960 && !mobileDrawer.hidden) {
        setMenuOpen(false);
      }
    });
  }

  /* ========================================================================
     2. CINEMATIC GSAP SCROLLTRIGGER PINNED VIDEO SEQUENCE (DESKTOP + MOBILE)
     ======================================================================== */
  const initHeroScrollSequence = () => {
    const heroSequence = document.getElementById("hero-sequence");
    const videoFrame = document.getElementById("hero-video-frame");
    const videoPortal = document.getElementById("hero-video-portal");
    const heroVideo = document.getElementById("hero-video");
    const heroCopy = document.getElementById("hero-copy");
    const scrollIndicator = document.getElementById("scroll-indicator");
    const fallbackBg = document.getElementById("hero-fallback-bg");
    const fallbackGlow = document.getElementById("hero-fallback-glow");
    const fallbackLogo = document.getElementById("hero-fallback-logo");
    const framesCanvas = document.getElementById("hero-frames-canvas");
    const mobileFinale = document.getElementById("hero-finale-mobile");
    const chapters = Array.from(document.querySelectorAll(".chapter"));

    if (!heroSequence || !videoFrame || !videoPortal || !heroVideo) return;
    if (typeof gsap === "undefined" || typeof ScrollTrigger === "undefined") {
      console.warn("GSAP or ScrollTrigger failed to load.");
      return;
    }

    gsap.registerPlugin(ScrollTrigger);
    // Prevent mobile address-bar show/hide resize jumps
    ScrollTrigger.config({ ignoreMobileResize: true });

    // Temporary ?debug=1 HUD for verifying mobile playback, scrubbing & asset errors
    const isDebugMode = new URLSearchParams(window.location.search).get("debug") === "1";
    let debugHud = null;
    const debugErrors = [];
    if (isDebugMode) {
      debugHud = document.createElement("div");
      debugHud.className = "debug-hud";
      debugHud.id = "debug-hud";
      document.body.appendChild(debugHud);
    }

    const recordDebugError = (msg) => {
      if (!debugErrors.includes(msg)) {
        debugErrors.push(msg);
      }
    };

    // Ensure video stays paused at frame 0 until scrubbed
    heroVideo.muted = true;
    heroVideo.setAttribute("muted", "");
    heroVideo.setAttribute("playsinline", "");
    heroVideo.setAttribute("webkit-playsinline", "");
    heroVideo.pause();

    let videoDuration = 9.58; // Fallback matches hero-scroll.mp4 (~9.58s) until loadedmetadata fires
    let targetTime = 0;
    let displayTime = 0;
    let isVideoReady = false;
    let currentProgress = 0;
    let lastFrameTs = performance.now();
    let mode = "video"; // "video" | "frames" | "fallback"
    let videoUnlocked = false;
    let scrubStallStart = null;
    let lastObservedVideoTime = 0;

    // Optional pre-extracted frames canvas support if /frames/manifest.json exists
    let frameImages = [];
    let framesCtx = null;

    const tryInitFramesFallback = () => {
      if (!framesCanvas) return;
      fetch("/frames/manifest.json", { method: "GET" })
        .then((res) => (res.ok ? res.json() : null))
        .then((manifest) => {
          if (!manifest || !Array.isArray(manifest.frames) || manifest.frames.length === 0) return;
          framesCtx = framesCanvas.getContext("2d");
          frameImages = manifest.frames.map((src) => {
            const img = new Image();
            img.src = src;
            return img;
          });
          if (mode === "fallback") {
            mode = "frames";
            heroSequence.classList.remove("is-fallback");
            framesCanvas.hidden = false;
          }
        })
        .catch(() => {
          // Optional /frames/ not present — CSS/GSAP cinematic fallback handles it cleanly
        });
    };

    const activateFallback = (reason) => {
      if (mode === "fallback" || mode === "frames") return;
      if (reason) recordDebugError(`Fallback: ${reason}`);
      if (frameImages.length > 0 && framesCtx) {
        mode = "frames";
        framesCanvas.hidden = false;
      } else {
        mode = "fallback";
        heroSequence.classList.add("is-fallback");
        tryInitFramesFallback();
      }
    };

    // Unlock mobile video decoding (iOS Safari / Android Chrome) on first user interaction
    const unlockMobileVideo = () => {
      if (videoUnlocked) return;
      videoUnlocked = true;
      heroVideo.muted = true;
      const playPromise = heroVideo.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            heroVideo.pause();
            if (Number.isFinite(heroVideo.duration) && heroVideo.duration > 0) {
              videoDuration = heroVideo.duration;
              isVideoReady = true;
            }
          })
          .catch((err) => {
            recordDebugError(`unlock: ${err && err.name ? err.name : "blocked"}`);
          });
      }
    };

    window.addEventListener("touchstart", unlockMobileVideo, { passive: true, once: true });
    window.addEventListener("pointerdown", unlockMobileVideo, { passive: true, once: true });
    window.addEventListener("click", unlockMobileVideo, { passive: true, once: true });

    const handleMetadata = () => {
      if (Number.isFinite(heroVideo.duration) && heroVideo.duration > 0) {
        videoDuration = heroVideo.duration;
        isVideoReady = true;
        ScrollTrigger.refresh();
      }
    };

    heroVideo.addEventListener("error", () => {
      const code = heroVideo.error ? heroVideo.error.code : "unknown";
      recordDebugError(`video error code=${code}`);
      activateFallback(`media error ${code}`);
    });

    if (heroVideo.readyState >= 1) {
      handleMetadata();
    } else {
      heroVideo.addEventListener("loadedmetadata", handleMetadata, { once: true });
      heroVideo.load();
    }

    // In ?debug=1 mode, also verify asset HTTP status codes explicitly
    if (isDebugMode) {
      ["/videos/hero-scroll.mp4", "/images/hero-poster.jpg", "/images/hero-finale-mobile.jpg", "/images/logo.png"].forEach((url) => {
        fetch(url, { method: "HEAD" })
          .then((res) => {
            if (!res.ok) recordDebugError(`${res.status} ${url}`);
          })
          .catch(() => recordDebugError(`NET_ERR ${url}`));
      });
    }

    // Clamp utility
    const clamp01 = (v) => Math.max(0, Math.min(1, v));

    // Synchronize safe-corner chapter overlays with current timeline time
    const updateChapters = (timeSeconds, scrubVisible) => {
      chapters.forEach((chapter) => {
        const start = parseFloat(chapter.dataset.start || "0");
        const end = parseFloat(chapter.dataset.end || "0");
        const isActive = scrubVisible && timeSeconds >= start && timeSeconds <= end;
        chapter.classList.toggle("is-active", isActive);
      });
    };

    // Animate mobile fallback visual stage cleanly across 12%..88% scroll
    const renderFallbackStage = (scrubT) => {
      if (mode === "frames" && framesCtx && frameImages.length > 0) {
        const idx = Math.min(frameImages.length - 1, Math.max(0, Math.floor(scrubT * (frameImages.length - 1))));
        const img = frameImages[idx];
        if (img && img.complete && img.naturalWidth > 0) {
          if (framesCanvas.width !== framesCanvas.clientWidth || framesCanvas.height !== framesCanvas.clientHeight) {
            framesCanvas.width = framesCanvas.clientWidth || 720;
            framesCanvas.height = framesCanvas.clientHeight || 1280;
          }
          framesCtx.drawImage(img, 0, 0, framesCanvas.width, framesCanvas.height);
        }
        return;
      }

      if (mode !== "fallback") return;
      // Smooth Ken Burns zoom + atmospheric dip-to-black into illuminated logo reveal
      const bgScale = 1.04 + scrubT * 0.14;
      const bgOpacity = scrubT < 0.72 ? 1 : Math.max(0.08, 1 - (scrubT - 0.72) / 0.2);
      if (fallbackBg) {
        fallbackBg.style.transform = `scale(${bgScale.toFixed(3)})`;
        fallbackBg.style.opacity = bgOpacity.toFixed(3);
      }
      if (fallbackGlow) {
        fallbackGlow.style.opacity = (0.65 + Math.sin(scrubT * Math.PI) * 0.35).toFixed(3);
      }
      if (fallbackLogo) {
        const logoT = clamp01((scrubT - 0.76) / 0.16);
        fallbackLogo.style.opacity = logoT.toFixed(3);
        fallbackLogo.style.transform = `scale(${(0.92 + logoT * 0.08).toFixed(3)})`;
      }
    };

    // Frame-rate independent rAF loop (60Hz/120Hz/144Hz safe) + seeking guard + mobile stall detection
    const tickScrub = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTs) / 1000));
      lastFrameTs = now;
      const lerpAlpha = 1 - Math.exp(-9 * dt);

      displayTime += (targetTime - displayTime) * lerpAlpha;

      if (mode === "video") {
        if (isVideoReady && heroVideo.readyState >= 2 && !heroVideo.seeking) {
          if (Math.abs(heroVideo.currentTime - displayTime) > 0.03) {
            try {
              heroVideo.currentTime = displayTime;
            } catch (err) {
              recordDebugError(`seek: ${err && err.message ? err.message : "failed"}`);
            }
          }
        }

        // Detect mobile browsers where video.currentTime remains frozen despite scrolling
        const scrubActive = currentProgress > 0.18 && currentProgress < 0.88 && targetTime > 0.6;
        if (scrubActive) {
          const videoMoved = Math.abs(heroVideo.currentTime - lastObservedVideoTime) > 0.02;
          const matchesTarget = Math.abs(heroVideo.currentTime - targetTime) < 0.4;
          if (videoMoved || matchesTarget) {
            scrubStallStart = null;
            lastObservedVideoTime = heroVideo.currentTime;
          } else {
            if (scrubStallStart === null) {
              scrubStallStart = now;
            } else if (now - scrubStallStart > 850) {
              activateFallback("currentTime stalled on mobile");
            }
          }
        } else {
          scrubStallStart = null;
        }
      }

      const scrubT = clamp01((currentProgress - 0.12) / 0.76);
      renderFallbackStage(scrubT);

      // Mobile (<= 767px): smoothly crossfade into full-bleed vertical finale image at Chapter 03
      if (mobileFinale) {
        if (window.innerWidth <= 767 && currentProgress >= 0.11) {
          // Crossfades smoothly across the 7.45s -> 8.15s transition into Chapter 03 (and holds through exit)
          const finaleT = clamp01((displayTime - 7.45) / 0.7);
          mobileFinale.style.opacity = finaleT.toFixed(3);
        } else {
          mobileFinale.style.opacity = "0";
        }
      }

      // Show chapters once portal has opened (progress >= 0.11) and before exit finishes
      const scrubVisible = currentProgress >= 0.11 && currentProgress <= 0.96;
      updateChapters(displayTime, scrubVisible);

      // Update ?debug=1 HUD
      if (debugHud) {
        const durStr = Number.isFinite(heroVideo.duration) ? heroVideo.duration.toFixed(2) : "NaN";
        debugHud.textContent =
          `mode: ${mode} | unlocked: ${videoUnlocked}\n` +
          `readyState: ${heroVideo.readyState} | seeking: ${heroVideo.seeking}\n` +
          `duration: ${durStr}s | currentTime: ${heroVideo.currentTime.toFixed(2)}s\n` +
          `targetTime: ${targetTime.toFixed(2)}s | progress: ${(currentProgress * 100).toFixed(1)}%\n` +
          `errors: ${debugErrors.length ? debugErrors.join(" ; ") : "none"}`;
      }

      window.requestAnimationFrame(tickScrub);
    };

    window.requestAnimationFrame(tickScrub);

    // Shared ScrollTrigger onUpdate handler
    const handleScrollUpdate = (self) => {
      const p = self.progress;
      currentProgress = p;

      // --- PHASE 1: 0% to 12% (Circular Portal Reveal + Opening Text Lift & Fade) ---
      if (p >= 0.125) {
        videoPortal.style.clipPath = "none";
        videoPortal.style.webkitClipPath = "none";
      } else {
        const revealT = clamp01(p / 0.12);
        const revealEase = 1 - Math.pow(1 - revealT, 3);
        const radiusPct = revealEase * 140;
        const centerY = 66 - revealEase * 16;

        videoPortal.style.clipPath = `circle(${radiusPct.toFixed(2)}% at 50% ${centerY.toFixed(2)}%)`;
        videoPortal.style.webkitClipPath = `circle(${radiusPct.toFixed(2)}% at 50% ${centerY.toFixed(2)}%)`;
      }

      if (heroCopy) {
        if (p > 0.001) heroCopy.style.animation = "none";
        const textFade = 1 - clamp01(p / 0.09);
        const liftY = clamp01(p / 0.12) * -56;
        heroCopy.style.opacity = String(textFade);
        heroCopy.style.transform = `translate3d(0, ${liftY.toFixed(1)}px, 0)`;
      }

      if (scrollIndicator) {
        if (p > 0.001) scrollIndicator.style.animation = "none";
        const cueFade = 1 - clamp01(p / 0.06);
        scrollIndicator.style.opacity = String(cueFade);
        scrollIndicator.style.transform = `translate3d(0, ${(clamp01(p / 0.06) * 14).toFixed(1)}px, 0)`;
      }

      // --- PHASE 2: 12% to 88% (Smooth Forward & Backward Video Scrubbing) ---
      const scrubT = clamp01((p - 0.12) / 0.76);
      const maxFrameTime = Math.max(0, videoDuration - 0.04);
      targetTime = scrubT * maxFrameTime;

      // --- PHASE 3: 88% to 100% (Hero Exit: Scale Down to ~82vw, 28px Radius, Royal Blue Glow) ---
      const exitT = clamp01((p - 0.88) / 0.12);
      const exitEase = 1 - Math.pow(1 - exitT, 2.5);
      const scale = 1 - exitEase * 0.18;
      const radiusPx = exitEase * 28;
      const glowAlpha = (exitEase * 0.34).toFixed(3);
      const borderAlpha = (exitEase * 0.24).toFixed(3);

      videoFrame.style.transform = `scale(${scale.toFixed(4)})`;
      videoFrame.style.borderRadius = `${radiusPx.toFixed(1)}px`;
      videoFrame.style.boxShadow =
        exitEase > 0.01
          ? `0 28px 80px rgba(0, 0, 0, 0.75), 0 0 64px rgba(0, 82, 180, ${glowAlpha}), inset 0 0 0 1px rgba(255, 255, 255, ${borderAlpha})`
          : "none";

      const bgVal = Math.round(exitEase * 10);
      const bgBlue = Math.round(exitEase * 12);
      heroSequence.style.backgroundColor = `rgb(${bgVal}, ${bgVal}, ${bgBlue})`;
    };

    // Use gsap.matchMedia() for clean desktop (~450vh) vs. mobile (~340vh) heights
    const mm = gsap.matchMedia();

    mm.add("(min-width: 768px)", () => {
      ScrollTrigger.create({
        trigger: heroSequence,
        start: "top top",
        end: () => "+=" + Math.round(window.innerHeight * 3.5),
        pin: true,
        scrub: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: handleScrollUpdate,
      });
    });

    mm.add("(max-width: 767px)", () => {
      ScrollTrigger.create({
        trigger: heroSequence,
        start: "top top",
        end: () => "+=" + Math.round(window.innerHeight * 2.4),
        pin: true,
        scrub: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: handleScrollUpdate,
      });
    });

    // Reveal-up animations for downstream sections (safe on large monitors & anchor jumps)
    if (!prefersReducedMotion) {
      gsap.utils.toArray(".reveal-up").forEach((el) => {
        gsap.fromTo(
          el,
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.75,
            ease: "power3.out",
            clearProps: "transform,opacity",
            scrollTrigger: {
              trigger: el,
              start: "top 92%",
              once: true,
              fastScrollEnd: true,
            },
          }
        );
      });
    }

    // Refresh ScrollTrigger once fonts/images settle on large monitors
    window.addEventListener("load", () => {
      ScrollTrigger.refresh();
    });

    // Smooth JS anchor scrolling (avoids CSS scroll-behavior: smooth conflict with ScrollTrigger pinning)
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
      anchor.addEventListener("click", (event) => {
        const href = anchor.getAttribute("href");
        if (!href || href === "#" || anchor.hasAttribute("data-legal")) return;
        const target = document.querySelector(href);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
      });
    });
  };

  /* ========================================================================
     3. BENTO GRID SUBTLE 3D TILT (MAX 3 DEGREES) & ROYAL BLUE POINTER GLOW
     ======================================================================== */
  const initBentoTilt = () => {
    if (prefersReducedMotion || window.matchMedia("(pointer: coarse)").matches) return;

    const cards = document.querySelectorAll(".tilt-card");
    const maxTiltDeg = 3;

    cards.forEach((card) => {
      card.addEventListener("mousemove", (event) => {
        const rect = card.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const normX = (x / rect.width) * 2 - 1; // -1 to 1
        const normY = (y / rect.height) * 2 - 1; // -1 to 1

        const rotateY = normX * maxTiltDeg;
        const rotateX = -normY * maxTiltDeg;

        card.style.setProperty("--mx", `${x.toFixed(1)}px`);
        card.style.setProperty("--my", `${y.toFixed(1)}px`);
        card.style.transform = `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-2px)`;
      });

      card.addEventListener("mouseleave", () => {
        card.style.transform = "rotateX(0deg) rotateY(0deg) translateY(0px)";
      });
    });
  };

  /* ========================================================================
     3B. INTERAKTIVER 3-FAHRZEUG SCHADENS-FINDER (FAHRRAD · E-BIKE · E-SCOOTER)
     ======================================================================== */
  const SCOOTER_ERROR_CODES = [
    // Xiaomi / Ninebot
    { brand: "Xiaomi / Ninebot", code: "10", desc: "Kommunikation Display ↔ Controller gestört" },
    { brand: "Xiaomi / Ninebot", code: "11–13", desc: "Motorphase A / B / C (Stromsensor / MOSFET)" },
    { brand: "Xiaomi / Ninebot", code: "14", desc: "Gasgriff-Sensor (Hall-Sensor / Kabel)" },
    { brand: "Xiaomi / Ninebot", code: "15", desc: "Bremssensor / Bremshebel (Hall-Sensor)" },
    { brand: "Xiaomi / Ninebot", code: "16 / 17", desc: "Akku-MOS / Batteriewechsel-Schaltung" },
    { brand: "Xiaomi / Ninebot", code: "18", desc: "Motor Hall-Sensor defekt oder Kabelbruch" },
    { brand: "Xiaomi / Ninebot", code: "19 / 24", desc: "Akkuspannung abnormal (Unter-/Überspannung)" },
    { brand: "Xiaomi / Ninebot", code: "21", desc: "BMS-Kommunikation zum Akku unterbrochen" },
    { brand: "Xiaomi / Ninebot", code: "22 / 23 / 27 / 35", desc: "Passwort / Seriennummer nicht aktiv oder fehlerhaft" },
    { brand: "Xiaomi / Ninebot", code: "26 / 31", desc: "Controller-Speicher / Softwarefehler" },
    { brand: "Xiaomi / Ninebot", code: "28 / 29", desc: "MOSFET-Kurzschluss auf dem Controller" },
    { brand: "Xiaomi / Ninebot", code: "39", desc: "Akku-Temperatursensor / Akku überhitzt" },
    { brand: "Xiaomi / Ninebot", code: "40", desc: "Controller-Temperatur zu hoch" },
    // SoFlow / Navee
    { brand: "SoFlow / Navee", code: "E1", desc: "Kommunikationsfehler Display ↔ Controller" },
    { brand: "SoFlow / Navee", code: "E2", desc: "Bremssensor / Bremshebel Fehler" },
    { brand: "SoFlow / Navee", code: "E3", desc: "Gashebel / Gasgriff-Sensor Fehler" },
    { brand: "SoFlow / Navee", code: "E4", desc: "Motor Hall-Sensor / MOS-Stufe" },
    { brand: "SoFlow / Navee", code: "E5", desc: "Steuerung / Controller-Fehler" },
    // ePowerFun
    { brand: "ePowerFun", code: "E1", desc: "Bremssensor / Bremshebel Fehler" },
    { brand: "ePowerFun", code: "E2", desc: "Gasgriff-Sensor Fehler" },
    { brand: "ePowerFun", code: "E3", desc: "Kommunikationsfehler Display ↔ Controller" },
    { brand: "ePowerFun", code: "E7", desc: "Motor Hall-Sensor Fehler" },
    { brand: "ePowerFun", code: "E8", desc: "Motorphase / Motorstrom-Fehler" },
    // Universal
    { brand: "Universal", code: "E01", desc: "Motor- oder Akku-Störung" },
    { brand: "Universal", code: "E02", desc: "Gashebel-Signal fehlerhaft" },
    { brand: "Universal", code: "E03", desc: "Controller / Steuergerät defekt" },
    { brand: "Universal", code: "E04", desc: "Bremssensor oder Spannung außerhalb Bereich" },
    { brand: "Universal", code: "E05–E09", desc: "Steuerung, Spannung oder Phasenfehler" },
  ];

  const EBIKE_ERROR_CODES = [
    // Bosch
    { brand: "Bosch", code: "410–426", desc: "Display / Bedieneinheit (Tasten oder Verbindung)" },
    { brand: "Bosch", code: "500", desc: "Interner Antriebsfehler (Drive Unit)" },
    { brand: "Bosch", code: "503", desc: "Geschwindigkeitssensor / Speichenmagnet prüfen" },
    { brand: "Bosch", code: "504", desc: "Manipulationserkennung aktiv (Sensor/Antrieb)" },
    { brand: "Bosch", code: "510", desc: "Interner Sensorfehler im Motor" },
    { brand: "Bosch", code: "530", desc: "Akku-Fehler / Kontakt oder Batterie prüfen" },
    { brand: "Bosch", code: "540", desc: "Temperatur außerhalb des zulässigen Bereichs" },
    { brand: "Bosch", code: "550", desc: "Unzulässige Last erkannt" },
    { brand: "Bosch", code: "602–606", desc: "Akku-Internfehler / Akku-Temperatur" },
    // Shimano Steps
    { brand: "Shimano Steps", code: "E010", desc: "Systemfehler in der Antriebseinheit" },
    { brand: "Shimano Steps", code: "E012", desc: "Drehmomentsensor-Initialisierung fehlgeschlagen" },
    { brand: "Shimano Steps", code: "E014", desc: "Geschwindigkeitssensor falsch positioniert / defekt" },
    { brand: "Shimano Steps", code: "E020", desc: "Kommunikationsfehler Akku ↔ Motor" },
    { brand: "Shimano Steps", code: "W011", desc: "Warnung: Geschwindigkeitssensor liefert kein Signal" },
    { brand: "Shimano Steps", code: "W013", desc: "Warnung: Drehmomentsensor beim Einschalten belastet (Fuß vom Pedal)" },
    // Yamaha
    { brand: "Yamaha", code: "Er 11–12", desc: "Drehmoment- / Trittfrequenzsensor" },
    { brand: "Yamaha", code: "Er 13", desc: "Geschwindigkeitssensor / Magnet" },
    { brand: "Yamaha", code: "Er 21–24", desc: "Akku- oder Kommunikationsfehler" },
    { brand: "Yamaha", code: "Er 51", desc: "Motor- / Controller-Störung" },
    // Brose / Bafang
    { brand: "Brose / Bafang", code: "04–05", desc: "Sensor- oder Bedienhebel-Fehler" },
    { brand: "Brose / Bafang", code: "07–08", desc: "Überspannung / Motor Hall-Sensor" },
    { brand: "Brose / Bafang", code: "12", desc: "Stromsensor im Controller fehlerhaft" },
    { brand: "Brose / Bafang", code: "21", desc: "Geschwindigkeitssensor ohne Signal" },
    { brand: "Brose / Bafang", code: "30", desc: "Kommunikationsfehler Display ↔ Motor" },
  ];

  const BIKE_ZONES = {
    "bike-cockpit": {
      id: "bike-cockpit",
      index: 1,
      number: "BEREICH 01",
      label: "1. Cockpit, Lenker & Steuersatz",
      shortLabel: "Cockpit, Lenker & Steuersatz",
      subtitle: "Lenker, Vorbau, Steuersatzlager, Brems-/Schalthebel & Griffe.",
      x: 66,
      y: 26,
      scale: 2.5,
      pillPos: "top",
      items: [
        {
          id: "bike-stem",
          title: "Lenker / Vorbau locker oder schief",
          summary: "Verdrehter Lenker, Knarzen im Vorbau oder unsicheres Lenkgefühl.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Ausrichten & mit Drehmoment sichern", pro: "Schnell wieder exakt gerade & sicher verschraubt", con: "Nur sinnvoll bei unbeschädigtem Vorbau", price: null, videoUrl: null },
            { name: "Neuer Vorbau / Lenker", pro: "Bessere Sitzposition & volle Stabilität nach Sturz", con: "Austausch & Neujustierung der Armaturen nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-headset",
          title: "Steuersatz knackt / hat Spiel",
          summary: "Spürbares Klackern beim Ziehen der Vorderbremse oder schwergängige Lenkung.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Reinigen, fetten & einstellen", pro: "Kein Neuteil nötig, wenn Lagerschalen noch sauber laufen", con: "Hilft nicht bei rostigen oder eingelaufenen Lagern", price: null, videoUrl: null },
            { name: "Neues Steuersatzlager", pro: "Seidenweiche, spielfreie Lenkung für viele Jahre", con: "Gabel-Ausbau & Einpressen erforderlich", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-levers",
          title: "Brems-/Schalthebel defekt oder Zug gerissen",
          summary: "Leerer Hebelweg, gerissener Zug oder schwergängiges Schalten.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Innenzug & Hülle erneuern", pro: "Leichtgängiges Schalten & Bremsen wie neu", con: "Behebt keine gebrochene Hebelmechanik", price: null, videoUrl: null },
            { name: "Hebel komplett tauschen", pro: "Wieder präziser Druckpunkt & sichere Rasterung", con: "Kompletter Austausch am Lenker", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-grips",
          title: "Griffe abgegriffen / Klingel defekt",
          summary: "Klebrige, verdrehte Lenkergriffe oder defekte Fahrradklingel.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Standard-Ersatz", pro: "Unkompliziert, funktional & schnell montiert", con: "Einfachere Polsterung auf langen Touren", price: null, videoUrl: null },
            { name: "Ergonomische Schraubgriffe", pro: "Entlastet Handgelenke & verdreht sich garantiert nicht", con: "Etwas breitere Auflagefläche am Lenker", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "bike-front": {
      id: "bike-front",
      index: 2,
      number: "BEREICH 02",
      label: "2. Vorderrad, Gabel & Bremse",
      shortLabel: "Vorderrad, Gabel & Bremse",
      subtitle: "Vorderreifen, Laufrad, Vorderradbremse, Federgabel & Nabendynamo.",
      x: 78,
      y: 58,
      scale: 2.4,
      pillPos: "bottom",
      items: [
        {
          id: "bike-front-tire",
          title: "Reifen platt / abgefahren",
          summary: "Schleichender Luftverlust, Glasstich oder sprödes Profil vorn.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Standard-Schlauch & Reifen", pro: "Günstig, leicht & angenehmes Abrollverhalten", con: "Anfälliger für Scherben und Durchstiche", price: null, videoUrl: null },
            { name: "Pannenschutz-Reifen (z. B. Marathon Plus)", pro: "Extrem pannensicher — ideal für den Stadtalltag", con: "Etwas schwerer als Standardreifen", price: null, videoUrl: null },
            { name: "Tubeless-Umbau", pro: "Top Komfort, niedriger Luftdruck & Selbstabdichtung", con: "Erfordert tubeless-fähige Felgen & Dichtmilch-Pflege", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-front-truing",
          title: "Achter / Speiche gebrochen",
          summary: "Unrunder Lauf, schleifendes Rad oder gerissene Speiche.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Laufrad zentrieren & Speiche ersetzen", pro: "Original-Laufrad läuft wieder exakt rund", con: "Bei stark verbogener Felge nicht mehr möglich", price: null, videoUrl: null },
            { name: "Neues Laufrad", pro: "Dauerhaft stabil bei starkem Felgenschaden", con: "Kompletttausch inkl. Reifen- & Scheibenumbau", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-front-brake",
          title: "Vorderradbremse quietscht / schleift / greift nicht",
          summary: "Schwache Bremsleistung, Schleifen an der Scheibe oder weicher Hebel.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Einstellen & reinigen", pro: "Beseitigt Schleifen & stellt Druckpunkt wieder her", con: "Nur ausreichend bei guten Bremsbelägen", price: null, videoUrl: null },
            { name: "Neue Beläge / Hydraulik entlüften", pro: "Satter Druckpunkt & volle Verzögerung", con: "Kurze Einbremsphase der neuen Beläge", price: null, videoUrl: null },
            { name: "Neue Bremsscheibe", pro: "Kein Rubbeln oder Schleifen bei verzogener Scheibe", con: "Scheiben- & Belagwechsel sinnvoll kombiniert", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-fork",
          title: "Federgabel blockiert / federt schlecht",
          summary: "Steife Federung, Ölverlust oder Spiel in den Standrohren.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Gabel-Service & Schmierung", pro: "Deutlich sensibleres Ansprechverhalten & längere Lebensdauer", con: "Hilft nicht bei gebrochenen oder stark verrosteten Standrohren", price: null, videoUrl: null },
            { name: "Austausch", pro: "Wieder volle Dämpfung & Spurtreue", con: "Neue Gabel passend zu Schaft & Achse nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-dynamo",
          title: "Nabendynamo / Frontlicht defekt",
          summary: "Frontscheinwerfer flackert oder bleibt im Dunkeln komplett aus.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Kabel / Kontakte instand setzen", pro: "Schnelle Lösung bei oxidiertem Stecker oder Kabelbruch", con: "Erhöht nicht die Lichtleistung alter Lampen", price: null, videoUrl: null },
            { name: "Neue StVZO-LED-Lampe", pro: "Helle, sichere Ausleuchtung mit Standlichtfunktion", con: "Neumontage am Gabelkopf erforderlich", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "bike-frame": {
      id: "bike-frame",
      index: 3,
      number: "BEREICH 03",
      label: "3. Rahmen, Tretlager & Sattel",
      shortLabel: "Rahmen, Tretlager & Sattel",
      subtitle: "Innenlager, Kurbel, Pedale, Sattelstütze, Anbauteile & Inspektion.",
      x: 44,
      y: 61,
      scale: 2.4,
      pillPos: "top",
      items: [
        {
          id: "bike-bb",
          title: "Tretlager knackt oder hat Spiel",
          summary: "Rhythmisches Knacken beim kräftigen Treten oder seitliches Kurbelspiel.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Lager prüfen & nachziehen", pro: "Schnelle Hilfe, wenn nur die Lagerschale gelockert war", con: "Bei verschlissenen Kugeln kommt das Knacken zurück", price: null, videoUrl: null },
            { name: "Neues Innenlager verbauen", pro: "Wieder lautloser, spielfreier Rundlauf unter Last", con: "Kurbel- & Innenlager-Ausbau erforderlich", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-crank",
          title: "Kurbel locker / Pedalgewinde defekt",
          summary: "Pedal löst sich, Gewinde überdreht oder Kurbelarm ausgeschlagen.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Gewinde nachschneiden / Helicoil", pro: "Rettet hochwertige Kurbelarme dauerhaft", con: "Nicht möglich bei gerissenem Kurbelauge", price: null, videoUrl: null },
            { name: "Neue Kurbel / Pedale", pro: "100 % fester Sitz & sicherer Tritt", con: "Kompletttausch der Einheit nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-saddle",
          title: "Sattel unbequem / Stütze klemmt",
          summary: "Sitzbeschwerden, wackelnder Sattel oder festkorrodierte Sattelstütze.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Sattelstütze lösen & schmieren", pro: "Höhe wieder leicht verstellbar & vor Festrosten geschützt", con: "Ändert nicht die Sattelform", price: null, videoUrl: null },
            { name: "Ergonomischer Sattel", pro: "Spürbar entspannteres Fahren auch auf längeren Strecken", con: "Kurze Eingewöhnung an neue Sitzposition", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-accessories",
          title: "Ständer, Schutzblech oder Gepäckträger defekt",
          summary: "Klappernde Schutzbleche, krummer Ständer oder lockerer Gepäckträger.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Befestigen", pro: "Kein Klappern mehr mit neuen Schrauben & Sicherung", con: "Nur sinnvoll bei intakten Streben/Haltern", price: null, videoUrl: null },
            { name: "Neues Teil", pro: "Stabile Montage & sicherer Halt für Taschen/Alltag", con: "Passendes Ersatzteil wird montiert", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-inspection",
          title: "Komplett-Inspektion / Sicherheitscheck",
          summary: "Gründliche Werkstatt-Prüfung aller sicherheitsrelevanten Baugruppen.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Basis-Check", pro: "Bremsen, Schaltung, Licht & Schrauben schnell geprüft", con: "Ohne tiefe Lager- oder Laufradüberholung", price: null, videoUrl: null },
            { name: "Große Werkstatt-Inspektion", pro: "Rundum-sorglos-Check inkl. Zentrieren, Verschleißmessung & Pflege", con: "Etwas längere Werkstattzeit einplanen", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "bike-drivetrain": {
      id: "bike-drivetrain",
      index: 4,
      number: "BEREICH 04",
      label: "4. Antrieb, Kette & Schaltung",
      shortLabel: "Antrieb, Kette & Schaltung",
      subtitle: "Kette, Kassette, Kettenschaltung, Nabenschaltung & Riemenantrieb.",
      x: 23,
      y: 62,
      scale: 2.6,
      pillPos: "bottom",
      items: [
        {
          id: "bike-chain",
          title: "Kette springt, rasselt oder gerissen",
          summary: "Durchrutschen unter Last, Rost oder abgerissenes Kettenglied.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Nur neue Kette", pro: "Ideal, wenn Ritzel und Kettenblatt noch nicht eingelaufen sind", con: "Springt weiter, falls die Kassette bereits stark verschlissen ist", price: null, videoUrl: null },
            { name: "Kompletter Antriebssatz (Kette + Kassette + Kettenblatt)", pro: "Perfektes Schaltverhalten & maximale Lebensdauer", con: "Umfassenderer Teiletausch", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-derailleur",
          title: "Kettenschaltung schaltet unsauber",
          summary: "Gänge springen von selbst, klackern oder lassen sich nicht einlegen.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Schaltung & Schaltauge justieren", pro: "Präzise Gangwechsel ohne Teiletausch", con: "Hilft nicht bei verschlissenem Zug oder verbogenem Schaltwerk", price: null, videoUrl: null },
            { name: "Neuer Schaltzug / neues Schaltwerk", pro: "Wieder knackige, exakte Schaltvorgänge in jedem Gang", con: "Austausch & Neueinstellung nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-hubgear",
          title: "Nabenschaltung (z. B. Nexus / Alfine) schaltet ungenau",
          summary: "Ruckeln, fehlende Gänge oder schwergängiger Drehgriff.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Feinjustierung & Zugtausch", pro: "Behebt die meisten Schaltprobleme schnell & zuverlässig", con: "Ersetzt keine innere Getriebepflege bei hohen Laufleistungen", price: null, videoUrl: null },
            { name: "Naben-Wartung", pro: "Ölbad-/Fettservice schützt das Getriebe langfristig", con: "Ausbau der Getriebenabe erforderlich", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-belt",
          title: "Riemenantrieb quietscht oder gerissen",
          summary: "Geräusche bei Nässe, zu lockere Spannung oder defekter Zahnriemen.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Riemenspannung einstellen", pro: "Sofort leiser Lauf & sauberer Kraftschluss", con: "Nur bei unbeschädigtem Riemen", price: null, videoUrl: null },
            { name: "Neuen Riemen verbauen", pro: "Wieder wartungsarm, sauber & flüsterleise unterwegs", con: "Exakte Riemenlänge & Flucht-Justage nötig", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "bike-rear": {
      id: "bike-rear",
      index: 5,
      number: "BEREICH 05",
      label: "5. Hinterrad, Reifen & Bremse",
      shortLabel: "Hinterrad, Reifen & Bremse",
      subtitle: "Hinterreifen, Speichen, Hinterrad-/Rücktrittbremse, Freilauf & Rücklicht.",
      x: 21,
      y: 45,
      scale: 2.4,
      pillPos: "top",
      items: [
        {
          id: "bike-rear-tire",
          title: "Reifen platt / abgefahren",
          summary: "Platter Hinterreifen oder abgefahrenes Profil am Antriebsrad.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Standard-Schlauch & Reifen", pro: "Bewährt, leicht & angenehm zu fahren", con: "Geringerer Schutz gegen scharfe Steine & Glas", price: null, videoUrl: null },
            { name: "Pannenschutz-Reifen", pro: "Sehr hoher Durchstichschutz auf dem stärker belasteten Hinterrad", con: "Minimal höheres Gewicht", price: null, videoUrl: null },
            { name: "Tubeless-Umbau", pro: "Selbstabdichtend bei kleinen Stichen & top Traktion", con: "Setzt tubeless-geeignete Felge voraus", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-rear-truing",
          title: "Achter / Speichenbruch",
          summary: "Hinterrad eiert, schlägt am Rahmen an oder Speiche ist gebrochen.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Zentrieren & Speiche ersetzen", pro: "Erhält das bestehende Hinterrad inkl. Nabe", con: "Bei Rissen im Felgenboden nicht sinnvoll", price: null, videoUrl: null },
            { name: "Neues Hinterrad", pro: "Wieder stabil & dauerhaft rundlaufend", con: "Umbau von Kassette, Bremsscheibe & Reifen", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-rear-brake",
          title: "Hinterradbremse / Rücktrittbremse schwach",
          summary: "Langer Bremsweg, Quietschen oder nachlassender Rücktritt.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Einstellen / Entlüften", pro: "Knackiger Druckpunkt & gleichmäßige Bremswirkung", con: "Reicht nicht bei abgefahrenen Belägen", price: null, videoUrl: null },
            { name: "Neue Beläge & Scheibe", pro: "Sichere Bremskraft bei jedem Wetter", con: "Kurze Einbremszeit nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-freehub",
          title: "Radlager / Freilauf macht Geräusche oder rutscht durch",
          summary: "Tretbewegung geht ins Leere, Mahlen oder Spiel in der Hinterradnabe.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Freilauf / Lager warten", pro: "Reinigen & neu schmieren rettet oft verharzte Sperrklinken", con: "Hilft nicht bei eingelaufenen Lagerbahnen", price: null, videoUrl: null },
            { name: "Ersetzen", pro: "Sofort wieder direkter Kraftschluss & ruhiger Lauf", con: "Passender Freilaufkörper bzw. Lager erforderlich", price: null, videoUrl: null },
          ],
        },
        {
          id: "bike-rear-light",
          title: "Rücklicht defekt",
          summary: "Kein Rücklicht bei Dunkelheit oder abgebrochenes Gehäuse.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Kabel / Kontakt prüfen", pro: "Oft reicht ein sauber erneuerter Steckkontakt", con: "Keine Lösung bei defekter LED-Platine", price: null, videoUrl: null },
            { name: "Neues LED-Rücklicht", pro: "Klare Sichtbarkeit & StVZO-Zulassung", con: "Neuanschluss an Gepäckträger/Schutzblech", price: null, videoUrl: null },
          ],
        },
      ],
    },
  };

  const EBIKE_ZONES = {
    "ebike-cockpit": {
      id: "ebike-cockpit",
      index: 1,
      number: "BEREICH 01",
      label: "1. Cockpit, Display & Fehlercodes",
      shortLabel: "Cockpit, Display & Fehlercodes",
      subtitle: "E-Bike-Fehlercodes, Display, Bedieneinheit, Bremshebel & Licht.",
      x: 67,
      y: 17,
      scale: 2.6,
      pillPos: "top",
      items: [
        {
          id: "ebike-error-code",
          title: "Display zeigt Fehlercode",
          summary: "Fehlercodes direkt nachschlagen — Bosch, Shimano Steps, Yamaha, Brose & Bafang.",
          hasErrorLookup: "ebike",
          price: null,
          videoUrl: null,
          options: [
            { name: "Systemdiagnose & Fehlerauslesung in der Werkstatt", pro: "Exakte Fehleranalyse per Diagnose-Interface ohne Rätselraten", con: "Je nach Diagnose folgt gezielte Reparatur oder Ersatzteil", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-display",
          title: "Display geht nicht an / gebrochen",
          summary: "Dunkler Bildschirm, Kontaktproblem in der Halterung oder Sturzschaden.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Kontakte & Halterung prüfen", pro: "Behebt häufige Kontakt- und Feuchtigkeitsprobleme sofort", con: "Hilft nicht bei defektem Display-Panel", price: null, videoUrl: null },
            { name: "Neues Display verbauen", pro: "Wieder gestochen scharfe Anzeige & volle Systembedienung", con: "Systemkompatibles Original-Display nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-remote",
          title: "Bedieneinheit (Remote) defekt",
          summary: "Unterstützungsstufen lassen sich nicht mehr schalten oder Taste klemmt.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Kabel prüfen", pro: "Findet geknickte oder gelöste Stecker schnell", con: "Bei Wasserschaden in der Remote nicht ausreichend", price: null, videoUrl: null },
            { name: "Neue Bedieneinheit", pro: "Zuverlässiges Schalten aller Modi & Schiebehilfe", con: "Austausch & saubere Kabelverlegung", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-cockpit-light",
          title: "Bremshebel / Frontlicht über Akku defekt",
          summary: "Frontlicht schaltet nicht über das System ein oder Bremshebel beschädigt.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Einstellen / Kabel prüfen", pro: "Prüft Lichtausgang, Leitung & Hebelmechanik gezielt", con: "Ersetzt keine defekte LED oder gebrochenen Hebel", price: null, videoUrl: null },
            { name: "Austausch", pro: "Sichere StVZO-Beleuchtung & präzises Bremsgefühl", con: "Passende E-Bike-Spannung & Freischaltung beachten", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "ebike-front": {
      id: "ebike-front",
      index: 2,
      number: "BEREICH 02",
      label: "2. Vorderrad, Gabel & Bremse",
      shortLabel: "Vorderrad, Gabel & Bremse",
      subtitle: "E-Bike-Reifen, hydraulische Bremse, Laufrad, Federgabel & Frontmotor.",
      x: 79,
      y: 55,
      scale: 2.4,
      pillPos: "bottom",
      items: [
        {
          id: "ebike-front-tire",
          title: "Reifen platt / abgefahren",
          summary: "Luftverlust oder verschlissenes Profil am höheren E-Bike-Gewicht.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Standard-E-Bike-Reifen", pro: "Angenehmer Rollwiderstand & solider Grip", con: "Geringerer Pannenschutz bei viel Stadtverkehr", price: null, videoUrl: null },
            { name: "Verstärkter E-Bike-Pannenschutzreifen (ECE-R75)", pro: "Extrem robust, zugelassen für höhere E-Bike-Belastung & sehr pannensicher", con: "Etwas schwerer als Standardreifen", price: null, videoUrl: null },
            { name: "Tubeless", pro: "Hoher Fahrkomfort & automatische Abdichtung kleiner Stiche", con: "Erfordert tubeless-fähige Felgen & Dichtmilch", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-front-brake",
          title: "Hydraulische Scheibenbremse schwach / schleift",
          summary: "Schwammiger Hebel, Quietschen oder nachlassende Bremskraft bergab.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Entlüften & neue Beläge", pro: "Wieder knallharter Druckpunkt & hohe Standfestigkeit", con: "Verzogene Bremsscheiben bleiben davon unberührt", price: null, videoUrl: null },
            { name: "Neue Bremsscheibe + Sattel", pro: "Maximale Sicherheit für schwerere E-Bikes", con: "Umfassender Bremsen-Austausch", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-front-wheel",
          title: "Achter / Speichenbruch",
          summary: "Gerissene Speiche oder Seitenschlag durch hohes Systemgewicht.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Verstärkte E-Bike-Speichen & Zentrieren", pro: "Deutlich belastbarer & erhält das bestehende Laufrad", con: "Nicht mehr möglich bei verzogener Felge", price: null, videoUrl: null },
            { name: "Neues Laufrad", pro: "Volle Traglast & perfekter Rundlauf", con: "Kompletttausch inkl. Scheiben- & Reifenumbau", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-fork",
          title: "Federgabel Service",
          summary: "Gabel spricht ruckelig an, klappert oder verliert Dämpfung.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Reinigen, schmieren & Spiel prüfen", pro: "Spürbar sanfteres Einfedern & schützt Dichtungen", con: "Bei starkem Verschleiß ggf. Gabeltausch nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-front-motor",
          title: "Frontmotor-Diagnose (für E-Bikes mit Frontantrieb)",
          summary: "Aussetzer, Geräusche oder fehlender Schub bei Frontnabenmotoren.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Stecker-, Kabel- & Sensorprüfung", pro: "Findet Kontaktfehler an der Gabel ohne Motortausch", con: "Bei internem Wicklungs- oder Lagerschaden folgt Reparatur/Tausch", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "ebike-battery": {
      id: "ebike-battery",
      index: 3,
      number: "BEREICH 03",
      label: "3. Akku, Ladebuchse & Elektrik",
      shortLabel: "Akku, Ladebuchse & Elektrik",
      subtitle: "Ladebuchse, Akkukapazität, Halterung, Schloss & Rahmenverkabelung.",
      x: 55,
      y: 41,
      scale: 2.5,
      pillPos: "top",
      items: [
        {
          id: "ebike-charging",
          title: "Akku lädt nicht / Ladebuchse defekt",
          summary: "Ladevorgang startet nicht, LED blinkt fehlerhaft oder Buchse hat Wackelkontakt.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Ladebuchse & Ladegerät prüfen / tauschen", pro: "Behebt typische Kontakt- und Netzteilprobleme zuverlässig", con: "Bei tiefentladenem Akku zusätzliche Batteriediagnose nötig", price: null, videoUrl: null },
            { name: "Akku-Diagnose", pro: "Zeigt Zellstatus, Ladezyklen & BMS-Zustand präzise an", con: "Reine Diagnose vor möglicher Akku-Reparatur", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-range",
          title: "Reichweite stark gesunken / schaltet unter Last ab",
          summary: "Akku bricht am Berg ein oder hält deutlich weniger Kilometer durch.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Kapazitätstest & Diagnose", pro: "Gewissheit über den echten Restzustand deines Akkus", con: "Kann gealterte Zellen nicht wiederherstellen", price: null, videoUrl: null },
            { name: "Zellentausch / Neuer Ersatzakku", pro: "Wieder volle Reichweite & zuverlässige Leistung am Berg", con: "Komplette Akku-Erneuerung erforderlich", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-mount",
          title: "Akkuhalterung wackelt / Schloss klemmt",
          summary: "Akku klappert im Rahmen, verliert kurz Kontakt oder Schlüssel hakt.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Kontakte reinigen & Schloss einstellen", pro: "Wieder fester Sitz & saubere Stromübertragung", con: "Hilft nicht bei gebrochenem Halterungsgehäuse", price: null, videoUrl: null },
            { name: "Halterung tauschen", pro: "100 % spielfreie Arretierung im Rahmen", con: "Rahmen-Demontage & Neuverkabelung nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-wiring",
          title: "Kabelbruch / Wasserschaden im Rahmen",
          summary: "Sporadische Abschaltungen, Kommunikationsfehler oder Feuchtigkeit im Unterrohr.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Leitungen instand setzen", pro: "Gezielte Reparatur einzelner beschädigter Adern", con: "Nicht sinnvoll bei mehrfach korrodierten Steckern", price: null, videoUrl: null },
            { name: "Kabelbaum tauschen", pro: "Komplett saubere, abgedichtete Neuverkabelung", con: "Aufwendigere Verlegung durch den Rahmen", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "ebike-motor": {
      id: "ebike-motor",
      index: 4,
      number: "BEREICH 04",
      label: "4. Mittelmotor & Sensoren",
      shortLabel: "Mittelmotor & Sensoren",
      subtitle: "Bosch, Shimano Steps, Brose, Yamaha, Bafang — Diagnose, Lager & Updates.",
      x: 46,
      y: 59,
      scale: 2.6,
      pillPos: "bottom",
      items: [
        {
          id: "ebike-no-assist",
          title: "Motor unterstützt nicht oder setzt aus",
          summary: "Keine Motorhilfe beim Treten oder kurze Aussetzer während der Fahrt.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Sensor-, Kabel- & Fehlerdiagnose", pro: "Findet häufige Ursachen (Magnet, Stecker, Sensor) ohne Motortausch", con: "Bei internem Defekt folgt Instandsetzung", price: null, videoUrl: null },
            { name: "Motor-Instandsetzung / Austausch", pro: "Stellt die volle Antriebskraft wieder her", con: "Motor-Ausbau & Systemanpassung nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-motor-noise",
          title: "Motor macht Geräusche (Mahlen, Knacken, Lagerschaden)",
          summary: "Raues Laufgefühl, Knacken unter Last oder deutliches Mahlgeräusch.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Lager- & Getriebeservice", pro: "Rettet den Originalmotor & stoppt fortschreitenden Verschleiß", con: "Nur möglich, solange Gehäuse & Elektronik intakt sind", price: null, videoUrl: null },
            { name: "Motortausch", pro: "Komplett neue Antriebseinheit mit ruhigem Lauf", con: "Vollständiger Austausch der Drive Unit", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-speed-sensor",
          title: "Geschwindigkeitssensor / Magnet fehlerhaft",
          summary: "Tacho zeigt 0 km/h, Unterstützung bricht ab (z. B. Bosch 503 / Shimano E014).",
          price: null,
          videoUrl: null,
          options: [
            { name: "Magnet ausrichten", pro: "Oft in wenigen Minuten wieder exakt im Messbereich", con: "Hilft nicht bei gebrochenem Sensorkabel", price: null, videoUrl: null },
            { name: "Neuen Sensor verbauen", pro: "Stabiles Geschwindigkeitssignal ohne Aussetzer", con: "Sensor-Verlegung bis zum Motor erforderlich", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-cranks",
          title: "Kurbel / Pedale locker oder knacken",
          summary: "Spürbares Spiel an den Kurbelarmen oder Knackgeräusche beim Antritt.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Nachziehen", pro: "Sofort wieder fest, wenn Verzahnung unbeschädigt ist", con: "Nicht dauerhaft bei ausgeschlagener Kurbelaufnahme", price: null, videoUrl: null },
            { name: "Kurbelarm / Pedale ersetzen", pro: "100 % spielfreie Kraftübertragung auf die Motorachse", con: "Neuteil passend zur Motoraufnahme nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-software",
          title: "Software-Update & Systemdiagnose",
          summary: "Fehlerspeicher auslesen, Service-Intervall zurücksetzen & aktuelle Firmware.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Auslesen & aktuelles Update aufspielen", pro: "Optimiert Motorsteuerung, Akkumanagement & Fehlerbehebung", con: "Systemabhängige Kompatibilität wird vor Ort geprüft", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "ebike-drivetrain": {
      id: "ebike-drivetrain",
      index: 5,
      number: "BEREICH 05",
      label: "5. Antrieb, Kette & Schaltung",
      shortLabel: "Antrieb, Kette & Schaltung",
      subtitle: "Verstärkte E-Bike-Kette, Kassette, Schaltung unter Motorlast & Riemen.",
      x: 23,
      y: 61,
      scale: 2.6,
      pillPos: "bottom",
      items: [
        {
          id: "ebike-chain",
          title: "Kette gelängt, springt oder gerissen",
          summary: "Durchrutschen beim Anfahren mit Motorunterstützung oder Kettenriss.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Verstärkte E-Bike-Kette", pro: "Speziell für hohes Drehmoment — schützt Ritzel bei rechtzeitigem Tausch", con: "Springt weiter, wenn Kassette bereits stark eingelaufen ist", price: null, videoUrl: null },
            { name: "Kompletter E-Bike-Antriebssatz (Kette + Kassette + Kettenblatt)", pro: "Perfekter Kraftschluss & lange Laufleistung unter Motorlast", con: "Umfassenderer Teilewechsel", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-shifting",
          title: "Schaltung schaltet unter Motorlast unsauber",
          summary: "Krachen beim Gangwechsel, ungenaue Rasterung oder schwergängige Schaltung.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Kettenschaltung, Nabenschaltung oder elektronische Schaltung justieren", pro: "Präzise Abstimmung für ruhige Gangwechsel", con: "Behebt keinen starken mechanischen Verschleiß", price: null, videoUrl: null },
            { name: "Verschleißteile tauschen", pro: "Wieder sauberes, direktes Schalten in allen Gängen", con: "Ersatz von Zug, Schaltwerk oder Ritzeln nötig", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-belt",
          title: "Riemenantrieb quietscht oder gerissen",
          summary: "Geräusche unter Last, Überspringen oder gerissener Zahnriemen.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Spannung einstellen", pro: "Beseitigt Quietschen & stellt perfekten Lauf her", con: "Nur bei intaktem Riemen", price: null, videoUrl: null },
            { name: "Neuer Riemen", pro: "Wieder sauber, leise & hochbelastbar für E-Bike-Drehmoment", con: "Exakte Ausrichtung & Riemenspannung nötig", price: null, videoUrl: null },
          ],
        },
      ],
    },
    "ebike-rear": {
      id: "ebike-rear",
      index: 6,
      number: "BEREICH 06",
      label: "6. Hinterrad, Bremse & Zubehör",
      shortLabel: "Hinterrad, Bremse & Zubehör",
      subtitle: "Hinterreifen inkl. Ausbau, Speichen, Bremse, Heckmotor & Anbauteile.",
      x: 19,
      y: 43,
      scale: 2.4,
      pillPos: "top",
      items: [
        {
          id: "ebike-rear-tire",
          title: "Reifen platt / abgefahren (inkl. Rad-/Motorausbau)",
          summary: "Fachgerechter Hinterreifen-Wechsel auch bei Getriebenabe oder Heckmotor.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Standard", pro: "Gutes Abrollverhalten & bewährter Alltagskomfort", con: "Weniger Pannenschutz bei hohem E-Bike-Heckgewicht", price: null, videoUrl: null },
            { name: "E-Bike-Pannenschutz (ECE-R75)", pro: "Maximale Pannensicherheit & verstärkte Karkasse", con: "Etwas höheres Gewicht", price: null, videoUrl: null },
            { name: "Tubeless", pro: "Top Komfort & Selbstabdichtung bei Durchstichen", con: "Erfordert tubeless-taugliche Felge", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-rear-wheel",
          title: "Speichenbruch / Achter",
          summary: "Gebrochene Speichen oder Seitenschlag am stark belasteten Hinterrad.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Verstärkte Speichen & Zentrieren", pro: "Erhöht die Haltbarkeit & erhält Nabe/Motor", con: "Nicht sinnvoll bei gerissener Felge", price: null, videoUrl: null },
            { name: "Neues Hinterrad", pro: "Hohe Tragfähigkeit & exakt zentrierter Lauf", con: "Kompletttausch inkl. Kassette & Bremsscheibe", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-rear-brake",
          title: "Hinterradbremse schwach / quietscht",
          summary: "Nachlassende Verzögerung, verglaste Beläge oder Luft im System.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Entlüften & Beläge", pro: "Sofort wieder stabiler Druckpunkt & leises Bremsen", con: "Verzogene Scheiben müssen separat getauscht werden", price: null, videoUrl: null },
            { name: "Scheibe & Sattel", pro: "Volle E-Bike-Bremsleistung auch bei Nässe & Beladung", con: "Umfassender Tausch hinten", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-rear-motor",
          title: "Heckmotor-Diagnose (für E-Bikes mit Heckantrieb)",
          summary: "Stottern, Ausfall oder Geräusche bei E-Bikes mit Hinterrad-Nabenmotor.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Kabel-, Hall-Sensor- & Antriebsdiagnose", pro: "Präzise Fehlereingrenzung zwischen Motor, Kabel & Controller", con: "Je nach Befund folgt Reparatur oder Austausch", price: null, videoUrl: null },
          ],
        },
        {
          id: "ebike-rear-parts",
          title: "Rücklicht, Schutzblech, Gepäckträger oder Rahmenschloss defekt",
          summary: "Ausgefallenes System-Rücklicht, klappernde Teile oder hakendes Schloss.",
          price: null,
          videoUrl: null,
          options: [
            { name: "Prüfen, befestigen oder fachgerecht ersetzen", pro: "Wieder sicher, klapperfrei & StVZO-konform im Alltag", con: "Je nach Bauteil wird das passende Ersatzteil verbaut", price: null, videoUrl: null },
          ],
        },
      ],
    },
  };

  const SCOOTER_ZONES = {
    cockpit: {
      id: "cockpit",
      index: 1,
      number: "BEREICH 01",
      label: "1. Cockpit & Gas/Bremse",
      shortLabel: "Cockpit & Gas/Bremse",
      subtitle: "Dashboard, Fehlercodes, Gashebel, Bremshebel & Beleuchtung.",
      x: 35.5,
      y: 11,
      scale: 2.5,
      pillPos: "right",
      items: [
        {
          id: "error-code",
          title: "Display zeigt Fehlercode",
          summary: "Fehlercodes direkt nachschlagen — inkl. Xiaomi, Ninebot, SoFlow, Navee & ePowerFun.",
          hasErrorLookup: "escooter",
          price: null,
          options: [
            {
              name: "Systemdiagnose & Fehlerauslesung vor Ort",
              pro: "Exakte Ursache ohne unnötigen Teiletausch",
              con: "Je nach Befund folgt ggf. Ersatzteilbestellung",
              price: null,
            },
          ],
        },
        {
          id: "display-dead",
          title: "Display geht nicht an / Wasserschaden",
          summary: "Schwarzes Dashboard, Flackern oder Feuchtigkeit nach Regenfahrt.",
          price: null,
          options: [
            {
              name: "Platine & Stecker prüfen / reinigen",
              pro: "Original-Dashboard bleibt oft erhalten",
              con: "Bei starker Korrosion nicht immer dauerhaft",
              price: null,
            },
            {
              name: "Neues Dashboard verbauen",
              pro: "100 % zuverlässig & sauber abgedichtet",
              con: "Kompletttausch der Einheit nötig",
              price: null,
            },
          ],
        },
        {
          id: "throttle",
          title: "Gashebel klemmt / reagiert nicht",
          summary: "Kein Vortrieb, ruckelndes Gas oder klemmende Rückholfeder.",
          price: null,
          options: [
            {
              name: "Reinigen & Feder justieren",
              pro: "Schnelle Lösung bei mechanischem Klemmen",
              con: "Hilft nicht bei defektem Hall-Sensor",
              price: null,
            },
            {
              name: "Neuen Gashebel mit Hall-Sensor tauschen",
              pro: "Präzise Dosierung & kein Fehlercode 14/E2",
              con: "Neuteil-Montage am Lenker erforderlich",
              price: null,
            },
          ],
        },
        {
          id: "brake-lever",
          title: "Bremssensor / Bremshebel defekt",
          summary: "Scooter nimmt kein Gas an (Fehler 15/E2) oder Hebel gebrochen.",
          price: null,
          options: [
            {
              name: "Hebel & Sensor justieren",
              pro: "Schnell behoben, wenn nur der Kontakt hängt",
              con: "Bei gebrochenem Gehäuse nicht ausreichend",
              price: null,
            },
            {
              name: "Bremshebel komplett tauschen",
              pro: "Volle Sicherheit & sauberer Rekuperations-Kontakt",
              con: "Kompletter Austausch inkl. Kabelverbindung",
              price: null,
            },
          ],
        },
        {
          id: "cockpit-parts",
          title: "Frontlicht, Klingel oder Griffe defekt",
          summary: "Ausgefallene LED, gebrochene Klingel oder abgegriffene Lenkergriffe.",
          price: null,
          options: [
            {
              name: "Original-Ersatzteil",
              pro: "Werkseitige Optik & perfekte Passform",
              con: "Standard-Lichtleistung & Seriengriffe",
              price: null,
            },
            {
              name: "Upgrade StVZO-LED / Ergonomie-Griffe",
              pro: "Deutlich bessere Sicht & spürbar mehr Komfort",
              con: "Leicht veränderter Look am Cockpit",
              price: null,
            },
          ],
        },
      ],
    },
    folding: {
      id: "folding",
      index: 2,
      number: "BEREICH 02",
      label: "2. Klappgelenk & Kabel",
      shortLabel: "Klappgelenk & Kabel",
      subtitle: "Lenkstange, Faltmechanismus, Hauptkabelbaum & Lenkkopflager.",
      x: 21.5,
      y: 56,
      scale: 2.4,
      pillPos: "left",
      items: [
        {
          id: "stem-play",
          title: "Lenkstange wackelt / hat Spiel",
          summary: "Spürbares Wackeln beim Bremsen oder Anfahren im Klappbereich.",
          price: null,
          options: [
            {
              name: "Nachstellen & mit Schraubensicherung fixieren",
              pro: "Sofort wieder spielfrei, wenn Bolzen intakt",
              con: "Bei ausgeschlagenem Gelenk nur kurzfristig",
              price: null,
            },
            {
              name: "Bolzen / Gelenk tauschen",
              pro: "Dauerhaft stabil & sicher auch bei täglicher Nutzung",
              con: "Aufwendigere Demontage am Vorbau",
              price: null,
            },
          ],
        },
        {
          id: "folding-latch",
          title: "Klappmechanismus klemmt / gebrochen",
          summary: "Verschluss rastet nicht sauber ein oder Hebel ist angerissen.",
          price: null,
          options: [
            {
              name: "Verriegelungshaken ersetzen",
              pro: "Gezielter Tausch des Verschleißteils",
              con: "Restmechanik bleibt Originalzustand",
              price: null,
            },
            {
              name: "Verstärktes Klappgelenk verbauen",
              pro: "Hohe Belastbarkeit & deutlich weniger Spiel",
              con: "Komplettumbau der Faltmechanik",
              price: null,
            },
          ],
        },
        {
          id: "cable-break",
          title: "Kabelbruch / Wackelkontakt im Lenkrohr",
          summary: "Aussetzer beim Lenken oder plötzlicher Verbindungsabbruch (Fehler 10/E1).",
          price: null,
          options: [
            {
              name: "Kabel professionell löten & isolieren",
              pro: "Schnelle Reparatur bei punktueller Bruchstelle",
              con: "Bei stark geknicktem Kabel weniger langlebig",
              price: null,
            },
            {
              name: "Kompletten Hauptkabelbaum tauschen",
              pro: "Saubere Neuverlegung ohne Schwachstellen",
              con: "Mehr Arbeitszeit durch komplette Verlegung",
              price: null,
            },
          ],
        },
        {
          id: "headset",
          title: "Lenkkopflager knackt / schwergängig",
          summary: "Rastpunkte beim Lenken oder Knackgeräusche beim Bremsen.",
          price: null,
          options: [
            {
              name: "Reinigen, fetten & einstellen",
              pro: "Kein Neuteil nötig, wenn Lagerschalen glatt sind",
              con: "Hilft nicht bei eingelaufenen oder rostigen Kugeln",
              price: null,
            },
            {
              name: "Neues Kugellager verbauen",
              pro: "Seidenweiches, spielfreies Lenkgefühl",
              con: "Gabel- und Vorbau-Demontage erforderlich",
              price: null,
            },
          ],
        },
      ],
    },
    "front-wheel": {
      id: "front-wheel",
      index: 3,
      number: "BEREICH 03",
      label: "3. Vorderrad & Bremse",
      shortLabel: "Vorderrad & Bremse",
      subtitle: "Vorderreifen, Scheibenbremse, Radlager & Vordergabel.",
      x: 20,
      y: 84,
      scale: 2.5,
      pillPos: "bottom",
      items: [
        {
          id: "front-tire",
          title: "Reifen platt / abgefahren",
          summary: "Luftverlust, eingefahrene Scherbe oder abgefahrenes Profil am Vorderrad.",
          price: null,
          options: [
            {
              name: "Tubeless-Luftreifen",
              pro: "Top Federung, satter Grip & angenehmes Abrollverhalten",
              con: "Kann durch spitze Gegenstände wieder platt gehen",
              price: null,
            },
            {
              name: "Schlauchreifen",
              pro: "Komfortables Fahrgefühl & einfacher Luftdruck-Ausgleich",
              con: "Anfälliger für Durchstiche und Quetschplatten",
              price: null,
            },
            {
              name: "Vollgummi- / Wabenreifen",
              pro: "100 % pannensicher — geht nie wieder platt",
              con: "Spürbar härteres Fahrgefühl auf Kopfsteinpflaster",
              price: null,
            },
          ],
        },
        {
          id: "front-brake",
          title: "Vorderradbremse bremst schlecht / schleift",
          summary: "Langer Bremsweg, Quietschen oder Schleifgeräusch an der Bremsscheibe.",
          price: null,
          options: [
            {
              name: "Reinigen & einstellen",
              pro: "Sofort spürbar knackiger Druckpunkt ohne Neuteile",
              con: "Nur sinnvoll, solange Beläge noch genug Stärke haben",
              price: null,
            },
            {
              name: "Neue Bremsbeläge",
              pro: "Volle Bremskraft & schont die Bremsscheibe",
              con: "Kurze Einbremsphase auf den ersten Kilometern",
              price: null,
            },
            {
              name: "Neue Bremsscheibe inkl. Ausrichtung",
              pro: "Kein Schleifen mehr bei verzogener Scheibe",
              con: "Kompletter Scheiben- und Ausrichtservice",
              price: null,
            },
          ],
        },
        {
          id: "front-bearing",
          title: "Radlager macht Geräusche / Rad eiert",
          summary: "Mahlendes Laufgeräusch, spürbares Spiel oder unrunder Rundlauf.",
          price: null,
          options: [
            {
              name: "Radlager tauschen",
              pro: "Leiser, leichter Lauf & schont die Achse",
              con: "Löst keine verbogene Felge",
              price: null,
            },
            {
              name: "Felge ersetzen",
              pro: "Perfekter Rundlauf nach Bordstein-Treffer",
              con: "Kompletter Rad-Umbau inkl. Reifenmontage",
              price: null,
            },
          ],
        },
        {
          id: "front-fork",
          title: "Vordergabel / Federung defekt",
          summary: "Gabel federt nicht sauber, schlägt durch oder steht schief.",
          price: null,
          options: [
            {
              name: "Warten & schmieren",
              pro: "Stellt sauberes Ansprechverhalten wieder her",
              con: "Nicht möglich bei verbogener Gabel oder Bruch",
              price: null,
            },
            {
              name: "Federelement / Gabel tauschen",
              pro: "Wieder volle Spurtreue & sichere Dämpfung",
              con: "Ersatzteil-Einbau an der Front erforderlich",
              price: null,
            },
          ],
        },
      ],
    },
    battery: {
      id: "battery",
      index: 4,
      number: "BEREICH 04",
      label: "4. Akku & Controller",
      shortLabel: "Akku & Controller",
      subtitle: "Batteriefach, BMS, Ladebuchse, Steuergerät & Seitenständer.",
      x: 51,
      y: 79,
      scale: 2.3,
      pillPos: "bottom",
      items: [
        {
          id: "no-power",
          title: "Scooter geht nicht an (Akku voll)",
          summary: "Kein Einschalten trotz geladenem Akku oder plötzlicher Totalausfall.",
          price: null,
          options: [
            {
              name: "Diagnose & BMS-Reset",
              pro: "Löst Schutzabschaltungen ohne Teiletausch",
              con: "Wenn Controller defekt ist, folgt Austausch",
              price: null,
            },
            {
              name: "Controller tauschen",
              pro: "Behebt dauerhaft Elektronik- und Startfehler",
              con: "Neues Steuergerät + Kopplung nötig",
              price: null,
            },
          ],
        },
        {
          id: "charging-port",
          title: "Akku lädt nicht / Ladebuchse defekt",
          summary: "Ladegerät bleibt grün, Wackelkontakt oder verschmorte Ladebuchse.",
          price: null,
          options: [
            {
              name: "Ladebuchse & Sicherung tauschen",
              pro: "Sauberer Kontakt & sicherer Ladevorgang",
              con: "Prüfung des Ladegeräts zusätzlich sinnvoll",
              price: null,
            },
            {
              name: "Ladegerät / BMS prüfen",
              pro: "Klärt präzise, ob Netzteil oder Akku-BMS schuld ist",
              con: "Ggf. separates Ersatz-Ladegerät erforderlich",
              price: null,
            },
          ],
        },
        {
          id: "low-range",
          title: "Reichweite gering / schaltet unter Last ab",
          summary: "Starker Einbruch an Steigungen oder sehr kurze Fahrstrecke.",
          price: null,
          options: [
            {
              name: "Kapazitätstest & Balancing",
              pro: "Klare Aussage zum echten Zellzustand",
              con: "Kann stark gealterte Zellen nicht verjüngen",
              price: null,
            },
            {
              name: "Neuer Ersatzakku (Original / Upgrade)",
              pro: "Volle Power & Reichweite wie am ersten Tag",
              con: "Kompletter Akkutausch im Trittbrett",
              price: null,
            },
          ],
        },
        {
          id: "controller-short",
          title: "Controller überhitzt / Kurzschluss (Fehler 11–13, 28, 29, 40)",
          summary: "Schwer drehendes Rad, verbrannter Geruch oder MOSFET-Fehlercode.",
          price: null,
          options: [
            {
              name: "Controller tauschen & koppeln",
              pro: "Stellt die volle Antriebssteuerung wieder her",
              con: "Motorkabel müssen unbedingt mitgeprüft werden",
              price: null,
            },
            {
              name: "Controller + Motorkabel-Check",
              pro: "Verhindert Folgeschäden durch geschmolzene Phasenstecker",
              con: "Umfassendere Diagnose am Antriebsstrang",
              price: null,
            },
          ],
        },
        {
          id: "water-damage",
          title: "Wasserschaden im Akkufach",
          summary: "Feuchtigkeit im Unterboden nach starkem Regen oder Pfützen.",
          price: null,
          options: [
            {
              name: "Sofort-Trocknung & Platinenreinigung",
              pro: "Rettet oft Elektronik, wenn frühzeitig gebracht",
              con: "Keine Garantie bei bereits korrodierten Bauteilen",
              price: null,
            },
            {
              name: "Teiletausch + neue Abdichtung",
              pro: "Zuverlässige Funktion & besserer Nässeschutz",
              con: "Austausch betroffener Komponenten nötig",
              price: null,
            },
          ],
        },
        {
          id: "kickstand",
          title: "Seitenständer gebrochen / Matte löst sich",
          summary: "Scooter steht unsicher oder Trittbrett-Gummimatte wellt sich.",
          price: null,
          options: [
            {
              name: "Original-Ständer",
              pro: "Serienmäßige Passform & unauffälliger Look",
              con: "Bei schwerer Beladung anfälliger",
              price: null,
            },
            {
              name: "Verstärkter Alu-Ständer",
              pro: "Deutlich stabilerer Stand & langlebiger",
              con: "Minimal markantere Bauform",
              price: null,
            },
          ],
        },
      ],
    },
    "rear-motor": {
      id: "rear-motor",
      index: 5,
      number: "BEREICH 05",
      label: "5. Motor & Hinterrad",
      shortLabel: "Motor & Hinterrad",
      subtitle: "Nabenmotor, Hinterreifen, Bremse, Federung & Rücklicht.",
      x: 78,
      y: 82,
      scale: 2.5,
      pillPos: "bottom",
      items: [
        {
          id: "rear-tire",
          title: "Reifen platt / abgefahren",
          summary: "Platter Hinterreifen am Motor — fachgerechte Montage ohne Kabelschaden.",
          price: null,
          options: [
            {
              name: "Tubeless-Luftreifen",
              pro: "Federt angenehm & bietet top Grip am Antriebsrad",
              con: "Kann durch Scherben wieder platt gehen",
              price: null,
            },
            {
              name: "Schlauchreifen",
              pro: "Komfortabel & geschmeidig auf unebenem Asphalt",
              con: "Pannenanfälliger bei zu wenig Luftdruck",
              price: null,
            },
            {
              name: "Vollgummi- / Wabenreifen",
              pro: "Nie wieder platt — ideal für tägliche Pendelstrecken",
              con: "Härteres Abrollgefühl als Luftreifen",
              price: null,
            },
          ],
        },
        {
          id: "hall-sensor",
          title: "Motor geht nicht an / ruckelt / Hall-Sensor (Fehler 18)",
          summary: "Motor stottert beim Anfahren oder zeigt Hall-Sensor-Fehlercode.",
          price: null,
          options: [
            {
              name: "Hall-Sensor-Platine reparieren",
              pro: "Günstiger & dein Originalmotor bleibt erhalten",
              con: "Erfordert Öffnen und Feinlötung im Motor",
              price: null,
            },
            {
              name: "Kompletter Nabenmotor-Tausch",
              pro: "Schneller erledigt & alle Motorkomponenten neu",
              con: "Komplette Antriebseinheit wird ersetzt",
              price: null,
            },
          ],
        },
        {
          id: "motor-noise",
          title: "Motor macht Geräusche (Schleifen / Klackern)",
          summary: "Ungewöhnliches Schleifen, Rattern oder Brummen beim Fahren.",
          price: null,
          options: [
            {
              name: "Motorlager tauschen & Stator reinigen",
              pro: "Beseitigt Lagerschäden & schmutzbedingtes Schleifen",
              con: "Reicht nicht bei defekter Stator-Wicklung",
              price: null,
            },
            {
              name: "Kompletten Motor tauschen",
              pro: "Wieder flüsterleiser, kraftvoller Antrieb",
              con: "Kompletttausch der hinteren Nabe",
              price: null,
            },
          ],
        },
        {
          id: "rear-wobble",
          title: "Motor / Hinterrad wackelt",
          summary: "Seitliches Spiel am Hinterrad oder lockere Achsaufnahme.",
          price: null,
          options: [
            {
              name: "Achsmuttern & Verdrehsicherung fixieren",
              pro: "Schnell wieder fest & schützt das Motorkabel",
              con: "Behebt keine ausgeschlagenen Lager",
              price: null,
            },
            {
              name: "Motor- / Schwingenlager tauschen",
              pro: "Stabile Spurführung ohne Spiel",
              con: "Hinterbau-Demontage erforderlich",
              price: null,
            },
          ],
        },
        {
          id: "rear-brake",
          title: "Hinterradbremse funktioniert nicht / hält nicht",
          summary: "Schwache Bremswirkung, gerissener Zug oder klemmender Bremssattel.",
          price: null,
          options: [
            {
              name: "Bremszug / Sattel einstellen",
              pro: "Schnell wieder sauberer Druckpunkt",
              con: "Hilft nicht bei abgefahrenen Belägen",
              price: null,
            },
            {
              name: "Neue Bremsbeläge",
              pro: "Sichere Verzögerung ohne Quietschen",
              con: "Ersetzt keine verzogene Bremsscheibe",
              price: null,
            },
            {
              name: "Neue Bremsscheibe & Sattel",
              pro: "Maximale Bremsleistung & zuverlässige Funktion",
              con: "Umfassender Austausch der hinteren Bremse",
              price: null,
            },
          ],
        },
        {
          id: "rear-light-fender",
          title: "Rücklicht / Bremslicht defekt oder Schutzblech gebrochen",
          summary: "Dunkles Rücklicht, abgerissenes Kabel oder klapperndes Schutzblech.",
          price: null,
          options: [
            {
              name: "Rücklichtkabel reparieren",
              pro: "Schnelle Lösung bei durchgescheuertem Kabel",
              con: "Schutzblech bleibt alt, falls bereits angerissen",
              price: null,
            },
            {
              name: "Neues Schutzblech inkl. LED-Rücklicht",
              pro: "Sauberer Spritzschutz & StVZO-konforme Sichtbarkeit",
              con: "Kompletttausch hinten nötig",
              price: null,
            },
          ],
        },
        {
          id: "rear-suspension",
          title: "Hintere Federung quietscht / gebrochen",
          summary: "Quietschgeräusche beim Einfedern oder gebrochenes Federbein.",
          price: null,
          options: [
            {
              name: "Reinigen & schmieren",
              pro: "Beseitigt Quietschen & verbessert das Ansprechen",
              con: "Nicht ausreichend bei Federbruch",
              price: null,
            },
            {
              name: "Neues Federbein verbauen",
              pro: "Wieder ruhiges, komfortables Fahrwerk",
              con: "Austausch des Dämpfers erforderlich",
              price: null,
            },
          ],
        },
      ],
    },
  };

  const VEHICLE_CONFIGS = {
    fahrrad: {
      id: "fahrrad",
      name: "Fahrrad",
      image: "/images/fahrrad-finder.jpg",
      alt: "Fahrrad Seitenprofil — interaktiver Schadens-Finder",
      banner:
        "Wir reparieren alle Fahrradtypen: City-, Trekking-, MTB (Hardtail & Fully), Rennrad, Gravel, Holland-, Falt-, Lasten- & Kinderfahrräder.",
      zones: BIKE_ZONES,
    },
    ebike: {
      id: "ebike",
      name: "E-Bike",
      image: "/images/ebike-finder.jpg",
      alt: "E-Bike Seitenprofil — interaktiver Schadens-Finder",
      banner:
        "Wir reparieren alle E-Bike-Arten & Antriebe: City-, Trekking-, E-MTB, E-Lastenrad & S-Pedelec – Mittel-, Heck- & Frontmotor (Bosch, Shimano Steps, Brose, Yamaha, Bafang u. v. m.).",
      zones: EBIKE_ZONES,
    },
    escooter: {
      id: "escooter",
      name: "E-Scooter",
      image: "/images/escooter-finder.jpg",
      alt: "E-Scooter Seitenprofil — interaktiver Schadens-Finder",
      banner:
        "Wir reparieren alle E-Scooter-Typen & Marken: City-, Klapp-, Langstrecken- & Offroad-Scooter (Xiaomi, Segway-Ninebot, SoFlow, ePowerFun, IO Hawk, Navee u. v. m.).",
      zones: SCOOTER_ZONES,
    },
  };

  const initScooterFinder = () => {
    const selectorEl = document.getElementById("vehicle-selector");
    const workspaceEl = document.getElementById("finder-workspace");
    const allVehiclesBtn = document.getElementById("finder-all-btn");
    const infoTextEl = document.getElementById("vehicle-info-text");
    const vehicleImg = document.getElementById("finder-vehicle-img");
    const hotspotsLayer = document.getElementById("finder-hotspots-layer");
    const mobileZonesEl = document.getElementById("finder-mobile-zones");
    const stage = document.getElementById("finder-stage");
    const viewport = document.getElementById("finder-viewport");
    const zoomLayer = document.getElementById("finder-zoom-layer");
    const backBtn = document.getElementById("finder-back-btn");
    const backdrop = document.getElementById("finder-backdrop");
    const panel = document.getElementById("finder-panel");
    const panelEyebrow = document.getElementById("finder-panel-eyebrow");
    const panelTitle = document.getElementById("finder-panel-title");
    const panelSubtitle = document.getElementById("finder-panel-subtitle");
    const panelBody = document.getElementById("finder-panel-body");
    const panelClose = document.getElementById("finder-panel-close");
    const mobileClose = document.getElementById("finder-mobile-close");
    const ctaBtn = document.getElementById("finder-cta-btn");

    if (!stage || !viewport || !zoomLayer || !panel || !panelBody || !hotspotsLayer || !vehicleImg) return;

    // Ensure every repair item & option across ALL 3 vehicles carries optional price: null & videoUrl: null
    Object.values(VEHICLE_CONFIGS).forEach((cfg) => {
      Object.values(cfg.zones).forEach((zone) => {
        zone.items.forEach((item) => {
          if (!("price" in item)) item.price = null;
          if (!("videoUrl" in item)) item.videoUrl = null;
          if (Array.isArray(item.options)) {
            item.options.forEach((opt) => {
              if (!("price" in opt)) opt.price = null;
              if (!("videoUrl" in opt)) opt.videoUrl = null;
            });
          }
        });
      });
    });

    const selectCards = Array.from(document.querySelectorAll("[data-select-vehicle]"));
    const switchBtns = Array.from(document.querySelectorAll("[data-switch-vehicle]"));

    let activeVehicleId = null;
    let activeZoneId = null;
    let currentHotspots = [];

    const getCurrentZones = () => {
      const cfg = VEHICLE_CONFIGS[activeVehicleId];
      return cfg ? cfg.zones : {};
    };

    const computeZoomTransform = (zone) => {
      const stageW = viewport.clientWidth || stage.clientWidth;
      const stageH = viewport.clientHeight || stage.clientHeight;
      const layerW = zoomLayer.clientWidth || stageW;
      const layerH = zoomLayer.clientHeight || stageH;
      const isMobile = window.innerWidth < 768;

      const targetScreenX = isMobile ? 0.5 : 0.27;
      const targetScreenY = 0.5;
      const zoomScale = isMobile ? Math.min(zone.scale, 2.2) : zone.scale;

      const fx = zone.x / 100;
      const fy = zone.y / 100;

      const tx = (targetScreenX - 0.5) * stageW - (fx - 0.5) * layerW * zoomScale;
      const ty = (targetScreenY - 0.5) * stageH - (fy - 0.5) * layerH * zoomScale;

      return { scale: zoomScale, x: tx, y: ty };
    };

    const buildErrorCodeLookup = (lookupType) => {
      const isEbike = lookupType === "ebike";
      const codeSet = isEbike ? EBIKE_ERROR_CODES : SCOOTER_ERROR_CODES;
      const brands = isEbike
        ? ["Alle", "Bosch", "Shimano Steps", "Yamaha", "Brose / Bafang"]
        : ["Alle", "Xiaomi / Ninebot", "SoFlow / Navee", "ePowerFun", "Universal"];

      const wrap = document.createElement("div");
      wrap.className = "error-lookup";

      const searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.className = "error-search-input";
      searchInput.placeholder = isEbike
        ? "Fehlercode suchen (z. B. 503, E014, Er 13, 30)..."
        : "Fehlercode oder Begriff suchen (z. B. 14, 18, E3, Bremse)...";
      searchInput.setAttribute("aria-label", "Fehlercode suchen");

      let currentBrand = "Alle";

      const tabs = document.createElement("div");
      tabs.className = "error-brand-tabs";
      tabs.setAttribute("role", "tablist");

      const list = document.createElement("div");
      list.className = "error-code-list";

      const renderCodes = () => {
        const query = searchInput.value.trim().toLowerCase();
        list.innerHTML = "";

        const filtered = codeSet.filter((entry) => {
          const brandOk = currentBrand === "Alle" || entry.brand === currentBrand;
          const queryOk =
            !query ||
            entry.code.toLowerCase().includes(query) ||
            entry.desc.toLowerCase().includes(query) ||
            entry.brand.toLowerCase().includes(query);
          return brandOk && queryOk;
        });

        if (filtered.length === 0) {
          const empty = document.createElement("p");
          empty.className = "option-note";
          empty.textContent = "Kein passender Code gefunden — wir lesen dein Fahrzeug direkt in der Werkstatt aus.";
          list.appendChild(empty);
          return;
        }

        filtered.forEach((entry) => {
          const row = document.createElement("div");
          row.className = "error-code-row";
          row.innerHTML = `
            <span class="error-code-badge">${entry.code}</span>
            <span class="error-code-desc">${entry.desc}</span>
            <span class="error-code-brand">${entry.brand}</span>
          `;
          list.appendChild(row);
        });
      };

      brands.forEach((brand) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "error-brand-tab" + (brand === currentBrand ? " is-active" : "");
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(brand === currentBrand));
        btn.textContent = brand;
        btn.addEventListener("click", () => {
          currentBrand = brand;
          tabs.querySelectorAll(".error-brand-tab").forEach((t) => {
            const active = t === btn;
            t.classList.toggle("is-active", active);
            t.setAttribute("aria-selected", String(active));
          });
          renderCodes();
        });
        tabs.appendChild(btn);
      });

      searchInput.addEventListener("input", renderCodes);

      wrap.appendChild(searchInput);
      wrap.appendChild(tabs);

      if (!isEbike) {
        const beepNote = document.createElement("p");
        beepNote.className = "error-beep-note";
        beepNote.textContent = "Piepcode-Hinweis (Xiaomi/Ninebot): Langer Piepton = Zehnerstelle (10er), kurzer Piepton = Einerstelle (1er).";
        wrap.appendChild(beepNote);
      }

      wrap.appendChild(list);
      renderCodes();

      return wrap;
    };

    const renderZonePanel = (zone) => {
      panelEyebrow.textContent = zone.number;
      panelTitle.textContent = zone.label;
      panelSubtitle.textContent = zone.subtitle;
      panelBody.innerHTML = "";
      panelBody.scrollTop = 0;

      zone.items.forEach((item) => {
        const card = document.createElement("div");
        card.className = "repair-accordion";

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "repair-trigger";
        trigger.setAttribute("aria-expanded", "false");
        trigger.innerHTML = `
          <span class="repair-trigger-text">
            <span class="repair-title">${item.title}</span>
            <span class="repair-summary">${item.summary}</span>
          </span>
          <span class="repair-chevron" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </span>
        `;

        const content = document.createElement("div");
        content.className = "repair-content";
        content.hidden = true;

        if (item.hasErrorLookup) {
          content.appendChild(buildErrorCodeLookup(item.hasErrorLookup));
        }

        if (Array.isArray(item.options) && item.options.length > 0) {
          const optGrid = document.createElement("div");
          optGrid.className = "option-grid";

          item.options.forEach((opt) => {
            const optBox = document.createElement("div");
            optBox.className = "option-card";
            optBox.innerHTML = `
              <div class="option-name">${opt.name}</div>
              <div class="option-pros-cons">
                <span class="option-pro">+ ${opt.pro}</span>
                <span class="option-con">− ${opt.con}</span>
              </div>
            `;
            optGrid.appendChild(optBox);
          });

          content.appendChild(optGrid);
        }

        trigger.addEventListener("click", () => {
          const isOpen = card.classList.contains("is-open");
          panelBody.querySelectorAll(".repair-accordion").forEach((acc) => {
            acc.classList.remove("is-open");
            const t = acc.querySelector(".repair-trigger");
            const c = acc.querySelector(".repair-content");
            if (t) t.setAttribute("aria-expanded", "false");
            if (c) c.hidden = true;
          });

          if (!isOpen) {
            card.classList.add("is-open");
            trigger.setAttribute("aria-expanded", "true");
            content.hidden = false;
          }
        });

        card.appendChild(trigger);
        card.appendChild(content);
        panelBody.appendChild(card);
      });
    };

    const resetZoom = (instant = false) => {
      activeZoneId = null;
      stage.classList.remove("is-zoomed");
      document.body.classList.remove("finder-mobile-lock");
      panel.setAttribute("aria-hidden", "true");
      currentHotspots.forEach((btn) => btn.classList.remove("is-active"));

      if (typeof gsap !== "undefined" && !prefersReducedMotion && !instant) {
        gsap.to(zoomLayer, {
          scale: 1,
          x: 0,
          y: 0,
          duration: 0.75,
          ease: "power3.inOut",
          overwrite: true,
        });
      } else if (typeof gsap !== "undefined") {
        gsap.set(zoomLayer, { scale: 1, x: 0, y: 0 });
      } else {
        zoomLayer.style.transform = "translate3d(0, 0, 0) scale(1)";
      }
    };

    const openZone = (zoneId) => {
      const zone = getCurrentZones()[zoneId];
      if (!zone) return;

      activeZoneId = zoneId;
      stage.classList.add("is-zoomed");
      panel.setAttribute("aria-hidden", "false");

      if (window.innerWidth < 768) {
        document.body.classList.add("finder-mobile-lock");
      }

      currentHotspots.forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.zone === zoneId);
      });

      renderZonePanel(zone);

      window.requestAnimationFrame(() => {
        const target = computeZoomTransform(zone);
        if (typeof gsap !== "undefined" && !prefersReducedMotion) {
          gsap.to(zoomLayer, {
            scale: target.scale,
            x: target.x,
            y: target.y,
            duration: 0.75,
            ease: "power3.inOut",
            overwrite: true,
          });
        } else {
          zoomLayer.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) scale(${target.scale})`;
        }
      });
    };

    const renderVehicleStage = (vehicleId) => {
      const cfg = VEHICLE_CONFIGS[vehicleId];
      if (!cfg) return;

      resetZoom(true);
      activeVehicleId = vehicleId;

      // Update active switcher tabs
      switchBtns.forEach((btn) => {
        const active = btn.dataset.switchVehicle === vehicleId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });

      // Update info banner & studio vehicle image
      if (infoTextEl) infoTextEl.textContent = cfg.banner;
      vehicleImg.src = cfg.image;
      vehicleImg.alt = cfg.alt;

      // Render glowing royal-blue hotspots for this vehicle
      hotspotsLayer.innerHTML = "";
      currentHotspots = [];

      const zoneList = Object.values(cfg.zones);
      zoneList.forEach((zone) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `hotspot hotspot-label-${zone.pillPos || "bottom"}`;
        btn.dataset.zone = zone.id;
        btn.style.left = `${zone.x}%`;
        btn.style.top = `${zone.y}%`;
        btn.setAttribute("aria-label", `${zone.label} untersuchen`);
        btn.innerHTML = `
          <span class="hotspot-pulse" aria-hidden="true"></span>
          <span class="hotspot-core" aria-hidden="true"><span class="hotspot-num">${zone.index}</span></span>
          <span class="hotspot-pill">${zone.label}</span>
        `;
        btn.addEventListener("click", () => {
          if (zone.id === activeZoneId) {
            resetZoom();
          } else {
            openZone(zone.id);
          }
        });
        hotspotsLayer.appendChild(btn);
        currentHotspots.push(btn);
      });

      // Render tappable mobile zone buttons directly below the image (< 768px)
      if (mobileZonesEl) {
        mobileZonesEl.innerHTML = "";
        zoneList.forEach((zone, idx) => {
          const isOddLast = zoneList.length % 2 === 1 && idx === zoneList.length - 1;
          const mBtn = document.createElement("button");
          mBtn.type = "button";
          mBtn.className = "mobile-zone-btn" + (isOddLast ? " mobile-zone-btn-wide" : "");
          mBtn.dataset.zoneTrigger = zone.id;
          mBtn.innerHTML = `
            <span class="mobile-zone-num">${zone.index}</span>
            <span class="mobile-zone-label">${zone.shortLabel || zone.label}</span>
            <span class="mobile-zone-arrow" aria-hidden="true">›</span>
          `;
          mBtn.addEventListener("click", () => openZone(zone.id));
          mobileZonesEl.appendChild(mBtn);
        });
      }
    };

    const openVehicleWorkspace = (vehicleId) => {
      const alreadyInWorkspace = workspaceEl && !workspaceEl.hidden;
      renderVehicleStage(vehicleId);

      if (selectorEl) selectorEl.hidden = true;
      if (workspaceEl) workspaceEl.hidden = false;

      if (typeof gsap !== "undefined" && !prefersReducedMotion) {
        if (!alreadyInWorkspace && workspaceEl) {
          gsap.fromTo(
            workspaceEl,
            { opacity: 0, y: 22 },
            { opacity: 1, y: 0, duration: 0.55, ease: "power3.out", clearProps: "transform,opacity" }
          );
        } else {
          gsap.fromTo(
            zoomLayer,
            { opacity: 0.25, scale: 0.96 },
            { opacity: 1, scale: 1, duration: 0.45, ease: "power2.out", clearProps: "opacity" }
          );
        }
      }

      if (typeof ScrollTrigger !== "undefined") {
        ScrollTrigger.refresh();
      }
    };

    const showAllVehicles = () => {
      resetZoom(true);
      activeVehicleId = null;
      if (workspaceEl) workspaceEl.hidden = true;
      if (selectorEl) {
        selectorEl.hidden = false;
        if (typeof gsap !== "undefined" && !prefersReducedMotion) {
          gsap.fromTo(
            selectorEl,
            { opacity: 0, y: 18 },
            { opacity: 1, y: 0, duration: 0.45, ease: "power3.out", clearProps: "transform,opacity" }
          );
        }
      }
      if (typeof ScrollTrigger !== "undefined") {
        ScrollTrigger.refresh();
      }
    };

    selectCards.forEach((card) => {
      card.addEventListener("click", () => {
        const vId = card.dataset.selectVehicle;
        if (vId) openVehicleWorkspace(vId);
      });
    });

    switchBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const vId = btn.dataset.switchVehicle;
        if (vId && vId !== activeVehicleId) {
          openVehicleWorkspace(vId);
        }
      });
    });

    if (allVehiclesBtn) {
      allVehiclesBtn.addEventListener("click", showAllVehicles);
    }

    if (backBtn) backBtn.addEventListener("click", () => resetZoom());
    if (panelClose) panelClose.addEventListener("click", () => resetZoom());
    if (mobileClose) mobileClose.addEventListener("click", () => resetZoom());
    if (backdrop) backdrop.addEventListener("click", () => resetZoom());

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && activeZoneId) {
        resetZoom();
      }
    });

    window.addEventListener("resize", () => {
      if (!activeZoneId) return;
      document.body.classList.toggle("finder-mobile-lock", window.innerWidth < 768);
      const zone = getCurrentZones()[activeZoneId];
      if (!zone) return;
      const target = computeZoomTransform(zone);
      if (typeof gsap !== "undefined") {
        gsap.set(zoomLayer, { scale: target.scale, x: target.x, y: target.y });
      } else {
        zoomLayer.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) scale(${target.scale})`;
      }
    });

    if (ctaBtn) {
      ctaBtn.addEventListener("click", () => {
        if (window.innerWidth < 768) {
          resetZoom();
        }
        const contactEl = document.getElementById("standort");
        if (contactEl) {
          contactEl.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
        }
      });
    }
  };

  /* ========================================================================
     4. EINBLICKE — 3D YOUTUBE SHORTS KARUSSELL (CLICK-TO-LOAD)
     ======================================================================== */
  const initShortsCarousel = () => {
    const track = document.getElementById("carousel-track");
    const stage = document.getElementById("carousel-stage");
    const dotsContainer = document.getElementById("carousel-dots");
    const prevBtn = document.getElementById("carousel-prev");
    const nextBtn = document.getElementById("carousel-next");

    if (!track || !stage || !dotsContainer) return;

    const shortsData = [
      {
        // TODO: Replace with YouTube Shorts ID (e.g. "dQw4w9WgXcQ")
        videoId: "",
        badge: "SHORT 01",
        title: "E-Bike Diagnose in 60 Sekunden",
        caption: "Bosch & Bafang Systemcheck direkt am Prüfstand.",
        poster: "/images/hero-poster.jpg",
      },
      {
        // TODO: Replace with YouTube Shorts ID
        videoId: "",
        badge: "SHORT 02",
        title: "E-Roller Reifenwechsel",
        caption: "Vom Platten zurück auf die Straße — sauber & schnell.",
        poster: "/images/hero-poster.jpg",
      },
      {
        // TODO: Replace with YouTube Shorts ID
        videoId: "",
        badge: "SHORT 03",
        title: "Schaltung & Bremsen Feintuning",
        caption: "Millimetergenaue Einstellung für jeden Gang.",
        poster: "/images/hero-poster.jpg",
      },
      {
        // TODO: Replace with YouTube Shorts ID
        videoId: "",
        badge: "SHORT 04",
        title: "Laufrad zentrieren",
        caption: "Handarbeit aus unserer Meisterwerkstatt in Dortmund.",
        poster: "/images/hero-poster.jpg",
      },
      {
        // TODO: Replace with YouTube Shorts ID
        videoId: "",
        badge: "SHORT 05",
        title: "Vorher / Nachher Inspektion",
        caption: "Komplett-Check für Alltagsrad, Tourenrad & E-Bike.",
        poster: "/images/hero-poster.jpg",
      },
    ];

    let activeIndex = 2; // Start centered on middle card
    const cards = [];
    const dots = [];

    const unloadAllEmbeds = () => {
      cards.forEach((card) => {
        const embed = card.querySelector(".short-embed-wrap");
        if (embed) embed.remove();
        const notice = card.querySelector(".short-placeholder-notice");
        if (notice) notice.remove();
      });
    };

    const loadShort = (card, item) => {
      unloadAllEmbeds();

      if (item.videoId && item.videoId.trim().length > 0) {
        const wrap = document.createElement("div");
        wrap.className = "short-embed-wrap";
        const iframe = document.createElement("iframe");
        iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(item.videoId.trim())}?autoplay=1&rel=0&playsinline=1`;
        iframe.title = item.title;
        iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
        iframe.allowFullscreen = true;
        wrap.appendChild(iframe);
        card.appendChild(wrap);
      } else {
        const notice = document.createElement("div");
        notice.className = "short-placeholder-notice";
        notice.innerHTML = `
          <span class="short-badge">${item.badge}</span>
          <strong class="short-title">${item.title}</strong>
          <p>YouTube Short folgt in Kürze — Video-ID kann direkt in <code>script.js</code> hinterlegt werden.</p>
          <button type="button" class="short-placeholder-close">Schließen</button>
        `;
        notice.querySelector(".short-placeholder-close").addEventListener("click", (e) => {
          e.stopPropagation();
          notice.remove();
        });
        card.appendChild(notice);
      }
    };

    // Build 5 vertical 9:16 glass cards + pagination dots
    shortsData.forEach((item, index) => {
      const card = document.createElement("article");
      card.className = "short-card";
      card.dataset.index = String(index);
      card.innerHTML = `
        <div class="short-card-bg" style="background-image: url('${item.poster}')"></div>
        <div class="short-card-overlay">
          <span class="short-badge">${item.badge}</span>
          <button type="button" class="short-play-btn" aria-label="${item.title} abspielen">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.02-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z"/>
            </svg>
          </button>
          <div class="short-meta">
            <h3 class="short-title">${item.title}</h3>
            <p class="short-caption">${item.caption}</p>
          </div>
        </div>
      `;

      const playBtn = card.querySelector(".short-play-btn");
      playBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        if (index !== activeIndex) {
          goTo(index);
        } else {
          loadShort(card, item);
        }
      });

      card.addEventListener("click", () => {
        if (index !== activeIndex) {
          goTo(index);
        }
      });

      track.appendChild(card);
      cards.push(card);

      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "carousel-dot";
      dot.setAttribute("role", "tab");
      dot.setAttribute("aria-label", `Video ${index + 1}: ${item.title}`);
      dot.addEventListener("click", () => goTo(index));
      dotsContainer.appendChild(dot);
      dots.push(dot);
    });

    const renderCarousel = () => {
      const total = cards.length;
      const isCompact = window.innerWidth < 768;
      const stepX = isCompact ? 155 : 265;

      cards.forEach((card, i) => {
        // Wrap shortest circular offset (-2, -1, 0, +1, +2)
        let offset = i - activeIndex;
        if (offset > Math.floor(total / 2)) offset -= total;
        if (offset < -Math.floor(total / 2)) offset += total;

        const abs = Math.abs(offset);
        const translateX = offset * stepX;
        const translateZ = -abs * 130;
        const rotateY = offset * -16;
        const scale = abs === 0 ? 1 : abs === 1 ? 0.86 : 0.72;
        const opacity = abs === 0 ? 1 : abs === 1 ? 0.72 : 0.36;
        const blur = abs === 0 ? 0 : abs === 1 ? 1.5 : 3;
        const zIndex = 30 - abs * 10;

        card.classList.toggle("is-center", abs === 0);
        card.style.zIndex = String(zIndex);
        card.style.opacity = String(opacity);
        card.style.filter = blur > 0 ? `blur(${blur}px)` : "none";
        card.style.transform = `translate(-50%, -50%) translate3d(${translateX}px, 0, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`;
      });

      dots.forEach((dot, i) => {
        const active = i === activeIndex;
        dot.classList.toggle("is-active", active);
        dot.setAttribute("aria-selected", String(active));
      });
    };

    const goTo = (nextIndex) => {
      unloadAllEmbeds();
      const total = cards.length;
      activeIndex = ((nextIndex % total) + total) % total;
      renderCarousel();
    };

    if (prevBtn) prevBtn.addEventListener("click", () => goTo(activeIndex - 1));
    if (nextBtn) nextBtn.addEventListener("click", () => goTo(activeIndex + 1));

    // Keyboard navigation when carousel has focus
    stage.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(activeIndex - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(activeIndex + 1);
      }
    });

    // Touch / pointer swipe support
    let dragStartX = null;
    stage.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button") || event.target.closest("iframe")) return;
      dragStartX = event.clientX;
    });

    stage.addEventListener("pointerup", (event) => {
      if (dragStartX === null) return;
      const deltaX = event.clientX - dragStartX;
      dragStartX = null;
      if (Math.abs(deltaX) > 42) {
        goTo(deltaX < 0 ? activeIndex + 1 : activeIndex - 1);
      }
    });

    stage.addEventListener("pointercancel", () => {
      dragStartX = null;
    });

    window.addEventListener("resize", renderCarousel);
    renderCarousel();
  };

  /* ========================================================================
     5. LIGHTWEIGHT LEGAL MODAL (IMPRESSUM / DATENSCHUTZ PLACEHOLDERS)
     ======================================================================== */
  const initLegalModal = () => {
    const modal = document.getElementById("legal-modal");
    const titleEl = document.getElementById("legal-modal-title");
    const bodyEl = document.getElementById("legal-modal-body");
    if (!modal || !titleEl || !bodyEl) return;

    const legalContent = {
      impressum: {
        title: "Impressum",
        html: `
          <p><strong>Dein Fahrrad — Fahrrad- &amp; E-Roller-Werkstatt Dortmund</strong><br />Lange Straße 4, 44137 Dortmund</p>
          <p>Telefon: +49 1575 2935722<br />E-Mail: deinfahrradindortmund@yahoo.com</p>
          <p>Platzhalter für vollständige Angaben gemäß § 5 DDG (Inhaber, USt-IdNr., Aufsichtsbehörde).</p>
        `,
      },
      datenschutz: {
        title: "Datenschutz",
        html: `
          <p>Der Schutz Ihrer persönlichen Daten ist uns wichtig. Diese Website dient ausschließlich der Information über unsere Werkstatt in Dortmund.</p>
          <p>Platzhalter für vollständige Datenschutzerklärung gemäß DSGVO (inkl. Hinweis zur Google-Maps-Einbindung und freiwilligen YouTube-Shorts-Aufrufen).</p>
        `,
      },
    };

    const closeModal = () => {
      modal.hidden = true;
    };

    document.querySelectorAll("[data-legal]").forEach((trigger) => {
      trigger.addEventListener("click", (event) => {
        event.preventDefault();
        const key = trigger.getAttribute("data-legal");
        const content = legalContent[key];
        if (!content) return;
        titleEl.textContent = content.title;
        bodyEl.innerHTML = content.html;
        modal.hidden = false;
      });
    });

    modal.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", closeModal);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !modal.hidden) {
        closeModal();
      }
    });
  };

  /* ========================================================================
     6. TIRE-WHEEL CURSOR, FADING TREAD TRAIL & OPTIONAL BICYCLE BELL SOUND
     ======================================================================== */
  const initTireCursorAndBell = () => {
    const bellToggle = document.getElementById("bell-sound-toggle");
    const interactiveSelector = 'a, button, [role="button"], .hotspot';
    const textInputSelector = 'input, textarea, select, [contenteditable="true"]';

    // --- Optional Real Bicycle Bell Audio (/audio/bike-bell.mp3) + Crisp Dual-Ding Web Audio Fallback ---
    let bellEnabled = false;
    let audioCtx = null;
    let lastBellTs = 0;
    let bellAudioFailed = false;
    let needsPointerUnlock = false;

    const bellAudio = new Audio("/audio/bike-bell.mp3");
    bellAudio.preload = "auto";
    bellAudio.volume = 0.72;
    bellAudio.addEventListener("error", () => {
      bellAudioFailed = true;
    });

    const ensureAudioContext = async () => {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      if (!audioCtx) {
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === "suspended") {
        try {
          await audioCtx.resume();
        } catch (_err) {
          // Handled via state check below
        }
      }
      if (audioCtx.state === "suspended" || audioCtx.state === "blocked") {
        console.warn(`[Dein Fahrrad] AudioContext state is "${audioCtx.state}" after resume.`);
        if (bellToggle && bellEnabled) {
          bellToggle.textContent = "🔔 Klingel: Blockiert";
        }
        return null;
      }
      if (bellToggle && bellEnabled && bellToggle.textContent === "🔔 Klingel: Blockiert") {
        bellToggle.textContent = "🔔 Klingel: An";
      }
      return audioCtx;
    };

    const playSynthesizedBikeBell = async () => {
      try {
        const ctx = await ensureAudioContext();
        if (!ctx) return;

        const baseTime = ctx.currentTime;
        // Two crisp metallic strikes ~95ms apart: 1850 Hz + 2780 Hz + subtle 3720 Hz overtone
        const strikeOffsets = [0, 0.095];
        const partials = [
          { freq: 1850, type: "sine", amp: 0.22, decay: 0.44 },
          { freq: 2780, type: "triangle", amp: 0.14, decay: 0.36 },
          { freq: 3720, type: "sine", amp: 0.06, decay: 0.26 },
        ];

        strikeOffsets.forEach((offset, idx) => {
          const t0 = baseTime + offset;
          const strikeScale = idx === 0 ? 1 : 0.86;

          partials.forEach((p) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = p.type;
            osc.frequency.setValueAtTime(p.freq, t0);

            const peak = p.amp * strikeScale;
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(peak, t0 + 0.002);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + p.decay);

            osc.connect(g);
            g.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + p.decay + 0.02);
          });
        });
      } catch (_err) {
        // Safe silent fallback if audio playback is blocked by browser policy
      }
    };

    const playBikeBell = async () => {
      try {
        const nowMs = performance.now();
        if (nowMs - lastBellTs < 220) return;
        lastBellTs = nowMs;

        // Always resume AudioContext cleanly before playing
        await ensureAudioContext();

        if (!bellAudioFailed) {
          try {
            const player = bellAudio.paused ? bellAudio : bellAudio.cloneNode();
            player.volume = 0.72;
            player.currentTime = 0;
            await player.play();
            return;
          } catch (_audioErr) {
            // Fall through smoothly to realistic Web Audio dual-ding bell
          }
        }

        await playSynthesizedBikeBell();
      } catch (_err) {
        // Keep page error-free even under strict browser audio policies
      }
    };

    if (bellToggle) {
      bellToggle.addEventListener("click", async () => {
        bellEnabled = !bellEnabled;
        bellToggle.setAttribute("aria-pressed", String(bellEnabled));
        bellToggle.textContent = bellEnabled ? "🔔 Klingel: An" : "🔔 Klingel: Aus";
        if (bellEnabled) {
          needsPointerUnlock = true;
          await ensureAudioContext();
          await playBikeBell();
        } else {
          needsPointerUnlock = false;
        }
      });
    }

    // Unlock audio on first pointerdown after enabling sound as an extra browser-policy safeguard
    document.addEventListener(
      "pointerdown",
      () => {
        if (bellEnabled && needsPointerUnlock) {
          needsPointerUnlock = false;
          ensureAudioContext();
        }
      },
      { passive: true }
    );

    document.addEventListener("click", (event) => {
      if (!bellEnabled) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("#bell-sound-toggle")) return;
      if (target.closest(interactiveSelector)) {
        playBikeBell();
      }
    });

    // --- Tire-Wheel Cursor & Fading Tread Trail (Fine Desktop Pointers Only, No Reduced Motion) ---
    const isFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!isFinePointer || prefersReducedMotion) return;

    const cursorEl = document.getElementById("tire-cursor");
    const wheelEl = cursorEl ? cursorEl.querySelector(".tire-wheel") : null;
    const canvas = document.getElementById("tire-trail-canvas");
    if (!cursorEl || !wheelEl || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = null;

    const restoreNativeCursor = () => {
      document.body.classList.remove("tire-cursor-enabled");
      cursorEl.classList.remove("is-visible", "tire-cursor-hover", "tire-cursor-active");
    };

    // DPR-aware full-viewport canvas sizing
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvas = () => {
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas, { passive: true });

    // Cursor physics & subtle slim chevron tread trail state
    const MAX_MARKS = 220;
    const STAMP_SPACING_PX = 5;
    const TRAIL_LIFETIME = 900;

    const marks = [];
    let mouseX = -100;
    let mouseY = -100;
    let prevMouseX = -100;
    let prevMouseY = -100;
    let cursorX = -100;
    let cursorY = -100;
    let lastStampX = -100;
    let lastStampY = -100;
    let rotationDeg = 0;
    let angularVelocity = 0;
    let currentScale = 1;
    let targetScale = 1;
    let isVisible = false;
    let isHovering = false;
    let isPressed = false;
    let lastTs = performance.now();

    const updateHoverState = (target) => {
      if (!target || !(target instanceof Element)) {
        isHovering = false;
        cursorEl.classList.remove("tire-cursor-hover");
        targetScale = 1;
        return;
      }

      // Restore native cursor over text inputs or iframes
      if (target.closest(textInputSelector) || target.tagName === "IFRAME") {
        isHovering = false;
        restoreNativeCursor();
        return;
      }

      document.body.classList.add("tire-cursor-enabled");
      if (isVisible) cursorEl.classList.add("is-visible");

      const interactive = target.closest(interactiveSelector);
      isHovering = Boolean(interactive);
      cursorEl.classList.toggle("tire-cursor-hover", isHovering);
      targetScale = isHovering ? 36 / 26 : 1; // 26px default -> 36px on hover
    };

    document.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType && event.pointerType !== "mouse") return;
        mouseX = event.clientX;
        mouseY = event.clientY;

        if (!isVisible) {
          isVisible = true;
          cursorX = mouseX;
          cursorY = mouseY;
          prevMouseX = mouseX;
          prevMouseY = mouseY;
          lastStampX = mouseX;
          lastStampY = mouseY;
          document.body.classList.add("tire-cursor-enabled");
          cursorEl.classList.add("is-visible");
        }

        const dx = mouseX - prevMouseX;
        const dy = mouseY - prevMouseY;
        prevMouseX = mouseX;
        prevMouseY = mouseY;

        // Rotate tire wheel proportionally to pointer velocity and direction
        const dist = Math.hypot(dx, dy);
        const dir = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : Math.sign(dy);
        angularVelocity += Math.min(dist, 48) * 0.45 * (dir || 1);

        // Stamp dense, gap-free interpolated chevron tire-tread marks every 6px
        const stampDx = mouseX - lastStampX;
        const stampDy = mouseY - lastStampY;
        const stampDist = Math.hypot(stampDx, stampDy);

        if (stampDist >= STAMP_SPACING_PX) {
          const angle = Math.atan2(stampDy, stampDx);
          const steps = Math.min(24, Math.floor(stampDist / STAMP_SPACING_PX));
          const ux = stampDx / stampDist;
          const uy = stampDy / stampDist;
          const now = performance.now();

          for (let s = 1; s <= steps; s++) {
            const d = s * STAMP_SPACING_PX;
            marks.push({
              x: lastStampX + ux * d,
              y: lastStampY + uy * d,
              angle,
              born: now,
            });
          }

          while (marks.length > MAX_MARKS) {
            marks.shift();
          }

          lastStampX += ux * (steps * STAMP_SPACING_PX);
          lastStampY += uy * (steps * STAMP_SPACING_PX);
        }

        updateHoverState(event.target);
      },
      { passive: true }
    );

    document.addEventListener("pointerdown", (event) => {
      if (event.pointerType && event.pointerType !== "mouse") return;
      isPressed = true;
      cursorEl.classList.add("tire-cursor-active");
      angularVelocity += 14;
    });

    document.addEventListener("pointerup", () => {
      isPressed = false;
      cursorEl.classList.remove("tire-cursor-active");
    });

    document.documentElement.addEventListener("mouseleave", () => {
      isVisible = false;
      isHovering = false;
      isPressed = false;
      restoreNativeCursor();
    });

    window.addEventListener("blur", () => {
      isVisible = false;
      isHovering = false;
      isPressed = false;
      restoreNativeCursor();
    });

    const tickTire = (now) => {
      try {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        // Smooth lerp follow for #tire-cursor
        const followAlpha = 1 - Math.exp(-16 * dt);
        cursorX += (mouseX - cursorX) * followAlpha;
        cursorY += (mouseY - cursorY) * followAlpha;

        // Smooth scale (44px -> 60px on hover, pinch on active press)
        const effectiveScale = isPressed ? targetScale * 0.84 : targetScale;
        const scaleAlpha = 1 - Math.exp(-18 * dt);
        currentScale += (effectiveScale - currentScale) * scaleAlpha;

        // Apply velocity-based wheel rotation with smooth rolling decay
        rotationDeg += angularVelocity * dt * 16;
        angularVelocity *= Math.exp(-8.5 * dt);
        if (Math.abs(angularVelocity) < 0.01) angularVelocity = 0;

        if (isVisible) {
          cursorEl.style.transform = `translate3d(${cursorX.toFixed(1)}px, ${cursorY.toFixed(1)}px, 0) scale(${currentScale.toFixed(3)})`;
          wheelEl.style.transform = `rotate(${rotationDeg.toFixed(2)}deg)`;
        }

        // Render slimmer, subtler ~10px chevron / V-tread tire track on #tire-trail-canvas
        ctx.clearRect(0, 0, viewW, viewH);

        for (let i = marks.length - 1; i >= 0; i--) {
          const m = marks[i];
          const age = now - m.born;
          if (age >= TRAIL_LIFETIME) {
            marks.splice(i, 1);
            continue;
          }

          // Smooth ease-out alpha fade: subtle ~0.24 peak right behind wheel, melting to 0 at 900ms
          const progress = age / TRAIL_LIFETIME;
          const life = 1 - Math.pow(progress, 1.65);
          const bedAlpha = (life * 0.14).toFixed(3);
          const lugAlpha = (life * 0.24).toFixed(3);
          const edgeAlpha = (life * 0.26).toFixed(3);

          ctx.save();
          ctx.translate(m.x, m.y);
          ctx.rotate(m.angle);

          // 1. Subtle dark-translucent tire track bed (~10px wide)
          ctx.fillStyle = `rgba(3, 8, 18, ${bedAlpha})`;
          ctx.fillRect(-2.2, -5, 4.4, 10);

          // 2. Fine proportional chevron / V-tread lugs with clean narrow center groove (y = -0.8..+0.8 clear)
          ctx.fillStyle = `rgba(0, 82, 180, ${lugAlpha})`;
          ctx.strokeStyle = `rgba(56, 139, 253, ${edgeAlpha})`;
          ctx.lineWidth = 0.6;

          // Left angled chevron lug
          ctx.beginPath();
          ctx.moveTo(1.4, -0.8);
          ctx.lineTo(-0.7, -4.4);
          ctx.lineTo(-2.1, -4.0);
          ctx.lineTo(0.0, -0.8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Right angled chevron lug (staggered)
          ctx.beginPath();
          ctx.moveTo(0.0, 0.8);
          ctx.lineTo(-2.1, 4.4);
          ctx.lineTo(-3.5, 4.0);
          ctx.lineTo(-1.4, 0.8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.restore();
        }

        rafId = window.requestAnimationFrame(tickTire);
      } catch (_err) {
        restoreNativeCursor();
        if (rafId) window.cancelAnimationFrame(rafId);
      }
    };

    rafId = window.requestAnimationFrame(tickTire);
  };

  /* ========================================================================
     INIT
     ======================================================================== */
  initHeroScrollSequence();
  initBentoTilt();
  initScooterFinder();
  initShortsCarousel();
  initLegalModal();
  initTireCursorAndBell();
})();
