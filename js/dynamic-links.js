// =============================================================================
// js/dynamic-links.js — Generic Dynamic URL Resolver & Stale-While-Revalidate Cache
// =============================================================================
// Reads a static sites.json manifest (hosted alongside the app or via raw GitHub),
// caches resolved canonical/redirected URLs in localStorage for instant 0ms clicks,
// and refreshes silently in the background.

(function (WO) {
    'use strict';

    WO.DYNAMIC_SITES_CACHE_KEY = 'wo_dynamic_sites_v1';
    WO.DYNAMIC_SITES_TTL_MS = 6 * 60 * 60 * 1000;      // Soft background refresh after 6h
    WO.DYNAMIC_SITES_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // Max stale age: 7 days
    WO.DYNAMIC_SITES_URL = window.WO_DYNAMIC_SITES_URL || './sites.json';

    const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

    let _aliasMap = Object.create(null);
    let _lastFetchedAt = 0;
    let _inFlightRefresh = null;

    function isSafeHttpUrl(value) {
        if (!value || typeof value !== 'string') return false;
        const trimmed = value.trim();
        if (!/^https?:\/\//i.test(trimmed)) return false;
        try {
            const parsed = new URL(trimmed);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
            return false;
        }
    }

    function normalizeHost(host) {
        return String(host || '').trim().toLowerCase().replace(/^www\./, '');
    }

    function normalizeAliasKeys(rawValue) {
        const keys = [];
        if (!rawValue || typeof rawValue !== 'string') return keys;
        const trimmed = rawValue.trim();
        if (!trimmed) return keys;

        keys.push(trimmed.toLowerCase());

        if (isSafeHttpUrl(trimmed)) {
            try {
                const parsed = new URL(trimmed);
                const host = normalizeHost(parsed.hostname);
                if (host) keys.push(host);
                keys.push(`${parsed.protocol}//${parsed.host}`.toLowerCase());

                // Also match Google search fallback URLs created for plain keyword bookmarks
                if ((host === 'google.com') && parsed.pathname === '/search') {
                    const q = (parsed.searchParams.get('q') || '').trim().toLowerCase();
                    if (q) {
                        keys.push(q);
                        const qHost = normalizeHost(q.replace(/^https?:\/\//i, '').split('/')[0]);
                        if (qHost) keys.push(qHost);
                    }
                }
            } catch {}
        } else {
            const cleaned = normalizeHost(trimmed.replace(/^https?:\/\//i, '').split('/')[0]);
            if (cleaned) keys.push(cleaned);
        }

        return keys;
    }

    function buildAliasIndex(payload) {
        const nextMap = Object.create(null);
        const sites = payload && typeof payload === 'object' ? payload.sites : null;
        if (!sites || typeof sites !== 'object' || Array.isArray(sites)) return nextMap;

        for (const siteId of Object.keys(sites)) {
            if (FORBIDDEN_KEYS.has(siteId)) continue;
            const entry = sites[siteId];
            if (!entry || typeof entry !== 'object') continue;

            const resolvedUrl = isSafeHttpUrl(entry.resolvedUrl) ? entry.resolvedUrl.trim() : null;
            if (!resolvedUrl) continue;

            const candidates = [siteId, entry.entryUrl];
            if (Array.isArray(entry.aliases)) {
                candidates.push(...entry.aliases);
            }

            for (const candidate of candidates) {
                for (const key of normalizeAliasKeys(candidate)) {
                    if (!FORBIDDEN_KEYS.has(key) && !Object.prototype.hasOwnProperty.call(nextMap, key)) {
                        nextMap[key] = resolvedUrl;
                    }
                }
            }
        }
        return nextMap;
    }

    function loadCachedPayload() {
        try {
            const raw = localStorage.getItem(WO.DYNAMIC_SITES_CACHE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return null;

            const savedAt = Number(parsed.savedAt) || 0;
            if (savedAt && (Date.now() - savedAt) > WO.DYNAMIC_SITES_MAX_AGE_MS) {
                return null;
            }
            return parsed;
        } catch {
            return null;
        }
    }

    function saveCachedPayload(data) {
        try {
            const record = {
                savedAt: Date.now(),
                updatedAt: data?.updatedAt || null,
                sites: (data && typeof data.sites === 'object' && !Array.isArray(data.sites)) ? data.sites : {}
            };
            localStorage.setItem(WO.DYNAMIC_SITES_CACHE_KEY, JSON.stringify(record));
            _lastFetchedAt = record.savedAt;
        } catch {}
    }

    function syncRenderedLinks() {
        try {
            document.querySelectorAll('.keyword-grid-preview-item, .top-hit-chip').forEach(el => {
                const baseTarget = el.dataset.targetUrl || el.getAttribute('href');
                if (!baseTarget || baseTarget === '#') return;
                const resolved = WO.resolveDynamicURL(baseTarget);
                if (resolved && el.getAttribute('href') !== resolved) {
                    el.setAttribute('href', resolved);
                }
            });
        } catch {}
    }

    // Hydrate synchronously from localStorage so first-paint hrefs & instant clicks work at 0ms
    const initialCache = loadCachedPayload();
    if (initialCache) {
        _aliasMap = buildAliasIndex(initialCache);
        _lastFetchedAt = Number(initialCache.savedAt) || 0;
    }

    WO.resolveDynamicURL = function (url) {
        if (!url || typeof url !== 'string') return url || '';
        const trimmed = url.trim();
        if (!trimmed) return '';

        const keys = normalizeAliasKeys(trimmed);
        for (const key of keys) {
            if (!FORBIDDEN_KEYS.has(key) && Object.prototype.hasOwnProperty.call(_aliasMap, key)) {
                return _aliasMap[key];
            }
        }
        return trimmed;
    };

    WO.refreshDynamicLinks = async function (force = false) {
        const age = Date.now() - _lastFetchedAt;
        if (!force && _lastFetchedAt > 0 && age < WO.DYNAMIC_SITES_TTL_MS) {
            return false;
        }
        if (_inFlightRefresh && !force) return _inFlightRefresh;

        _inFlightRefresh = (async () => {
            try {
                const res = await fetch(WO.DYNAMIC_SITES_URL, { cache: 'no-cache' });
                if (!res.ok) return false;
                const data = await res.json();
                if (!data || typeof data !== 'object' || Array.isArray(data)) return false;

                _aliasMap = buildAliasIndex(data);
                saveCachedPayload(data);
                syncRenderedLinks();
                return true;
            } catch {
                return false;
            } finally {
                _inFlightRefresh = null;
            }
        })();

        return _inFlightRefresh;
    };

    WO.initDynamicLinks = function () {
        // Stale-while-revalidate: delay slightly so critical first-paint work finishes first
        setTimeout(() => {
            WO.refreshDynamicLinks(false).catch(() => {});
        }, 300);
    };

})(window.WO);
