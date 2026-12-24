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
     6. ROTATING BICYCLE SPROCKET CUSTOM CURSOR (DESKTOP FINE POINTER ONLY)
     ======================================================================== */
  const initGearCursor = () => {
    const isFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!isFinePointer || prefersReducedMotion) return;

    const root = document.documentElement;
    let layer = null;
    let rafId = null;

    const restoreNativeCursor = () => {
      root.classList.remove("gear-cursor-active");
      if (layer) layer.classList.remove("is-visible", "is-interactive", "is-hotspot");
    };

    try {
      // Build dual-layer SVG sprocket cursor (fixed, pointer-events: none, z-index: 9999)
      layer = document.createElement("div");
      layer.className = "gear-cursor-layer";
      layer.setAttribute("aria-hidden", "true");
      layer.innerHTML = `
        <div class="gear-cursor-ring">
          <svg class="gear-cursor-svg" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
            <path class="gear-teeth" d="
              M22.2 4.2 L25.8 4.2 L26.9 8.1 A16 16 0 0 1 30.8 9.2 L33.8 6.4 L36.9 8.2 L35.8 12.1
              A16 16 0 0 1 38.7 15.0 L42.6 13.9 L44.4 17.0 L41.6 20.0
              A16 16 0 0 1 42.7 23.9 L46.6 25.0 L46.6 28.6 L42.7 29.7
              A16 16 0 0 1 41.6 33.6 L44.4 36.6 L42.6 39.7 L38.7 38.6
              A16 16 0 0 1 35.8 41.5 L36.9 45.4 L33.8 47.2 L30.8 44.4
              A16 16 0 0 1 26.9 45.5 L25.8 49.4 L22.2 49.4 L21.1 45.5
              A16 16 0 0 1 17.2 44.4 L14.2 47.2 L11.1 45.4 L12.2 41.5
              A16 16 0 0 1 9.3 38.6 L5.4 39.7 L3.6 36.6 L6.4 33.6
              A16 16 0 0 1 5.3 29.7 L1.4 28.6 L1.4 25.0 L5.3 23.9
              A16 16 0 0 1 6.4 20.0 L3.6 17.0 L5.4 13.9 L9.3 15.0
              A16 16 0 0 1 12.2 12.1 L11.1 8.2 L14.2 6.4 L17.2 9.2
              A16 16 0 0 1 21.1 8.1 Z
            " transform="translate(0 -2.8)"/>
            <circle class="gear-inner-ring" cx="24" cy="24" r="10.2"/>
            <g class="gear-radial-ticks">
              <line x1="24" y1="-2" x2="24" y2="2"/>
              <line x1="24" y1="46" x2="24" y2="50"/>
              <line x1="-2" y1="24" x2="2" y2="24"/>
              <line x1="46" y1="24" x2="50" y2="24"/>
            </g>
          </svg>
        </div>
        <div class="gear-cursor-dot"></div>
      `;
      document.body.appendChild(layer);

      const ringEl = layer.querySelector(".gear-cursor-ring");
      const svgEl = layer.querySelector(".gear-cursor-svg");
      const dotEl = layer.querySelector(".gear-cursor-dot");

      const interactiveSelector = 'a, button, .hotspot, .short-card, [role="button"], [role="tab"]';
      const magneticSelector = ".hotspot, .btn-primary, .btn-chapter, .short-play-btn";
      const textInputSelector = 'input, textarea, select, [contenteditable="true"]';

      let mouseX = -100;
      let mouseY = -100;
      let prevMouseX = -100;
      let prevMouseY = -100;
      let ringX = -100;
      let ringY = -100;
      let rotationDeg = 0;
      let angularVelocity = 0;
      let currentScale = 1;
      let targetScale = 1;
      let isPressed = false;
      let isVisible = false;
      let lockedHotspot = null;
      let magneticTarget = null;
      let lastTs = performance.now();

      const updateHoverState = (target) => {
        if (!target || !(target instanceof Element)) {
          lockedHotspot = null;
          magneticTarget = null;
          layer.classList.remove("is-interactive", "is-hotspot");
          targetScale = 1;
          return;
        }

        // Never suppress native cursor over text inputs or iframes
        if (target.closest(textInputSelector) || target.tagName === "IFRAME") {
          lockedHotspot = null;
          magneticTarget = null;
          restoreNativeCursor();
          return;
        }

        root.classList.add("gear-cursor-active");
        if (isVisible) layer.classList.add("is-visible");

        const hotspot = target.closest(".hotspot");
        if (hotspot) {
          lockedHotspot = hotspot;
          magneticTarget = null;
          layer.classList.add("is-hotspot");
          layer.classList.remove("is-interactive");
          targetScale = 52 / 28; // ~52px
          return;
        }

        lockedHotspot = null;
        const interactive = target.closest(interactiveSelector);
        if (interactive) {
          layer.classList.add("is-interactive");
          layer.classList.remove("is-hotspot");
          targetScale = 42 / 28; // ~42px
          magneticTarget = target.closest(magneticSelector);
        } else {
          layer.classList.remove("is-interactive", "is-hotspot");
          targetScale = 1;
          magneticTarget = null;
        }
      };

      document.addEventListener(
        "pointermove",
        (event) => {
          if (event.pointerType && event.pointerType !== "mouse") return;
          mouseX = event.clientX;
          mouseY = event.clientY;

          if (!isVisible) {
            isVisible = true;
            ringX = mouseX;
            ringY = mouseY;
            prevMouseX = mouseX;
            prevMouseY = mouseY;
            root.classList.add("gear-cursor-active");
            layer.classList.add("is-visible");
          }

          const dx = mouseX - prevMouseX;
          const dy = mouseY - prevMouseY;
          prevMouseX = mouseX;
          prevMouseY = mouseY;

          // Velocity-based chainring rotation proportional to speed & direction
          const speed = Math.hypot(dx, dy);
          const dir = dx !== 0 ? Math.sign(dx) : Math.sign(dy) || 1;
          angularVelocity += Math.min(speed, 45) * 0.42 * dir;

          updateHoverState(event.target);
        },
        { passive: true }
      );

      document.addEventListener("pointerdown", (event) => {
        if (event.pointerType && event.pointerType !== "mouse") return;
        isPressed = true;
        // Quick mechanical snap rotation impulse
        angularVelocity += 16;
      });

      document.addEventListener("pointerup", () => {
        isPressed = false;
      });

      document.documentElement.addEventListener("mouseleave", () => {
        isVisible = false;
        lockedHotspot = null;
        magneticTarget = null;
        restoreNativeCursor();
      });

      window.addEventListener("blur", () => {
        isVisible = false;
        isPressed = false;
        lockedHotspot = null;
        magneticTarget = null;
        restoreNativeCursor();
      });

      const tickCursor = (now) => {
        try {
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
          lastTs = now;

          let goalX = mouseX;
          let goalY = mouseY;

          // Snap/lock cleanly onto .hotspot ring center
          if (lockedHotspot && lockedHotspot.isConnected) {
            const rect = lockedHotspot.getBoundingClientRect();
            goalX = rect.left + rect.width / 2;
            goalY = rect.top + rect.height / 2;
          } else if (magneticTarget && magneticTarget.isConnected) {
            // Subtle magnetic pull toward primary CTA buttons
            const rect = magneticTarget.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            goalX = mouseX + (cx - mouseX) * 0.22;
            goalY = mouseY + (cy - mouseY) * 0.22;
          }

          const followAlpha = 1 - Math.exp(-16 * dt);
          ringX += (goalX - ringX) * followAlpha;
          ringY += (goalY - ringY) * followAlpha;

          // Smooth scale + mechanical click pinch
          const effectiveScale = isPressed ? targetScale * 0.84 : targetScale;
          const scaleAlpha = 1 - Math.exp(-18 * dt);
          currentScale += (effectiveScale - currentScale) * scaleAlpha;

          // Apply velocity-based rotation with smooth mechanical damping
          rotationDeg += angularVelocity * dt * 16;
          angularVelocity *= Math.exp(-8.5 * dt);
          if (Math.abs(angularVelocity) < 0.01) angularVelocity = 0;

          if (isVisible) {
            dotEl.style.transform = `translate3d(${mouseX.toFixed(1)}px, ${mouseY.toFixed(1)}px, 0) scale(${isPressed ? 0.75 : 1})`;
            ringEl.style.transform = `translate3d(${ringX.toFixed(1)}px, ${ringY.toFixed(1)}px, 0) scale(${currentScale.toFixed(3)})`;
            svgEl.style.transform = `rotate(${rotationDeg.toFixed(2)}deg)`;
          }

          rafId = window.requestAnimationFrame(tickCursor);
        } catch (_err) {
          restoreNativeCursor();
          if (rafId) window.cancelAnimationFrame(rafId);
        }
      };

      rafId = window.requestAnimationFrame(tickCursor);
    } catch (_err) {
      restoreNativeCursor();
    }
  };

  /* ========================================================================
     INIT
     ======================================================================== */
  initHeroScrollSequence();
  initBentoTilt();
  initShortsCarousel();
  initLegalModal();
  initGearCursor();
})();
