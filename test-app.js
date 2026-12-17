const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const puppeteer = require('puppeteer');

const mime = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json',
};

function startServer() {
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        const name = url.pathname === '/' ? '/index.html' : url.pathname;
        if (name === '/firebase-config.js') {
            res.writeHead(200, { 'Content-Type': 'text/javascript' });
            res.end('// The smoke test supplies a simulated cloud service.');
            return;
        }
        if (!/^\/(?:index\.html|bundle\.min\.(?:js|css)|manifest\.json|sites\.json|sw\.js|icon-\d+\.png|(?:media|fonts)\/[\w./-]+)$/.test(name) ||
            name.includes('..')) {
            res.writeHead(404).end();
            return;
        }
        const file = path.join(__dirname, name);
        if (!fs.existsSync(file)) {
            res.writeHead(404).end();
            return;
        }
        res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
        fs.createReadStream(file).pipe(res);
    });
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => resolve(server));
    });
}

async function main() {
    const browser = await puppeteer.launch({
        headless: process.env.BROWSER_PATH ? true : 'shell',
        executablePath: process.env.BROWSER_PATH,
    });
    let server;

    try {
        server = await startServer();
        const page = await browser.newPage();
        page.setDefaultTimeout(8000);
        const pageErrors = [];
        page.on('pageerror', error => pageErrors.push(error.message));
        await page.setViewport({ width: 1000, height: 680 });
        await page.setRequestInterception(true);
        const base = 'http://127.0.0.1:' + server.address().port;
        page.on('request', request => {
            const url = request.url();
            if (url.startsWith(base + '/') || url.startsWith('data:')) request.continue();
            else request.abort();
        });
        await page.evaluateOnNewDocument(() => {
            if (!localStorage.getItem('googleSearchHistory')) {
                localStorage.setItem('googleSearchHistory', JSON.stringify(['test history']));
            }

            window.uploads = [];
            window.openedLinks = [];
            window.open = url => {
                if (url !== 'about:blank') openedLinks.push(url);
                return {
                    closed: false,
                    close() { this.closed = true; },
                    location: { replace: next => openedLinks.push(next) }
                };
            };
            const fetchOriginal = window.fetch;
            window.fetch = (url, options) => {
                if (url !== 'https://kappa.lol/api/upload') return fetchOriginal(url, options);
                return new Promise(resolve => uploads.push({
                    signal: options.signal,
                    reply: link => resolve({ ok: true, json: async () => ({ link }) }),
                }));
            };
            if (localStorage.getItem('use-test-cloud') === 'true') {
                const docs = new Map();
                const snapshot = name => {
                    if (name === 'groups' && !docs.has(name)) {
                        docs.set(name, { data: [...structuredClone(WO.DEFAULT_GROUPS), {
                            name: 'Added on another device', keywords: [], keywordIds: []
                        }] });
                    }
                    return { exists: () => docs.has(name), data: () => structuredClone(docs.get(name)), metadata: { fromCache: false } };
                };
                window.db = {};
                window.syncedDocs = docs;
                window.firebaseModular = {
                    doc: (_, collection, name) => name,
                    getDoc: async name => snapshot(name),
                    onSnapshot: () => () => {},
                    setDoc: async () => {},
                    serverTimestamp: () => 123,
                    runTransaction: async (_, write) => {
                        const writes = [];
                        const result = await write({
                            get: async name => snapshot(name),
                            set: (name, value, options) => writes.push([name, value, options]),
                        });
                        for (const [name, value, options] of writes) {
                            docs.set(name, options?.merge ? { ...docs.get(name), ...value } : value);
                        }
                        return result;
                    }
                };
            }
        });
        await page.goto(base, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.keyword-grid-preview-item', { visible: true });
        assert.equal(await page.$$eval('.group-card-wrapper', cards => cards.length), 12);
        assert.equal(await page.$$eval('.keyword-grid-preview-item', links => links.length), 144);

        const soundDefaults = {
            hoverSound: true, clickSound: true, hoverTone: 'wood', clickTone: 'soft',
            hoverVolume: 15, clickVolume: 100, volume: 55, hoverCooldown: 90,
        };
        const readSound = () => page.evaluate(keys => {
            const form = document.getElementById('preferences-form');
            return Object.fromEntries(keys.map(key => {
                const input = form.elements[key];
                const value = input.type === 'checkbox' ? input.checked :
                    input.type === 'range' ? input.valueAsNumber : input.value;
                return [key, value];
            }));
        }, Object.keys(soundDefaults));
        assert.deepEqual(await readSound(), soundDefaults);
        await page.evaluate(() => localStorage.setItem('wo-preferences', JSON.stringify({
            hoverSound: false, clickSound: false, hoverTone: 'soft', clickTone: 'digital',
            hoverVolume: 60, clickVolume: 30, volume: 20, hoverCooldown: 300, clockFormat: '24',
        })));
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.deepEqual(await readSound(), soundDefaults);
        assert.equal(await page.evaluate(() => WO.preferences.clockFormat), '24');
        await page.$eval('[name="hoverTone"]', input => {
            input.value = 'bell';
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.deepEqual(await readSound(), { ...soundDefaults, hoverTone: 'bell' });
        console.log('Sound defaults apply to new and existing devices, and later edits survive a reload.');

        const search = '#google-search-input';
        const suggestions = '#search-suggestions';
        const isHistoryVisible = () => page.$eval(suggestions,
            el => el.style.display !== 'none' && el.textContent.includes('test history'));

        await page.focus(search);
        assert.equal(await isHistoryVisible(), false);
        await page.keyboard.press('ArrowDown');
        assert.equal(await isHistoryVisible(), true);
        await page.keyboard.press('Escape');
        await page.$eval(search, el => { el.value = ''; });
        await page.click(search);
        assert.equal(await isHistoryVisible(), true);
        await page.evaluate(() => window.scrollBy(0, 300));
        await page.waitForFunction(() => document.querySelector('#search-suggestions').style.display === 'none');
        await page.evaluate(() => {
            document.querySelector('.keyword-grid-preview-item').scrollIntoView({ block: 'center', behavior: 'instant' });
            WO.openURLWithBrowser = url => openedLinks.push(url);
        });
        await page.click(search);
        assert.equal(await isHistoryVisible(), true);
        await page.$eval('.keyword-grid-preview-item', el => {
            el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
        });
        assert.equal(await isHistoryVisible(), false);
        await page.locator('.keyword-grid-preview-item').click();
        assert.equal(await isHistoryVisible(), false);
        assert(await page.evaluate(() => openedLinks.length > 0));
        await page.click(search);
        await page.type(search, 'cineby');
        await page.waitForSelector('.keyword-suggestion-item', { visible: true });
        await page.keyboard.press('Enter');
        assert.equal(await isHistoryVisible(), false);
        console.log('Search history stays closed on page load, scroll, and bookmark clicks, and opens through search.');

        const deepAmazonUrl = 'https://www.amazon.com/Apple-iPhone-15/dp/B0CHX2F5QT?ref=test';
        await page.click(search);
        await page.$eval(search, (el, value) => {
            el.value = value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
        }, deepAmazonUrl);
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => openedLinks.at(-1)), deepAmazonUrl);
        await page.click(search);
        await page.waitForSelector('#search-suggestions .suggestion-item[data-query]', { visible: true });
        const linkHistoryCheck = await page.evaluate(() => {
            const item = document.querySelector('#search-suggestions .suggestion-item[data-query]');
            const text = item?.querySelector('.suggestion-text')?.textContent || '';
            const favicon = item?.querySelector('img.suggestion-favicon')?.getAttribute('src') || '';
            const stored = JSON.parse(localStorage.getItem('googleSearchHistory') || '[]');
            return { text, favicon, query: item?.dataset.query || '', storedFirst: stored[0] };
        });
        assert.equal(linkHistoryCheck.text, 'Amazon');
        assert.equal(linkHistoryCheck.query, deepAmazonUrl);
        assert(linkHistoryCheck.favicon.includes('amazon.com'));
        assert.equal(linkHistoryCheck.storedFirst?.title, 'Amazon');
        assert(linkHistoryCheck.storedFirst?.favicon?.includes('amazon.com'));
        await page.click('#search-suggestions .suggestion-item[data-query]');
        assert.equal(await page.evaluate(() => openedLinks.at(-1)), deepAmazonUrl);
        console.log('Pasted website links save to search history with proper name and favicon.');

        await page.click(search);
        await page.waitForSelector('#search-suggestions .suggestion-delete-btn');
        await page.$eval('#search-suggestions .suggestion-delete-btn', btn => btn.click());
        assert.equal(await page.evaluate(() =>
            document.querySelector('#search-suggestions .suggestion-item[data-query]')?.classList.contains('is-removing')
        ), true);
        await page.waitForFunction(() =>
            document.querySelectorAll('#search-suggestions .suggestion-item[data-query]').length === 1
        );
        await page.keyboard.press('Escape');
        console.log('Removing a search history item plays the visual removal transition before removing the row.');

        const hoverSoundChecks = await page.evaluate(() => {
            let calls = 0;
            const orig = WO.playHoverSound;
            WO.playHoverSound = (...args) => { calls++; return orig.apply(WO, args); };
            const container = document.getElementById('groups-container');
            const tile = container.querySelector('.keyword-grid-preview-item');
            const icon = tile.querySelector('.keyword-grid-icon');
            const text = tile.querySelector('.keyword-grid-text');
            const counter = tile.querySelector('.keyword-click-counter');
            tile.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            icon?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            text?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            counter?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            const withinTileCalls = calls;
            tile.closest('.group-card').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            const afterLeaveCalls = calls;
            tile.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            const reenterCalls = calls;
            container.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
            WO.playHoverSound = orig;
            return { withinTileCalls, afterLeaveCalls, reenterCalls };
        });
        assert.deepEqual(hoverSoundChecks, { withinTileCalls: 1, afterLeaveCalls: 1, reenterCalls: 2 });
        console.log('Tile hover sound plays once on entry, not while moving inside or leaving.');

        await page.click('#preferences-button');
        await page.waitForSelector('#preferences-dialog[open]');
        await page.keyboard.press('Escape');
        await page.click('#add-fab');
        await page.waitForFunction(() => document.activeElement.id === 'group-name-input');
        await page.keyboard.down('Shift');
        await page.keyboard.press('Tab');
        await page.keyboard.up('Shift');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'cancel-group-btn');
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'group-name-input');
        await page.keyboard.type('Offline smoke group');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => WO.groups.some(g => g.name === 'Offline smoke group'));
        await page.waitForFunction(() => document.activeElement.id === 'add-fab').catch(async error => {
            const state = await page.evaluate(() => ({
                focus: document.activeElement.id,
                dialogOpen: document.querySelector('#group-modal').classList.contains('visible'),
            }));
            throw new Error('Add Group did not restore focus: ' + JSON.stringify(state), { cause: error });
        });
        console.log('The Add Group dialog keeps keyboard focus and returns it to the opener.');

        await page.evaluate(() => {
            window.attachImage = filename => {
                const data = new DataTransfer();
                data.items.add(new File([filename], filename, { type: 'image/png' }));
                document.querySelector('#google-search-input').dispatchEvent(
                    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })
                );
            };
            attachImage('first.png');
        });
        await page.waitForSelector('#pasted-image-chip', { visible: true });
        assert.equal(await page.evaluate(() => uploads.length), 0);
        await page.click('#lens-search-btn');
        await page.waitForFunction(() => uploads.length === 1);
        await page.click('#pasted-image-remove');
        assert(await page.evaluate(() => uploads[0].signal.aborted));
        await page.evaluate(() => attachImage('second.png'));
        await page.waitForSelector('#pasted-image-chip', { visible: true });
        assert.equal(await page.evaluate(() => uploads.length), 1);
        await page.click('#lens-search-btn');
        await page.waitForFunction(() => uploads.length === 2);
        await page.evaluate(() => {
            uploads[0].reply('https://example.invalid/removed.png');
            uploads[1].reply('https://example.invalid/current.png');
        });
        await page.waitForFunction(() => openedLinks.some(url => url.includes('lens.google.com')));
        assert.equal(await page.evaluate(() => new URL(openedLinks.at(-1)).searchParams.get('url')), 'https://example.invalid/current.png');
        console.log('Image search uploads on submit, cancels removal, and ignores stale responses.');

        await page.evaluate(async () => {
            await WO.addKeywordToGroup(WO.groups.findIndex(g => g.name === 'Offline smoke group'));
            document.getElementById('add-keyword-input').value = 'https://example.invalid/smoke';
            document.getElementById('add-keyword-desc-input').value = 'Offline description';
            await WO.saveNewKeyword();
            localStorage.setItem('use-test-cloud', 'true');
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.syncedDocs?.get('groups')?.data.some(g =>
            g.name === 'Offline smoke group' && g.keywords.includes('https://example.invalid/smoke')));
        assert(await page.evaluate(() => WO.groups.some(g => g.name === 'Added on another device')));
        assert(await page.evaluate(() => Object.values(syncedDocs.get('keywordDescriptions')).includes('Offline description')));
        assert.equal(await page.evaluate(() => WO.syncStatus), 'saved');
        console.log('Offline groups, bookmarks, and comments survive reload and sync alongside new cloud data.');

        await page.waitForFunction(async () => navigator.serviceWorker.controller && Boolean(await caches.match('/index.html')));
        await new Promise(resolve => server.close(resolve));
        await page.goto(base + '/?action=add-group', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#group-modal.visible');
        assert.deepEqual(pageErrors, []);
        console.log('The installed app shortcut opens Add Group with the server offline.');
    } finally {
        if (server?.listening) server.close();
        await browser.close();
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
