// =============================================================================
// js/firebase-sync.js — All Firestore / Local Backup / Real-Time Sync Logic
// =============================================================================

(function (WO) {

    // ─── Firestore Setup ──────────────────────────────────────────────────────
    const _isCloudSyncEnabled = () => Boolean(typeof window.firebaseModular !== 'undefined' && window.db);

    WO.firestoreFieldValue = {
        increment: (v) => _isCloudSyncEnabled() ? window.firebaseModular.increment(v) : v,
        delete:    () => _isCloudSyncEnabled() ? window.firebaseModular.deleteField() : undefined,
        serverTimestamp: () => _isCloudSyncEnabled() ? window.firebaseModular.serverTimestamp() : null
    };

    const _offline = () => ({
        set: async () => {},
        update: async () => {},
        get: async () => ({ exists: false, metadata: { fromCache: false }, data: () => null }),
        onSnapshot: () => () => {}
    });

    const _wrapSnap = (snap) => ({
        exists: typeof snap.exists === 'function' ? snap.exists() : snap.exists,
        data: typeof snap.data === 'function' ? snap.data.bind(snap) : () => snap.data,
        metadata: snap.metadata
    });

    const _makeRef = (col, docName) => {
        return {
            set: async (data, opts) => {
                if (!_isCloudSyncEnabled()) return;
                const dRef = window.firebaseModular.doc(window.db, col, docName);
                return window.firebaseModular.setDoc(dRef, data, opts);
            },
            update: async (data) => {
                if (!_isCloudSyncEnabled()) return;
                const dRef = window.firebaseModular.doc(window.db, col, docName);
                return window.firebaseModular.updateDoc(dRef, data);
            },
            get: async () => {
                if (!_isCloudSyncEnabled()) return _offline().get();
                const dRef = window.firebaseModular.doc(window.db, col, docName);
                const snap = await window.firebaseModular.getDoc(dRef);
                return _wrapSnap(snap);
            },
            onSnapshot: (cb, onError) => {
                if (!_isCloudSyncEnabled()) {
                    let active = true;
                    let unsub = null;
                    const checkInterval = setInterval(() => {
                        if (!active) { clearInterval(checkInterval); return; }
                        if (_isCloudSyncEnabled()) {
                            clearInterval(checkInterval);
                            const dRef = window.firebaseModular.doc(window.db, col, docName);
                            unsub = window.firebaseModular.onSnapshot(dRef, (snap) => cb(_wrapSnap(snap)), onError);
                        }
                    }, 50);
                    setTimeout(() => clearInterval(checkInterval), 15000);
                    return () => { active = false; clearInterval(checkInterval); if (unsub) unsub(); };
                }
                const dRef = window.firebaseModular.doc(window.db, col, docName);
                return window.firebaseModular.onSnapshot(dRef, (snap) => cb(_wrapSnap(snap)), onError);
            }
        };
    };

    WO.groupsRef        = _makeRef('sharedData', 'groups');
    WO.clickCountsRef   = _makeRef('sharedData', 'clickCounts');
    WO.descriptionsRef  = _makeRef('sharedData', 'keywordDescriptions');
    WO.keywordAddedAtRef= _makeRef('sharedData', 'keywordAddedAt');
    WO.deletedStatusRef = _makeRef('sharedData', 'keywordDeletedStatus');

    // One-time cleanup of old localStorage cache keys
    ['websiteorganiser_groups_cache','websiteorganiser_clicks_cache','websiteorganiser_keyword_added_at_cache']
        .forEach(k => { try { localStorage.removeItem(k); } catch(e) {} });

    // ─── Helpers ──────────────────────────────────────────────────────────────
    function shallowObjectChanged(oldObj, newObj) {
        if (oldObj === newObj) return false;
        const oldKeys = Object.keys(oldObj);
        const newKeys = Object.keys(newObj);
        if (oldKeys.length !== newKeys.length) return true;
        for (const k of newKeys) { if (oldObj[k] !== newObj[k]) return true; }
        return false;
    }

    function cloneForStorage(value, fallback) {
        try { return JSON.parse(JSON.stringify(value)); } catch { return fallback; }
    }
    WO.cloneForStorage = cloneForStorage;

    WO.createBookmarkId = function () {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
        return 'bm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    };

    function legacyBookmarkId(group, keyword, index) {
        const input = `${group.name || ''}\u0000${keyword || ''}\u0000${index}`;
        let hash = 2166136261;
        for (let i = 0; i < input.length; i++) { hash ^= input.charCodeAt(i); hash = Math.imul(hash, 16777619); }
        return 'legacy_' + (hash >>> 0).toString(36);
    }

    // Keep the public data shape backward-compatible while giving every bookmark
    // an identity that survives renames, moves, imports and reordering.
    WO.ensureStableBookmarkIds = function (groups = WO.groups) {
        let changed = false;
        const allSeen = new Set();
        (Array.isArray(groups) ? groups : []).forEach(group => {
            if (!Array.isArray(group.keywords)) group.keywords = [];
            if (!Array.isArray(group.keywordIds)) { group.keywordIds = []; changed = true; }
            while (group.keywordIds.length < group.keywords.length) {
                const i = group.keywordIds.length;
                group.keywordIds.push(legacyBookmarkId(group, group.keywords[i], i)); changed = true;
            }
            if (group.keywordIds.length > group.keywords.length) { group.keywordIds.length = group.keywords.length; changed = true; }
            group.keywordIds = group.keywordIds.map((id, index) => {
                if (typeof id !== 'string' || !id || allSeen.has(id)) {
                    changed = true; id = legacyBookmarkId(group, group.keywords[index], index);
                    while (allSeen.has(id)) id = WO.createBookmarkId();
                }
                allSeen.add(id); return id;
            });
            if (!Array.isArray(group.trash)) { group.trash = []; changed = true; }
            if (!group.keywordTags || typeof group.keywordTags !== 'object' || Array.isArray(group.keywordTags)) { group.keywordTags = {}; changed = true; }
        });
        return changed;
    };

    WO.getBookmarkId = function (groupOrIndex, keywordIndex) {
        const group = typeof groupOrIndex === 'number' ? WO.groups[groupOrIndex] : groupOrIndex;
        return group && Array.isArray(group.keywordIds) ? group.keywordIds[keywordIndex] : null;
    };

    WO.getBookmarkMetadataKey = function (groupIndex, keywordIndex, keyword) {
        return WO.getBookmarkId(groupIndex, keywordIndex) || WO.getKeywordEncodedKey(keyword);
    };
    WO.getBookmarkMetadata = function (store, groupIndex, keywordIndex, keyword, fallback) {
        const id = WO.getBookmarkMetadataKey(groupIndex, keywordIndex, keyword);
        if (store && id && store[id] !== undefined && store[id] !== '') return store[id];
        const legacy = WO.getKeywordEncodedKey(keyword);
        if (store && legacy && store[legacy] !== undefined && store[legacy] !== '') return store[legacy];
        if (store && keyword && store[keyword] !== undefined && store[keyword] !== '') return store[keyword];

        // Fallback to default descriptions if this is keywordDescriptions
        if (store === WO.keywordDescriptions && WO.DEFAULT_KEYWORD_DESCRIPTIONS) {
            if (id && WO.DEFAULT_KEYWORD_DESCRIPTIONS[id]) return WO.DEFAULT_KEYWORD_DESCRIPTIONS[id];
            if (legacy && WO.DEFAULT_KEYWORD_DESCRIPTIONS[legacy]) return WO.DEFAULT_KEYWORD_DESCRIPTIONS[legacy];
            if (keyword && WO.DEFAULT_KEYWORD_DESCRIPTIONS[keyword]) return WO.DEFAULT_KEYWORD_DESCRIPTIONS[keyword];
        }

        return fallback;
    };

    WO.getBookmarkClickCount = function (groupIndex, keywordIndex, keyword) {
        if (!keyword && groupIndex != null && keywordIndex != null && WO.groups[groupIndex]) {
            keyword = WO.groups[groupIndex].keywords[keywordIndex];
        }
        if (!keyword) return 0;
        const group = typeof groupIndex === 'number' ? WO.groups[groupIndex] : groupIndex;
        const id = (group && typeof keywordIndex === 'number') ? WO.getBookmarkId(group, keywordIndex) : null;
        const legacy = WO.getKeywordEncodedKey(keyword);

        const store = WO.globalClickCounts;
        const countLegacy = (store && legacy && store[legacy] !== undefined) ? (Number(store[legacy]) || 0) : null;
        const countId = (store && id && store[id] !== undefined) ? (Number(store[id]) || 0) : null;

        let defaultCount = 0;
        if (WO.DEFAULT_CLICK_COUNTS && legacy && WO.DEFAULT_CLICK_COUNTS[legacy] !== undefined) {
            defaultCount = Number(WO.DEFAULT_CLICK_COUNTS[legacy]) || 0;
        }

        if (countId === null && countLegacy === null) {
            return defaultCount;
        }
        if (countId !== null && countLegacy === null) {
            return Math.max(countId, defaultCount);
        }
        if (countId === null && countLegacy !== null) {
            return Math.max(countLegacy, defaultCount);
        }

        return Math.max(countId, countLegacy, defaultCount);
    };

    WO.migrateMetadataToStableIds = function () {
        WO.ensureStableBookmarkIds();
        if (WO.DEFAULT_CLICK_COUNTS && (!WO.globalClickCounts || Object.keys(WO.globalClickCounts).length === 0)) {
            WO.globalClickCounts = JSON.parse(JSON.stringify(WO.DEFAULT_CLICK_COUNTS));
        }
        if (WO.DEFAULT_KEYWORD_DESCRIPTIONS && (!WO.keywordDescriptions || Object.keys(WO.keywordDescriptions).length === 0)) {
            WO.keywordDescriptions = JSON.parse(JSON.stringify(WO.DEFAULT_KEYWORD_DESCRIPTIONS));
        }
        WO.groups.forEach((group, gi) => (group.keywords || []).forEach((keyword, ki) => {
            const id = WO.getBookmarkId(group, ki);
            const legacy = WO.getKeywordEncodedKey(keyword);

            if (id && legacy && id !== legacy && WO.globalClickCounts) {
                const legacyVal = WO.globalClickCounts[legacy];
                const idVal = WO.globalClickCounts[id];
                const hasLegacy = legacyVal !== undefined && Number.isFinite(Number(legacyVal));
                const hasId = idVal !== undefined && Number.isFinite(Number(idVal));

                if (hasLegacy && !hasId) {
                    WO.globalClickCounts[id] = Number(legacyVal) || 0;
                } else if (!hasLegacy && hasId) {
                    WO.globalClickCounts[legacy] = Number(idVal) || 0;
                } else if (hasLegacy && hasId) {
                    const lNum = Number(legacyVal) || 0;
                    const iNum = Number(idVal) || 0;
                    const maxVal = Math.max(lNum, iNum);
                    WO.globalClickCounts[id] = maxVal;
                    WO.globalClickCounts[legacy] = maxVal;
                } else if (WO.DEFAULT_CLICK_COUNTS && WO.DEFAULT_CLICK_COUNTS[legacy] !== undefined) {
                    const def = Number(WO.DEFAULT_CLICK_COUNTS[legacy]) || 0;
                    WO.globalClickCounts[id] = def;
                    WO.globalClickCounts[legacy] = def;
                }
            } else if (id && legacy && id === legacy && WO.globalClickCounts) {
                if (WO.globalClickCounts[id] === undefined && WO.DEFAULT_CLICK_COUNTS && WO.DEFAULT_CLICK_COUNTS[id] !== undefined) {
                    WO.globalClickCounts[id] = Number(WO.DEFAULT_CLICK_COUNTS[id]) || 0;
                }
            }

            if (WO.keywordDescriptions) {
                const curIdDesc = id ? WO.keywordDescriptions[id] : undefined;
                const curLegDesc = legacy ? WO.keywordDescriptions[legacy] : undefined;
                const curRawDesc = keyword ? WO.keywordDescriptions[keyword] : undefined;
                const defDesc = (WO.DEFAULT_KEYWORD_DESCRIPTIONS && (
                    (id && WO.DEFAULT_KEYWORD_DESCRIPTIONS[id]) ||
                    (legacy && WO.DEFAULT_KEYWORD_DESCRIPTIONS[legacy]) ||
                    (keyword && WO.DEFAULT_KEYWORD_DESCRIPTIONS[keyword])
                )) || '';

                const resolvedDesc = (curIdDesc && String(curIdDesc).trim()) ||
                                     (curLegDesc && String(curLegDesc).trim()) ||
                                     (curRawDesc && String(curRawDesc).trim()) ||
                                     defDesc;

                if (resolvedDesc) {
                    if (id && (!WO.keywordDescriptions[id] || !String(WO.keywordDescriptions[id]).trim())) {
                        WO.keywordDescriptions[id] = resolvedDesc;
                    }
                    if (legacy && (!WO.keywordDescriptions[legacy] || !String(WO.keywordDescriptions[legacy]).trim())) {
                        WO.keywordDescriptions[legacy] = resolvedDesc;
                    }
                }
            }

            [[WO.keywordAddedAt, null], [WO.keywordDeletedStatus, false]].forEach(([store]) => {
                if (id && store[id] === undefined && store[legacy] !== undefined) store[id] = store[legacy];
            });
        }));
    };

    WO.loadLocalUsage = function () {
        try { const data = JSON.parse(localStorage.getItem(WO.LOCAL_USAGE_KEY) || '{}'); return data && typeof data === 'object' && !Array.isArray(data) ? data : {}; }
        catch { return {}; }
    };
    WO.saveLocalUsage = function () { try { localStorage.setItem(WO.LOCAL_USAGE_KEY, JSON.stringify(WO.localClickCounts)); } catch {} };
    WO.localClickCounts = WO.loadLocalUsage();

    WO.setSyncStatus = function (status, error) {
        WO.syncStatus = status;
        WO.lastSyncError = error || null;
        WO.pendingSync = status !== 'saved';
        const el = document.getElementById('sync-status');
        if (!el) return;
        const labels = { saved: 'Saved', pending: 'Pending sync', error: 'Sync failed — Retry' };
        el.className = 'sync-status sync-status--' + status;
        const label = labels[status] || labels.error;
        const text = el.querySelector('.sync-status-text');
        if (text) text.textContent = label;
        el.title = status === 'error' ? ((error && error.message) || 'Cloud sync failed. Click to retry.') : label;
        el.disabled = status === 'pending';
    };

    // ─── Keyword Encoding ─────────────────────────────────────────────────────
    // Memoize encoded keys — encodeURIComponent called many times per render for the same keyword
    const _encodedKeyCache = new Map();
    WO.getKeywordEncodedKey = function (keyword) {
        if (_encodedKeyCache.has(keyword)) return _encodedKeyCache.get(keyword);
        const encoded = encodeURIComponent(keyword).replace(/\./g, '%2E');
        if (_encodedKeyCache.size >= 500) _encodedKeyCache.clear(); // simple memory cap
        _encodedKeyCache.set(keyword, encoded);
        return encoded;
    };

    // ─── Local Backup ─────────────────────────────────────────────────────────
    WO.loadLocalDataBackup = function () {
        try {
            const raw = localStorage.getItem(WO.LOCAL_BACKUP_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.groups)) return null;
            return parsed;
        } catch { return null; }
    };

    // Debounced local backup — avoids repeated synchronous JSON.stringify on rapid events
    let _localBackupTimer = null;
    const _doSaveLocalDataBackup = function () {
        try {
            localStorage.setItem(WO.LOCAL_BACKUP_KEY, JSON.stringify({
                version: 2,
                savedAt: Date.now(),
                initialized: true,
                groups:              cloneForStorage(WO.groups, []),
                globalClickCounts:   cloneForStorage(WO.globalClickCounts, {}),
                keywordDescriptions: cloneForStorage(WO.keywordDescriptions, {}),
                keywordAddedAt:      cloneForStorage(WO.keywordAddedAt, {}),
                keywordDeletedStatus: cloneForStorage(WO.keywordDeletedStatus, {})
            }));
        } catch (e) { console.warn('Failed to save local backup:', e); }
    };
    WO.saveLocalDataBackup = function () {
        clearTimeout(_localBackupTimer);
        _localBackupTimer = setTimeout(_doSaveLocalDataBackup, 500);
    };
    WO.saveLocalDataBackupNow = _doSaveLocalDataBackup; // synchronous version for critical paths

    WO.applyLocalDataBackup = function (backup, recordBaseline = true) {
        if (!backup || !Array.isArray(backup.groups)) return false;
        const backupGroups = cloneForStorage(backup.groups, []);
        backupGroups.forEach(g => { if (g.clickCounts) delete g.clickCounts; if (!Array.isArray(g.keywords)) g.keywords = []; });
        const validGroups = backupGroups.filter(g => g && typeof g.name === 'string' && Array.isArray(g.keywords));
        if (backupGroups.length && !validGroups.length) return false;
        WO.groups = validGroups;
        if (recordBaseline) lastPresentedGroups = cloneForStorage(WO.groups, []);
        if (backup.globalClickCounts)   WO.globalClickCounts   = cloneForStorage(backup.globalClickCounts, {});
        if (backup.keywordDescriptions) WO.keywordDescriptions = cloneForStorage(backup.keywordDescriptions, {});
        if (backup.keywordAddedAt)      WO.keywordAddedAt      = cloneForStorage(backup.keywordAddedAt, {});
        if (backup.keywordDeletedStatus) WO.keywordDeletedStatus = cloneForStorage(backup.keywordDeletedStatus, {});
        WO.migrateMetadataToStableIds();
        return true;
    };

    // ─── Local Group Order ────────────────────────────────────────────────────
    function normalizeOrderKey(name) { return (name || '').trim().toLowerCase(); }
    WO.normalizeOrderKey = normalizeOrderKey;

    WO.loadLocalGroupOrder = function () {
        try {
            const s = localStorage.getItem(WO.LOCAL_GROUP_ORDER_KEY);
            if (!s) return [];
            const p = JSON.parse(s);
            return Array.isArray(p) ? p.filter(i => typeof i === 'string' && i.trim()) : [];
        } catch { return []; }
    };

    WO.LOCAL_KEYWORD_ORDER_KEY = 'wo-local-keyword-order';

    WO.loadLocalKeywordOrder = function () {
        try {
            const s = localStorage.getItem(WO.LOCAL_KEYWORD_ORDER_KEY);
            WO.localKeywordOrder = s ? JSON.parse(s) : {};
        } catch { WO.localKeywordOrder = {}; }
        return WO.localKeywordOrder;
    };

    WO.saveLocalKeywordOrder = function () {
        try { localStorage.setItem(WO.LOCAL_KEYWORD_ORDER_KEY, JSON.stringify(WO.localKeywordOrder || {})); } catch {}
    };

    WO.resetLocalGroupOrder = function () {
        WO.localGroupOrder = [];
        WO.localKeywordOrder = {};
        try { localStorage.removeItem(WO.LOCAL_GROUP_ORDER_KEY); } catch {}
        try { localStorage.removeItem(WO.LOCAL_KEYWORD_ORDER_KEY); } catch {}
        if (typeof WO.renderGroups === 'function') WO.renderGroups();
    };

    WO.loadLocalKeywordOrder();

    WO.saveLocalGroupOrder = function (order = WO.localGroupOrder) {
        try { localStorage.setItem(WO.LOCAL_GROUP_ORDER_KEY, JSON.stringify(order)); } catch {}
    };

    WO.getOrderedGroupEntries = function () {
        const entries = WO.groups.map((group, originalIndex) => ({
            group, originalIndex, orderKey: normalizeOrderKey(group.name)
        }));
        // Device-only isolation: Only apply custom local order if the user explicitly enabled it
        if (!WO.preferences || !WO.preferences.enableCardReorder) {
            return entries;
        }
        const byKey = new Map();
        entries.forEach(e => { if (!byKey.has(e.orderKey)) byKey.set(e.orderKey, e); });
        const ordered = [];
        const seen = new Set();
        WO.localGroupOrder.forEach(storedName => {
            const key = normalizeOrderKey(storedName);
            const e = byKey.get(key);
            if (e && !seen.has(key)) { ordered.push(e); seen.add(key); }
        });
        entries.forEach(e => { if (!seen.has(e.orderKey)) { ordered.push(e); seen.add(e.orderKey); } });
        const nextOrder = ordered.map(e => e.group.name);
        if (JSON.stringify(nextOrder) !== JSON.stringify(WO.localGroupOrder)) {
            WO.localGroupOrder = nextOrder;
            WO.saveLocalGroupOrder();
        }
        return ordered;
    };

    WO.renameLocalGroupOrder = function (oldName, newName) {
        const oldKey = normalizeOrderKey(oldName);
        const newKey = normalizeOrderKey(newName);
        if (!oldKey || !newKey) return;
        const next = [];
        let replaced = false;
        WO.localGroupOrder.forEach(storedName => {
            const k = normalizeOrderKey(storedName);
            if (k === oldKey) { if (!replaced) { next.push(newName); replaced = true; } }
            else if (k !== newKey) { next.push(storedName); }
        });
        if (!replaced) next.push(newName);
        WO.localGroupOrder = next;
        WO.saveLocalGroupOrder();
    };

    WO.removeLocalGroupOrder = function (groupName) {
        const key = normalizeOrderKey(groupName);
        if (!key) return;
        WO.localGroupOrder = WO.localGroupOrder.filter(n => normalizeOrderKey(n) !== key);
        WO.saveLocalGroupOrder();
    };

    WO.moveLocalGroupOrder = function (draggedName, targetName) {
        const dk = normalizeOrderKey(draggedName);
        const tk = normalizeOrderKey(targetName);
        if (!dk || !tk || dk === tk) return false;
        const names = WO.getOrderedGroupEntries().map(e => e.group.name);
        const di = names.findIndex(n => normalizeOrderKey(n) === dk);
        const ti = names.findIndex(n => normalizeOrderKey(n) === tk);
        if (di === -1 || ti === -1) return false;
        const [moved] = names.splice(di, 1);
        names.splice(di < ti ? ti - 1 : ti, 0, moved);
        WO.localGroupOrder = names;
        WO.saveLocalGroupOrder();
        return true;
    };

    // ─── Firestore Save / Load ────────────────────────────────────────────────
    const pendingPrefix = 'wo_pending_change_';
    const pendingChanges = new Map();
    const persistedChanges = new Set();
    let lastPresentedGroups = null;
    let missingCloudGroups = false;
    let flushPromise = null;

    function readPendingChanges() {
        try {
            for (const key of persistedChanges) {
                if (localStorage.getItem(key) !== null) continue;
                pendingChanges.delete(key);
                persistedChanges.delete(key);
            }
            for (const key of Object.keys(localStorage)) {
                if (!key.startsWith(pendingPrefix) || pendingChanges.has(key)) continue;
                try {
                    const change = JSON.parse(localStorage.getItem(key));
                    if (change?.type) {
                        pendingChanges.set(key, change);
                        persistedChanges.add(key);
                    }
                } catch {}
            }
        } catch {}
    }
    readPendingChanges();
    window.addEventListener('storage', event => {
        if (event.key?.startsWith(pendingPrefix)) readPendingChanges();
    });

    function enqueueChange(change) {
        const key = pendingPrefix + WO.createBookmarkId();
        change.createdAt = performance.timeOrigin + performance.now();
        pendingChanges.set(key, change);
        try {
            localStorage.setItem(key, JSON.stringify(change));
            persistedChanges.add(key);
        } catch {}
        WO.saveLocalDataBackupNow();
        WO.setSyncStatus('pending');
    }

    function orderedChanges() {
        return [...pendingChanges].sort((a, b) => a[1].createdAt - b[1].createdAt);
    }

    function applyContribution(groups, change) {
        const index = groups.findIndex(group => normalizeOrderKey(group.name) === normalizeOrderKey(change.groupName));
        if (change.type === 'group') {
            if (index >= 0) return null;
            groups.push({ name: change.groupName, keywords: [], keywordIds: [], keywordTags: {}, trash: [] });
            return -1;
        }

        const normalizeKeyword = keyword => keyword.trim().toLowerCase().replace(/^https?:\/\//, '')
            .replace(/^www\./, '').replace(/\/$/, '');
        const target = normalizeKeyword(change.keyword);
        if (groups.some(group => group.keywords.some(keyword => normalizeKeyword(keyword) === target))) return null;
        if (index === -1) throw new Error('The destination group was removed. Your change is still saved on this device.');
        groups[index].keywords.push(change.keyword);
        return index;
    }

    const metadataFields = {
        clickCounts: 'globalClickCounts',
        keywordDescriptions: 'keywordDescriptions',
        keywordAddedAt: 'keywordAddedAt',
        keywordDeletedStatus: 'keywordDeletedStatus'
    };

    function overlayPendingMetadata() {
        for (const [, change] of orderedChanges()) {
            if (change.type === 'comment') {
                Object.assign(WO.keywordDescriptions, change.fields);
            } else if (change.type === 'bookmark') {
                const key = WO.getKeywordEncodedKey(change.keyword);
                WO.keywordAddedAt[key] = change.addedAt;
                if (change.description) WO.keywordDescriptions[key] = change.description;
            } else if (change.type === 'deletion-status') {
                if (change.isDeleted) WO.keywordDeletedStatus[change.key] = true;
                else delete WO.keywordDeletedStatus[change.key];
            } else if (change.metadata) {
                for (const [document, property] of Object.entries(metadataFields)) {
                    WO[property] = cloneForStorage(change.metadata[document], {});
                }
            }
        }
    }

    function displayCloudGroups(rawGroups) {
        let groups = cloneForStorage(rawGroups, []);
        for (const [, change] of orderedChanges()) {
            if (change.type === 'replace') {
                groups = cloneForStorage(change.data, []);
            } else if (change.type === 'group' || change.type === 'bookmark') {
                try { applyContribution(groups, change); }
                catch { return false; } // The device copy still has the original destination.
            }
        }
        groups.forEach(group => { delete group.clickCounts; });
        const previous = JSON.stringify(WO.groups);
        WO.groups = groups;
        overlayPendingMetadata();
        WO.migrateMetadataToStableIds();
        lastPresentedGroups = cloneForStorage(WO.groups, []);
        return previous !== JSON.stringify(WO.groups);
    }

    function comparableGroups(data) {
        const groups = cloneForStorage(data, []);
        groups.forEach(group => { delete group.clickCounts; });
        WO.ensureStableBookmarkIds(groups);
        return JSON.stringify(groups, (_, value) => {
            if (!value || Array.isArray(value) || typeof value !== 'object') return value;
            return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
        });
    }

    function mergeAdminGroups(shared, change) {
        if (!Array.isArray(shared)) return change.data;
        if (comparableGroups(shared) === comparableGroups(change.base)) return change.data;

        const byName = groups => new Map(groups.map(group => [normalizeOrderKey(group.name), group]));
        const sameGroup = (first, second) => first === second ||
            (first && second && comparableGroups([first]) === comparableGroups([second]));
        const base = byName(change.base);
        const local = byName(change.data);
        const remote = byName(shared);

        for (const name of new Set([...base.keys(), ...local.keys()])) {
            const original = base.get(name);
            const edited = local.get(name);
            const current = remote.get(name);
            if (sameGroup(edited, original) || sameGroup(edited, current)) continue;
            if (!sameGroup(current, original)) {
                throw new Error('This group changed on another device. Your edit is still saved here.');
            }
            if (edited) remote.set(name, edited);
            else remote.delete(name);
        }
        const order = new Set([...local.keys(), ...remote.keys()]);
        return [...order].filter(name => remote.has(name)).map(name => remote.get(name));
    }

    async function writePendingChanges() {
        const firebase = window.firebaseModular;
        const runTransaction = firebase.runTransaction ||
            (await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js')).runTransaction;
        const groupsRef = firebase.doc(window.db, 'sharedData', 'groups');
        const metadataRef = name => firebase.doc(window.db, 'sharedData', name);
        let updatedGroups;

        if (missingCloudGroups && WO.adminLoggedIn) {
            const defaults = cloneForStorage(WO.DEFAULT_GROUPS, []);
            WO.ensureStableBookmarkIds(defaults);
            await runTransaction(window.db, async transaction => {
                const snapshot = await transaction.get(groupsRef);
                if (!snapshot.exists()) transaction.set(groupsRef, { data: defaults, updatedAt: firebase.serverTimestamp() });
            });
            missingCloudGroups = false;
        }

        while (pendingChanges.size) {
            const nextChange = orderedChanges()[0];
            const [key, change] = nextChange;
            if ((change.type === 'replace' || change.type === 'deletion-status') && !WO.adminLoggedIn) break;

            const writtenGroups = await runTransaction(window.db, async transaction => {
                if (change.type === 'comment') {
                    transaction.set(metadataRef('keywordDescriptions'), change.fields, { merge: true });
                    return null;
                }
                if (change.type === 'deletion-status') {
                    transaction.set(metadataRef('keywordDeletedStatus'),
                        { [change.key]: change.isDeleted ? true : firebase.deleteField() }, { merge: true });
                    return null;
                }
                const snapshot = await transaction.get(groupsRef);
                const data = snapshot.exists() ? snapshot.data().data : null;
                if (change.type === 'replace') {
                    const merged = mergeAdminGroups(data, change);
                    transaction.set(groupsRef, { data: merged, updatedAt: firebase.serverTimestamp() });
                    for (const [name, fields] of Object.entries(change.metadata || {})) {
                        transaction.set(metadataRef(name), fields);
                    }
                    return merged;
                }
                if (!Array.isArray(data)) throw new Error('The shared bookmark list has not been initialized yet.');
                const index = applyContribution(data, change);
                if (index === null) return data;
                transaction.set(groupsRef, {
                    data, updatedAt: firebase.serverTimestamp(), contributionIndex: index
                }, { merge: true });
                if (change.type === 'bookmark') {
                    const group = data[index];
                    const id = legacyBookmarkId(group, change.keyword, group.keywords.length - 1);
                    const name = WO.getKeywordEncodedKey(change.keyword);
                    const useLegacyKey = name.length <= 1500 && !/^__.*__$/.test(name);
                    const added = useLegacyKey ? { [id]: change.addedAt, [name]: change.addedAt } : { [id]: change.addedAt };
                    transaction.set(metadataRef('keywordAddedAt'), added, { merge: true });
                    if (change.description) {
                        const comment = useLegacyKey ? { [id]: change.description, [name]: change.description } : { [id]: change.description };
                        transaction.set(metadataRef('keywordDescriptions'), comment, { merge: true });
                    }
                }
                return data;
            });

            if (writtenGroups) {
                // Keep local metadata until the Firestore metadata listeners receive the committed values.
                overlayPendingMetadata();
                updatedGroups = writtenGroups;
            }
            pendingChanges.delete(key);
            try { localStorage.removeItem(key); } catch {}
            persistedChanges.delete(key);
        }
        if (updatedGroups && displayCloudGroups(updatedGroups)) WO.debouncedSnapshotRender();
        WO.saveLocalDataBackupNow();
    }

    WO.syncPendingChanges = function () {
        if (flushPromise) return flushPromise;
        if (!pendingChanges.size && !(missingCloudGroups && WO.adminLoggedIn)) return Promise.resolve(true);
        if (!_isCloudSyncEnabled() || navigator.onLine === false) {
            WO.setSyncStatus('pending');
            return Promise.resolve(false);
        }
        WO.setSyncStatus('pending');
        WO.isSavingGroups = true;
        const flush = () => {
            readPendingChanges();
            if (pendingChanges.size || (missingCloudGroups && WO.adminLoggedIn)) return writePendingChanges();
        };
        const write = navigator.locks
            ? navigator.locks.request('websiteorganiser-sync', flush)
            : Promise.resolve().then(flush);
        flushPromise = write.then(() => {
            WO.setSyncStatus(pendingChanges.size ? 'pending' : 'saved');
            return !pendingChanges.size;
        }, error => {
            console.warn('Cloud sync deferred:', error);
            WO.setSyncStatus('error', error);
            const message = error.code ? 'Saved on this device. Cloud sync is pending.' : error.message;
            window.showToast?.(message, 5000, 'Retry', () => WO.syncPendingChanges().catch(() => {}));
            throw error;
        }).finally(() => {
            WO.isSavingGroups = false;
            flushPromise = null;
        });
        return flushPromise;
    };

    WO.syncAndSaveGroups = function (contribution, { includeMetadata = false } = {}) {
        WO.ensureStableBookmarkIds();
        const groups = cloneForStorage(WO.groups, []);
        const change = contribution || { type: 'replace', base: lastPresentedGroups || WO.DEFAULT_GROUPS, data: groups };
        if (includeMetadata) {
            change.metadata = Object.fromEntries(Object.entries(metadataFields).map(([doc, property]) =>
                [doc, cloneForStorage(WO[property], {})]));
        }
        enqueueChange(change);
        lastPresentedGroups = groups;
        return WO.syncPendingChanges();
    };

    WO.loadGroups = async function () {
        try {
            const [groupsDoc, clicksDoc, descriptionsDoc, addedAtDoc, deletedStatusDoc] = await Promise.all([
                WO.groupsRef.get(), WO.clickCountsRef.get(), WO.descriptionsRef.get(), WO.keywordAddedAtRef.get(), WO.deletedStatusRef.get()
            ]);
            let changed = false;
            if (clicksDoc.exists) {
                const n = clicksDoc.data() || {};
                if (shallowObjectChanged(WO.globalClickCounts, n)) { WO.globalClickCounts = n; changed = true; }
                WO.migrateMetadataToStableIds();
            }
            if (descriptionsDoc.exists) {
                const n = descriptionsDoc.data() || {};
                if (shallowObjectChanged(WO.keywordDescriptions, n)) { WO.keywordDescriptions = n; changed = true; }
                WO.migrateMetadataToStableIds();
            }
            if (addedAtDoc.exists) {
                const n = addedAtDoc.data() || {};
                if (shallowObjectChanged(WO.keywordAddedAt, n)) { WO.keywordAddedAt = n; changed = true; }
            }
            if (deletedStatusDoc.exists) {
                const n = deletedStatusDoc.data() || {};
                if (shallowObjectChanged(WO.keywordDeletedStatus, n)) { WO.keywordDeletedStatus = n; changed = true; }
            }
            if (groupsDoc.exists && Array.isArray(groupsDoc.data().data)) {
                missingCloudGroups = false;
                changed = displayCloudGroups(groupsDoc.data().data) || changed;
            } else if (WO.groups.length === 0 && !WO.loadLocalDataBackup()) {
                WO.groups = cloneForStorage(WO.DEFAULT_GROUPS, []);
                changed = true;
            }
            if (!groupsDoc.exists && groupsDoc.metadata?.fromCache === false && _isCloudSyncEnabled()) {
                missingCloudGroups = true;
            }
            overlayPendingMetadata();
            WO.syncPendingChanges().catch(() => {});
            WO.saveLocalDataBackup();
            return changed;
        } catch (error) {
            console.error('Error loading groups:', error);
            const backup = WO.loadLocalDataBackup();
            if (WO.applyLocalDataBackup(backup)) return true;
            if (WO.groups.length === 0) {
                WO.groups = JSON.parse(JSON.stringify(WO.DEFAULT_GROUPS || []));
                if (WO.DEFAULT_CLICK_COUNTS && Object.keys(WO.globalClickCounts).length === 0) {
                    WO.globalClickCounts = JSON.parse(JSON.stringify(WO.DEFAULT_CLICK_COUNTS));
                }
                if (WO.DEFAULT_KEYWORD_DESCRIPTIONS && Object.keys(WO.keywordDescriptions).length === 0) {
                    WO.keywordDescriptions = JSON.parse(JSON.stringify(WO.DEFAULT_KEYWORD_DESCRIPTIONS));
                }
                if (WO.DEFAULT_KEYWORD_ADDED_AT && Object.keys(WO.keywordAddedAt).length === 0) {
                    WO.keywordAddedAt = JSON.parse(JSON.stringify(WO.DEFAULT_KEYWORD_ADDED_AT));
                }
            }
            return false;
        }
    };

    // ─── Real-Time Snapshot Listeners ─────────────────────────────────────────
    let _snapshotRenderTimer = null;
    WO.debouncedSnapshotRender = function () {
        if (_snapshotRenderTimer) clearTimeout(_snapshotRenderTimer);
        _snapshotRenderTimer = setTimeout(() => {
            _snapshotRenderTimer = null;
            if (!WO.draggedKeywordData && WO.draggedItemIndex === null && !document.body.classList.contains('is-zooming')) {
                WO.renderGroups();
            }
        }, 100);
    };

    WO.setupRealtimeSync = function () {
        if (WO.realtimeSyncActive) return;
        WO.realtimeSyncActive = true;

        let firstGroupsSnapshot = true;
        WO.groupsRef.onSnapshot((doc) => {
            if (doc.exists && Array.isArray(doc.data().data)) {
                missingCloudGroups = false;
                if (displayCloudGroups(doc.data().data)) WO.debouncedSnapshotRender();
                WO.saveLocalDataBackup();
            } else if (!doc.metadata?.fromCache) {
                missingCloudGroups = true;
            }
            if (firstGroupsSnapshot && !doc.metadata?.fromCache) {
                firstGroupsSnapshot = false;
                WO.syncPendingChanges().catch(() => {});
            }
        }, (e) => console.warn('Groups snapshot error:', e));

        WO.clickCountsRef.onSnapshot((doc) => {
            if (doc.exists) {
                const n = doc.data() || {};
                if (shallowObjectChanged(WO.globalClickCounts, n)) {
                    WO.globalClickCounts = n;
                    overlayPendingMetadata();
                    WO.migrateMetadataToStableIds();
                    WO.saveLocalDataBackup();
                    WO.debouncedSnapshotRender();
                }
            }
        }, (e) => console.warn('Click counts snapshot error:', e));

        WO.descriptionsRef.onSnapshot((doc) => {
            if (doc.exists) {
                const n = doc.data() || {};
                if (shallowObjectChanged(WO.keywordDescriptions, n)) {
                    WO.keywordDescriptions = n;
                    overlayPendingMetadata();
                    WO.migrateMetadataToStableIds();
                    WO.saveLocalDataBackup();
                    WO.debouncedSnapshotRender();
                }
            }
        }, (e) => console.warn('Descriptions snapshot error:', e));

        WO.keywordAddedAtRef.onSnapshot((doc) => {
            if (doc.exists) {
                const n = doc.data() || {};
            if (shallowObjectChanged(WO.keywordAddedAt, n)) { WO.keywordAddedAt = n; overlayPendingMetadata(); WO.saveLocalDataBackup(); WO.debouncedSnapshotRender(); }
            }
        }, (e) => console.warn('AddedAt snapshot error:', e));

        WO.deletedStatusRef.onSnapshot((doc) => {
            if (doc.exists) {
                const n = doc.data() || {};
            if (shallowObjectChanged(WO.keywordDeletedStatus, n)) { WO.keywordDeletedStatus = n; overlayPendingMetadata(); WO.saveLocalDataBackup(); WO.debouncedSnapshotRender(); }
            }
        }, (e) => console.warn('DeletedStatus snapshot error:', e));
    };

    // ─── Keyword Metadata Helpers ─────────────────────────────────────────────
    WO.getKeywordAddedTimestamp = function (keyword, metadataKey) {
        if (!keyword) return null;
        let v = null;
        if (metadataKey && WO.keywordAddedAt) {
            v = WO.keywordAddedAt[metadataKey];
        }
        if (v == null && WO.keywordAddedAt) {
            v = WO.keywordAddedAt[WO.getKeywordEncodedKey(keyword)];
        }
        if (v == null) return null;
        const t = typeof v === 'string' ? Date.parse(v) : Number(v);
        return Number.isFinite(t) ? t : null;
    };

    WO.isKeywordNew = function (keyword, metadataKey) {
        const t = WO.getKeywordAddedTimestamp(keyword, metadataKey);
        return t !== null && (Date.now() - t) <= WO.NEW_BADGE_DURATION_MS;
    };

    WO.saveKeywordDescription = async function (keyword, description, metadataKey) {
        if (!keyword) return;
        const legacyKey = WO.getKeywordEncodedKey(keyword);
        const ek = metadataKey || legacyKey;
        WO.keywordDescriptions[ek] = description;
        if (legacyKey && legacyKey !== ek) {
            WO.keywordDescriptions[legacyKey] = description;
        }
        const fields = { [ek]: description };
        if (legacyKey && legacyKey !== ek && legacyKey.length <= 1500 && !/^__.*__$/.test(legacyKey)) {
            fields[legacyKey] = description;
        }
        enqueueChange({ type: 'comment', fields });
        await WO.syncPendingChanges().catch(() => {});

    };

    WO.saveKeywordDeletedStatus = async function (keyword, isDeleted, metadataKey) {
        if (!keyword || !WO.adminLoggedIn) return;
        const ek = metadataKey || WO.getKeywordEncodedKey(keyword);
        if (isDeleted) {
            WO.keywordDeletedStatus[ek] = true;
        } else {
            delete WO.keywordDeletedStatus[ek];
        }
        enqueueChange({ type: 'deletion-status', key: ek, isDeleted });
        await WO.syncPendingChanges().catch(() => {});
    };

    const _clickDebounce = new Map();
    WO.incrementKeywordClick = async function (groupIndex, keyword) {
        if (!keyword) return;

        // Anti-double-increment debounce (400ms)
        const debounceKey = `${groupIndex}_${keyword}`;
        const now = Date.now();
        if (_clickDebounce.has(debounceKey) && (now - _clickDebounce.get(debounceKey) < 400)) {
            return;
        }
        _clickDebounce.set(debounceKey, now);

        const group = typeof groupIndex === 'number' ? WO.groups[groupIndex] : groupIndex;
        const keywordIndex = group && Array.isArray(group.keywords) ? group.keywords.indexOf(keyword) : -1;
        const id = (group && keywordIndex >= 0) ? WO.getBookmarkId(group, keywordIndex) : null;
        const legacyKey = WO.getKeywordEncodedKey(keyword);
        const ek = id || legacyKey;

        // Local clicks tracking
        WO.localClickCounts[ek] = (Number(WO.localClickCounts[ek]) || 0) + 1;
        if (id && legacyKey && id !== legacyKey) {
            WO.localClickCounts[legacyKey] = WO.localClickCounts[ek];
        }
        WO.saveLocalUsage();
        if (typeof WO.recordClickTimestamp === 'function') {
            WO.recordClickTimestamp(id, legacyKey);
        }

        // Calculate resolved global count and increment
        const currentCount = WO.getBookmarkClickCount(groupIndex, keywordIndex, keyword);
        const nextCount = currentCount + 1;

        if (id) WO.globalClickCounts[id] = nextCount;
        if (legacyKey) WO.globalClickCounts[legacyKey] = nextCount;
        WO.saveLocalDataBackup();

        // Immediately update any visible DOM counters on tiles
        const counterEls = WO.getKeywordCounterElements(keyword);
        if (counterEls && counterEls.length) {
            counterEls.forEach(el => { el.textContent = String(nextCount); });
        }
        if (typeof WO.renderTopHits === 'function') {
            WO.renderTopHits();
        }

        // Sync to Firestore with atomic increment for legacyKey and synced id
        try {
            const payload = {};
            if (legacyKey) {
                const legacyVal = WO.globalClickCounts ? WO.globalClickCounts[legacyKey] : undefined;
                if (legacyVal !== undefined && legacyVal >= currentCount) {
                    payload[legacyKey] = WO.firestoreFieldValue.increment(1);
                } else {
                    payload[legacyKey] = nextCount;
                }
            }
            if (id && id !== legacyKey) {
                payload[id] = nextCount;
            }
            if (Object.keys(payload).length > 0) {
                await WO.clickCountsRef.set(payload, { merge: true });
            }
        }
        catch (e) { console.error('Failed to sync click count:', e); }
    };

    // ─── Network Online Recovery ──────────────────────────────────────────────
    // Only sync if a previous save failed (avoids unconditional write on reconnect)
    WO.pendingSync = false;
    window.addEventListener('online', () => {
        if (WO.pendingSync) {
            WO.syncPendingChanges().catch(() => {});
        }
    });


    const CLICK_HISTORY_KEY = 'wo_click_history_v1';
    WO.recordClickTimestamp = function (id, legacyKey) {
        try {
            const raw = localStorage.getItem(CLICK_HISTORY_KEY);
            const history = raw ? JSON.parse(raw) : {};
            const now = Date.now();
            const keys = [id, legacyKey].filter(Boolean);
            keys.forEach(k => {
                if (!Array.isArray(history[k])) history[k] = [];
                history[k].push(now);
            });
            // Prune older than 60 days
            const cutoff = now - 5184000000;
            for (const k in history) {
                if (Array.isArray(history[k])) {
                    history[k] = history[k].filter(ts => ts >= cutoff);
                    if (history[k].length === 0) delete history[k];
                }
            }
            localStorage.setItem(CLICK_HISTORY_KEY, JSON.stringify(history));
        } catch {}
    };

    WO.getBookmarkTimeframeClicks = function (groupIndex, keywordIndex, keyword, timeframe = 'all') {
        const allTime = WO.getBookmarkClickCount(groupIndex, keywordIndex, keyword);
        if (timeframe === 'all' || !timeframe) return allTime;

        const group = typeof groupIndex === 'number' ? WO.groups[groupIndex] : groupIndex;
        const ki = keywordIndex >= 0 ? keywordIndex : (group && Array.isArray(group.keywords) ? group.keywords.indexOf(keyword) : -1);
        const id = (group && ki >= 0) ? WO.getBookmarkId(group, ki) : null;
        const legacyKey = WO.getKeywordEncodedKey(keyword);

        let history = {};
        try { history = JSON.parse(localStorage.getItem(CLICK_HISTORY_KEY) || '{}'); } catch {}

        const timestamps = (id && history[id]) || (legacyKey && history[legacyKey]) || [];
        const now = new Date();
        let startTime;
        if (timeframe === 'week') {
            const d = new Date(now);
            const day = d.getDay();
            const diff = d.getDate() - day + (day === 0 ? -6 : 1);
            d.setDate(diff);
            d.setHours(0, 0, 0, 0);
            startTime = d.getTime();
        } else {
            const d = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
            startTime = d.getTime();
        }

        const recent = timestamps.filter(ts => ts >= startTime).length;
        if (recent > 0) return recent;

        // Graceful seeding baseline so top hits are differentiated immediately on first load
        if (allTime > 0) {
            const factor = timeframe === 'week' ? 0.28 : 0.62;
            return Math.max(1, Math.round(allTime * factor));
        }
        return 0;
    };

    document.addEventListener('click', e => {
        if (e.target.closest('#sync-status') && WO.syncStatus === 'error') WO.syncPendingChanges().catch(() => {});
    });

})(window.WO);
