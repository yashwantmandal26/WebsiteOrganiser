// =============================================================================
// js/search.js — Hybrid Smart Search (Keywords first, Google fallback)
// =============================================================================
// Behaviour:
//   • User types → run live keyword search against WO.groups
//   • Keywords found  → show suggestion cards (existing keyword UI)
//   • No keywords     → hide dropdown silently (no noise)
//   • Click the empty field or press Arrow Down to open recent searches
//   • Enter           → if keyword suggestions exist → open first/selected
//                       else → Google search
//   • Live group card filtering still works (activeKeywordSearchQuery)
// =============================================================================

(function (WO) {

    // ── Fallback Search Engines (Device-Only Custom Fallback) ─────────────
    const SEARCH_ENGINES = {
        google:     { name: 'Google',        url: q => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
        youtube:    { name: 'YouTube',       url: q => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
        duckduckgo: { name: 'DuckDuckGo',   url: q => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
        perplexity: { name: 'Perplexity AI', url: q => `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` },
        chatgpt:    { name: 'ChatGPT',       url: q => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
        bing:       { name: 'Microsoft Bing', url: q => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
        github:     { name: 'GitHub',        url: q => `https://github.com/search?q=${encodeURIComponent(q)}` }
    };
    WO.SEARCH_ENGINES = SEARCH_ENGINES;

    function getSearchFallbackEngine() {
        if (WO.preferences && WO.preferences.customSearchFallback && WO.preferences.searchEngine) {
            return SEARCH_ENGINES[WO.preferences.searchEngine] || SEARCH_ENGINES.google;
        }
        return SEARCH_ENGINES.google;
    }
    WO.getSearchFallbackEngine = getSearchFallbackEngine;

    WO.initSearch = function () {
        const searchInput       = document.getElementById('google-search-input');
        const searchSubmitBtn   = document.getElementById('search-submit-btn');
        const clearSearchBtn    = document.getElementById('clear-search-btn');
        const voiceSearchBtn    = document.getElementById('voice-search-btn');
        const searchSuggestions = document.getElementById('search-suggestions');
        const _searchBarWrapper = document.querySelector('.search-bar-wrapper') || (searchInput ? searchInput.closest('.search-bar-wrapper') : null);

        if (!searchInput) return;

        // ── Google Lens Image Search & Drag-Drop ───────────────────────────
        const pastedImageChip   = document.getElementById('pasted-image-chip');
        const pastedImageThumb  = document.getElementById('pasted-image-thumb');
        const pastedImageRemove = document.getElementById('pasted-image-remove');
        const lensSearchBtn     = document.getElementById('lens-search-btn');

        let _pastedImageDataUrl = null;
        let _pastedImageBlob = null;
        let _pastedImageIsDirectUrl = false;
        let imageReader = null;
        let activeImageSearch = null;

        function cancelImageSearch() {
            if (imageReader?.readyState === FileReader.LOADING) imageReader.abort();
            imageReader = null;
            if (!activeImageSearch) return;
            activeImageSearch.controller.abort();
            activeImageSearch.tab?.close();
            activeImageSearch = null;
            lensSearchBtn?.removeAttribute('aria-busy');
        }

        async function uploadImageForLens(blob, signal) {
            const uploads = [
                ['https://kappa.lol/api/upload', data => data.link],
                ['https://sxcu.net/api/files/create', data => data.url && data.url + '.png'],
                ['https://tmpfiles.org/api/v1/upload', data => data.data?.url?.replace('tmpfiles.org/', 'tmpfiles.org/dl/')]
            ];
            const form = new FormData();
            form.append('file', blob, 'image.' + (blob.type.split('/')[1] || 'png'));

            for (const [endpoint, getLink] of uploads) {
                if (signal.aborted) return null;
                const attempt = new AbortController();
                const abort = () => attempt.abort();
                const timeout = setTimeout(abort, 3000);
                signal.addEventListener('abort', abort, { once: true });
                try {
                    const response = await fetch(endpoint, { method: 'POST', body: form, signal: attempt.signal });
                    const url = response.ok && getLink(await response.json());
                    if (url && /^https?:\/\//i.test(url) && !signal.aborted) return url;
                } catch {
                    // Try the next host after a network error or timeout.
                } finally {
                    clearTimeout(timeout);
                    signal.removeEventListener('abort', abort);
                }
            }
            return null;
        }

        const imagePreviewModal        = document.getElementById('image-preview-modal');
        const imagePreviewModalImg     = document.getElementById('image-preview-modal-img');
        const imagePreviewModalClose   = document.getElementById('image-preview-modal-close');
        const imagePreviewModalRemove  = document.getElementById('image-preview-modal-remove-btn');
        const imagePreviewModalSearch  = document.getElementById('image-preview-modal-search-btn');

        function openImagePreviewModal() {
            if (!_pastedImageDataUrl || !imagePreviewModal || !imagePreviewModalImg) return;
            imagePreviewModalImg.src = _pastedImageDataUrl;
            imagePreviewModal.style.display = 'flex';
            imagePreviewModal.setAttribute('aria-hidden', 'false');
        }

        function closeImagePreviewModal() {
            if (!imagePreviewModal || imagePreviewModal.style.display === 'none') return;
            imagePreviewModal.style.display = 'none';
            imagePreviewModal.setAttribute('aria-hidden', 'true');
            if (searchInput) searchInput.focus();
        }

        function showPastedImageChip(src) {
            if (!pastedImageChip || !pastedImageThumb) return;
            pastedImageThumb.src = src;
            pastedImageChip.style.display = 'inline-flex';
            hideSuggestions();
            if (clearSearchBtn) clearSearchBtn.style.display = 'block';
            if (searchInput) {
                searchInput.placeholder = 'Search or ask about this image... (Enter ↵)';
                if (lensSearchBtn) lensSearchBtn.title = _pastedImageIsDirectUrl
                    ? 'Search with Google Lens (Enter)'
                    : 'Search with Google Lens using a temporary image host (Enter)';
                if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
                searchInput.focus({ preventScroll: true });
            }
        }

        function clearPastedImage() {
            _pastedImageDataUrl = null;
            _pastedImageBlob = null;
            _pastedImageIsDirectUrl = false;
            cancelImageSearch();
            closeImagePreviewModal();
            if (pastedImageChip) pastedImageChip.style.display = 'none';
            if (pastedImageThumb) pastedImageThumb.src = '';
            updateSearchPlaceholder();
            if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
            if (clearSearchBtn && (!searchInput || !searchInput.value.trim())) {
                clearSearchBtn.style.display = 'none';
            }
        }
        WO.clearPastedImage = clearPastedImage;

        async function executeGoogleLensSearch(inNewTab = false) {
            if (!_pastedImageDataUrl || activeImageSearch) return;
            const query = searchInput.value.trim();
            let imageUrl = _pastedImageIsDirectUrl ? _pastedImageDataUrl : null;
            let tab;

            if (!imageUrl) {
                const desktop = !('ontouchstart' in window) && !navigator.maxTouchPoints &&
                    window.matchMedia('(hover: hover) and (pointer: fine)').matches;
                if (inNewTab || desktop) {
                    tab = window.open('about:blank', '_blank');
                    if (tab) tab.opener = null;
                }
                const search = { controller: new AbortController(), tab };
                activeImageSearch = search;
                lensSearchBtn?.setAttribute('aria-busy', 'true');
                const blob = _pastedImageBlob || await fetch(_pastedImageDataUrl)
                    .then(response => response.blob()).catch(() => null);
                if (blob) imageUrl = await uploadImageForLens(blob, search.controller.signal);
                if (activeImageSearch !== search) return;
                activeImageSearch = null;
                lensSearchBtn?.removeAttribute('aria-busy');
                if (!imageUrl) {
                    try {
                        if (blob) navigator.clipboard?.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]).catch(() => {});
                    } catch {}
                    window.showToast?.('The image could not be uploaded. Paste or select it in Google Lens.', 5000);
                }
            }

            const lensUrl = new URL(imageUrl ? 'https://lens.google.com/uploadbyurl' : 'https://lens.google.com/');
            if (imageUrl) lensUrl.searchParams.set('url', imageUrl);
            if (query) lensUrl.searchParams.set('q', query);
            if (tab && !tab.closed) tab.location.replace(lensUrl.href);
            else if (!_pastedImageIsDirectUrl && (inNewTab || window.matchMedia('(hover: hover) and (pointer: fine)').matches)) {
                window.showToast?.('Your Google Lens search is ready.', 12000, 'Open Lens', () => WO.openURLWithBrowser(lensUrl.href, true));
            } else {
                WO.openURLWithBrowser(lensUrl.href, inNewTab);
            }
            clearPastedImage();
            searchInput.value = '';
            searchInput.blur();
            autoResizeSearchInput();
            hideSuggestions();
        }

        function processImageFile(file) {
            if (!file) return;
            clearPastedImage();
            const reader = new FileReader();
            imageReader = reader;
            reader.onload = () => {
                if (imageReader !== reader) return;
                imageReader = null;
                _pastedImageDataUrl = reader.result;
                _pastedImageBlob = file;
                showPastedImageChip(reader.result);
            };
            reader.readAsDataURL(file);
        }

        function processDirectImageUrl(url) {
            if (!url) return;
            clearPastedImage();
            _pastedImageDataUrl = url;
            _pastedImageIsDirectUrl = !url.startsWith('data:');
            showPastedImageChip(url);
        }

        function handleSearchPaste(e) {
            const clipboardData = e.clipboardData || window.clipboardData;
            if (!clipboardData) return;

            // 1. Check for image item in clipboardData.items (screenshots, copied files)
            let imageFile = null;
            if (clipboardData.items) {
                for (let i = 0; i < clipboardData.items.length; i++) {
                    const item = clipboardData.items[i];
                    if (item.type && item.type.startsWith('image/')) {
                        imageFile = item.getAsFile();
                        if (imageFile) break;
                    }
                }
            }

            // 2. Fallback to clipboardData.files
            if (!imageFile && clipboardData.files && clipboardData.files.length) {
                for (let i = 0; i < clipboardData.files.length; i++) {
                    const file = clipboardData.files[i];
                    const name = (file.name || '').toLowerCase();
                    if ((file.type && file.type.startsWith('image/')) || name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp') || name.endsWith('.gif') || name.endsWith('.bmp') || name.endsWith('.svg') || name.endsWith('.avif')) {
                        imageFile = file;
                        break;
                    }
                }
            }

            if (imageFile) {
                e.preventDefault();
                processImageFile(imageFile);
                return;
            }

            // 3. Check for HTML containing an <img> tag (copied from web page)
            const html = clipboardData.getData('text/html');
            if (html && (!searchInput || !searchInput.value.trim())) {
                const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
                if (imgMatch && imgMatch[1]) {
                    const src = imgMatch[1].trim();
                    if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:image/')) {
                        e.preventDefault();
                        processDirectImageUrl(src);
                        return;
                    }
                }
            }

            // 4. Check for direct image URL or base64 data URI in text
            const text = clipboardData.getData('text');
            if (text) {
                const trimmed = text.trim();
                if (trimmed.startsWith('data:image/')) {
                    e.preventDefault();
                    processDirectImageUrl(trimmed);
                    return;
                }
                const isImgUrl = (trimmed.startsWith('http://') || trimmed.startsWith('https://')) && (/\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(trimmed));
                if (isImgUrl && (!searchInput || !searchInput.value.trim())) {
                    e.preventDefault();
                    processDirectImageUrl(trimmed);
                    return;
                }
            }
        }

        function handleImageDrop(e) {
            e.preventDefault();
            e.stopPropagation();
            if (_searchBarWrapper) _searchBarWrapper.classList.remove('drag-target-active');

            const dt = e.dataTransfer;
            if (!dt) return;

            // 1. Dropped files (desktop/folder/screenshots)
            if (dt.files && dt.files.length) {
                for (let i = 0; i < dt.files.length; i++) {
                    const file = dt.files[i];
                    const name = (file.name || '').toLowerCase();
                    if ((file.type && file.type.startsWith('image/')) || name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp') || name.endsWith('.gif') || name.endsWith('.bmp') || name.endsWith('.svg') || name.endsWith('.avif')) {
                        processImageFile(file);
                        return;
                    }
                }
            }

            // 2. Dropped items (Snipping Tool, browser drag, etc.)
            if (dt.items && dt.items.length) {
                for (let i = 0; i < dt.items.length; i++) {
                    const item = dt.items[i];
                    if ((item.type && item.type.startsWith('image/')) || item.kind === 'file') {
                        const file = item.getAsFile();
                        if (file) {
                            const name = (file.name || '').toLowerCase();
                            if ((file.type && file.type.startsWith('image/')) || name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp') || name.endsWith('.gif') || name.endsWith('.bmp') || name.endsWith('.svg') || name.endsWith('.avif')) {
                                processImageFile(file);
                                return;
                            }
                        }
                    }
                }
            }

            // 3. Dropped image from webpage (<img> tag or anchor)
            const html = dt.getData('text/html');
            if (html) {
                const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
                if (imgMatch && imgMatch[1]) {
                    const src = imgMatch[1].trim();
                    if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:image/')) {
                        processDirectImageUrl(src);
                        return;
                    }
                }
            }

            // 4. Dropped image URL (text/uri-list or text)
            const uri = dt.getData('text/uri-list') || dt.getData('text');
            if (uri) {
                const trimmed = uri.trim();
                if (trimmed.startsWith('data:image/')) {
                    processDirectImageUrl(trimmed);
                    return;
                }
                const isImgUrl = (trimmed.startsWith('http://') || trimmed.startsWith('https://')) && (/\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(trimmed));
                if (isImgUrl) {
                    processDirectImageUrl(trimmed);
                    return;
                }
            }
        }

        function updateSuggestionsPosition() {
            if (!searchSuggestions) return;
            const wrapper = _searchBarWrapper || document.querySelector('.search-bar-wrapper');
            if (!wrapper) return;
            const rect = wrapper.getBoundingClientRect();
            searchSuggestions.style.top = Math.round(rect.bottom + 8) + 'px';
            searchSuggestions.style.left = Math.round(rect.left) + 'px';
            searchSuggestions.style.width = Math.round(rect.width) + 'px';
        }
        window.addEventListener('resize', updateSuggestionsPosition, { passive: true });
        document.addEventListener('scroll', e => {
            if (searchSuggestions.contains(e.target) || _searchBarWrapper?.contains(e.target)) return;
            hideSuggestions();
        }, { passive: true, capture: true });

        // ── Auto-expanding Multiline Search Input ─────────────────────────────
        function autoResizeSearchInput() {
            if (!searchInput) return;
            const isMobile = window.innerWidth <= 800;
            const singleLineH = isMobile ? 23 : 24;
            const maxH = isMobile ? 120 : 150;

            if (!searchInput.value) {
                searchInput.style.height = singleLineH + 'px';
                searchInput.style.overflowY = 'hidden';
                if (_searchBarWrapper) _searchBarWrapper.classList.remove('is-multiline');
                updateSuggestionsPosition();
                return;
            }

            // Collapse to 0px before reading scrollHeight so Firefox/Chrome/Safari measure exact text height
            searchInput.style.height = '0px';
            const scrollH = searchInput.scrollHeight;
            const targetH = Math.max(singleLineH, Math.min(scrollH, maxH));
            searchInput.style.height = targetH + 'px';
            searchInput.style.overflowY = scrollH > maxH ? 'auto' : 'hidden';
            if (_searchBarWrapper) {
                _searchBarWrapper.classList.toggle('is-multiline', targetH > singleLineH + 6);
            }
            updateSuggestionsPosition();
        }
        WO.autoResizeSearchInput = autoResizeSearchInput;
        window.addEventListener('resize', autoResizeSearchInput, { passive: true });

        // ── History Helpers ───────────────────────────────────────────────────
        function normalizeHistoryEntry(entry) {
            if (typeof entry === 'string') {
                const trimmed = entry.trim();
                if (!trimmed) return null;
                const direct = WO.getDirectWebsiteUrl(trimmed);
                if (direct) {
                    return {
                        type: 'url',
                        query: direct,
                        title: WO.getWebsiteDisplayName ? WO.getWebsiteDisplayName(direct) : direct,
                        favicon: WO.getWebsiteFaviconUrl ? WO.getWebsiteFaviconUrl(direct) : null
                    };
                }
                return { type: 'text', query: trimmed, title: trimmed, favicon: null };
            }
            if (entry && typeof entry === 'object') {
                const rawQuery = String(entry.query || entry.url || '').trim();
                if (!rawQuery) return null;
                const direct = WO.getDirectWebsiteUrl(rawQuery);
                if (direct || entry.type === 'url') {
                    const targetUrl = direct || rawQuery;
                    return {
                        type: 'url',
                        query: targetUrl,
                        title: (entry.title && String(entry.title).trim()) || (WO.getWebsiteDisplayName ? WO.getWebsiteDisplayName(targetUrl) : targetUrl),
                        favicon: entry.favicon || (WO.getWebsiteFaviconUrl ? WO.getWebsiteFaviconUrl(targetUrl) : null)
                    };
                }
                return { type: 'text', query: rawQuery, title: rawQuery, favicon: null };
            }
            return null;
        }
        function getHistoryEntryQuery(entry) {
            if (typeof entry === 'string') return entry;
            if (entry && typeof entry === 'object') return String(entry.query || entry.url || '');
            return '';
        }
        function getHistoryDedupeKey(entryOrQuery) {
            const q = getHistoryEntryQuery(entryOrQuery).trim();
            if (!q) return '';
            const direct = WO.getDirectWebsiteUrl(q);
            return (direct || q).toLowerCase();
        }
        let _historyCache = null;
        function loadHistory() {
            if (_historyCache) return _historyCache;
            try {
                const h = localStorage.getItem(WO.SEARCH_HISTORY_KEY);
                const parsed = h ? JSON.parse(h) : [];
                _historyCache = Array.isArray(parsed) ? parsed.filter(Boolean) : [];
            } catch { _historyCache = []; }
            return _historyCache;
        }
        function saveHistory(query) {
            if (!query || !String(query).trim()) return;
            try {
                const trimmed = String(query).trim();
                const direct = WO.getDirectWebsiteUrl(trimmed);
                const entry = direct ? {
                    type: 'url',
                    query: direct,
                    title: WO.getWebsiteDisplayName ? WO.getWebsiteDisplayName(direct) : direct,
                    favicon: WO.getWebsiteFaviconUrl ? WO.getWebsiteFaviconUrl(direct) : null
                } : trimmed;
                const dedupeKey = getHistoryDedupeKey(entry);
                _historyCache = loadHistory().filter(i => getHistoryDedupeKey(i) !== dedupeKey);
                _historyCache.unshift(entry);
                _historyCache = _historyCache.slice(0, WO.MAX_HISTORY);
                localStorage.setItem(WO.SEARCH_HISTORY_KEY, JSON.stringify(_historyCache));
            } catch {}
        }
        function clearHistory() { _historyCache = []; try { localStorage.removeItem(WO.SEARCH_HISTORY_KEY); } catch {} }
        function deleteHistoryItem(query) {
            try {
                const dedupeKey = getHistoryDedupeKey(query);
                _historyCache = loadHistory().filter(i => getHistoryDedupeKey(i) !== dedupeKey);
                localStorage.setItem(WO.SEARCH_HISTORY_KEY, JSON.stringify(_historyCache));
            } catch {}
        }

        // ── Suggestion visibility helpers ─────────────────────────────────────
        function hideSuggestions() {
            clearTimeout(_suggestionsTimer);
            searchSuggestions.style.display = 'none';
            searchSuggestions.innerHTML = '';
            WO.selectedSuggestionIndex = -1;
            WO.selectedKeywordSuggestionIndex = -1;
            WO.currentSuggestions = [];
            WO.currentKeywordSuggestions = [];
        }
        WO.hideSuggestions = hideSuggestions; // expose for global keyboard shortcuts

        // ── Keyword search core ───────────────────────────────────────────────
        function getKeywordSearchResults(query) {
            const nq     = WO.normalizeSearchQuery(query);
            if (nq.startsWith('/')) return []; // Slash queries are reserved for commands, not website matching
            const tokens = nq.toLowerCase().split(/\s+/).filter(Boolean);
            const results = [];
            WO.groups.forEach((group, gi) => {
                group.keywords.forEach((keyword, ki) => {
                    const isSoftDeleted = (typeof WO.getBookmarkMetadata === 'function')
                        ? (WO.getBookmarkMetadata(WO.keywordDeletedStatus, gi, ki, keyword, false) === true)
                        : Boolean(WO.keywordDeletedStatus && WO.keywordDeletedStatus[keyword]);
                    if (isSoftDeleted && !WO.adminLoggedIn) return;

                    const { displayText, targetUrl } = WO.parseKeyword(keyword);
                    const ek   = WO.getBookmarkMetadataKey(gi, ki, keyword);
                    const desc = WO.getBookmarkMetadata(WO.keywordDescriptions, gi, ki, keyword, '');
                    const tags = group.keywordTags && group.keywordTags[ek] || [];
                    const st   = [keyword, displayText, targetUrl, desc, tags.join(' '), group.name].join(' ').toLowerCase();
                    if (!WO.matchesKeywordSearch(st, tokens)) return;
                    const clickCount = WO.getBookmarkClickCount ? WO.getBookmarkClickCount(gi, ki, keyword) : 0;
                    const candidate = { groupIndex: gi, keywordIndex: ki, keyword, displayText, targetUrl, description: desc, tags, groupName: group.name, clickCount };
                    candidate.score = WO.calculateSearchScore ? WO.calculateSearchScore(candidate, nq) : 2;
                    results.push(candidate);
                });
            });
            return results.sort((a, b) => {
                if (a.score !== b.score) return a.score - b.score;
                const ca = a.clickCount || 0;
                const cb = b.clickCount || 0;
                if (cb !== ca) return cb - ca;
                if (a.displayText.length !== b.displayText.length) {
                    return a.displayText.length - b.displayText.length;
                }
                return a.displayText.localeCompare(b.displayText, undefined, { sensitivity: 'base' });
            }).slice(0, WO.MAX_SEARCH_RESULTS);
        }

        // ── Favicon helper ────────────────────────────────────────────────────
        function getFaviconUrl(targetUrl) {
            try {
                const url = targetUrl.startsWith('http') ? targetUrl : 'https://' + targetUrl;
                const hostname = new URL(url).hostname.replace(/^www\./, '');
                return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=32`;
            } catch { return null; }
        }

        function renderKeywordSuggestions(results, query) {
            if (!results || !results.length) { hideSuggestions(); return; }
            let html = '<div class="suggestion-header"><span>Website matches</span></div>';
            results.forEach((r, i) => {
                const snippet = r.description ? WO.buildSearchSnippet(r.description, query) : '';
                const meta = [r.groupName && WO.escapeHtml(r.groupName), snippet && WO.highlightSearchHtml(snippet, query)].filter(Boolean).join(' &middot; ');
                const faviconUrl = r.targetUrl ? getFaviconUrl(r.targetUrl) : null;
                const iconHtml = faviconUrl
                    ? `<img class="suggestion-favicon" src="${WO.escapeHtml(faviconUrl)}" alt="" loading="lazy"
                           onload="if(this.naturalWidth<=16){this.style.display='none';this.nextElementSibling.style.display='inline-block';}"
                           onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block'"
                       /><svg class="suggestion-icon suggestion-icon-fallback" style="display:none" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`
                    : `<svg class="suggestion-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>`;
                html += `<div class="suggestion-item keyword-suggestion-item" data-index="${i}" data-suggestion-mode="keywords" data-group-index="${r.groupIndex}" data-keyword-index="${r.keywordIndex}" data-target-url="${WO.escapeHtml(r.targetUrl || '')}">
                    ${iconHtml}
                    <div class="keyword-suggestion-content">
                        <span class="suggestion-text">${WO.highlightSearchHtml(r.displayText, query)}</span>
                        ${meta ? `<div class="keyword-suggestion-meta">${meta}</div>` : ''}
                    </div>
                </div>`;
            });
            updateSuggestionsPosition();
            searchSuggestions.innerHTML = html;
            searchSuggestions.style.display = 'block';
        }

        // ── Easter Egg suggestion renderer ───────────────────────────────────
        function renderEasterEggSuggestion(ee) {
            let html = '<div class="suggestion-header"><span>Secret Command</span></div>';
            html += `<div class="suggestion-item suggestion-item-easter-egg selected" data-index="0" data-suggestion-mode="easter-egg" data-command="${WO.escapeHtml(ee.command)}">
                <span class="suggestion-easter-icon">${ee.icon || '✨'}</span>
                <div class="keyword-suggestion-content">
                    <span class="suggestion-text">${WO.escapeHtml(ee.title)} <span class="easter-egg-tag">SECRET</span></span>
                    <div class="keyword-suggestion-meta">${WO.escapeHtml(ee.description)} &middot; Press Enter ↵</div>
                </div>
            </div>`;
            updateSuggestionsPosition();
            searchSuggestions.innerHTML = html;
            searchSuggestions.style.display = 'block';
        }

        // ── Recent searches ──────────────────────────────────────────────────
        function renderHistorySuggestions() {
            if (_pastedImageDataUrl || searchInput.value.trim()) return;
            const history = loadHistory().map(normalizeHistoryEntry).filter(Boolean);
            if (!history.length) { hideSuggestions(); return; }
            WO.currentSuggestions = history.slice(0, 5);
            WO.selectedSuggestionIndex = -1;
            let html = '<div class="suggestion-header"><span>Recent Searches</span></div>';
            const clockIcon = '<svg class="suggestion-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
            const globeFallbackIcon = '<svg class="suggestion-icon suggestion-icon-fallback" style="display:none" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
            const globeIcon = '<svg class="suggestion-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
            WO.currentSuggestions.forEach((entry, i) => {
                const icon = entry.type === 'url'
                    ? (entry.favicon
                        ? `<img class="suggestion-favicon" src="${WO.escapeHtml(entry.favicon)}" alt="" loading="lazy"
                               onload="if(this.naturalWidth<=16){this.style.display='none';this.nextElementSibling.style.display='inline-block';}"
                               onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block'"
                           />${globeFallbackIcon}`
                        : globeIcon)
                    : clockIcon;
                const titleAttr = entry.type === 'url' ? ` title="${WO.escapeHtml(entry.query)}"` : '';
                const delBtn = `<button class="suggestion-delete-btn" data-action="delete-item" data-query="${WO.escapeHtml(entry.query)}" title="Remove" aria-label="Remove from history"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>`;
                html += `<div class="suggestion-item" data-index="${i}" data-query="${WO.escapeHtml(entry.query)}" data-suggestion-mode="google"${titleAttr}>${icon}<span class="suggestion-text">${WO.escapeHtml(entry.title)}</span>${delBtn}</div>`;
            });
            html += `<div class="suggestion-item suggestion-clear-all" data-action="clear-history" data-suggestion-mode="google"><svg class="suggestion-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span class="suggestion-text">Clear all history</span></div>`;
            updateSuggestionsPosition();
            searchSuggestions.innerHTML = html;
            searchSuggestions.style.display = 'block';
        }

        WO.showSearchHistory = renderHistorySuggestions;

        // ── Hybrid: main entry point for showing suggestions ──────────────────
        function showSuggestions(query) {
            if (_pastedImageDataUrl) { hideSuggestions(); return; }
            const nq = WO.normalizeSearchQuery(query);

            if (!nq) { hideSuggestions(); return; }

            // Trailing space → user wants Google search, hide suggestions
            if (query !== query.trimEnd()) {
                WO.currentKeywordSuggestions = [];
                WO.selectedKeywordSuggestionIndex = -1;
                hideSuggestions();
                return;
            }

            // Easter egg command suggestions (e.g. "/hack", "hack", "/balloon", "balloon")
            if (typeof WO.getEasterEggSuggestion === 'function') {
                const ee = WO.getEasterEggSuggestion(nq);
                if (ee) {
                    WO.currentKeywordSuggestions = [ee];
                    WO.selectedKeywordSuggestionIndex = 0;
                    renderEasterEggSuggestion(ee);
                    return;
                }
            }

            // Try keyword search first
            const kwResults = getKeywordSearchResults(nq);
            WO.currentKeywordSuggestions = kwResults;
            WO.selectedKeywordSuggestionIndex = kwResults.length > 0 ? 0 : -1;

            if (kwResults.length > 0) {
                // ✅ Keyword matches → show them
                renderKeywordSuggestions(kwResults, nq);
                updateSelectedKeywordSuggestion();
            } else {
                // ❌ No matches → hide dropdown silently (Google on Enter)
                hideSuggestions();
            }
        }

        // ── Selection helpers ─────────────────────────────────────────────────
        function updateSelectedSuggestion() {
            const items = searchSuggestions.querySelectorAll('.suggestion-item');
            items.forEach((it, i) => {
                it.classList.toggle('selected', i === WO.selectedSuggestionIndex);
                if (i === WO.selectedSuggestionIndex) {
                    searchInput.value = it.dataset.query || searchInput.value;
                    if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
                    it.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }
            });
        }
        function updateSelectedKeywordSuggestion() {
            searchSuggestions.querySelectorAll('.suggestion-item').forEach((it, i) => {
                it.classList.toggle('selected', i === WO.selectedKeywordSuggestionIndex);
                if (i === WO.selectedKeywordSuggestionIndex) {
                    it.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }
            });
        }

        // ── Search Placeholder & Fallback Setup ─────────────────────────────

        function updateSearchPlaceholder() {
            if (!searchInput) return;
            if (_pastedImageDataUrl) { searchInput.placeholder = "Search or ask about this image... (Enter ↵)"; return; }
            const engine = getSearchFallbackEngine();
            if (WO.preferences && WO.preferences.customSearchFallback && engine.name !== 'Google') {
                searchInput.placeholder = `Search websites or fallback to ${engine.name}...`;
            } else {
                searchInput.placeholder = 'Search websites, games, tools...';
            }
        }
        document.addEventListener('wo-preferences-changed', updateSearchPlaceholder);
        updateSearchPlaceholder();

        // ── Google / Custom Engine Fallback Search ────────────────────────────
        function performGoogleSearch(query, inNewTab = false) {
            if (!query || !query.trim()) return;
            const tq = query.trim();
            const direct = WO.getDirectWebsiteUrl(tq);
            if (direct) {
                saveHistory(direct);
                WO.openURLWithBrowser(direct, inNewTab);
            } else {
                saveHistory(tq);
                const engine = getSearchFallbackEngine();
                WO.openURLWithBrowser(engine.url(tq), inNewTab);
            }
            searchInput.value = '';
            searchInput.blur();
            if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
            hideSuggestions();
            if (clearSearchBtn) clearSearchBtn.style.display = 'none';
        }

        // ── Submit (Enter / button click) ─────────────────────────────────────
        function submitFromBar(inNewTab = false) {
            _baseQueryPrefix = '';
            if (_pastedImageDataUrl) { executeGoogleLensSearch(inNewTab); return; }
            const rawValue = searchInput.value;
            const tq = WO.normalizeSearchQuery(rawValue);
            if (!tq) { searchInput.focus(); return; }

            // Trailing space → user explicitly wants Google search, skip keyword suggestions
            const hasTrailingSpace = rawValue !== rawValue.trimEnd();

            // Admin shortcut: typing /admin or !admin in search bar opens Admin Login
            if (tq === '/admin' || tq === '!admin' || tq === '#admin' || tq === 'admin') {
                searchInput.value = '';
                searchInput.blur();
                if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
                hideSuggestions();
                if (clearSearchBtn) clearSearchBtn.style.display = 'none';
                const adminModal = document.getElementById('admin-modal');
                const adminIdInput = document.getElementById('admin-id-input');
                if (adminModal) {
                    WO.toggleModal(adminModal, true);
                    if (adminIdInput) adminIdInput.focus();
                }
                return;
            }

            // Easter Egg Shortcuts (e.g. "hack", "/hack", "balloon", "/balloon")
            if (typeof WO.handleSearchEasterEgg === 'function' && WO.handleSearchEasterEgg(tq)) {
                searchInput.value = '';
                searchInput.blur();
                if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
                hideSuggestions();
                if (clearSearchBtn) clearSearchBtn.style.display = 'none';
                return;
            }

            // Direct URL shortcut (e.g. "youtube") — only when no trailing space
            if (!hasTrailingSpace) {
                const direct = WO.getDirectWebsiteUrl(tq);
                if (direct) { saveHistory(direct); WO.openURLWithBrowser(direct, inNewTab); searchInput.value = ''; searchInput.blur(); if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput(); hideSuggestions(); if (clearSearchBtn) clearSearchBtn.style.display = 'none'; return; }
            }

            // Keyword suggestion selected via arrow keys → open it; otherwise open first suggestion
            // Skip entirely if user typed a trailing space (explicit Google search intent)
            if (!hasTrailingSpace && WO.currentKeywordSuggestions && WO.currentKeywordSuggestions.length) {
                const idx = WO.selectedKeywordSuggestionIndex >= 0 ? WO.selectedKeywordSuggestionIndex : 0;
                const r = WO.currentKeywordSuggestions[idx];
                if (r) {
                    if (r.isEasterEgg) {
                        if (typeof WO.handleSearchEasterEgg === 'function') {
                            WO.handleSearchEasterEgg(r.command || tq);
                        }
                        searchInput.value = ''; searchInput.blur();
                        if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
                        hideSuggestions();
                        if (clearSearchBtn) clearSearchBtn.style.display = 'none';
                        return;
                    }
                    if (r.keyword && r.groupIndex != null) WO.incrementKeywordClick(r.groupIndex, r.keyword);
                    WO.openURLWithBrowser(r.targetUrl, inNewTab);
                    searchInput.value = ''; searchInput.blur(); if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput(); hideSuggestions();
                    if (clearSearchBtn) clearSearchBtn.style.display = 'none';
                    return;
                }
            }

            // Fallback → Google search
            performGoogleSearch(tq, inNewTab);
        }

        // ── Suggestion click handlers ─────────────────────────────────────────
        function handleSuggestionClick(item, e) {
            if (item.dataset.suggestionMode === 'easter-egg' || item.dataset.command) {
                e.preventDefault(); e.stopPropagation();
                const cmd = item.dataset.command;
                if (typeof WO.handleSearchEasterEgg === 'function') {
                    WO.handleSearchEasterEgg(cmd);
                }
                searchInput.value = ''; searchInput.blur();
                if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
                hideSuggestions();
                if (clearSearchBtn) clearSearchBtn.style.display = 'none';
                return;
            }
            const mode = item.dataset.suggestionMode || 'google';
            if (mode === 'keywords') {
                const r = WO.currentKeywordSuggestions[Number(item.dataset.index)];
                if (r) {
                    e.preventDefault(); e.stopPropagation();
                    const pastedUrl = WO.getDirectWebsiteUrl(searchInput.value);
                    if (pastedUrl) saveHistory(pastedUrl);
                    if (r.keyword && r.groupIndex != null) WO.incrementKeywordClick(r.groupIndex, r.keyword);
                    WO.openURLWithBrowser(r.targetUrl, e.ctrlKey || e.metaKey);
                    searchInput.value = ''; searchInput.blur(); if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput(); hideSuggestions();
                    if (clearSearchBtn) clearSearchBtn.style.display = 'none';
                }
                return;
            }
            if (item.dataset.action === 'clear-history') { clearHistory(); hideSuggestions(); searchInput.value = ''; if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput(); searchInput.focus(); return; }
            const q = item.dataset.query; if (q) performGoogleSearch(q);
        }
        function handleSuggestionAuxClick(item, e) {
            if (e.button !== 1) return;
            const mode = item.dataset.suggestionMode || 'google';
            if (mode === 'keywords') {
                const r = WO.currentKeywordSuggestions[Number(item.dataset.index)];
                if (r) {
                    e.preventDefault(); e.stopPropagation();
                    const pastedUrl = WO.getDirectWebsiteUrl(searchInput.value);
                    if (pastedUrl) saveHistory(pastedUrl);
                    if (r.keyword && r.groupIndex != null) WO.incrementKeywordClick(r.groupIndex, r.keyword);
                    WO.openURLWithBrowser(r.targetUrl, true);
                }
                return;
            }
            const q = item.dataset.query; if (q) { e.preventDefault(); e.stopPropagation(); performGoogleSearch(q, true); }
        }

        // ── Input event (Snappy instant filtering) ───────────────────────────
        let _suggestionsTimer = null;
        searchInput.addEventListener('input', e => {
            if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
            const q  = e.target.value;
            const nq = WO.normalizeSearchQuery(q);
            if (clearSearchBtn) clearSearchBtn.style.display = (nq.length > 0 || _pastedImageDataUrl) ? 'block' : 'none';

            // Smooth debounce for dropdown suggestions (35ms)
            clearTimeout(_suggestionsTimer);
            _suggestionsTimer = setTimeout(() => {
                if (document.activeElement === searchInput) showSuggestions(q);
            }, 35);
        });


        searchInput.addEventListener('focus', () => {
            if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
            if (searchInput.value.trim()) showSuggestions(searchInput.value);
        });
        searchInput.addEventListener('click', () => {
            renderHistorySuggestions();
        });

        // ── Keyboard navigation ───────────────────────────────────────────────
        searchInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                if (e.shiftKey) {
                    // Shift+Enter allows newline in multiline textarea
                    setTimeout(() => { if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput(); }, 0);
                    return;
                }
                if (_isVoiceListening) stopVoiceSearch(false);
                if (_pastedImageDataUrl) {
                    e.preventDefault();
                    executeGoogleLensSearch(e.ctrlKey || e.metaKey);
                    return;
                }
                e.preventDefault();
                submitFromBar(e.ctrlKey || e.metaKey);
                return;
            }
            if (e.key === 'Escape') {
                if (_isVoiceListening) {
                    e.preventDefault();
                    stopVoiceSearch(true);
                    return;
                }
                if (_pastedImageDataUrl) {
                    e.preventDefault();
                    clearPastedImage();
                    return;
                }
                hideSuggestions();
                searchInput.blur();
                return;
            }
            if ((e.key === 'Backspace' || e.key === 'Delete') && searchInput.value === '' && _pastedImageDataUrl) {
                clearPastedImage();
                return;
            }

            const hasKW = WO.currentKeywordSuggestions && WO.currentKeywordSuggestions.length > 0;
            const hasGoogle = WO.currentSuggestions && WO.currentSuggestions.length > 0;

            if (e.key === 'ArrowDown') {
                if (!hasKW && !hasGoogle && !searchInput.value.trim() && !_pastedImageDataUrl) {
                    renderHistorySuggestions();
                    if (!WO.currentSuggestions.length) return;
                    WO.selectedSuggestionIndex = 0;
                    updateSelectedSuggestion();
                    e.preventDefault();
                    return;
                }
                if (!hasKW && !hasGoogle) return;
                e.preventDefault();
                if (hasKW) { WO.selectedKeywordSuggestionIndex = Math.min(WO.selectedKeywordSuggestionIndex + 1, WO.currentKeywordSuggestions.length - 1); updateSelectedKeywordSuggestion(); }
                else if (hasGoogle) { WO.selectedSuggestionIndex = Math.min(WO.selectedSuggestionIndex + 1, WO.currentSuggestions.length - 1); updateSelectedSuggestion(); }
            } else if (e.key === 'ArrowUp') {
                if (!hasKW && !hasGoogle) return;
                e.preventDefault();
                if (hasKW) { WO.selectedKeywordSuggestionIndex = Math.max(WO.selectedKeywordSuggestionIndex - 1, 0); updateSelectedKeywordSuggestion(); }
                else if (hasGoogle) { WO.selectedSuggestionIndex = Math.max(WO.selectedSuggestionIndex - 1, -1); updateSelectedSuggestion(); }
            }
        });

        // ── Voice Search (Speech Recognition) ─────────────────────────────────
        let _voiceRecognition = null;
        let _isVoiceListening = false;
        let _speechOriginalPlaceholder = '';
        let _baseQueryPrefix = '';

        function stopVoiceSearch(restoreFocus = true) {
            if (_voiceRecognition) {
                try {
                    _voiceRecognition.stop();
                } catch (_) {}
            }
            _isVoiceListening = false;
            if (voiceSearchBtn) {
                voiceSearchBtn.classList.remove('is-listening');
                voiceSearchBtn.setAttribute('aria-pressed', 'false');
                voiceSearchBtn.title = 'Search with voice';
            }
            if (searchInput && _speechOriginalPlaceholder) {
                if (searchInput.placeholder === 'Listening... Speak now') {
                    searchInput.placeholder = _speechOriginalPlaceholder;
                }
            }
            if (restoreFocus && searchInput) {
                searchInput.focus();
                const len = searchInput.value.length;
                try { searchInput.setSelectionRange(len, len); } catch (_) {}
            }
        }
        WO.stopVoiceSearch = stopVoiceSearch;

        if (voiceSearchBtn) {
            voiceSearchBtn.addEventListener('click', e => {
                e.preventDefault();

                // Haptic feedback on mobile if supported
                if (navigator.vibrate) {
                    try { navigator.vibrate(20); } catch (_) {}
                }

                const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
                if (!SpeechRec) {
                    if (typeof window.showToast === 'function') {
                        window.showToast('Voice search is not supported in this browser.', 3500);
                    }
                    return;
                }

                // Toggle off if currently listening
                if (_isVoiceListening) {
                    stopVoiceSearch(true);
                    return;
                }

                try {
                    // Capture existing input text so repeated mic activations append rather than overwrite
                    const existingText = (searchInput.value || '').trim();
                    _baseQueryPrefix = existingText.length > 0 ? (existingText + ' ') : '';

                    _voiceRecognition = new SpeechRec();
                    _voiceRecognition.continuous = true;
                    _voiceRecognition.interimResults = true;
                    _voiceRecognition.maxAlternatives = 1;
                    _voiceRecognition.lang = navigator.language || 'en-US';

                    _speechOriginalPlaceholder = searchInput.placeholder || 'Search websites, games, tools...';

                    _voiceRecognition.onstart = function () {
                        _isVoiceListening = true;
                        voiceSearchBtn.classList.add('is-listening');
                        voiceSearchBtn.setAttribute('aria-pressed', 'true');
                        voiceSearchBtn.title = 'Listening... Tap to stop';
                        searchInput.placeholder = 'Listening... Speak now';
                    };

                    _voiceRecognition.onresult = function (event) {
                        let interimText = '';
                        let finalText = '';

                        // Accumulate all finalized chunks and interim speech in this session
                        for (let i = 0; i < event.results.length; ++i) {
                            const res = event.results[i];
                            if (res.isFinal) {
                                finalText += res[0].transcript + ' ';
                            } else {
                                interimText += res[0].transcript;
                            }
                        }

                        const sessionTranscript = (finalText + interimText).trim();
                        if (sessionTranscript) {
                            const combinedQuery = _baseQueryPrefix + sessionTranscript;
                            searchInput.value = combinedQuery;
                            if (clearSearchBtn) clearSearchBtn.style.display = 'block';
                            searchInput.dispatchEvent(new Event('input', { bubbles: true }));
                        }
                    };

                    _voiceRecognition.onerror = function (event) {
                        console.warn('[Voice Search] Error:', event.error);
                        stopVoiceSearch(true);

                        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                            if (typeof window.showToast === 'function') {
                                window.showToast('Microphone access was denied. Please allow microphone permissions.', 4000);
                            }
                        } else if (event.error === 'network') {
                            if (typeof window.showToast === 'function') {
                                window.showToast('Voice recognition network error. Please check internet connection.', 3500);
                            }
                        } else if (event.error === 'no-speech') {
                            if (typeof window.showToast === 'function') {
                                window.showToast('No speech detected. Tap mic and try again.', 2500);
                            }
                        }
                    };

                    _voiceRecognition.onend = function () {
                        stopVoiceSearch(true);
                        // NOTE: Search will ONLY execute after user presses Enter or clicks Search submit button!
                    };

                    _voiceRecognition.start();
                } catch (err) {
                    console.error('[Voice Search] Failed to start:', err);
                    stopVoiceSearch(true);
                    if (typeof window.showToast === 'function') {
                        window.showToast('Could not start microphone: ' + (err.message || err), 3500);
                    }
                }
            });
        }

        // ── Clear button ──────────────────────────────────────────────────────
        if (clearSearchBtn) {
            clearSearchBtn.style.display = 'none';
            clearSearchBtn.addEventListener('click', () => {
                stopVoiceSearch(false);
                clearPastedImage();
                _baseQueryPrefix = '';
                searchInput.value = '';
                if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();
                clearSearchBtn.style.display = 'none';
                hideSuggestions();
                WO.activeKeywordSearchQuery = '';
                WO.renderGroups();
                searchInput.focus();
            });
        }

        if (searchSubmitBtn) {
            searchSubmitBtn.addEventListener('click', () => {
                if (_isVoiceListening) stopVoiceSearch(false);
                submitFromBar(false);
            });
        }

        // ── Delegated suggestion events ───────────────────────────────────────
        searchSuggestions.addEventListener('mousedown', function(e) {
            // Prevent input blur so click event can fire before suggestions are hidden
            e.preventDefault();
        });

        searchSuggestions.addEventListener('click', function(e) {
            const delBtn = e.target.closest('.suggestion-delete-btn');
            if (delBtn) {
                e.stopPropagation();
                const q = delBtn.dataset.query;
                const row = delBtn.closest('.suggestion-item');
                if (!q) return;
                if (row && row.classList.contains('is-removing')) return;
                deleteHistoryItem(q);
                const reducedMotion = document.documentElement.dataset.reducedMotion === 'true' ||
                    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
                if (row && !reducedMotion) {
                    row.style.maxHeight = row.offsetHeight + 'px';
                    void row.offsetHeight;
                    row.classList.add('is-removing');
                    setTimeout(() => {
                        if (!row.isConnected || searchInput.value.trim() || _pastedImageDataUrl) return;
                        renderHistorySuggestions();
                    }, 240);
                } else {
                    renderHistorySuggestions();
                }
                return;
            }
            const item = e.target.closest('.suggestion-item');
            if (item) handleSuggestionClick(item, e);
        });

        searchSuggestions.addEventListener('auxclick', function(e) {
            const item = e.target.closest('.suggestion-item');
            if (item) handleSuggestionAuxClick(item, e);
        });

        document.addEventListener('pointerdown', e => {
            if (!_searchBarWrapper?.contains(e.target) && !searchSuggestions.contains(e.target)) hideSuggestions();
        }, true);

        // ── Auto-collapse on mouse leave ──────────────────────────────────────
        // Jab mouse cursor searchbar ya suggestions dropdown se bahar jaye,
        // suggestions automatically collapse ho jaayen.
        const _searchContainer = searchInput.closest('.search-bar-container') || _searchBarWrapper;
        let _mouseLeaveTimer = null;

        function scheduleHide() {
            _mouseLeaveTimer = setTimeout(() => {
                // Only hide if input is not focused (keyboard users unaffected)
                if (document.activeElement !== searchInput) {
                    hideSuggestions();
                }
            }, 150);
        }

        function cancelScheduledHide() {
            clearTimeout(_mouseLeaveTimer);
        }

        if (_searchContainer) {
            _searchContainer.addEventListener('mouseleave', scheduleHide);
            _searchContainer.addEventListener('mouseenter', cancelScheduledHide);
        }
        if (searchSuggestions) {
            searchSuggestions.addEventListener('mouseenter', cancelScheduledHide);
            searchSuggestions.addEventListener('mouseleave', scheduleHide);
        }

        searchInput.addEventListener('blur', e => {
            if (!searchSuggestions.contains(e.relatedTarget)) hideSuggestions();
        });

        // ── Global & Search Bar Image Listeners ──────────────────────
        searchInput.addEventListener('paste', handleSearchPaste);

        // Global Paste: Pressing Ctrl+V anywhere on page catches screenshots!
        document.addEventListener('paste', e => {
            const active = document.activeElement;
            const tag = (active && active.tagName || '').toLowerCase();
            // Don't intercept if user is typing text into another editable input/modal
            if (active && active !== searchInput && (tag === 'input' || tag === 'textarea' || active.isContentEditable)) {
                const cd = e.clipboardData;
                let hasImg = false;
                if (cd && cd.items) {
                    for (let i = 0; i < cd.items.length; i++) {
                        if (cd.items[i].type && cd.items[i].type.startsWith('image/')) {
                            hasImg = true;
                            break;
                        }
                    }
                }
                if (!hasImg) return;
            }
            handleSearchPaste(e);
        });

        // Global Drag Prevention: Stop browser from opening dropped files outside search bar
        window.addEventListener('dragover', e => {
            if (e.dataTransfer) {
                e.preventDefault();
            }
        }, false);

        window.addEventListener('drop', e => {
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                const files = e.dataTransfer.files;
                let hasImg = false;
                for (let i = 0; i < files.length; i++) {
                    const f = files[i];
                    const name = (f.name || '').toLowerCase();
                    if ((f.type && f.type.startsWith('image/')) || name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp') || name.endsWith('.gif') || name.endsWith('.bmp') || name.endsWith('.svg') || name.endsWith('.avif')) {
                        hasImg = true;
                        break;
                    }
                }
                if (hasImg) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleImageDrop(e);
                }
            }
        }, false);

        // Wrapper and Input Drag & Drop Handlers
        const dragTargets = [_searchBarWrapper, searchInput].filter(Boolean);
        dragTargets.forEach(elem => {
            elem.addEventListener('dragenter', e => {
                e.preventDefault();
                e.stopPropagation();
                if (_searchBarWrapper) _searchBarWrapper.classList.add('drag-target-active');
            });

            elem.addEventListener('dragover', e => {
                e.preventDefault();
                e.stopPropagation();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                if (_searchBarWrapper) _searchBarWrapper.classList.add('drag-target-active');
            });

            elem.addEventListener('dragleave', e => {
                if (_searchBarWrapper && !elem.contains(e.relatedTarget) && !_searchBarWrapper.contains(e.relatedTarget)) {
                    _searchBarWrapper.classList.remove('drag-target-active');
                }
            });

            elem.addEventListener('drop', handleImageDrop);
        });

        if (lensSearchBtn) {
            lensSearchBtn.addEventListener('click', e => {
                e.preventDefault();
                executeGoogleLensSearch(e.ctrlKey || e.metaKey);
            });
        }

        if (pastedImageRemove) {
            pastedImageRemove.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                clearPastedImage();
                searchInput.focus();
            });
        }

        // Single tap / click on pasted thumbnail opens large lightbox preview
        if (pastedImageThumb) {
            pastedImageThumb.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                openImagePreviewModal();
            });
        }

        if (imagePreviewModalClose) {
            imagePreviewModalClose.addEventListener('click', e => {
                e.preventDefault();
                closeImagePreviewModal();
            });
        }

        if (imagePreviewModalRemove) {
            imagePreviewModalRemove.addEventListener('click', e => {
                e.preventDefault();
                closeImagePreviewModal();
                clearPastedImage();
                if (searchInput) searchInput.focus();
            });
        }

        if (imagePreviewModalSearch) {
            imagePreviewModalSearch.addEventListener('click', e => {
                e.preventDefault();
                closeImagePreviewModal();
                executeGoogleLensSearch(e.ctrlKey || e.metaKey);
            });
        }

        if (imagePreviewModal) {
            imagePreviewModal.addEventListener('click', e => {
                if (e.target === imagePreviewModal) {
                    closeImagePreviewModal();
                }
            });
        }

        // Keyboard shortcuts for an attached image.
        document.addEventListener('keydown', e => {
            // 1. Escape key closes preview modal
            if (e.key === 'Escape' && imagePreviewModal && imagePreviewModal.style.display !== 'none') {
                e.preventDefault();
                closeImagePreviewModal();
                return;
            }

            // 2. Enter key anywhere searches with Google Lens when image is attached!
            if (!e.defaultPrevented && e.key === 'Enter' && _pastedImageDataUrl) {
                const active = document.activeElement;
                const tag = (active && active.tagName || '').toLowerCase();
                if (document.querySelector('.modal-container.visible, #preferences-dialog[open]')) return;
                if (active && active !== searchInput && (tag === 'textarea' ||
                    active.closest('input, select, button, a[href], [contenteditable="true"]'))) {
                    return;
                }
                e.preventDefault();
                if (imagePreviewModal && imagePreviewModal.style.display !== 'none') {
                    closeImagePreviewModal();
                }
                executeGoogleLensSearch(e.ctrlKey || e.metaKey);
            }
        });

        if (typeof autoResizeSearchInput === 'function') autoResizeSearchInput();

        // ── One-Time Image Search Feature Announcement ──────────────────────
        function checkAndShowLensAnnouncement() {
            const KEY = 'wo_lens_intro_v1';
            try {
                if (localStorage.getItem(KEY) === 'true') return;
            } catch { return; }

            const wrapper = _searchBarWrapper || document.querySelector('.search-bar-wrapper');
            if (!wrapper) return;

            // Wait 1.2s for initial page load animations to settle
            setTimeout(() => {
                try {
                    if (localStorage.getItem(KEY) === 'true') return;
                } catch { return; }

                // Don't show if user has already attached an image in this session
                if (_pastedImageDataUrl) {
                    try { localStorage.setItem(KEY, 'true'); } catch {}
                    return;
                }

                const pill = document.createElement('div');
                pill.id = 'image-search-feature-pill';
                pill.className = 'image-search-feature-pill';
                pill.setAttribute('role', 'status');
                pill.setAttribute('aria-live', 'polite');

                const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
                const kbdKey = isMac ? '⌘' : 'Ctrl';

                pill.innerHTML = `
                    <span class="feature-pill-text">✨ <strong>New:</strong> Search with images! Simply press <kbd class="feature-kbd">${kbdKey}</kbd>+<kbd class="feature-kbd">V</kbd> or drop any screenshot into the search bar.</span>
                    <button type="button" class="feature-pill-dismiss" aria-label="Dismiss announcement" title="Got it">Got it ✕</button>
                `;

                function updatePillPos() {
                    const rect = wrapper.getBoundingClientRect();
                    pill.style.top = Math.round(rect.bottom + 10) + 'px';
                    pill.style.left = '50%';
                }

                updatePillPos();
                window.addEventListener('resize', updatePillPos, { passive: true });
                window.addEventListener('scroll', updatePillPos, { passive: true });

                document.body.appendChild(pill);

                // Animate entrance
                requestAnimationFrame(() => {
                    pill.classList.add('visible');
                });

                let dismissed = false;
                function dismiss() {
                    if (dismissed) return;
                    dismissed = true;
                    try { localStorage.setItem(KEY, 'true'); } catch {}
                    pill.classList.remove('visible');
                    pill.classList.add('hiding');
                    window.removeEventListener('resize', updatePillPos);
                    window.removeEventListener('scroll', updatePillPos);
                    setTimeout(() => {
                        if (pill.parentNode) pill.parentNode.removeChild(pill);
                    }, 320);
                }

                const dismissBtn = pill.querySelector('.feature-pill-dismiss');
                if (dismissBtn) {
                    dismissBtn.addEventListener('click', e => {
                        e.stopPropagation();
                        dismiss();
                    });
                }

                // Auto dismiss after 8.5 seconds
                const timer = setTimeout(dismiss, 8500);

                // If user clicks inside search input or pastes an image, dismiss cleanly
                if (searchInput) {
                    searchInput.addEventListener('focus', () => { clearTimeout(timer); dismiss(); }, { once: true });
                }
                document.addEventListener('paste', () => { clearTimeout(timer); dismiss(); }, { once: true });
            }, 1200);
        }

        checkAndShowLensAnnouncement();

        WO.searchMode = WO.SEARCH_MODE_GOOGLE; // keep state compat, but UI is always hybrid
        WO.activeKeywordSearchQuery = '';
    };

})(window.WO);
