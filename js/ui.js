// =============================================================================
// js/ui.js — All Event Listeners, Modals, Audio, Context Menu, Drag-Drop
// =============================================================================

(function (WO) {

    // ── Audio Setup ─────────────────────────────────────────────────────
    let audioContext = null;
    let hoverSoundEnabled = true;
    let audioUnlocked = false;

    try { audioContext = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { hoverSoundEnabled = false; }

    const _buildWav = (freq, dur, decay, amp = 28000) => {
        try {
            const sr = 22050, n = Math.floor(sr * dur), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
            const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
            ws(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
            v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
            v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
            ws(36, 'data'); v.setUint32(40, n * 2, true);
            for (let i = 0; i < n; i++) {
                const t = i / sr;
                v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.floor(Math.exp(-t * decay) * Math.sin(2 * Math.PI * freq * t) * amp))), true);
            }
            const bytes = new Uint8Array(buf); let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            return 'data:audio/wav;base64,' + btoa(bin);
        } catch { return null; }
    };

    const clickAudioURI = _buildWav(1200, 0.06, 70);
    const hoverAudioURI = _buildWav(400, 0.05, 80, 18000);
    const silentURI     = _buildWav(1, 0.01, 100);

    const hoverAudio  = hoverAudioURI  ? new Audio(hoverAudioURI)  : null;
    const clickAudio  = clickAudioURI  ? new Audio(clickAudioURI)  : null;
    const unlockAudio = silentURI      ? new Audio(silentURI)      : null;
    if (hoverAudio) hoverAudio.volume = 0.08;
    if (clickAudio) clickAudio.volume = 0.55;

    const tryUnlockAudio = async () => {
        if (audioUnlocked) return;
        try {
            if (audioContext && audioContext.state === 'suspended') await audioContext.resume();
            if (unlockAudio) await unlockAudio.play();
            audioUnlocked = true;
        } catch {}
    };

    // ── Sound Synthesizers for Sound Packs (Mechanical, Apple Haptics, Sci-Fi, Classic) ──
    const _buildCustomWav = (generator, dur) => {
        try {
            const sr = 22050, n = Math.floor(sr * dur), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
            const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
            ws(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
            v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
            v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
            ws(36, 'data'); v.setUint32(40, n * 2, true);
            for (let i = 0; i < n; i++) {
                const t = i / sr;
                const sample = generator(t, dur);
                v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.floor(sample * 28000))), true);
            }
            const bytes = new Uint8Array(buf); let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            return 'data:audio/wav;base64,' + btoa(bin);
        } catch { return null; }
    };

    // Distinct tone sound synthesizers (every tone has its own unique audio signature)
    const toneSoundGenerators = {
        soft: {
            hover: () => _buildCustomWav((t, dur) => {
                const f = 220 - (t / dur) * 80;
                const env = Math.sin(Math.PI * Math.min(1, t / dur)) * Math.exp(-t * 70);
                return env * Math.sin(2 * Math.PI * f * t) * 0.7;
            }, 0.038),
            click: () => _buildCustomWav((t, dur) => {
                const f = 250 - (t / dur) * 100;
                const env = Math.sin(Math.PI * Math.min(1, t / dur)) * Math.exp(-t * 50);
                return env * Math.sin(2 * Math.PI * f * t) * 0.85;
            }, 0.055)
        },
        bell: {
            hover: () => _buildCustomWav((t) => {
                const env = Math.exp(-t * 18);
                const harm1 = Math.sin(2 * Math.PI * 659.25 * t) * 0.5;
                const harm2 = Math.sin(2 * Math.PI * 1318.5 * t) * 0.25;
                const harm3 = Math.sin(2 * Math.PI * 1568.0 * t) * 0.18;
                const shimmer = Math.sin(2 * Math.PI * 662.0 * t) * 0.12;
                return env * (harm1 + harm2 + harm3 + shimmer);
            }, 0.18),
            click: () => _buildCustomWav((t) => {
                const env = Math.exp(-t * 12);
                const harm1 = Math.sin(2 * Math.PI * 659.25 * t) * 0.52;
                const harm2 = Math.sin(2 * Math.PI * 1318.5 * t) * 0.28;
                const harm3 = Math.sin(2 * Math.PI * 1975.5 * t) * 0.15;
                return env * (harm1 + harm2 + harm3);
            }, 0.28)
        },
        pop: {
            hover: () => _buildCustomWav((t, dur) => {
                const f = 340 * Math.pow(3.8, t / dur);
                const env = Math.sin(Math.PI * Math.min(1, (t / dur) * 1.5)) * Math.exp(-t * 55);
                return env * Math.sin(2 * Math.PI * f * t) * 0.85;
            }, 0.045),
            click: () => _buildCustomWav((t, dur) => {
                const f = 380 * Math.pow(4.2, t / dur);
                const env = Math.sin(Math.PI * Math.min(1, (t / dur) * 1.5)) * Math.exp(-t * 40);
                return env * Math.sin(2 * Math.PI * f * t) * 0.95;
            }, 0.065)
        },
        crystal: {
            hover: () => _buildCustomWav((t) => {
                const env = Math.exp(-t * 22);
                const shimmer = 1 + 0.15 * Math.sin(2 * Math.PI * 18 * t);
                const h1 = Math.sin(2 * Math.PI * 2093 * t) * 0.55;
                const h2 = Math.sin(2 * Math.PI * 3136 * t) * 0.3;
                const h3 = Math.sin(2 * Math.PI * 4186 * t) * 0.15;
                return env * shimmer * (h1 + h2 + h3);
            }, 0.14),
            click: () => _buildCustomWav((t) => {
                const env = Math.exp(-t * 16);
                const shimmer = 1 + 0.2 * Math.sin(2 * Math.PI * 16 * t);
                const h1 = Math.sin(2 * Math.PI * 2093 * t) * 0.5;
                const h2 = Math.sin(2 * Math.PI * 3136 * t) * 0.35;
                const h3 = Math.sin(2 * Math.PI * 4186 * t) * 0.15;
                return env * shimmer * (h1 + h2 + h3);
            }, 0.22)
        },
        wood: {
            hover: () => _buildCustomWav((t) => {
                const click = Math.exp(-t * 260) * Math.sin(2 * Math.PI * 850 * t) * 0.6;
                const body = Math.exp(-t * 85) * (Math.sin(2 * Math.PI * 380 * t) * 0.55 + Math.sin(2 * Math.PI * 570 * t) * 0.25);
                return click + body;
            }, 0.045),
            click: () => _buildCustomWav((t) => {
                const click = Math.exp(-t * 220) * Math.sin(2 * Math.PI * 920 * t) * 0.7;
                const body = Math.exp(-t * 65) * (Math.sin(2 * Math.PI * 360 * t) * 0.6 + Math.sin(2 * Math.PI * 540 * t) * 0.3);
                return click + body;
            }, 0.065)
        },
        digital: {
            hover: () => _buildCustomWav((t) => {
                const env = Math.exp(-t * 80);
                const f = 1046.5;
                const sq = Math.sin(2 * Math.PI * f * t) + (1/3) * Math.sin(6 * Math.PI * f * t) + (1/5) * Math.sin(10 * Math.PI * f * t);
                return env * sq * 0.5;
            }, 0.035),
            click: () => _buildCustomWav((t) => {
                const env = Math.exp(-t * 55);
                const f = 1174.6;
                const sq = Math.sin(2 * Math.PI * f * t) + (1/3) * Math.sin(6 * Math.PI * f * t) + (1/5) * Math.sin(10 * Math.PI * f * t);
                return env * sq * 0.6;
            }, 0.055)
        },
        mechanical: {
            hover: () => _buildCustomWav((t) => {
                const snap = Math.exp(-t * 280) * Math.sin(2 * Math.PI * 2900 * t) * 0.5;
                const clack = Math.exp(-t * 90) * Math.sin(2 * Math.PI * 460 * t) * 0.5;
                return snap + clack;
            }, 0.03),
            click: () => _buildCustomWav((t) => {
                const snap = Math.exp(-t * 240) * Math.sin(2 * Math.PI * 2700 * t) * 0.6;
                const clack = Math.exp(-t * 65) * Math.sin(2 * Math.PI * 440 * t) * 0.55;
                const spring = Math.exp(-t * 40) * Math.sin(2 * Math.PI * 1650 * t) * 0.15;
                return snap + clack + spring;
            }, 0.05)
        },
        apple_haptic: {
            hover: () => _buildCustomWav((t, dur) => {
                const env = Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 2);
                const f = 145 - (t / dur) * 25;
                return env * Math.sin(2 * Math.PI * f * t) * 0.95;
            }, 0.022),
            click: () => _buildCustomWav((t, dur) => {
                const env = Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 2);
                const f = 155 - (t / dur) * 35;
                return env * Math.sin(2 * Math.PI * f * t);
            }, 0.034)
        },
        scifi: {
            hover: () => _buildCustomWav((t, dur) => {
                const f = 750 + 950 * Math.exp(-t * 75);
                const env = Math.exp(-t * 65);
                const mod = 0.4 * Math.sin(2 * Math.PI * 340 * t);
                return env * Math.sin(2 * Math.PI * f * t + mod) * 0.75;
            }, 0.038),
            click: () => _buildCustomWav((t, dur) => {
                const f = 600 + 1300 * Math.exp(-t * 50);
                const env = Math.exp(-t * 45);
                const mod = 0.5 * Math.sin(2 * Math.PI * 400 * t);
                return env * Math.sin(2 * Math.PI * f * t + mod) * 0.85;
            }, 0.058)
        }
    };

    const soundClips = new Map();
    let lastHover = 0;
    WO.playPreferenceSound = (kind, preview = false, toneOverride = null) => {
        const p = WO.preferences || {};
        if (!preview && p[kind + 'Sound'] === false) return false;
        if (kind === 'hover' && !preview && performance.now() - lastHover < (p.hoverCooldown ?? 90)) return false;
        if (kind === 'hover') lastHover = performance.now();

        const tone = toneOverride || p[kind + 'Tone'] || (kind === 'hover' ? 'soft' : 'digital');
        const key = kind + '_' + tone;

        let clip = soundClips.get(key);
        if (!clip) {
            const gen = toneSoundGenerators[tone] || toneSoundGenerators.soft;
            const fn = gen[kind] || gen.hover || gen.click;
            const uri = fn ? fn() : null;
            if (!uri) return false;
            clip = new Audio(uri);
            soundClips.set(key, clip);
        }

        // Stop preceding audio clip
        for (const audio of soundClips.values()) { audio.pause(); audio.currentTime = 0; }
        const rawVol = (p.volume ?? 55) / 100 * (p[kind + 'Volume'] ?? (kind === 'hover' ? 15 : 100)) / 100;
        const finalVol = preview ? Math.max(0.35, rawVol) : rawVol;
        if (!finalVol && !preview) return false;
        clip.volume = Math.max(0.05, Math.min(1, finalVol));
        clip.play().catch(() => tryUnlockAudio());
        return true;
    };
    WO.playHoverSound = () => WO.playPreferenceSound('hover');
    WO.playClickSound = () => WO.playPreferenceSound('click');

    // ── Theme ────────────────────────────────────────────────────────────
    // Friendly display names for each theme
    const THEME_NAMES = {
        'light':      'White Colored Theme',
        'dark':       'Dark Colored Theme',
        'solid-dark': 'Black Theme'
    };

    WO.setTheme = function (theme, { persist = true } = {}) {
        document.documentElement.dataset.theme = theme;
        if (persist) { try { localStorage.setItem(WO.THEME_STORAGE_KEY, theme); } catch {} }
        // Use lightweight in-place color patcher — avoids full DOM rebuild and favicon blink
        if (typeof WO.updateThemeColors === 'function' && WO.groups && WO.groups.length > 0) WO.updateThemeColors();
        // Update toggle button tooltip
        const btn = document.getElementById('theme-toggle-btn');
        const nextTheme = theme === 'light' ? 'dark' : theme === 'dark' ? 'solid-dark' : 'light';
        if (btn) btn.title = 'Switch to ' + (THEME_NAMES[nextTheme] || nextTheme);
        if (typeof WO.syncWallpaperDim === 'function') WO.syncWallpaperDim();
    };

    // ── Modal & Scroll Lock Helpers ────────────────────────────────────────
    let scrollYPosition = 0;
    let isScrollLocked = false;

    WO.lockScroll = function () {
        if (isScrollLocked) return;
        scrollYPosition = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
        isScrollLocked = true;
        document.documentElement.classList.add('modal-open');
        document.body.classList.add('modal-open');
        document.body.style.position = 'fixed';
        document.body.style.top = `-${scrollYPosition}px`;
        document.body.style.left = '0';
        document.body.style.right = '0';
        document.body.style.width = '100%';
        document.body.style.overflow = 'hidden';
        document.body.style.overflowY = 'hidden';
        document.body.style.touchAction = 'none';
        document.documentElement.style.overflow = 'hidden';
        document.documentElement.style.overflowY = 'hidden';
    };

    WO.unlockScroll = function () {
        if (document.querySelector('.modal-container.visible, #preferences-dialog[open]')) {
            return;
        }
        if (!isScrollLocked) return;
        isScrollLocked = false;
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.left = '';
        document.body.style.right = '';
        document.body.style.width = '';
        document.body.style.overflow = '';
        document.body.style.overflowY = '';
        document.body.style.touchAction = '';
        document.documentElement.style.overflow = '';
        document.documentElement.style.overflowY = '';
        document.documentElement.classList.remove('modal-open');
        document.body.classList.remove('modal-open');

        const prevBehavior = document.documentElement.style.scrollBehavior;
        document.documentElement.style.scrollBehavior = 'auto';
        window.scrollTo(0, scrollYPosition);
        document.documentElement.style.scrollBehavior = prevBehavior;
    };

    const ensureScrollUnlocked = () => {
        WO.unlockScroll();
    };

    const previousModalFocus = new WeakMap();

    function getModalTabStops(modal) {
        return Array.from(modal.querySelectorAll('button, input, textarea, select, a[href], [tabindex]'))
            .filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length &&
                getComputedStyle(el).visibility === 'visible');
    }

    WO.toggleModal = function (modal, show, opener = document.activeElement) {
        if (!modal) return;
        if (show) {
            if (!modal.classList.contains('visible')) previousModalFocus.set(modal, opener);
            modal.inert = false;
            modal.classList.add('visible');
            WO.lockScroll();
            requestAnimationFrame(() => {
                if (modal.classList.contains('visible') && !modal.contains(document.activeElement)) {
                    const stops = getModalTabStops(modal);
                    const firstInput = stops.find(el => el.matches('input:not([readonly]), textarea:not([readonly])'));
                    (firstInput || stops[0])?.focus({ preventScroll: true });
                }
            });
        }
        else {
            modal.inert = true;
            modal.classList.remove('visible');
            WO.unlockScroll();
            const previous = previousModalFocus.get(modal);
            if (previous?.isConnected) {
                previous.focus({ preventScroll: true });
                requestAnimationFrame(() => {
                    if (!modal.classList.contains('visible') && previous.isConnected &&
                            (modal.contains(document.activeElement) || document.activeElement === document.body)) {
                        previous.focus({ preventScroll: true });
                    }
                });
            }
            previousModalFocus.delete(modal);
        }
        if (typeof WO.highlightRecentlyAddedKeyword === 'function') {
            requestAnimationFrame(WO.highlightRecentlyAddedKeyword);
        }
    };

    // ── Toast ────────────────────────────────────────────────────────────
    window.showToast = function (message, duration = 3000, actionLabel, onAction) {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = 'toast-message';
        toast.textContent = message;
        toast.style.cssText = `
            background:var(--modal-bg,rgba(30,30,40,0.95));color:var(--text-color,#fff);
            padding:12px 20px;border-radius:12px;backdrop-filter:blur(10px);
            -webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.1);
            box-shadow:0 8px 32px rgba(0,0,0,0.3);font-size:0.95rem;
            opacity:0;transform:translateY(20px);
            transition:opacity 0.3s cubic-bezier(0.34,1.56,0.64,1),transform 0.3s cubic-bezier(0.34,1.56,0.64,1);
        `;
        if (actionLabel && typeof onAction === 'function') {
            const action = document.createElement('button');
            action.type = 'button'; action.className = 'toast-action'; action.textContent = actionLabel;
            action.onclick = async () => { action.disabled = true; await onAction(); toast.remove(); };
            toast.append(' ', action);
        }
        container.appendChild(toast);
        requestAnimationFrame(() => { toast.style.opacity = '1'; toast.style.transform = 'translateY(0)'; });
        setTimeout(() => { toast.style.opacity = '0'; toast.style.transform = 'translateY(-20px)'; setTimeout(() => toast.remove(), 300); }, duration);
    };

    // ── Admin ─────────────────────────────────────────────────────────────
    WO.logoutAdmin = function () {
        if (typeof window.firebaseModular !== 'undefined' && window.firebaseAuth) {
            window.firebaseModular.signOut(window.firebaseAuth).catch(e => console.error('Signout failed:', e));
        } else {
            WO.adminLoggedIn = false;
            WO.updateAdminButton();
            WO.renderGroups();
        }
        const hubWrapper = document.getElementById('admin-hub-wrapper');
        if (hubWrapper) {
            hubWrapper.classList.remove('is-open');
            hubWrapper.style.setProperty('display', 'none', 'important');
        }
        document.body.classList.remove('admin-mode');
        if (typeof WO.showToast === 'function') {
            WO.showToast('🔒 Logged out of Admin session', 'info');
        }
    };

    WO.updateAdminButton = function () {
        const btn = document.getElementById('admin-btn');
        if (btn) {
            btn.textContent = WO.adminLoggedIn ? 'Admin Logout' : 'Admin Login';
        }
        document.querySelectorAll('.admin-only').forEach(el => {
            el.style.setProperty('display', WO.adminLoggedIn ? 'inline-flex' : 'none', 'important');
        });
        document.body.classList.toggle('admin-mode', Boolean(WO.adminLoggedIn));
        const fab = document.getElementById('add-fab');
        if (fab) fab.style.display = 'flex';
        if (!WO.adminLoggedIn && WO.bulkMode) {
            WO.setBulkMode(false);
        }
        const hubWrapper = document.getElementById('admin-hub-wrapper');
        if (hubWrapper) {
            hubWrapper.style.setProperty('display', WO.adminLoggedIn ? 'inline-flex' : 'none', 'important');
            hubWrapper.classList.remove('is-open');
            const hubBtn = document.getElementById('admin-hub-btn');
            if (hubBtn) hubBtn.setAttribute('aria-expanded', 'false');
        }
        // Visual hint on logo area when admin is logged in
        const headerLeft = document.querySelector('.header-left');
        if (headerLeft) headerLeft.style.textShadow = WO.adminLoggedIn ? '0 0 12px rgba(123,44,191,0.5)' : '';
        const clock = document.getElementById('live-clock');
        if (clock) clock.style.boxShadow = ''; // Ensure clock has no shadow

        // Update Admin Hub User Email & Identity
        const emailEl = document.getElementById('admin-hub-user-email');
        if (emailEl) {
            if (WO.adminLoggedIn) {
                const u = window.firebaseAuth && window.firebaseAuth.currentUser;
                const email = (u && (u.email || u.displayName)) || (WO.ADMIN_EMAILS && WO.ADMIN_EMAILS[0]) || 'Admin Session';
                emailEl.textContent = email;
                emailEl.style.display = 'block';
            } else {
                emailEl.style.display = 'none';
            }
        }
        if (typeof WO.updateAdminTrashBadge === 'function') {
            WO.updateAdminTrashBadge();
        }
    };

    // ── URL Opening ───────────────────────────────────────────────────────
    if (typeof WO.resolveDynamicURL !== 'function') {
        WO.resolveDynamicURL = function (url) {
            return url || '';
        };
    }

    WO.openURLWithBrowser = function (url, inNewTab = false) {
        const finalUrl = WO.resolveDynamicURL(url);
        if (!finalUrl || typeof finalUrl !== 'string') return;
        const trimmed = finalUrl.trim();
        // Security check: strictly block dangerous pseudo-schemes like javascript:, data:, vbscript:
        if (!/^https?:\/\//i.test(trimmed)) {
            console.warn('Blocked unsafe URL scheme:', trimmed);
            return;
        }
        const isPC = !('ontouchstart' in window) && !navigator.maxTouchPoints && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        if (inNewTab || isPC) { const w = window.open(trimmed, '_blank', 'noopener'); if (w) { try { w.opener = null; } catch {} } }
        else { window.location.href = trimmed; }
    };

    // ─── Initialization ───────────────────────────────────────────────────────
    WO.initUI = function () {
        const groupsContainer        = document.getElementById('groups-container');
        const addFab                 = document.getElementById('add-fab');
        const themeToggleBtn         = document.getElementById('theme-toggle-btn');
        const adminBtn               = document.getElementById('admin-btn');
        const adminModal             = document.getElementById('admin-modal');
        const adminIdInput           = document.getElementById('admin-id-input');
        const adminPasswordInput     = document.getElementById('admin-password-input');
        const adminErrorMsg          = document.getElementById('admin-error-msg');
        const adminLoginBtn          = document.getElementById('admin-login-btn');
        const adminCancelBtn         = document.getElementById('admin-cancel-btn');
        const adminGoogleLoginBtn    = document.getElementById('admin-google-login-btn');
        const renameModal            = document.getElementById('rename-modal');
        const renameKeywordInput     = document.getElementById('rename-keyword-input');
        const renameSaveBtn          = document.getElementById('rename-save-btn');
        const renameCancelBtn        = document.getElementById('rename-cancel-btn');
        const addKeywordModal        = document.getElementById('add-keyword-modal');
        const addKeywordInput        = document.getElementById('add-keyword-input');
        const addKeywordSaveBtn      = document.getElementById('add-keyword-save-btn');
        const addKeywordCancelBtn    = document.getElementById('add-keyword-cancel-btn');
        const groupModal             = document.getElementById('group-modal');
        const groupNameInput         = document.getElementById('group-name-input');
        const cancelGroupBtn         = document.getElementById('cancel-group-btn');

        // Audio Unlock Listeners
        ['click','touchstart','keydown','mousedown','wheel'].forEach(ev => document.addEventListener(ev, tryUnlockAudio, { once: true, passive: true }));
        const unlockOnMove = async () => { if (audioUnlocked) { document.removeEventListener('mousemove', unlockOnMove); return; } await tryUnlockAudio(); };
        document.addEventListener('mousemove', unlockOnMove, { passive: true });

        // Theme Init
        const savedTheme = (() => {
            try {
                const s = localStorage.getItem(WO.THEME_STORAGE_KEY);
                if (s === 'dark' || s === 'light' || s === 'solid-dark') return s;
            } catch {}
            return 'dark';
        })();
        document.documentElement.dataset.theme = savedTheme;

        if (themeToggleBtn) {
            themeToggleBtn.style.cssText += ';border-radius:50%;width:44px;height:44px;padding:0;display:flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;max-width:44px;max-height:44px;';
            themeToggleBtn.addEventListener('click', () => {
                const t = document.documentElement.dataset.theme;
                WO.setTheme(t === 'light' ? 'dark' : t === 'dark' ? 'solid-dark' : 'light');
            });
        }

        // Global Keyboard Shortcuts are managed dynamically in js/preferences.js



        // Modals Init
        ensureScrollUnlocked();
        window.addEventListener('load', ensureScrollUnlocked);
        if (groupModal) groupModal.addEventListener('click', e => { if (e.target === groupModal) WO.toggleModal(groupModal, false); });
        // Admin Auth (Firebase Auth Integration)
        // Track previous auth state to avoid re-rendering on token refresh without actual change
        let _prevAuthState = null;
        if (typeof window.firebaseModular !== 'undefined' && window.firebaseAuth) {
            window.firebaseModular.onAuthStateChanged(window.firebaseAuth, (user) => {
                const adminEmails = (WO.ADMIN_EMAILS || []).map(em => em.toLowerCase());
                const isAuthorized = !!(user && user.email && adminEmails.includes(user.email.toLowerCase()));
                WO.adminLoggedIn = isAuthorized;
                WO.updateAdminButton();
                if (isAuthorized) WO.syncPendingChanges().catch(() => {});
                // Only re-render if auth state actually changed AND data is loaded
                if (isAuthorized !== _prevAuthState && WO.groups && WO.groups.length > 0) {
                    WO.renderGroups();
                }
                _prevAuthState = isAuthorized;
            });
        }

        // Admin login/logout — triggered by clicking the logo / title (Requires TRIPLE CLICK / TAP)
        const headerLeft = document.querySelector('.header-left');
        if (headerLeft) {
            headerLeft.style.cursor = 'pointer';
            
            let clickCount = 0;
            let clickTimer = null;

            headerLeft.addEventListener('click', (e) => {
                e.preventDefault(); // Prevent the <a> tag from refreshing the page
                
                clickCount++;
                if (clickCount === 1) {
                    clickTimer = setTimeout(() => {
                        clickCount = 0;
                    }, 1200); // 1200ms window to complete 3 taps comfortably
                }
                
                if (clickCount >= 3) {
                    clearTimeout(clickTimer);
                    clickCount = 0;

                    if (WO.adminLoggedIn) {
                        WO.logoutAdmin();
                        return;
                    }
                    adminIdInput.value = ''; adminPasswordInput.value = '';
                    adminErrorMsg.textContent = 'Invalid credentials';
                    adminErrorMsg.style.display = 'none';
                    WO.toggleModal(adminModal, true); adminIdInput.focus();
                }
            });
        }

        // Admin login shortcut is managed dynamically in js/preferences.js
        
        // Live clock pointer cursor & tooltip
        const liveClock = document.getElementById('live-clock');
        if (liveClock) {
            liveClock.style.cursor = 'pointer';
            liveClock.title = 'Click to toggle milliseconds';
        }

        // Initialize Live Weather Widget (silent IP forecast)
        if (typeof WO.initWeatherWidget === 'function') {
            WO.initWeatherWidget();
        }
        
        // Keep adminBtn handler as fallback if element exists
        if (adminBtn) {
            adminBtn.addEventListener('click', () => {
                if (headerLeft) headerLeft.click();
            });
        }
        const adminLoginForm = document.getElementById('admin-login-form');
        if (adminLoginForm) {
            adminLoginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const email = adminIdInput.value.trim();
                const password = adminPasswordInput.value;
                if (!email || !password) {
                    adminErrorMsg.textContent = 'Please enter email and password.';
                    adminErrorMsg.style.display = 'block';
                    return;
                }

                const adminEmails = (WO.ADMIN_EMAILS || []).map(em => em.toLowerCase());
                if (!adminEmails.includes(email.toLowerCase())) {
                    adminErrorMsg.textContent = 'Access denied: Unauthorized admin email.';
                    adminErrorMsg.style.display = 'block';
                    return;
                }

                // Show loading state
                adminLoginBtn.disabled = true;
                adminLoginBtn.textContent = 'Logging in...';

                try {
                    if (typeof window.firebaseModular !== 'undefined' && window.firebaseAuth) {
                        const userCred = await window.firebaseModular.signInWithEmailAndPassword(window.firebaseAuth, email, password);
                        const user = userCred.user;
                        if (!user || !adminEmails.includes((user.email || '').toLowerCase())) {
                            await window.firebaseModular.signOut(window.firebaseAuth);
                            throw new Error('Access denied: Unauthorized admin account.');
                        }
                        WO.toggleModal(adminModal, false);
                    } else {
                        throw new Error('Authentication is unavailable offline.');
                    }
                } catch (error) {
                    console.error('Login error:', error);
                    let displayMsg = error.message || 'Login failed.';
                    const code = error.code || '';
                    if (code === 'auth/invalid-credential' || code === 'auth/invalid-login-credentials' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
                        displayMsg = 'Invalid email or password.';
                    }
                    adminErrorMsg.textContent = displayMsg;
                    adminErrorMsg.style.display = 'block';
                    adminPasswordInput.value = '';
                    adminPasswordInput.focus();
                } finally {
                    adminLoginBtn.disabled = false;
                    adminLoginBtn.textContent = 'Login';
                }
            });
        }
        if (adminGoogleLoginBtn) {
            adminGoogleLoginBtn.addEventListener('click', async () => {
                adminGoogleLoginBtn.disabled = true;
                const originalContent = adminGoogleLoginBtn.innerHTML;
                adminGoogleLoginBtn.textContent = 'Connecting...';
                try {
                    if (typeof window.firebaseModular !== 'undefined' && window.firebaseAuth) {
                        const provider = new window.firebaseModular.GoogleAuthProvider();
                        const result = await window.firebaseModular.signInWithPopup(window.firebaseAuth, provider);
                        const user = result.user;
                        const adminEmails = (WO.ADMIN_EMAILS || []).map(em => em.toLowerCase());
                        if (!user || !adminEmails.includes((user.email || '').toLowerCase())) {
                            await window.firebaseModular.signOut(window.firebaseAuth);
                            throw new Error('Access denied: Unauthorized Google account.');
                        }
                        WO.toggleModal(adminModal, false);
                    } else {
                        throw new Error('Google Sign-In is not available offline.');
                    }
                } catch (error) {
                    console.error('Google Sign-In error:', error);
                    adminErrorMsg.textContent = error.message || 'Google Sign-In failed.';
                    adminErrorMsg.style.display = 'block';
                } finally {
                    adminGoogleLoginBtn.disabled = false;
                    adminGoogleLoginBtn.innerHTML = originalContent;
                }
            });
        }
        if (adminCancelBtn) adminCancelBtn.addEventListener('click', () => WO.toggleModal(adminModal, false));
        const passwordPeekBtn = document.getElementById('password-peek-btn');
        const peekEyeOpen    = document.getElementById('peek-eye-open');
        const peekEyeOff     = document.getElementById('peek-eye-off');
        if (passwordPeekBtn && adminPasswordInput) {
            passwordPeekBtn.addEventListener('click', () => {
                const isHidden = adminPasswordInput.type === 'password';
                adminPasswordInput.type = isHidden ? 'text' : 'password';
                if (peekEyeOpen)  peekEyeOpen.style.display  = isHidden ? 'none'  : '';
                if (peekEyeOff)   peekEyeOff.style.display   = isHidden ? ''      : 'none';
            });
        }
        if (adminModal) adminModal.addEventListener('pointerdown', e => { if (e.target === adminModal) WO.toggleModal(adminModal, false); });

        // Rename Modal
        if (renameSaveBtn)  renameSaveBtn.addEventListener('click', WO.saveRename);
        if (renameCancelBtn) renameCancelBtn.addEventListener('click', () => WO.toggleModal(renameModal, false));
        if (renameKeywordInput) renameKeywordInput.addEventListener('keydown', e => { if (e.key === 'Enter') WO.saveRename(); });
        if (renameModal) renameModal.addEventListener('pointerdown', e => { if (e.target === renameModal) WO.toggleModal(renameModal, false); });

        // Add Keyword Modal
        if (addKeywordSaveBtn) {
            addKeywordSaveBtn.onclick = e => { e.preventDefault(); e.stopPropagation(); WO.saveNewKeyword(); };
            addKeywordSaveBtn.removeAttribute('onclick');
        }
        if (addKeywordCancelBtn) { addKeywordCancelBtn.onclick = () => window.closeAddKeywordModal(); addKeywordCancelBtn.removeAttribute('onclick'); }
        if (addKeywordInput) { addKeywordInput.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); WO.saveNewKeyword(); } }; }
        if (addKeywordModal) addKeywordModal.addEventListener('pointerdown', e => { if (e.target === addKeywordModal) window.closeAddKeywordModal(); });

        // Group Modal
        const saveGroupBtn = document.getElementById('save-group-btn');
        if (saveGroupBtn) saveGroupBtn.addEventListener('click', () => WO.saveGroup());
        if (addFab) addFab.addEventListener('click', e => WO.openGroupModal('add', null, e.currentTarget));
        if (cancelGroupBtn) cancelGroupBtn.addEventListener('click', () => WO.toggleModal(groupModal, false));
        if (groupNameInput) groupNameInput.addEventListener('keydown', e => {
            if (e.key !== 'Enter' || e.isComposing) return;
            e.preventDefault();
            WO.saveGroup();
        });
        window.closeGroupModal = () => WO.toggleModal(groupModal, false);

        // Fast in-app dashboard refresh
        WO.refreshDashboard = async function (showAnimation = true) {
            const logo = document.querySelector('.site-logo');
            if (showAnimation && logo) {
                logo.classList.remove('is-refreshing');
                void logo.offsetWidth;
                logo.classList.add('is-refreshing');
                setTimeout(() => logo.classList.remove('is-refreshing'), 700);
            }
            const container = document.querySelector('main.container');
            if (container) {
                container.style.transition = 'opacity 0.15s ease, transform 0.15s ease';
                container.style.opacity = '0.6';
            }
            try {
                if (typeof WO.loadGroups === 'function') await WO.loadGroups();
            } catch (e) {}
            if (typeof WO.renderGroups === 'function') WO.renderGroups();
            if (typeof WO.renderTopHits === 'function') WO.renderTopHits();
            if (container) {
                setTimeout(() => {
                    container.style.opacity = '1';
                    setTimeout(() => { container.style.transition = ''; }, 200);
                }, 100);
            }
            if (typeof window.showToast === 'function') {
                window.showToast('✨ Dashboard refreshed', 2200);
            }
        };

        // Logo (Smart Instant Refresh with Animation)
        const logoLink = document.querySelector('.site-logo-link');
        const logoRefreshDot = document.querySelector('.site-logo-refresh-dot');
        if (logoLink) {
            logoLink.addEventListener('click', e => {
                e.preventDefault();
                if (logoRefreshDot && !logoRefreshDot.hidden && logoRefreshDot.style.display !== 'none') {
                    window.location.reload();
                } else if (typeof WO.refreshDashboard === 'function') {
                    WO.refreshDashboard(true);
                }
            });
        }

        // Header Resize — ResizeObserver covers all resize cases; window resize listener removed
        const headerEl = document.querySelector('header');
        if (headerEl) {
            const updatePadding = () => { document.body.style.setProperty('padding-top', headerEl.offsetHeight + 'px', 'important'); };
            if (typeof ResizeObserver !== 'undefined') new ResizeObserver(updatePadding).observe(headerEl);
            window.addEventListener('load', updatePadding);
            updatePadding();
        }

        // Context Menu (Theme-Adaptive with 100% reliable inline SVGs)
        let contextMenu = null;
        function createContextMenu() {
            if (contextMenu) return contextMenu;
            contextMenu = document.createElement('div');
            contextMenu.className = 'context-menu';

            const mkItem = (cls, html, colorClass) => {
                const el = document.createElement('div');
                el.className = `context-menu-item ${cls} ${colorClass}`;
                el.innerHTML = html;
                return el;
            };

            const commentSvg = '<svg viewBox="0 0 24 24" width="18" height="18" class="context-menu-icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
            const renameSvg  = '<svg viewBox="0 0 24 24" width="18" height="18" class="context-menu-icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
            const restoreSvg = '<svg viewBox="0 0 24 24" width="18" height="18" class="context-menu-icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>';
            const deleteSvg  = '<svg viewBox="0 0 24 24" width="18" height="18" class="context-menu-icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';

            contextMenu.appendChild(mkItem('edit-comment-option', `${commentSvg}<span>Comment</span>`, 'item-comment'));
            contextMenu.appendChild(mkItem('rename-option', `${renameSvg}<span>Rename</span>`, 'item-rename'));
            contextMenu.appendChild(mkItem('restore-option', `${restoreSvg}<span>Restore</span>`, 'item-restore'));
            contextMenu.appendChild(mkItem('delete-option', `${deleteSvg}<span class="delete-text">Delete</span>`, 'item-delete'));
            document.body.appendChild(contextMenu);
            return contextMenu;
        }

        function showContextMenu(x, y, groupIndex, keywordIndex, keyword) {
            const menu = createContextMenu();
            menu.style.display = 'block';
            const mr = menu.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
            let sx = x, sy = y;
            if (x + mr.width  > vw - 10) sx = vw - mr.width - 10;
            if (sx < 10) sx = 10;
            if (y + mr.height > vh - 10) sy = vh - mr.height - 10;
            if (sy < 10) sy = 10;
            menu.style.left = sx + 'px'; menu.style.top = sy + 'px';

            const editEl    = menu.querySelector('.edit-comment-option');
            const renameEl  = menu.querySelector('.rename-option');
            const restoreEl = menu.querySelector('.restore-option');
            const deleteEl  = menu.querySelector('.delete-option');
            const deleteText = deleteEl ? deleteEl.querySelector('.delete-text') : null;

            const ek = (typeof WO.getBookmarkMetadataKey === 'function')
                ? WO.getBookmarkMetadataKey(groupIndex, keywordIndex, keyword)
                : ((typeof WO.getBookmarkId === 'function') ? WO.getBookmarkId(groupIndex, keywordIndex) : keyword);
            const isSoftDeleted = Boolean(WO.keywordDeletedStatus && WO.keywordDeletedStatus[ek] === true);

            // Comment option is ALWAYS available for both normal users and admins
            if (editEl) {
                editEl.classList.remove('is-hidden');
                editEl.onclick = () => { hideContextMenu(); WO.renameKeyword(groupIndex, keywordIndex, keyword, true); };
            }

            // Rename / Edit option is now available for ALL users (normal users + admins)
            if (renameEl) {
                renameEl.classList.remove('is-hidden');
                renameEl.onclick = () => { hideContextMenu(); WO.renameKeyword(groupIndex, keywordIndex, keyword, false); };
            }

            // Delete option is now available for ALL users
            // Normal users: soft delete (hidden from view for everyone, not permanently removed)
            // Admins: move to Trash
            if (deleteEl) {
                deleteEl.classList.remove('is-hidden');
                if (deleteText) deleteText.textContent = 'Delete';
                deleteEl.onclick = () => { hideContextMenu(); WO.deleteKeyword(groupIndex, keywordIndex); };
            }

            // Restore option: only available when an item is soft-deleted and viewed in Admin mode
            if (restoreEl) {
                if (isSoftDeleted && WO.adminLoggedIn) {
                    restoreEl.classList.remove('is-hidden');
                    restoreEl.onclick = () => { hideContextMenu(); WO.restoreKeyword(groupIndex, keywordIndex); };
                } else {
                    restoreEl.classList.add('is-hidden');
                }
            }
        }

        function hideContextMenu() { if (contextMenu) contextMenu.style.display = 'none'; }
        WO.showContextMenu = showContextMenu;
        WO.hideContextMenu = hideContextMenu;
        document.addEventListener('click', hideContextMenu);
        document.addEventListener('scroll', hideContextMenu, { passive: true });

        // Touch Detection
        if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
            document.body.classList.add('is-touch');
            groupsContainer.addEventListener('touchstart', () => {}, { passive: true });
        }

        // Groups Container — Click Delegation
        groupsContainer.addEventListener('click', e => {
            const previewItem = e.target.closest('.keyword-grid-preview-item');
            if (previewItem) {
                if (WO.bulkMode) {
                    e.preventDefault(); e.stopPropagation();
                    WO.toggleBulkSelection(previewItem.dataset.bookmarkId);
                    return;
                }
                if (WO.adminLoggedIn && previewItem.classList.contains('dragging')) return;
                e.preventDefault(); e.stopPropagation();
                const url = previewItem.dataset.targetUrl;
                const kw  = previewItem.dataset.keywordValue;
                const gi  = parseInt(previewItem.dataset.groupIndex);
                if (navigator.vibrate) navigator.vibrate(10);
                WO.incrementKeywordClick(gi, kw);
                WO.openURLWithBrowser(url, true);
                return;
            }
            const groupCard   = e.target.closest('.group-card');
            const actionBtn   = e.target.closest('.icon-btn');
            if (!groupCard || !actionBtn) return;
            const groupIndex = parseInt(groupCard.dataset.groupIndex);
            const action     = actionBtn.dataset.action;
            if (action === 'add-keyword')  WO.addKeywordToGroup(groupIndex);
            else if (action === 'edit-group')   WO.openGroupModal('edit', groupIndex);
            else if (action === 'delete-group') WO.deleteGroup(groupIndex);
        });

        // Hover Sound (Desktop) — fire once on entering a tile, never again while moving inside it or leaving it
        if (!('ontouchstart' in window) && !navigator.maxTouchPoints) {
            let lastHoveredItem = null;
            groupsContainer.addEventListener('mouseover', e => {
                const item = e.target.closest('.keyword-grid-preview-item');
                if (!item) {
                    lastHoveredItem = null;
                    return;
                }
                if (item === lastHoveredItem) return;
                lastHoveredItem = item;
                WO.playHoverSound();
            });
            groupsContainer.addEventListener('mouseleave', () => {
                lastHoveredItem = null;
            });
        }

        // Context Menu Delegation
        groupsContainer.addEventListener('contextmenu', e => {
            const item = e.target.closest('.keyword-grid-preview-item');
            if (!item) return;
            e.preventDefault();
            showContextMenu(e.clientX, e.clientY, parseInt(item.dataset.groupIndex), parseInt(item.dataset.keywordIndex), item.dataset.keywordValue);
        });

        // Long-Press Context Menu (Touch) with jitter tolerance for mobile smartphones
        let _lpTimer = null, _lpItem = null, _lpStartX = 0, _lpStartY = 0;
        groupsContainer.addEventListener('touchstart', e => {
            const item = e.target.closest('.keyword-grid-preview-item');
            if (!item) return;
            _lpItem = item;
            const t = e.touches[0];
            _lpStartX = t ? t.clientX : 0;
            _lpStartY = t ? t.clientY : 0;
            _lpTimer = setTimeout(() => {
                if (_lpItem === item) showContextMenu(_lpStartX, _lpStartY, parseInt(item.dataset.groupIndex), parseInt(item.dataset.keywordIndex), item.dataset.keywordValue);
            }, 500);
        }, { passive: true });
        groupsContainer.addEventListener('touchend',  () => { clearTimeout(_lpTimer); _lpItem = null; }, { passive: true });
        groupsContainer.addEventListener('touchmove', e => {
            if (!_lpTimer) return;
            const t = e.touches[0];
            if (t) {
                const dist = Math.hypot(t.clientX - _lpStartX, t.clientY - _lpStartY);
                if (dist > 10) {
                    clearTimeout(_lpTimer);
                    _lpItem = null;
                }
            }
        }, { passive: true });

        // Middle-Click to Open (Natively in background via <a> tag)
        groupsContainer.addEventListener('auxclick', e => {
            if (e.button !== 1) return;
            const item = e.target.closest('.keyword-grid-preview-item');
            if (!item || item.classList.contains('dragging')) return;
            const kw  = item.dataset.keywordValue;
            const gi  = parseInt(item.dataset.groupIndex);
            if (kw && !isNaN(gi)) {
                WO.incrementKeywordClick(gi, kw);
            }
            // Do not call preventDefault() so browser natively opens the <a> link in background
        }, true);

        // Group Drag & Drop (Device-Only Custom Card Reordering)
        groupsContainer.addEventListener('dragstart', e => {
            if (!WO.preferences || !WO.preferences.enableCardReorder) return;
            const card = e.target.closest('.group-card');
            const kwItem = e.target.closest('.keyword-grid-preview-item, li[data-keyword-index]');
            if (!card || kwItem) return;
            WO.draggedItemIndex = parseInt(card.dataset.groupIndex);
            e.dataTransfer.effectAllowed = 'move';
            card.classList.add('dragging');
        });
        groupsContainer.addEventListener('dragover', e => {
            if (!WO.preferences || !WO.preferences.enableCardReorder) return;
            e.preventDefault();
            const target = e.target.closest('.group-card');
            if (target && WO.draggedItemIndex !== null && !document.body.classList.contains('is-touch')) {
                if (parseInt(target.dataset.groupIndex) !== WO.draggedItemIndex) target.classList.add('drag-over');
            }
        });
        groupsContainer.addEventListener('dragleave', e => {
            const t = e.target.closest('.group-card');
            if (t) t.classList.remove('drag-over');
        });
        groupsContainer.addEventListener('drop', e => {
            if (!WO.preferences || !WO.preferences.enableCardReorder) return;
            e.preventDefault();
            const target = e.target.closest('.group-card');
            if (target && WO.draggedItemIndex !== null && !document.body.classList.contains('is-touch')) {
                const ti = parseInt(target.dataset.groupIndex);
                target.classList.remove('drag-over');
                if (WO.draggedItemIndex !== ti) {
                    const dg = WO.groups[WO.draggedItemIndex], tg = WO.groups[ti];
                    if (dg && tg && WO.moveLocalGroupOrder(dg.name, tg.name)) WO.renderGroups();
                }
            }
            WO.draggedItemIndex = null;
        });
        groupsContainer.addEventListener('dragend', e => {
            const c = e.target.closest('.group-card');
            if (c && !document.body.classList.contains('is-touch')) c.classList.remove('dragging');
            WO.draggedItemIndex = null;
        });

        // Keyword Drag & Drop (Admin syncs to Firestore; Regular user reorders device-only if enabled)
        groupsContainer.addEventListener('dragstart', e => {
            const kwItem = e.target.closest('.keyword-grid-preview-item, li[data-keyword-index]');
            if (!kwItem || kwItem.dataset.keywordIndex === undefined) return;
            const targetUrl = kwItem.dataset.targetUrl || WO.parseKeyword(kwItem.dataset.keywordValue || '').targetUrl;
            if (e.dataTransfer && targetUrl) {
                e.dataTransfer.setData('text/uri-list', targetUrl);
                e.dataTransfer.setData('text/plain', targetUrl);
                e.dataTransfer.effectAllowed = WO.adminLoggedIn ? 'copyMove' : 'copyLink';
            }
            const canReorderKw = WO.adminLoggedIn || Boolean(WO.preferences && WO.preferences.enableCardReorder);
            if (!canReorderKw) return;
            WO.draggedKeywordData = { groupIndex: parseInt(kwItem.dataset.groupIndex), keywordIndex: parseInt(kwItem.dataset.keywordIndex), keyword: kwItem.dataset.keywordValue, bookmarkId: kwItem.dataset.bookmarkId };
            if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove';
            kwItem.classList.add('dragging');
            e.stopPropagation();
        }, true);

        groupsContainer.addEventListener('dragover', e => {
            const canReorderKw = WO.adminLoggedIn || Boolean(WO.preferences && WO.preferences.enableCardReorder);
            if (!canReorderKw || !WO.draggedKeywordData) return;
            const kwItem = e.target.closest('.keyword-grid-preview-item, li[data-keyword-index]');
            const card   = e.target.closest('.group-card');
            if (kwItem || card) {
                e.preventDefault(); e.stopPropagation();
                if (kwItem) kwItem.classList.add('keyword-drag-over');
                else if (card) card.classList.add('keyword-drag-over-group');
            }
        }, true);

        groupsContainer.addEventListener('dragleave', e => {
            const kwItem = e.target.closest('.keyword-grid-preview-item, li[data-keyword-index]');
            const card   = e.target.closest('.group-card');
            if (kwItem) kwItem.classList.remove('keyword-drag-over');
            if (card)   card.classList.remove('keyword-drag-over-group');
        });

        groupsContainer.addEventListener('drop', e => {
            const canReorderKw = WO.adminLoggedIn || Boolean(WO.preferences && WO.preferences.enableCardReorder);
            if (!canReorderKw || !WO.draggedKeywordData) return;
            const kwItem = e.target.closest('.keyword-grid-preview-item, li[data-keyword-index]');
            const card   = e.target.closest('.group-card');
            if (kwItem || card) {
                e.preventDefault(); e.stopPropagation();
                document.querySelectorAll('.keyword-drag-over').forEach(el => el.classList.remove('keyword-drag-over'));
                document.querySelectorAll('.keyword-drag-over-group').forEach(el => el.classList.remove('keyword-drag-over-group'));
                const { groupIndex: si, keywordIndex: ski } = WO.draggedKeywordData;
                let tgi, tki;
                if (kwItem) { tgi = parseInt(kwItem.dataset.groupIndex); tki = parseInt(kwItem.dataset.keywordIndex); }
                else { tgi = parseInt(card.dataset.groupIndex); tki = WO.groups[tgi].keywords.length; }

                if (WO.adminLoggedIn) {
                    // Admin: Sync to Firestore
                    if (si === tgi) {
                        if (ski !== tki) {
                            const kws = WO.groups[si].keywords;
                            const ids = WO.groups[si].keywordIds;
                            const [moved] = kws.splice(ski, 1);
                            const [movedId] = ids.splice(ski, 1);
                            kws.splice(ski < tki ? tki - 1 : tki, 0, moved);
                            ids.splice(ski < tki ? tki - 1 : tki, 0, movedId);
                            (async () => { await WO.syncAndSaveGroups().catch(() => {}); WO.renderGroups(); })();
                        }
                    } else {
                        const [moved] = WO.groups[si].keywords.splice(ski, 1);
                        const [movedId] = WO.groups[si].keywordIds.splice(ski, 1);
                        WO.groups[tgi].keywords.splice(tki, 0, moved);
                        WO.groups[tgi].keywordIds.splice(tki, 0, movedId);
                        const tags = WO.groups[si].keywordTags[movedId];
                        if (tags) { WO.groups[tgi].keywordTags[movedId] = tags; delete WO.groups[si].keywordTags[movedId]; }
                        (async () => { await WO.syncAndSaveGroups().catch(() => {}); WO.renderGroups(); })();
                    }
                } else if (si === tgi) {
                    // Non-admin device-only: Save local bookmark order for this group without touching Firestore
                    const group = WO.groups[si];
                    if (group && ski !== tki) {
                        if (!WO.localKeywordOrder) WO.localKeywordOrder = {};
                        let order = Array.isArray(WO.localKeywordOrder[group.name])
                            ? [...WO.localKeywordOrder[group.name]]
                            : group.keywords.map((_, ki) => WO.getBookmarkId(group, ki));
                        const [moved] = order.splice(ski, 1);
                        order.splice(ski < tki ? tki - 1 : tki, 0, moved);
                        WO.localKeywordOrder[group.name] = order;
                        if (typeof WO.saveLocalKeywordOrder === 'function') WO.saveLocalKeywordOrder();
                        WO.renderGroups();
                    }
                }
            }
            WO.draggedKeywordData = null;
        }, true);

        groupsContainer.addEventListener('dragend', e => {
            const kwItem = e.target.closest('.keyword-grid-preview-item, li[data-keyword-index]');
            if (kwItem) kwItem.classList.remove('dragging');
            document.querySelectorAll('.keyword-drag-over').forEach(el => el.classList.remove('keyword-drag-over'));
            document.querySelectorAll('.keyword-drag-over-group').forEach(el => el.classList.remove('keyword-drag-over-group'));
            WO.draggedKeywordData = null;
        }, true);

        // ── Merged keydown handler — single listener handles both modal shortcuts and search auto-focus
        document.addEventListener('keydown', e => {
            if (e.defaultPrevented) return;
            const key = WO.getEventKey(e);
            const activeModal = document.activeElement.closest('.modal-container.visible') ||
                document.querySelector('.modal-container.visible');

            if (activeModal) {
                if (key === 'Tab') {
                    const stops = getModalTabStops(activeModal);
                    const first = stops[0];
                    const last = stops[stops.length - 1];
                    const focused = document.activeElement;
                    if (!stops.includes(focused) || focused === (e.shiftKey ? first : last)) {
                        e.preventDefault();
                        (e.shiftKey ? last : first)?.focus({ preventScroll: true });
                    }
                    return;
                }
                // Modal keyboard shortcuts
                if (key === 'Enter') {
                    if (e.target.closest('button, a, select, textarea, [contenteditable="true"]')) return;
                    const saveBtn = activeModal.querySelector('.btn:not(.btn-secondary), #admin-login-btn, #save-group-btn, #rename-save-btn, #add-keyword-save-btn');
                    if (saveBtn) { e.preventDefault(); saveBtn.click(); }
                    return;
                }
                if (key === 'Escape') { WO.toggleModal(activeModal, false); return; }

                const isCtrl = e.ctrlKey || e.metaKey || e.altKey;
                const isSpecial = key.length > 1;
                const inInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA';
                if (!isCtrl && !isSpecial && !inInput) {
                    let targetInput;
                    if (activeModal.id === 'rename-modal')           targetInput = WO.isCommentOnlyMode ? document.getElementById('rename-keyword-desc-input') : document.getElementById('rename-keyword-input');
                    else if (activeModal.id === 'admin-modal')       targetInput = (!adminIdInput.value) ? adminIdInput : adminPasswordInput;
                    else if (activeModal.id === 'add-keyword-modal') targetInput = document.getElementById('add-keyword-input');
                    else if (activeModal.id === 'group-modal')       targetInput = document.getElementById('group-name-input');
                    else targetInput = activeModal.querySelector('input:not([readonly]):not([type="hidden"])');
                    if (targetInput) targetInput.focus();
                }
                return; // stop — don't auto-focus search while a modal is open
            }

            // Auto-focus search bar on typing from home screen
            const tag = document.activeElement && document.activeElement.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (document.querySelector('#preferences-dialog[open]')) return;
            if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === ' ' ||
                document.activeElement?.isContentEditable) return;
            // searchInput is not in initUI scope — query it directly (same as original)
            const si = document.getElementById('google-search-input');
            if (si) si.focus();
        });

        // Also handle Ctrl+V paste — focus search and let the paste fire there
        document.addEventListener('paste', e => {
            if (document.querySelector('.modal-container.visible')) return;
            const tag = document.activeElement && document.activeElement.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            const si = document.getElementById('google-search-input');
            if (si) si.focus();
        });

        // ── Admin Hub Dropdown Interactions ────────────────────────
        const hubBtn = document.getElementById('admin-hub-btn');
        const hubWrapper = document.getElementById('admin-hub-wrapper');
        const hubLogoutBtn = document.getElementById('admin-hub-logout-btn');

        if (hubBtn && hubWrapper) {
            hubBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (typeof WO.updateAdminTrashBadge === 'function') {
                    WO.updateAdminTrashBadge();
                }
                const isOpen = hubWrapper.classList.toggle('is-open');
                hubBtn.setAttribute('aria-expanded', String(isOpen));
            });

            // Close dropdown when any item inside is clicked
            hubWrapper.querySelectorAll('.admin-menu-item').forEach(item => {
                item.addEventListener('click', () => {
                    hubWrapper.classList.remove('is-open');
                    hubBtn.setAttribute('aria-expanded', 'false');
                });
            });

            // Close on click outside
            document.addEventListener('click', (e) => {
                if (!hubWrapper.contains(e.target)) {
                    hubWrapper.classList.remove('is-open');
                    hubBtn.setAttribute('aria-expanded', 'false');
                }
            });

            // Close on Escape key
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && hubWrapper.classList.contains('is-open')) {
                    hubWrapper.classList.remove('is-open');
                    hubBtn.setAttribute('aria-expanded', 'false');
                }
            });
        }

        if (hubLogoutBtn) {
            hubLogoutBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                WO.logoutAdmin();
            });
        }

        // ── Admin Inactivity Auto-Lock (45 Minutes) ──
        let lastAdminActivity = Date.now();
        const INACTIVITY_LIMIT_MS = 45 * 60 * 1000;
        const resetAdminActivity = () => { lastAdminActivity = Date.now(); };
        ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'].forEach(ev => {
            window.addEventListener(ev, resetAdminActivity, { passive: true });
        });
        setInterval(() => {
            if (WO.adminLoggedIn && (Date.now() - lastAdminActivity > INACTIVITY_LIMIT_MS)) {
                WO.logoutAdmin();
                if (typeof WO.showToast === 'function') {
                    WO.showToast('🔒 Admin session locked due to inactivity (45m).', 'info');
                }
            }
        }, 60000);

    }; // end WO.initUI

    // ── Weather Widget & Location Picker Modal ─────────────────────────────────
    WO.initWeatherWidget = function () {
        const widgetEl = document.getElementById('weather-widget');
        const iconEl   = document.getElementById('weather-icon');
        const tempEl   = document.getElementById('weather-temp');
        const cityEl   = document.getElementById('weather-city');
        if (!widgetEl || !iconEl || !tempEl) return;

        // Modal Elements
        const modalEl       = document.getElementById('weather-modal');
        const wmIconEl      = document.getElementById('wm-icon');
        const wmConditionEl = document.getElementById('wm-condition');
        const wmTempEl      = document.getElementById('wm-temp');
        const wmCityEl      = document.getElementById('wm-city');
        const wmSourceEl    = document.getElementById('wm-source');
        const wmGpsBtn      = document.getElementById('wm-gps-btn');
        const wmGpsText     = document.getElementById('wm-gps-text');
        const wmCityInput   = document.getElementById('wm-city-input');
        const wmSaveBtn     = document.getElementById('wm-city-save-btn');
        const wmResetBtn    = document.getElementById('wm-reset-btn');
        const wmCloseBtn    = document.getElementById('wm-close-btn');

        const CACHE_KEY = 'wo-weather-cache-v1';
        const CUSTOM_LOC_KEY = 'wo-custom-weather-loc-v1';
        const CACHE_TTL_MS = 25 * 60 * 1000; // 25 minutes

        function getWeatherIcon(code, isDay = 1) {
            if (code === 0) return isDay ? '☀️' : '🌙';
            if (code === 1) return isDay ? '🌤️' : '🌤️';
            if (code === 2) return '⛅';
            if (code === 3) return '☁️';
            if (code >= 45 && code <= 48) return '🌫️';
            if (code >= 51 && code <= 57) return '🌦️';
            if (code >= 61 && code <= 67) return '🌧️';
            if (code >= 71 && code <= 77) return '🌨️';
            if (code >= 80 && code <= 82) return '🌧️';
            if (code >= 85 && code <= 86) return '🌨️';
            if (code >= 95 && code <= 99) return '⛈️';
            return '⛅';
        }

        function getWeatherDesc(code) {
            if (code === 0) return 'Clear sky';
            if (code === 1) return 'Mainly clear';
            if (code === 2) return 'Partly cloudy';
            if (code === 3) return 'Overcast';
            if (code >= 45 && code <= 48) return 'Foggy';
            if (code >= 51 && code <= 57) return 'Drizzle';
            if (code >= 61 && code <= 67) return 'Rain';
            if (code >= 71 && code <= 77) return 'Snow';
            if (code >= 80 && code <= 82) return 'Rain showers';
            if (code >= 85 && code <= 86) return 'Snow showers';
            if (code >= 95 && code <= 99) return 'Thunderstorm';
            return 'Clear';
        }

        function getCustomLoc() {
            try {
                const raw = localStorage.getItem(CUSTOM_LOC_KEY);
                if (raw) return JSON.parse(raw);
            } catch {}
            return null;
        }

        function renderWeather(data) {
            if (!data) return;
            const icon = getWeatherIcon(data.code, data.isDay !== undefined ? data.isDay : 1);
            const desc = getWeatherDesc(data.code);
            iconEl.textContent = icon;
            tempEl.textContent = `${data.temp}°`;
            if (cityEl) {
                cityEl.textContent = data.city ? ` · ${data.city}` : '';
            }
            widgetEl.dataset.hasLoaded = 'true';
            widgetEl.title = `${data.city || 'Weather'}: ${data.temp}°C, ${desc} (Click to change location)`;
            if (document.documentElement.dataset.showWeather !== 'false' && (!WO.preferences || WO.preferences.showWeather !== false)) {
                widgetEl.style.display = 'inline-flex';
            }

            // Sync with modal
            if (wmIconEl)      wmIconEl.textContent = icon;
            if (wmConditionEl) wmConditionEl.textContent = desc;
            if (wmTempEl)      wmTempEl.textContent = `${data.temp}°C`;
            if (wmCityEl)      wmCityEl.textContent = data.city || 'Local Area';
            if (wmSourceEl) {
                if (data.source === 'gps') {
                    wmSourceEl.textContent = '📍 Exact GPS Location';
                    wmSourceEl.style.background = 'rgba(76, 175, 80, 0.2)';
                    wmSourceEl.style.color = '#2e7d32';
                } else if (data.source === 'custom') {
                    wmSourceEl.textContent = '✍️ Custom City';
                    wmSourceEl.style.background = 'rgba(123, 44, 191, 0.18)';
                    wmSourceEl.style.color = '#7b2cbf';
                } else {
                    wmSourceEl.textContent = '🌐 IP Network Gateway';
                    wmSourceEl.style.background = 'rgba(128, 128, 128, 0.15)';
                    wmSourceEl.style.color = 'inherit';
                }
            }
        }

        // 1. Instant paint from cached weather
        let cached = null;
        try {
            const raw = localStorage.getItem(CACHE_KEY);
            if (raw) cached = JSON.parse(raw);
        } catch {}

        if (cached && Number.isFinite(cached.temp)) {
            renderWeather(cached);
        }

        // 2. Fetch fresh weather
        async function fetchWeather(force = false) {
            if (!force && cached && (Date.now() - (cached.timestamp || 0) < CACHE_TTL_MS)) {
                return;
            }

            try {
                let lat = 23.3441, lon = 85.3096, city = '', source = 'ip';
                const customLoc = getCustomLoc();

                if (customLoc && customLoc.lat && customLoc.lon) {
                    lat = customLoc.lat;
                    lon = customLoc.lon;
                    city = customLoc.city || '';
                    source = customLoc.source || 'custom';
                } else if (typeof WO.getLocationDetails === 'function') {
                    const loc = await WO.getLocationDetails(false);
                    if (loc) {
                        if (loc.lat && loc.lon) { lat = loc.lat; lon = loc.lon; }
                        city = loc.city || '';
                    }
                }

                const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current_weather=true`;
                const res = await fetch(url);
                if (!res.ok) throw new Error('Weather API HTTP ' + res.status);
                const json = await res.json();
                if (json && json.current_weather) {
                    const current = json.current_weather;
                    const weatherData = {
                        temp: Math.round(current.temperature),
                        code: current.weathercode,
                        isDay: current.is_day,
                        city: city,
                        source: source,
                        timestamp: Date.now()
                    };
                    cached = weatherData;
                    try { localStorage.setItem(CACHE_KEY, JSON.stringify(weatherData)); } catch {}
                    renderWeather(weatherData);
                }
            } catch (err) {
                // Silent fallback
                try {
                    const res2 = await fetch('https://wttr.in/?format=j1');
                    if (res2.ok) {
                        const j2 = await res2.json();
                        const cond = j2.current_condition && j2.current_condition[0];
                        if (cond) {
                            const weatherData = {
                                temp: Math.round(Number(cond.temp_C)),
                                code: 2,
                                isDay: 1,
                                city: (j2.nearest_area && j2.nearest_area[0]?.areaName && j2.nearest_area[0].areaName[0]?.value) || '',
                                source: 'ip',
                                timestamp: Date.now()
                            };
                            cached = weatherData;
                            try { localStorage.setItem(CACHE_KEY, JSON.stringify(weatherData)); } catch {}
                            renderWeather(weatherData);
                        }
                    }
                } catch {}
            }
        }

        // Kick off fetch after short idle timeout
        if (!cached || (Date.now() - (cached.timestamp || 0) >= CACHE_TTL_MS)) {
            setTimeout(() => { fetchWeather(); }, 400);
        }

        // 3. Click on Header Widget opens the Location & Details Modal
        widgetEl.addEventListener('click', () => {
            if (modalEl && typeof WO.toggleModal === 'function') {
                if (cached) renderWeather(cached);
                WO.toggleModal(modalEl, true);
                if (wmCityInput) {
                    wmCityInput.value = '';
                    setTimeout(() => wmCityInput.focus(), 150);
                }
            }
        });

        // 4. Modal Close Handlers
        if (wmCloseBtn && modalEl) {
            wmCloseBtn.addEventListener('click', () => WO.toggleModal(modalEl, false));
        }
        if (modalEl) {
            modalEl.addEventListener('pointerdown', (e) => {
                if (e.target === modalEl) WO.toggleModal(modalEl, false);
            });
        }

        // 5. GPS Location Detection (On explicit user click only)
        if (wmGpsBtn) {
            wmGpsBtn.addEventListener('click', () => {
                if (!navigator.geolocation || !navigator.geolocation.getCurrentPosition) {
                    if (typeof WO.showToastNotification === 'function') {
                        WO.showToastNotification('⚠️ Geolocation is not supported by your browser.');
                    }
                    return;
                }

                wmGpsBtn.disabled = true;
                if (wmGpsText) wmGpsText.textContent = 'Acquiring GPS location...';

                navigator.geolocation.getCurrentPosition(
                    async (pos) => {
                        try {
                            const lat = pos.coords.latitude;
                            const lon = pos.coords.longitude;
                            let city = 'Hazaribagh';

                            // Reverse geocode coords
                            try {
                                const revRes = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
                                if (revRes.ok) {
                                    const rData = await revRes.json();
                                    city = rData.city || rData.locality || city;
                                }
                            } catch {}

                            const newLoc = { lat, lon, city, source: 'gps' };
                            localStorage.setItem(CUSTOM_LOC_KEY, JSON.stringify(newLoc));
                            await fetchWeather(true);

                            if (typeof WO.showToastNotification === 'function') {
                                WO.showToastNotification(`📍 Location updated to ${city}!`);
                            }
                            if (modalEl) WO.toggleModal(modalEl, false);
                        } catch (err) {
                            if (typeof WO.showToastNotification === 'function') {
                                WO.showToastNotification('⚠️ Failed to load weather for GPS position.');
                            }
                        } finally {
                            wmGpsBtn.disabled = false;
                            if (wmGpsText) wmGpsText.textContent = 'Detect My Exact Location (GPS)';
                        }
                    },
                    (err) => {
                        wmGpsBtn.disabled = false;
                        if (wmGpsText) wmGpsText.textContent = 'Detect My Exact Location (GPS)';
                        let msg = '⚠️ Location permission was denied in browser.';
                        if (err.code === 2) msg = '⚠️ Location position unavailable.';
                        else if (err.code === 3) msg = '⚠️ Location request timed out.';
                        if (typeof WO.showToastNotification === 'function') {
                            WO.showToastNotification(msg + ' Please type your city below.');
                        }
                    },
                    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                );
            });
        }

        // 6. Manual City Search & Save
        async function saveCustomCity() {
            if (!wmCityInput) return;
            const query = wmCityInput.value.trim();
            if (!query) {
                if (typeof WO.showToastNotification === 'function') {
                    WO.showToastNotification('⚠️ Please enter a city name.');
                }
                wmCityInput.focus();
                return;
            }

            if (wmSaveBtn) {
                wmSaveBtn.disabled = true;
                wmSaveBtn.textContent = '...';
            }

            try {
                const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json`;
                const res = await fetch(geoUrl);
                if (!res.ok) throw new Error('Geocoding HTTP ' + res.status);
                const data = await res.json();
                if (data && Array.isArray(data.results) && data.results.length > 0) {
                    const match = data.results.find(r => r.country_code === 'IN') || data.results[0];
                    const cityName = match.name;
                    const newLoc = {
                        lat: match.latitude,
                        lon: match.longitude,
                        city: cityName,
                        source: 'custom'
                    };
                    localStorage.setItem(CUSTOM_LOC_KEY, JSON.stringify(newLoc));
                    await fetchWeather(true);

                    if (typeof WO.showToastNotification === 'function') {
                        WO.showToastNotification(`🌤️ City updated to ${cityName}!`);
                    }
                    if (modalEl) WO.toggleModal(modalEl, false);
                } else {
                    if (typeof WO.showToastNotification === 'function') {
                        WO.showToastNotification(`⚠️ City "${query}" not found. Please check spelling.`);
                    }
                }
            } catch (err) {
                if (typeof WO.showToastNotification === 'function') {
                    WO.showToastNotification('⚠️ Could not resolve city location. Try again.');
                }
            } finally {
                if (wmSaveBtn) {
                    wmSaveBtn.disabled = false;
                    wmSaveBtn.textContent = 'Save';
                }
            }
        }

        if (wmSaveBtn) wmSaveBtn.addEventListener('click', saveCustomCity);
        if (wmCityInput) {
            wmCityInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    saveCustomCity();
                }
            });
        }

        // 7. Reset to Auto-IP
        if (wmResetBtn) {
            wmResetBtn.addEventListener('click', async () => {
                localStorage.removeItem(CUSTOM_LOC_KEY);
                await fetchWeather(true);
                if (typeof WO.showToastNotification === 'function') {
                    WO.showToastNotification('↺ Reset to automatic IP location.');
                }
                if (modalEl) WO.toggleModal(modalEl, false);
            });
        }

        // Sync with preferences change
        document.addEventListener('wo-preferences-changed', () => {
            if (document.documentElement.dataset.showWeather === 'false' || (WO.preferences && WO.preferences.showWeather === false)) {
                widgetEl.style.display = 'none';
            } else if (widgetEl.dataset.hasLoaded === 'true') {
                widgetEl.style.display = 'inline-flex';
            }
        });
    };

})(window.WO);
