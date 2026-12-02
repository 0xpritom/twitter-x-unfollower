// Background service worker: handles Inactive Accounts inspection and Mobile follower-count fallback.

let activeCheckTabId = null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'checkInactiveUser' || request.action === 'checkProfileStats') {
        const needActivity = request.action === 'checkInactiveUser' ? true : !!request.needActivity;
        const needFollowers = request.action === 'checkProfileStats' ? true : !!request.needFollowers;

        checkUserProfileInTab(request.handle, request.baseOrigin || 'https://x.com', {
            needActivity,
            needFollowers
        })
            .then((result) => sendResponse(result))
            .catch((err) => sendResponse({ status: 'error', reason: err?.message || 'Unknown error' }));
        return true;
    }

    if (request.action === 'abortInactiveCheck') {
        if (activeCheckTabId !== null) {
            const tabIdToClose = activeCheckTabId;
            activeCheckTabId = null;
            chrome.tabs.remove(tabIdToClose).catch(() => {});
        }
        sendResponse({ ok: true });
        return false;
    }
});

function waitForTabLoad(tabId, timeoutMs = 15000) {
    return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            chrome.tabs.onUpdated.removeListener(listener);
            clearTimeout(timer);
            resolve();
        };

        const listener = (updatedTabId, changeInfo) => {
            if (updatedTabId === tabId && changeInfo.status === 'complete') {
                finish();
            }
        };

        const timer = setTimeout(finish, timeoutMs);
        chrome.tabs.onUpdated.addListener(listener);
    });
}

// Executed inside the temporary background tab to inspect profile stats + rendered posts & replies
function inspectProfileTimelineInPage(needActivity) {
    const bodyText = (document.body?.innerText || '').toLowerCase();

    function extractFollowersCount() {
        const links = document.querySelectorAll('a[href*="/followers"], a[href*="/verified_followers"]');
        for (const link of links) {
            const txt = (link.innerText || link.textContent || '').replace(/,/g, '').trim();
            const match = txt.match(/([\d.]+)\s*([KMBkmb])?\s*Followers?/i);
            if (match) {
                const num = parseFloat(match[1]);
                if (!isNaN(num)) {
                    const unit = match[2] ? match[2].toUpperCase() : '';
                    if (unit === 'K') return Math.round(num * 1000);
                    if (unit === 'M') return Math.round(num * 1000000);
                    if (unit === 'B') return Math.round(num * 1000000000);
                    return Math.round(num);
                }
            }
        }
        return null;
    }

    const followersCount = extractFollowersCount();

    if (
        bodyText.includes('account suspended') ||
        bodyText.includes("this account doesn't exist") ||
        bodyText.includes('this account doesn’t exist')
    ) {
        return { ready: true, state: 'unavailable', followersCount };
    }

    if (
        bodyText.includes('rate limit exceeded') ||
        bodyText.includes('something went wrong. try reloading')
    ) {
        return { ready: true, state: 'rate_limited', followersCount };
    }

    // If we only needed follower stats (mobile HoverCard fallback), return as soon as followersCount is ready
    if (!needActivity && followersCount !== null) {
        return { ready: true, state: 'stats_only', followersCount };
    }

    if (
        bodyText.includes('these posts are protected') ||
        bodyText.includes('these tweets are protected')
    ) {
        return { ready: true, state: 'protected', followersCount };
    }

    const articles = Array.from(document.querySelectorAll('article[data-testid="tweet"]'));
    if (articles.length > 0) {
        let newestOwnMs = null;
        let newestAnyNonPinnedMs = null;
        let newestPinnedMs = null;

        for (const article of articles) {
            const socialContext = article.querySelector('[data-testid="socialContext"]');
            const contextText = (socialContext?.innerText || '').toLowerCase();

            if (article.innerText && /\bpromoted\b/i.test(article.innerText)) continue;

            const timeEl = article.querySelector('time[datetime]');
            if (!timeEl) continue;

            const iso = timeEl.getAttribute('datetime');
            const ms = Date.parse(iso);
            if (isNaN(ms)) continue;

            if (contextText.includes('pinned')) {
                if (newestPinnedMs === null || ms > newestPinnedMs) {
                    newestPinnedMs = ms;
                }
                continue;
            }

            if (newestAnyNonPinnedMs === null || ms > newestAnyNonPinnedMs) {
                newestAnyNonPinnedMs = ms;
            }

            const isRepost = contextText.includes('reposted') || contextText.includes('retweeted');
            if (!isRepost) {
                if (newestOwnMs === null || ms > newestOwnMs) {
                    newestOwnMs = ms;
                }
            }
        }

        const bestMs = newestOwnMs !== null
            ? newestOwnMs
            : (newestAnyNonPinnedMs !== null ? newestAnyNonPinnedMs : newestPinnedMs);
        return {
            ready: true,
            state: 'tweets_found',
            followersCount,
            tweetCount: articles.length,
            lastActivityIso: bestMs !== null ? new Date(bestMs).toISOString() : null,
            onlyPinnedOrNoTimestamp: bestMs === null
        };
    }

    const hasEmptyState = Boolean(document.querySelector('[data-testid="emptyState"]'));
    const hasProfileHeader = Boolean(
        document.querySelector('[data-testid="UserName"]') ||
        document.querySelector('[data-testid="primaryColumn"]')
    );

    if (
        hasEmptyState ||
        bodyText.includes("hasn't posted") ||
        bodyText.includes("hasn’t posted") ||
        bodyText.includes('no posts yet')
    ) {
        return { ready: true, state: 'empty', followersCount };
    }

    if (hasProfileHeader) {
        const headerEls = document.querySelectorAll('[data-testid="primaryColumn"] h2 ~ div, [data-testid="primaryColumn"] [dir="ltr"]');
        for (const el of headerEls) {
            const txt = (el.innerText || '').trim().toLowerCase();
            if (/^0\s+posts?$/i.test(txt) || /^0\s+tweets?$/i.test(txt)) {
                return { ready: true, state: 'empty', followersCount };
            }
        }
    }

    const hasSpinner = Boolean(document.querySelector('[role="progressbar"]'));
    return {
        ready: false,
        followersCount,
        hasProfileHeader,
        hasSpinner
    };
}

async function checkUserProfileInTab(handle, baseOrigin, { needActivity = true, needFollowers = false } = {}) {
    const cleanHandle = String(handle || '').replace(/^@/, '').trim();
    if (!cleanHandle) {
        return { status: 'error', reason: 'Missing handle' };
    }

    const pathSuffix = needActivity ? '/with_replies' : '';
    const url = `${baseOrigin}/${encodeURIComponent(cleanHandle)}${pathSuffix}`;
    let tab = null;

    try {
        tab = await chrome.tabs.create({ url, active: false });
        activeCheckTabId = tab.id;

        await waitForTabLoad(tab.id, 15000);
        await sleep(needActivity ? 900 : 600);

        let lastProbe = null;
        const maxAttempts = needActivity ? 16 : 12;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            if (activeCheckTabId !== tab.id) {
                return { status: 'aborted' };
            }

            let execResults;
            try {
                execResults = await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: inspectProfileTimelineInPage,
                    args: [needActivity]
                });
            } catch (e) {
                return { status: 'aborted', reason: e?.message || 'Tab closed' };
            }

            const res = execResults?.[0]?.result;
            lastProbe = res;

            if (res?.ready) {
                if (res.state === 'stats_only') {
                    return {
                        status: 'ok',
                        followersCount: res.followersCount
                    };
                }
                if (res.state === 'tweets_found') {
                    return {
                        status: 'ok',
                        followersCount: res.followersCount,
                        zeroPosts: false,
                        lastActivityIso: res.lastActivityIso,
                        onlyPinned: !!res.onlyPinnedOrNoTimestamp
                    };
                }
                if (res.state === 'empty') {
                    return {
                        status: 'ok',
                        followersCount: res.followersCount,
                        zeroPosts: true,
                        lastActivityIso: null
                    };
                }
                if (res.state === 'protected') {
                    return {
                        status: 'skip_uncertain',
                        followersCount: res.followersCount,
                        reason: 'Protected account'
                    };
                }
                if (res.state === 'unavailable') {
                    return { status: 'skip_uncertain', reason: 'Unavailable/Suspended' };
                }
                if (res.state === 'rate_limited') {
                    return { status: 'rate_limited', reason: 'Profile view rate limited' };
                }
            }

            if (res?.hasProfileHeader && !res?.hasSpinner && attempt >= 8) {
                return {
                    status: 'ok',
                    followersCount: res.followersCount ?? null,
                    zeroPosts: needActivity,
                    lastActivityIso: null
                };
            }

            await sleep(500);
        }

        if (lastProbe?.hasProfileHeader) {
            return {
                status: 'ok',
                followersCount: lastProbe.followersCount ?? null,
                zeroPosts: needActivity,
                lastActivityIso: null
            };
        }

        return {
            status: 'skip_uncertain',
            followersCount: lastProbe?.followersCount ?? null,
            reason: 'Profile load timeout'
        };
    } finally {
        if (tab?.id) {
            if (activeCheckTabId === tab.id) {
                activeCheckTabId = null;
            }
            await chrome.tabs.remove(tab.id).catch(() => {});
        }
    }
}
