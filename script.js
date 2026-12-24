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
     2. CINEMATIC GSAP SCROLLTRIGGER PINNED VIDEO SEQUENCE
     ======================================================================== */
  const initHeroScrollSequence = () => {
    const heroSequence = document.getElementById("hero-sequence");
    const videoFrame = document.getElementById("hero-video-frame");
    const videoPortal = document.getElementById("hero-video-portal");
    const heroVideo = document.getElementById("hero-video");
    const heroCopy = document.getElementById("hero-copy");
    const scrollIndicator = document.getElementById("scroll-indicator");
    const chapters = Array.from(document.querySelectorAll(".chapter"));

    if (!heroSequence || !videoFrame || !videoPortal || !heroVideo) return;
    if (typeof gsap === "undefined" || typeof ScrollTrigger === "undefined") {
      console.warn("GSAP or ScrollTrigger failed to load.");
      return;
    }

    gsap.registerPlugin(ScrollTrigger);

    // Ensure video stays paused at frame 0 until scrubbed
    heroVideo.pause();

    let videoDuration = 9.58; // Fallback matches hero-scroll.mp4 (~9.58s) until loadedmetadata fires
    let targetTime = 0;
    let displayTime = 0;
    let isVideoReady = false;
    let currentProgress = 0;
    let lastFrameTs = performance.now();

    const handleMetadata = () => {
      if (Number.isFinite(heroVideo.duration) && heroVideo.duration > 0) {
        videoDuration = heroVideo.duration;
        isVideoReady = true;
        ScrollTrigger.refresh();
      }
    };

    if (heroVideo.readyState >= 1) {
      handleMetadata();
    } else {
      heroVideo.addEventListener("loadedmetadata", handleMetadata, { once: true });
    }

    // Clamp utility
    const clamp01 = (v) => Math.max(0, Math.min(1, v));

    // Synchronize safe-corner chapter overlays with current video time
    const updateChapters = (timeSeconds, scrubVisible) => {
      chapters.forEach((chapter) => {
        const start = parseFloat(chapter.dataset.start || "0");
        const end = parseFloat(chapter.dataset.end || "0");
        const isActive = scrubVisible && timeSeconds >= start && timeSeconds <= end;
        chapter.classList.toggle("is-active", isActive);
      });
    };

    // Frame-rate independent rAF loop (60Hz/120Hz/144Hz safe) + seeking guard for Desktop Chrome/Edge
    const tickScrub = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTs) / 1000));
      lastFrameTs = now;
      const lerpAlpha = 1 - Math.exp(-9 * dt);

      displayTime += (targetTime - displayTime) * lerpAlpha;

      if (isVideoReady && heroVideo.readyState >= 2 && !heroVideo.seeking) {
        if (Math.abs(heroVideo.currentTime - displayTime) > 0.03) {
          try {
            heroVideo.currentTime = displayTime;
          } catch (_err) {
            // Ignore transient seek errors while buffering
          }
        }
      }

      // Show chapters once portal has opened (progress >= 0.11) and before exit finishes
      const scrubVisible = currentProgress >= 0.11 && currentProgress <= 0.96;
      updateChapters(displayTime, scrubVisible);

      window.requestAnimationFrame(tickScrub);
    };

    window.requestAnimationFrame(tickScrub);

    // Master ScrollTrigger controlling 0%-12% (Portal), 12%-88% (Scrub), 88%-100% (Exit)
    ScrollTrigger.create({
      trigger: heroSequence,
      start: "top top",
      end: () => {
        // Total pinned scroll length: ~450vh on desktop (100 + 350), ~340vh on mobile (100 + 240)
        const extraVh = window.innerWidth < 768 ? 2.4 : 3.5;
        return "+=" + Math.round(window.innerHeight * extraVh);
      },
      pin: true,
      scrub: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        const p = self.progress;
        currentProgress = p;

        // --- PHASE 1: 0% to 12% (Circular Portal Reveal + Opening Text Lift & Fade) ---
        if (p >= 0.125) {
          // Disable clip-path once fully open so ultrawide/4K displays render edge-to-edge with zero overhead
          videoPortal.style.clipPath = "none";
          videoPortal.style.webkitClipPath = "none";
        } else {
          const revealT = clamp01(p / 0.12);
          const revealEase = 1 - Math.pow(1 - revealT, 3);
          const radiusPct = revealEase * 140; // 0% -> 140% covers even 21:9 ultrawide corners cleanly
          const centerY = 66 - revealEase * 16; // Starts in negative space (66%), settles at 50%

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
        const scale = 1 - exitEase * 0.18; // 1.0 -> 0.82 (~82vw)
        const radiusPx = exitEase * 28;
        const glowAlpha = (exitEase * 0.34).toFixed(3);
        const borderAlpha = (exitEase * 0.24).toFixed(3);

        videoFrame.style.transform = `scale(${scale.toFixed(4)})`;
        videoFrame.style.borderRadius = `${radiusPx.toFixed(1)}px`;
        videoFrame.style.boxShadow =
          exitEase > 0.01
            ? `0 28px 80px rgba(0, 0, 0, 0.75), 0 0 64px rgba(0, 82, 180, ${glowAlpha}), inset 0 0 0 1px rgba(255, 255, 255, ${borderAlpha})`
            : "none";

        // Smoothly transition hero backdrop from #000000 to #0A0A0C at exit
        const bgVal = Math.round(exitEase * 10);
        const bgBlue = Math.round(exitEase * 12);
        heroSequence.style.backgroundColor = `rgb(${bgVal}, ${bgVal}, ${bgBlue})`;
      },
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
     INIT
     ======================================================================== */
  initHeroScrollSequence();
  initBentoTilt();
  initShortsCarousel();
  initLegalModal();
})();
