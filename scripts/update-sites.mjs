/**
 * Refreshes sites.json by following standard HTTP redirects and verifying liveness
 * for user-configured authorized entryUrl endpoints.
 *
 * Usage:
 *   node scripts/update-sites.mjs [--dry-run] [--check]
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITES_PATH = join(ROOT, 'sites.json');
const FETCH_TIMEOUT_MS = 10000;

function isSafeHttpUrl(value) {
    if (!value || typeof value !== 'string') return false;
    try {
        const u = new URL(value.trim());
        return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
        return false;
    }
}

async function resolveEntry(entry) {
    if (!isSafeHttpUrl(entry?.entryUrl)) {
        throw new Error('Missing or invalid entryUrl');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
        const res = await fetch(entry.entryUrl, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
                'User-Agent': 'WebsiteOrganiser-LinkUpdater/1.0',
                'Accept': 'text/html,application/json,*/*;q=0.8'
            }
        });

        if (!res.ok && res.status >= 400) {
            throw new Error(`HTTP ${res.status}`);
        }

        const finalUrl = new URL(res.url);
        return entry.preservePath ? finalUrl.href : `${finalUrl.origin}/`;
    } finally {
        clearTimeout(timer);
    }
}

async function main() {
    const args = new Set(process.argv.slice(2));
    const dryRun = args.has('--dry-run');
    const check = args.has('--check');

    const raw = readFileSync(SITES_PATH, 'utf8');
    const current = JSON.parse(raw);
    const now = new Date().toISOString();

    const next = {
        updatedAt: now,
        sites: {}
    };

    const entries = Object.entries(current?.sites || {});
    let failures = 0;

    for (const [siteId, entry] of entries) {
        if (!entry || typeof entry !== 'object') continue;
        try {
            const resolvedUrl = await resolveEntry(entry);
            next.sites[siteId] = {
                ...entry,
                resolvedUrl,
                checkedAt: now,
                status: 'alive'
            };
            console.log(`[ok] ${siteId}: ${entry.resolvedUrl || '(none)'} -> ${resolvedUrl}`);
        } catch (err) {
            failures += 1;
            next.sites[siteId] = {
                ...entry,
                checkedAt: now,
                status: 'unreachable'
            };
            console.error(`[fail] ${siteId}: ${err.message} (keeping ${entry.resolvedUrl || 'existing'})`);
        }
    }

    if (!dryRun) {
        writeFileSync(SITES_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
        console.log(`Updated ${SITES_PATH}`);
    } else {
        console.log('(dry run — sites.json not written)');
    }

    if (check && failures > 0) {
        process.exit(1);
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
