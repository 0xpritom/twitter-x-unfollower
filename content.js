let isRunning = false;
let activeFilters = {
    unfollowAll: false,
    nonMutual: true,
    unverified: false,
    inactive: false,
    inactiveDays: 25,
    affiliateProtection: true,
    protectionEnabled: false,
    minFollowers: '',
    maxFollowers: ''
};
let unfollowedCount = 0;

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'start') {
        if (!isRunning) {
            isRunning = true;
            activeFilters = {
                unfollowAll: !!request.filters?.unfollowAll,
                nonMutual: !!request.filters?.nonMutual,
                unverified: !!request.filters?.unverified,
                inactive: !!request.filters?.inactive,
                inactiveDays: Math.max(1, parseInt(request.filters?.inactiveDays, 10) || 25),
                affiliateProtection: request.filters?.affiliateProtection !== false,
                protectionEnabled: !!request.filters?.protectionEnabled,
                minFollowers: request.filters?.minFollowers ?? '',
                maxFollowers: request.filters?.maxFollowers ?? ''
            };
            unfollowedCount = 0;
            startUnfollowing();
            sendResponse({ status: 'started', filters: activeFilters });
        }
    } else if (request.action === 'stop') {
        isRunning = false;
        chrome.runtime.sendMessage({ action: 'abortInactiveCheck' }).catch(() => {});
        sendResponse({ status: 'stopped' });
    }
    return true;
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sendStatus(text) {
    chrome.runtime.sendMessage({ action: 'statusUpdate', text }).catch(() => {});
}

// Dispatch mouse / pointer events to trigger Twitter HoverCard
function triggerHover(element) {
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;

    const mouseEvents = ['pointerover', 'mouseover', 'pointerenter', 'mouseenter', 'mousemove'];
    mouseEvents.forEach((eventType) => {
        const event = new MouseEvent(eventType, {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX,
            clientY
        });
        element.dispatchEvent(event);
    });
}

function triggerUnhover(element) {
    if (!element) return;
    const mouseEvents = ['mousemove', 'mouseout', 'pointerout', 'mouseleave', 'pointerleave'];
    mouseEvents.forEach((eventType) => {
        const event = new MouseEvent(eventType, {
            bubbles: true,
            cancelable: true,
            view: window
        });
        element.dispatchEvent(event);
    });
}

// Extract @handle from a UserCell
function extractUserHandle(cell) {
    const reserved = new Set([
        'home', 'explore', 'notifications', 'messages', 'search',
        'settings', 'compose', 'i', 'tos', 'privacy', 'following', 'followers'
    ]);

    const links = cell.querySelectorAll('a[href^="/"]');
    for (const link of links) {
        const href = link.getAttribute('href') || '';
        const match = href.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
        if (match && !reserved.has(match[1].toLowerCase())) {
            return match[1];
        }
    }

    const text = cell.innerText || '';
    const atMatch = text.match(/@([A-Za-z0-9_]{1,15})/);
    return atMatch ? atMatch[1] : null;
}

// Inspect React Props / Fiber if accessible
function getReactUserData(element) {
    if (!element) return null;
    try {
        const keys = Object.keys(element);
        const fiberKey = keys.find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
        const propsKey = keys.find((k) => k.startsWith('__reactProps$'));

        if (propsKey && element[propsKey]?.user) {
            return element[propsKey].user;
        }

        if (fiberKey && element[fiberKey]) {
            let curr = element[fiberKey];
            let depth = 0;
            while (curr && depth < 20) {
                if (curr.memoizedProps) {
                    if (curr.memoizedProps.user) return curr.memoizedProps.user;
                    if (curr.memoizedProps.targetUser) return curr.memoizedProps.targetUser;
                }
                if (curr.stateNode?.props?.user) {
                    return curr.stateNode.props.user;
                }
                curr = curr.return;
                depth++;
            }
        }
    } catch (e) {
        // Silently catch in isolated world
    }
    return null;
}

// Check if account has gold verification badge
function isGoldVerifiedAccount(cell) {
    const labelledElements = cell.querySelectorAll('[aria-label]');
    for (const el of labelledElements) {
        const label = el.getAttribute('aria-label').toLowerCase();
        if (label.includes('organization') || label.includes('gold checkmark') || label === 'verified organization') {
            return true;
        }
    }

    const svgs = cell.querySelectorAll('svg');
    for (const svg of svgs) {
        const svgHtml = svg.outerHTML.toLowerCase();
        const goldHexes = ['#f4c845', '#df9319', '#f9ca57', '#d8a53b', '#ce9b1f', '#dca932', '#cba543', '#e4b63f', '#edd55b', '#ffad1f'];
        if (goldHexes.some((hex) => svgHtml.includes(hex))) {
            return true;
        }

        const elementsToCheck = [svg, ...Array.from(svg.querySelectorAll('*'))];
        for (const el of elementsToCheck) {
            const styles = window.getComputedStyle(el);
            const colors = [styles.color, styles.fill];
            for (const c of colors) {
                if (!c || c === 'none' || c === 'transparent') continue;
                const match = c.match(/\d+/g);
                if (match && match.length >= 3) {
                    const r = parseInt(match[0], 10);
                    const g = parseInt(match[1], 10);
                    const b = parseInt(match[2], 10);
                    if (r > 170 && g > 110 && b < 130 && r >= g && g > b) {
                        return true;
                    }
                }
            }
        }
    }
    return false;
}

// Check if account has any verification badge (Gold, Blue, Govt/Official)
function isAccountVerified(cell) {
    if (isGoldVerifiedAccount(cell)) return true;

    if (cell.querySelector('[data-testid="icon-verified"]')) {
        return true;
    }

    const labelledElements = cell.querySelectorAll('[aria-label]');
    for (const el of labelledElements) {
        const label = el.getAttribute('aria-label').toLowerCase();
        if (
            label.includes('verified') ||
            label.includes('blue checkmark') ||
            label.includes('official') ||
            label.includes('government')
        ) {
            return true;
        }
    }

    const svgs = cell.querySelectorAll('svg');
    for (const svg of svgs) {
        const svgHtml = svg.outerHTML.toLowerCase();
        if (svgHtml.includes('verified') || svgHtml.includes('1d9bf0')) {
            return true;
        }
    }

    const userData = getReactUserData(cell);
    if (userData) {
        if (userData.is_blue_verified || userData.verified || userData.ext_is_blue_verified || userData.verified_type) {
            return true;
        }
    }

    return false;
}

// Check if account has an X Affiliate badge (square organization logo next to verified badge)
function hasAffiliateBadge(cell, userHandle = null) {
    // 1. Check explicit aria-label, title, or data-testid attributes anywhere in cell
    const attrEls = cell.querySelectorAll('[aria-label], [title], [data-testid]');
    for (const el of attrEls) {
        const aria = (el.getAttribute('aria-label') || '').toLowerCase();
        const title = (el.getAttribute('title') || '').toLowerCase();
        const testId = (el.getAttribute('data-testid') || '').toLowerCase();
        if (aria.includes('affiliat') || title.includes('affiliat') || testId.includes('affiliat')) {
            return true;
        }
    }

    // 2. Inside User-Name row, check for affiliate organization square profile_images <img> (ignoring emojis)
    const nameContainer = cell.querySelector('[data-testid="User-Name"]') || cell;
    const imgs = nameContainer.querySelectorAll('img');
    for (const img of imgs) {
        if (img.closest('[data-testid^="UserAvatar-Container"]')) continue;
        const src = (img.getAttribute('src') || '').toLowerCase();
        if (src.includes('emoji')) continue;
        if (src.includes('profile_images') || src.includes('twimg.com/profile_images')) {
            return true;
        }
    }

    // 3. Check if User-Name contains a link to a distinct parent organization handle wrapping a badge/image
    if (userHandle) {
        const lowerSelf = userHandle.toLowerCase();
        const nameLinks = nameContainer.querySelectorAll('a[href^="/"]');
        for (const link of nameLinks) {
            const href = link.getAttribute('href') || '';
            const match = href.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
            if (match && match[1].toLowerCase() !== lowerSelf && link.querySelector('img, svg')) {
                return true;
            }
        }
    }

    // 4. React user data fallback if accessible
    const userData = getReactUserData(cell);
    if (userData?.affiliates_highlighted_label?.label) {
        return true;
    }

    return false;
}

function hasAffiliateInHoverCard(hoverCard) {
    if (!hoverCard) return false;
    const text = (hoverCard.innerText || '').toLowerCase();
    if (text.includes('affiliated with')) return true;

    const attrEls = hoverCard.querySelectorAll('[aria-label], [title], [data-testid]');
    for (const el of attrEls) {
        const aria = (el.getAttribute('aria-label') || '').toLowerCase();
        const title = (el.getAttribute('title') || '').toLowerCase();
        const testId = (el.getAttribute('data-testid') || '').toLowerCase();
        if (aria.includes('affiliat') || title.includes('affiliat') || testId.includes('affiliat')) {
            return true;
        }
    }
    return false;
}

// Parse string representation of follower numbers (e.g. "850", "1.2K Followers", "3.5M", "1,200")
function parseFollowerCount(text) {
    if (text === null || text === undefined) return null;
    if (typeof text === 'number') return isNaN(text) ? null : text;

    const str = String(text).replace(/,/g, '').trim();
    // Prefer explicit "<number> Followers" match so Following counts aren't picked up accidentally
    const explicitMatch = str.match(/([\d.]+)\s*([KMBkmb])?\s*Followers?/i);
    const match = explicitMatch || str.match(/^([\d.]+)\s*([KMBkmb])?$/);
    if (!match) return null;

    const num = parseFloat(match[1]);
    if (isNaN(num)) return null;

    const unit = match[2] ? match[2].toUpperCase() : '';
    if (unit === 'K') return Math.round(num * 1000);
    if (unit === 'M') return Math.round(num * 1000000);
    if (unit === 'B') return Math.round(num * 1000000000);
    return Math.round(num);
}

function isMobileOrTouch() {
    return (
        window.matchMedia('(pointer: coarse)').matches ||
        window.innerWidth < 700 ||
        /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
    );
}

// Retrieve follower count via React data, HoverCard (desktop), or profile tab fallback (mobile/if hovercard absent)
async function getFollowerCount(cell, handle = null, needActivity = false) {
    const userData = getReactUserData(cell);
    if (userData) {
        const count = userData.followers_count ?? userData.normal_followers_count ?? userData.legacy?.followers_count;
        if (count !== undefined && count !== null) {
            return {
                count: typeof count === 'number' ? count : parseFollowerCount(String(count)),
                isVerifiedInHoverCard: !!(userData.is_blue_verified || userData.verified || userData.ext_is_blue_verified),
                isAffiliatedInHoverCard: !!userData.affiliates_highlighted_label?.label,
                prefetchedProfile: null
            };
        }
    }

    // Try HoverCard on desktop viewports (mobile touch X does not render HoverCards)
    if (!isMobileOrTouch()) {
        const nameLink = cell.querySelector('[data-testid="User-Name"] a') ||
                         cell.querySelector('a[href^="/"][role="link"]') ||
                         cell.querySelector('a[href^="/"]');

        if (nameLink) {
            triggerHover(nameLink);

            let count = null;
            let isVerifiedInHoverCard = false;
            let isAffiliatedInHoverCard = false;

            // Poll for HoverCard popup (up to ~1.2s)
            for (let attempt = 0; attempt < 8; attempt++) {
                if (!isRunning) break;
                await sleep(150);

                const hoverCard = document.querySelector('[data-testid="HoverCard"]') ||
                                  document.querySelector('[data-testid="HoverCardContainer"]') ||
                                  document.querySelector('[role="dialog"]');

                if (hoverCard) {
                    if (
                        hoverCard.querySelector('[data-testid="icon-verified"]') ||
                        hoverCard.querySelector('[aria-label*="Verified"]') ||
                        hoverCard.querySelector('[aria-label*="verified"]')
                    ) {
                        isVerifiedInHoverCard = true;
                    }

                    if (hasAffiliateInHoverCard(hoverCard)) {
                        isAffiliatedInHoverCard = true;
                    }

                    const followerLinks = hoverCard.querySelectorAll('a[href*="/followers"], a[href*="/verified_followers"]');
                    for (const el of followerLinks) {
                        const text = el.innerText || el.textContent || '';
                        const parsed = parseFollowerCount(text);
                        if (parsed !== null) {
                            count = parsed;
                            break;
                        }
                    }

                    if (count === null) {
                        const hcText = hoverCard.innerText || hoverCard.textContent || '';
                        const match = hcText.match(/([\d.,]+\s*[KMBkmb]?)\s*Followers?/i);
                        if (match) {
                            count = parseFollowerCount(match[0]);
                        }
                    }
                }

                if (count !== null) break;
            }

            triggerUnhover(nameLink);
            await sleep(100);

            const hc = document.querySelector('[data-testid="HoverCard"]');
            if (hc) hc.remove();

            if (count !== null) {
                return { count, isVerifiedInHoverCard, isAffiliatedInHoverCard, prefetchedProfile: null };
            }
        }
    }

    // Inline text fallback
    const cellText = cell.innerText || '';
    const match = cellText.match(/([\d.,]+\s*[KMBkmb]?)\s*Followers?/i);
    if (match) {
        return {
            count: parseFollowerCount(match[0]),
            isVerifiedInHoverCard: false,
            isAffiliatedInHoverCard: false,
            prefetchedProfile: null
        };
    }

    // Mobile / HoverCard-unavailable fallback: read follower count from background profile tab
    if (handle && isRunning) {
        try {
            const profileRes = await chrome.runtime.sendMessage({
                action: 'checkProfileStats',
                handle,
                baseOrigin: window.location.origin,
                needActivity
            });
            if (profileRes && typeof profileRes.followersCount === 'number') {
                return {
                    count: profileRes.followersCount,
                    isVerifiedInHoverCard: false,
                    isAffiliatedInHoverCard: false,
                    prefetchedProfile: needActivity ? profileRes : null
                };
            }
            return {
                count: null,
                isVerifiedInHoverCard: false,
                isAffiliatedInHoverCard: false,
                prefetchedProfile: profileRes || null
            };
        } catch (e) {
            // Fall through safely
        }
    }

    return { count: null, isVerifiedInHoverCard: false, isAffiliatedInHoverCard: false, prefetchedProfile: null };
}

function isProtectedByFollowerRange(followersCount, minFollowers, maxFollowers) {
    const hasMin = minFollowers !== '' && minFollowers !== null && minFollowers !== undefined;
    const hasMax = maxFollowers !== '' && maxFollowers !== null && maxFollowers !== undefined;

    const min = hasMin ? Number(minFollowers) : null;
    const max = hasMax ? Number(maxFollowers) : null;

    if (hasMin && hasMax) {
        return followersCount >= min && followersCount <= max;
    }
    if (hasMin) {
        return followersCount >= min;
    }
    if (hasMax) {
        return followersCount <= max;
    }
    return false;
}

function isFastMode() {
    return activeFilters.unfollowAll || (!activeFilters.inactive && !activeFilters.protectionEnabled);
}

async function waitForConfirmButton(maxWaitMs = 2000) {
    const start = Date.now();
    while (isRunning && Date.now() - start < maxWaitMs) {
        const btn = document.querySelector('[data-testid="confirmationSheetConfirm"]') ||
            Array.from(document.querySelectorAll('[role="button"], button')).find((b) => b.textContent.trim() === 'Unfollow');
        if (btn) return btn;
        await sleep(80);
    }
    return null;
}

function getSummaryStatusText() {
    if (activeFilters.unfollowAll) {
        return 'Fast Running: Unfollow All';
    }
    const active = [];
    if (activeFilters.nonMutual) active.push('Non-Mutuals');
    if (activeFilters.unverified) active.push('Unverified');
    if (activeFilters.inactive) active.push(`Inactive ${activeFilters.inactiveDays}d`);
    const prefix = isFastMode() ? 'Fast Running' : 'Running';
    return active.length ? `${prefix}: ${active.join(', ')}` : 'Unfollowing in progress...';
}

async function startUnfollowing() {
    console.log('Started Smart Unfollowing Process with filters:', activeFilters);
    sendStatus(getSummaryStatusText());

    while (isRunning) {
        const userCells = Array.from(document.querySelectorAll('[data-testid="UserCell"]'));
        let actedOnUser = false;
        let rateLimitDetected = false;

        for (const cell of userCells) {
            if (!isRunning) break;
            if (cell.dataset.processed === 'true') continue;

            const textContent = cell.innerText || '';
            const isMutual = textContent.includes('Follows you');
            const isPending = textContent.includes('Pending');
            const isGoldVerified = isGoldVerifiedAccount(cell);
            let isVerified = isAccountVerified(cell);
            const handle = extractUserHandle(cell);

            if (isPending) {
                cell.dataset.processed = 'true';
                continue;
            }

            let shouldUnfollow = false;
            let skipReason = '';
            let actionReason = '';
            let actionCategory = ''; // 'unfollowAll' | 'nonMutual' | 'unverified' | 'inactive'
            let prefetchedProfile = null;

            if (activeFilters.unfollowAll) {
                shouldUnfollow = true;
                actionCategory = 'unfollowAll';
                actionReason = 'Unfollow All mode (unfollowing everyone)';
            } else {
                // =====================================================
                // STEP 1: MASTER SAFETY PROTECTIONS (Never unfollow)
                // =====================================================
                if (isGoldVerified) {
                    skipReason = 'Gold verified organization (Protected)';
                } else if (activeFilters.affiliateProtection && hasAffiliateBadge(cell, handle)) {
                    skipReason = 'Affiliate badge account (Protected)';
                } else if (activeFilters.protectionEnabled) {
                    sendStatus(handle ? `Checking followers @${handle}...` : 'Checking followers...');
                    const hoverRes = await getFollowerCount(cell, handle, activeFilters.inactive);
                    if (!isRunning) break;

                    const { count: followers, isVerifiedInHoverCard, isAffiliatedInHoverCard } = hoverRes;
                    prefetchedProfile = hoverRes.prefetchedProfile || null;

                    if (prefetchedProfile?.status === 'rate_limited') {
                        rateLimitDetected = true;
                        break;
                    }

                    if (isVerifiedInHoverCard) {
                        isVerified = true;
                    }

                    if (activeFilters.affiliateProtection && isAffiliatedInHoverCard) {
                        skipReason = 'Affiliate badge account (Protected)';
                    } else if (followers === null) {
                        // Fail-safe: never unfollow if follower count couldn't be verified while protection is ON
                        skipReason = 'Follower count unreadable (Safe skip)';
                    } else if (isProtectedByFollowerRange(followers, activeFilters.minFollowers, activeFilters.maxFollowers)) {
                        skipReason = `Protected by follower range (${followers.toLocaleString()} followers)`;
                    }
                }

                // =====================================================
                // STEP 2: UNFOLLOW TARGET FILTERS (OR logic)
                // =====================================================
                if (!skipReason) {
                    if (activeFilters.nonMutual && !isMutual) {
                        shouldUnfollow = true;
                        actionCategory = 'nonMutual';
                        actionReason = 'Non-mutual account (does not follow back)';
                    } else if (activeFilters.unverified && !isVerified) {
                        shouldUnfollow = true;
                        actionCategory = 'unverified';
                        actionReason = isMutual ? 'Unverified mutual account' : 'Unverified account';
                    } else if (activeFilters.inactive) {
                        // Only runs background-tab check when Inactive filter is ON
                        // and the account wasn't already targeted or protected.
                        if (!handle) {
                            skipReason = 'Handle not found for inactivity check';
                        } else {
                            let res = prefetchedProfile;
                            if (!res) {
                                sendStatus(`Checking @${handle} activity...`);
                                try {
                                    res = await chrome.runtime.sendMessage({
                                        action: 'checkInactiveUser',
                                        handle,
                                        baseOrigin: window.location.origin
                                    });
                                } catch (err) {
                                    res = { status: 'error', reason: err?.message || 'Background check failed' };
                                }
                                await sleep(Math.floor(Math.random() * 600) + 600);
                            }

                            if (!isRunning || res?.status === 'aborted') break;

                            if (res?.status === 'rate_limited') {
                                rateLimitDetected = true;
                                break;
                            } else if (res?.status === 'ok') {
                                if (res.zeroPosts) {
                                    shouldUnfollow = true;
                                    actionCategory = 'inactive';
                                    actionReason = `Inactive / Bot account (0 posts or replies) [@${handle}]`;
                                } else if (res.lastActivityIso) {
                                    const lastMs = Date.parse(res.lastActivityIso);
                                    const daysInactive = (Date.now() - lastMs) / (1000 * 60 * 60 * 24);

                                    if (daysInactive >= activeFilters.inactiveDays) {
                                        shouldUnfollow = true;
                                        actionCategory = 'inactive';
                                        actionReason = `Inactive for ${Math.floor(daysInactive)}d (>= ${activeFilters.inactiveDays}d) [@${handle}]`;
                                    } else {
                                        skipReason = `Active (${Math.floor(daysInactive)}d ago) [@${handle}]`;
                                    }
                                } else {
                                    skipReason = `Activity unclear (Safe skip) [@${handle}]`;
                                }
                            } else {
                                skipReason = `${res?.reason || 'Activity check skipped'} [@${handle}]`;
                            }
                        }
                    } else {
                        skipReason = isMutual ? 'Mutual / Active filter did not match' : 'Did not match active filters';
                    }
                }
            }

            if (rateLimitDetected || !isRunning) break;

            // =====================================================
            // STEP 3: EXECUTE UNFOLLOW OR MARK SKIPPED
            // =====================================================
            if (shouldUnfollow) {
                const followingBtn = cell.querySelector('[data-testid$="-unfollow"]') ||
                    Array.from(cell.querySelectorAll('[role="button"], button')).find((b) => b.textContent.trim() === 'Following');

                if (followingBtn) {
                    if (actionCategory === 'unfollowAll') {
                        cell.style.border = '2px solid #ec4899';
                    } else if (actionCategory === 'inactive') {
                        cell.style.border = '2px solid #8b5cf6';
                    } else if (actionCategory === 'unverified') {
                        cell.style.border = '2px solid #f97316';
                    } else {
                        cell.style.border = '2px solid #ef4444';
                    }

                    const fastMode = isFastMode();
                    console.log(`Unfollowing [${fastMode ? 'FAST' : 'SAFE'}]: ${actionReason}`);
                    sendStatus(`Unfollowing @${handle || 'user'}...`);

                    const preClickDelay = fastMode
                        ? Math.floor(Math.random() * 150) + 150
                        : Math.floor(Math.random() * 800) + 500;
                    await sleep(preClickDelay);
                    followingBtn.click();

                    if (fastMode) {
                        await sleep(120);
                    } else {
                        await sleep(Math.floor(Math.random() * 800) + 700);
                    }

                    const confirmBtn = await waitForConfirmButton(fastMode ? 1800 : 2200);

                    if (confirmBtn) {
                        confirmBtn.click();
                        unfollowedCount++;

                        chrome.storage.local.set({ unfollowedCount });
                        chrome.runtime.sendMessage({ action: 'updateCount', count: unfollowedCount }).catch(() => {});

                        cell.dataset.processed = 'true';
                        actedOnUser = true;

                        const delay = fastMode
                            ? Math.floor(Math.random() * 350) + 1150
                            : Math.floor(Math.random() * 5000) + 3000;
                        console.log(`Unfollowed. Waiting for ${delay}ms...`);
                        sendStatus(getSummaryStatusText());
                        await sleep(delay);

                        const buttonStillFollowing = cell.querySelector('[data-testid$="-unfollow"]') ||
                            Array.from(cell.querySelectorAll('[role="button"], button')).find((b) => b.textContent.trim() === 'Following');

                        const toast = document.querySelector('[data-testid="toast"]');
                        const toastText = toast ? toast.innerText.toLowerCase() : '';
                        const hasErrorToast = toastText.includes('error') || toastText.includes('limit') || toastText.includes('wrong') || toastText.includes('locked');

                        if (buttonStillFollowing || hasErrorToast) {
                            console.error('Unfollow failed to stick or error detected. Twitter is blocking actions.');
                            rateLimitDetected = true;
                            break;
                        }
                    } else {
                        console.log('Confirmation dialog not found.');
                        cell.dataset.processed = 'true';
                    }
                } else {
                    cell.dataset.processed = 'true';
                }
            } else {
                console.log(`Skipping: ${skipReason}`);
                if (
                    isGoldVerified ||
                    skipReason.startsWith('Protected by follower range') ||
                    skipReason.startsWith('Affiliate badge')
                ) {
                    cell.style.border = '2px solid #f4c845';
                } else if (skipReason.includes('Safe skip')) {
                    cell.style.border = '2px solid #64748b';
                } else if (isMutual) {
                    cell.style.border = '2px solid #10b981';
                }
                cell.dataset.processed = 'true';
            }
        }

        if (!isRunning) break;

        if (rateLimitDetected) {
            const pauseDuration = Math.floor(Math.random() * (3 * 60 * 1000)) + (19 * 60 * 1000);
            const resumeTime = Date.now() + pauseDuration;

            chrome.storage.local.set({ resumeTime });
            chrome.runtime.sendMessage({ action: 'paused', resumeTime }).catch(() => {});
            console.log(`Rate limit reached. Pausing until ${new Date(resumeTime).toLocaleTimeString()}...`);

            while (isRunning && Date.now() < resumeTime) {
                await sleep(1000);
            }

            if (!isRunning) break;

            console.log('Resuming unfollow process...');
            chrome.storage.local.remove('resumeTime');
            chrome.runtime.sendMessage({
                action: 'resumed',
                reason: getSummaryStatusText()
            }).catch(() => {});

            continue;
        }

        if (!actedOnUser) {
            console.log('No targets found in current view. Scrolling...');
            sendStatus('Scrolling for more accounts...');
            const scrollDelta = Math.round(window.innerHeight * (0.55 + Math.random() * 0.4));
            const beforeY = window.scrollY;
            window.scrollBy(0, scrollDelta);
            if (window.scrollY === beforeY && document.scrollingElement) {
                document.scrollingElement.scrollTop += scrollDelta;
            }
            const scrollWait = isFastMode()
                ? Math.floor(Math.random() * 300) + 700
                : Math.floor(Math.random() * 1500) + 1500;
            await sleep(scrollWait);
        }
    }

    if (!isRunning) {
        chrome.storage.local.remove('resumeTime');
        chrome.runtime.sendMessage({ action: 'stopped', reason: 'Manually stopped' }).catch(() => {});
    }
}
