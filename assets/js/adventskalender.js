(() => {
  "use strict";

  const MIN_DAY = 1;
  const MAX_DAY = 24;
  const DOOR_ANIMATION_MS = 620;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const pad2 = (num) => String(num).padStart(2, "0");

  const parseDayParam = (value) => {
    if (!value) return null;

    const day = Number.parseInt(String(value).trim(), 10);
    if (!Number.isFinite(day) || day < MIN_DAY || day > MAX_DAY) return null;

    return day;
  };

  const getDatePartsInTimeZone = (timeZone) => {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const parts = formatter.formatToParts(new Date());
    const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));

    return {
      year: Number.parseInt(lookup.year, 10),
      month: Number.parseInt(lookup.month, 10),
      day: Number.parseInt(lookup.day, 10),
    };
  };

  const computeUnlockedUpToDay = ({ calendarYear, timeZone }) => {
    const today = getDatePartsInTimeZone(timeZone);

    if (today.year < calendarYear) return 0;
    if (today.year > calendarYear) return MAX_DAY;
    if (today.month < 12) return 0;
    if (today.month > 12) return MAX_DAY;

    return Math.min(MAX_DAY, today.day);
  };

  const normalizeSpotifyEmbedUrl = (rawUrl) => {
    if (!rawUrl) return null;

    try {
      const url = new URL(rawUrl);
      if (!url.hostname.endsWith("spotify.com")) return rawUrl;

      const segments = url.pathname.split("/").filter(Boolean);
      if (segments.length === 0) return rawUrl;
      if (segments[0].startsWith("intl-")) segments.shift();
      if (segments[0] !== "embed") segments.unshift("embed");

      url.pathname = `/${segments.join("/")}`;
      url.search = "";
      url.hash = "";
      return url.toString();
    } catch {
      return rawUrl;
    }
  };

  const normalizeYouTubeEmbedUrl = (rawUrl) => {
    if (!rawUrl) return null;

    try {
      const url = new URL(rawUrl);
      const host = url.hostname.replace(/^www\./, "");
      let videoId = null;

      if (host === "youtu.be") {
        videoId = url.pathname.split("/").filter(Boolean)[0] || null;
      } else if (host.endsWith("youtube.com")) {
        if (url.pathname === "/watch") {
          videoId = url.searchParams.get("v");
        } else if (url.pathname.startsWith("/shorts/") || url.pathname.startsWith("/embed/")) {
          videoId = url.pathname.split("/").filter(Boolean)[1] || null;
        }
      }

      if (!videoId) return rawUrl;
      return `https://www.youtube.com/embed/${videoId}`;
    } catch {
      return rawUrl;
    }
  };

  const ensureSpotifyEmbed = (container) => {
    if (!container || container.dataset.loaded === "1") return;

    const src = normalizeSpotifyEmbedUrl(container.dataset.spotifyUrl);
    if (!src) return;

    const iframe = document.createElement("iframe");
    iframe.src = src;
    iframe.loading = "lazy";
    iframe.title = "Spotify";
    iframe.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";

    container.appendChild(iframe);
    container.dataset.loaded = "1";
  };

  const ensureYouTubeEmbed = (container) => {
    if (!container || container.dataset.loaded === "1") return;

    const src = normalizeYouTubeEmbedUrl(container.dataset.youtubeUrl);
    if (!src) return;

    const iframe = document.createElement("iframe");
    iframe.src = src;
    iframe.loading = "lazy";
    iframe.title = "Video";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.allowFullscreen = true;

    container.appendChild(iframe);
    container.dataset.loaded = "1";
  };

  const prepareVideo = (video) => {
    if (!video || video.dataset.prepared === "1") return;

    const source = video.querySelector("source");
    const originalSrc = source?.src;
    const status = video.closest(".ak-video")?.querySelector(".ak-media-status");
    const statusText = status?.querySelector(".ak-media-status-text");
    let playbackRequested = false;

    const setStatus = (message) => {
      if (!status) return;
      if (statusText) statusText.textContent = message;
      status.hidden = false;
    };
    const hideStatus = () => {
      if (status) status.hidden = true;
    };

    const recoverWithBlob = async () => {
      if (!originalSrc || video.dataset.fallbackStarted === "1") return;

      video.dataset.fallbackStarted = "1";
      setStatus("Einen Moment — das Video wird für deinen Browser vorbereitet …");

      try {
        const response = await fetch(originalSrc, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        video.dataset.objectUrl = objectUrl;
        video.src = objectUrl;
        video.load();

        await new Promise((resolve, reject) => {
          const timeout = window.setTimeout(() => reject(new Error("Video timeout")), 15000);
          video.addEventListener("canplay", () => {
            window.clearTimeout(timeout);
            resolve();
          }, { once: true });
          video.addEventListener("error", () => {
            window.clearTimeout(timeout);
            reject(new Error("Blob playback failed"));
          }, { once: true });
        });

        hideStatus();
        if (playbackRequested) video.play().catch(() => {});
      } catch {
        setStatus("Das Video konnte leider nicht geladen werden.");
      }
    };

    video.addEventListener("play", () => {
      playbackRequested = true;
    });
    video.addEventListener("loadedmetadata", hideStatus);
    video.addEventListener("canplay", hideStatus);
    video.addEventListener("error", recoverWithBlob);
    source?.addEventListener("error", recoverWithBlob);
    video.dataset.prepared = "1";

    const localHostnames = new Set(["localhost", "127.0.0.1", "::1"]);
    if (localHostnames.has(window.location.hostname)) {
      recoverWithBlob();
    } else {
      video.load();
    }
  };

  const pauseVideos = (container) => {
    container?.querySelectorAll("video").forEach((video) => video.pause());
  };

  const createSnow = (container) => {
    if (!container || reducedMotion) return;

    const symbols = ["❄", "❅", "✦", "•"];
    const fragment = document.createDocumentFragment();

    for (let index = 0; index < 30; index += 1) {
      const flake = document.createElement("span");
      flake.className = "ak-snowflake";
      flake.textContent = symbols[index % symbols.length];
      flake.style.setProperty("--ak-x", `${Math.random() * 100}%`);
      flake.style.setProperty("--ak-size", `${0.55 + Math.random() * 1.15}rem`);
      flake.style.setProperty("--ak-opacity", `${0.3 + Math.random() * 0.6}`);
      flake.style.setProperty("--ak-duration", `${9 + Math.random() * 11}s`);
      flake.style.setProperty("--ak-delay", `${-Math.random() * 18}s`);
      flake.style.setProperty("--ak-drift", `${-45 + Math.random() * 90}px`);
      fragment.appendChild(flake);
    }

    container.appendChild(fragment);
  };

  const createConfettiBurst = (container, originElement) => {
    if (!container || !originElement || reducedMotion) return;

    const rect = originElement.getBoundingClientRect();
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;
    const colors = ["#dd1638", "#ffdf00", "#009c3b", "#1769c2", "#fff7dc", "#f2b84b"];

    for (let index = 0; index < 20; index += 1) {
      const piece = document.createElement("span");
      const angle = (-160 + Math.random() * 140) * (Math.PI / 180);
      const distance = 65 + Math.random() * 105;

      piece.className = "ak-confetti-piece";
      piece.style.setProperty("--ak-origin-x", `${originX}px`);
      piece.style.setProperty("--ak-origin-y", `${originY}px`);
      piece.style.setProperty("--ak-dx", `${Math.cos(angle) * distance}px`);
      piece.style.setProperty("--ak-dy", `${Math.sin(angle) * distance + 45}px`);
      piece.style.setProperty("--ak-rotation", `${180 + Math.random() * 620}deg`);
      piece.style.setProperty("--ak-piece-width", `${5 + Math.random() * 6}px`);
      piece.style.setProperty("--ak-piece-height", `${8 + Math.random() * 8}px`);
      piece.style.setProperty("--ak-piece-color", colors[index % colors.length]);

      container.appendChild(piece);
      piece.addEventListener("animationend", () => piece.remove(), { once: true });
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    const root = document.getElementById("adventskalender");
    if (!root) return;

    const modal = root.querySelector("#ak-day-modal");
    const modalClose = modal?.querySelector(".ak-modal-close");
    const passwordModal = root.querySelector("#ak-password-modal");
    const passwordCard = passwordModal?.querySelector(".ak-password-card");
    const passwordForm = passwordModal?.querySelector("#ak-password-form");
    const passwordClose = passwordModal?.querySelector(".ak-password-close");
    const passwordCancel = passwordModal?.querySelector(".ak-password-cancel");
    const passwordInput = passwordModal?.querySelector("#ak-password-input");
    const passwordDay = passwordModal?.querySelector("#ak-password-day");
    const passwordError = passwordModal?.querySelector("#ak-password-error");
    const toast = root.querySelector("#ak-toast");
    const confetti = root.querySelector(".ak-confetti");
    const calendarYear = Number.parseInt(root.dataset.year || "", 10) || new Date().getFullYear();
    const timeZone = root.dataset.timezone || "Europe/Berlin";
    const preview = new URL(window.location.href).searchParams.get("preview") === "1";
    const unlockedUpToDay = preview ? MAX_DAY : computeUnlockedUpToDay({ calendarYear, timeZone });
    const doorElements = Array.from(root.querySelectorAll(".ak-door"));
    const dayElements = Array.from(root.querySelectorAll(".ak-day"));
    let toastTimer = null;
    let openTimer = null;
    let activeDay = null;
    let pendingPasswordRequest = null;

    createSnow(root.querySelector(".ak-snow"));

    const showToast = (message) => {
      if (!toast) return;

      window.clearTimeout(toastTimer);
      toast.textContent = message;
      toast.hidden = false;
      toast.classList.remove("is-visible");
      void toast.offsetWidth;
      toast.classList.add("is-visible");

      toastTimer = window.setTimeout(() => {
        toast.classList.remove("is-visible");
        toast.hidden = true;
      }, 3200);
    };

    const setUrlDay = (day) => {
      const url = new URL(window.location.href);
      if (day) {
        url.searchParams.set("day", pad2(day));
      } else {
        url.searchParams.delete("day");
      }
      window.history.replaceState({}, "", url);
    };

    const resetPasswordForm = () => {
      passwordForm?.reset();
      passwordCard?.classList.remove("is-shaking");
      passwordInput?.removeAttribute("aria-invalid");
      if (passwordError) passwordError.hidden = true;
    };

    const closePasswordPrompt = ({ updateUrl = false } = {}) => {
      if (updateUrl) setUrlDay(null);
      pendingPasswordRequest = null;

      if (passwordModal?.open && typeof passwordModal.close === "function") {
        passwordModal.close();
      } else {
        passwordModal?.removeAttribute("open");
      }

      resetPasswordForm();
      if (!modal?.open) document.body.classList.remove("ak-modal-open");
    };

    const showPasswordPrompt = (day, options) => {
      if (!passwordModal || !passwordInput) {
        showToast("Die Passwortabfrage konnte leider nicht geöffnet werden.");
        return;
      }

      pendingPasswordRequest = { day, options };
      resetPasswordForm();
      if (passwordDay) passwordDay.textContent = pad2(day);

      if (!passwordModal.open) {
        if (typeof passwordModal.showModal === "function") {
          passwordModal.showModal();
        } else {
          passwordModal.setAttribute("open", "");
        }
      }

      document.body.classList.add("ak-modal-open");
      window.requestAnimationFrame(() => passwordInput.focus({ preventScroll: true }));
    };

    const resetDoors = () => {
      doorElements.forEach((door) => door.classList.remove("is-opening"));
    };

    const finishClosingModal = () => {
      window.clearTimeout(openTimer);
      pauseVideos(modal);
      dayElements.forEach((dayElement) => {
        dayElement.hidden = true;
      });
      resetDoors();
      activeDay = null;
      document.body.classList.remove("ak-modal-open");
      modal?.removeAttribute("aria-labelledby");
      modal?.setAttribute("aria-label", "Adventskalender-Türchen");
    };

    const closeModal = ({ updateUrl = true } = {}) => {
      if (updateUrl) setUrlDay(null);

      if (modal?.open && typeof modal.close === "function") {
        modal.close();
      } else {
        modal?.removeAttribute("open");
        finishClosingModal();
      }
    };

    const revealDayInModal = (day) => {
      const dayElement = root.querySelector(`.ak-day[data-day="${day}"]`);
      if (!dayElement || !modal) {
        showToast("Ups — für diesen Tag fehlt noch Inhalt.");
        resetDoors();
        return;
      }

      dayElements.forEach((element) => {
        element.hidden = element !== dayElement;
      });

      const titleId = `ak-day-title-${pad2(day)}`;
      modal.removeAttribute("aria-label");
      modal.setAttribute("aria-labelledby", titleId);
      activeDay = day;

      dayElement.querySelectorAll("video").forEach(prepareVideo);
      dayElement.querySelectorAll(".ak-spotify").forEach(ensureSpotifyEmbed);
      dayElement.querySelectorAll(".ak-youtube").forEach(ensureYouTubeEmbed);

      if (!modal.open) {
        if (typeof modal.showModal === "function") {
          modal.showModal();
        } else {
          modal.setAttribute("open", "");
        }
      }

      document.body.classList.add("ak-modal-open");
      modal.querySelector(".ak-modal-scroll")?.scrollTo({ top: 0 });
      modalClose?.focus({ preventScroll: true });
    };

    const openVerifiedDay = (day, { animate = true, updateUrl = true } = {}) => {
      if (!day) return;

      const door = root.querySelector(`.ak-door[data-day="${day}"]`);
      if (updateUrl) setUrlDay(day);
      window.clearTimeout(openTimer);
      resetDoors();

      if (animate && door) {
        door.classList.add("is-opening");
        createConfettiBurst(confetti, door);
      }

      openTimer = window.setTimeout(
        () => revealDayInModal(day),
        animate && !reducedMotion ? DOOR_ANIMATION_MS : 0,
      );
    };

    const openDay = (day, { animate = true, updateUrl = true } = {}) => {
      if (!day) return;

      const door = root.querySelector(`.ak-door[data-day="${day}"]`);
      if (day > unlockedUpToDay) {
        door?.classList.remove("is-shaking");
        void door?.offsetWidth;
        door?.classList.add("is-shaking");
        showToast(`Dieses Türchen öffnet sich erst am ${day}. Dezember. 🎁`);
        return;
      }

      const dayElement = root.querySelector(`.ak-day[data-day="${day}"]`);
      if (!dayElement) {
        showToast("Ups — für diesen Tag fehlt noch Inhalt.");
        return;
      }

      const password = dayElement.dataset.password || "";
      if (password) {
        showPasswordPrompt(day, { animate, updateUrl });
        return;
      }

      openVerifiedDay(day, { animate, updateUrl });
    };

    doorElements.forEach((door) => {
      const doorDay = Number.parseInt(door.dataset.day || "", 10);
      if (!Number.isFinite(doorDay)) return;

      const unlocked = doorDay <= unlockedUpToDay;
      const dayElement = root.querySelector(`.ak-day[data-day="${doorDay}"]`);
      const passwordProtected = Boolean(dayElement?.dataset.password);
      door.classList.toggle("is-unlocked", unlocked);
      door.classList.toggle("is-locked", !unlocked);
      door.classList.toggle("is-password-protected", unlocked && passwordProtected);

      if (unlocked) {
        door.removeAttribute("aria-disabled");
      } else {
        door.setAttribute("aria-disabled", "true");
      }

      door.addEventListener("click", (event) => {
        event.preventDefault();
        openDay(doorDay);
      });

      door.addEventListener("animationend", () => door.classList.remove("is-shaking"));
    });

    passwordForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!pendingPasswordRequest || !passwordInput) return;

      const dayElement = root.querySelector(`.ak-day[data-day="${pendingPasswordRequest.day}"]`);
      const expectedPassword = dayElement?.dataset.password || "";
      const enteredPassword = passwordInput.value.toLocaleLowerCase("de-DE");

      if (enteredPassword !== expectedPassword.toLocaleLowerCase("de-DE")) {
        passwordInput.setAttribute("aria-invalid", "true");
        if (passwordError) passwordError.hidden = false;
        passwordCard?.classList.remove("is-shaking");
        void passwordCard?.offsetWidth;
        passwordCard?.classList.add("is-shaking");
        passwordInput.select();
        return;
      }

      const request = pendingPasswordRequest;
      closePasswordPrompt();
      openVerifiedDay(request.day, request.options);
    });

    passwordInput?.addEventListener("input", () => {
      passwordInput.removeAttribute("aria-invalid");
      if (passwordError) passwordError.hidden = true;
    });

    const cancelPasswordPrompt = () => closePasswordPrompt({ updateUrl: true });
    passwordClose?.addEventListener("click", cancelPasswordPrompt);
    passwordCancel?.addEventListener("click", cancelPasswordPrompt);

    passwordModal?.addEventListener("cancel", (event) => {
      event.preventDefault();
      cancelPasswordPrompt();
    });

    passwordModal?.addEventListener("click", (event) => {
      if (event.target !== passwordModal) return;

      const rect = passwordCard?.getBoundingClientRect();
      if (!rect) return;

      const outsideCard =
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom;

      if (outsideCard) cancelPasswordPrompt();
    });

    modalClose?.addEventListener("click", () => closeModal());

    modal?.addEventListener("click", (event) => {
      if (event.target !== modal) return;

      const card = modal.querySelector(".ak-modal-card");
      const rect = card?.getBoundingClientRect();
      if (!rect) return;

      const outsideCard =
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom;

      if (outsideCard) closeModal();
    });

    modal?.addEventListener("close", () => {
      if (activeDay) setUrlDay(null);
      finishClosingModal();
    });

    window.addEventListener("popstate", () => {
      const day = parseDayParam(new URL(window.location.href).searchParams.get("day"));
      if (day) {
        openDay(day, { animate: false, updateUrl: false });
      } else {
        closeModal({ updateUrl: false });
      }
    });

    const selectedDay = parseDayParam(new URL(window.location.href).searchParams.get("day"));
    if (selectedDay) openDay(selectedDay, { animate: false, updateUrl: false });
  });
})();
