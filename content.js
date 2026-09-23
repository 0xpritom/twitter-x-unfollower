let isRunning = false;
let botFilterEnabled = false;
let unfollowedCount = 0;

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'start') {
        if (!isRunning) {
            isRunning = true;
            botFilterEnabled = !!request.botFilter;
            unfollowedCount = 0;
            startUnfollowing();
            sendResponse({ status: 'started', botFilter: botFilterEnabled });
        }
    } else if (request.action === 'stop') {
        isRunning = false;
        sendResponse({ status: 'stopped' });
    }
    return true;
});

// Helper to wait
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Helper to inspect React Props / Fiber for user info
function getReactUserData(element) {
    if (!element) return null;
    try {
        const keys = Object.keys(element);
        const fiberKey = keys.find(k => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
        const propsKey = keys.find(k => k.startsWith('__reactProps$'));
        
        if (propsKey && element[propsKey]) {
            const p = element[propsKey];
            if (p.user) return p.user;
        }
        
        if (fiberKey && element[fiberKey]) {
            let curr = element[fiberKey];
            let depth = 0;
            while (curr && depth < 20) {
                if (curr.memoizedProps) {
                    if (curr.memoizedProps.user) return curr.memoizedProps.user;
                    if (curr.memoizedProps.targetUser) return curr.memoizedProps.targetUser;
                }
                if (curr.stateNode && curr.stateNode.props && curr.stateNode.props.user) {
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
        if (goldHexes.some(hex => svgHtml.includes(hex))) {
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
                    const r = parseInt(match[0]);
                    const g = parseInt(match[1]);
                    const b = parseInt(match[2]);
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

    // Check for standard verified icon
    if (cell.querySelector('[data-testid="icon-verified"]')) {
        return true;
    }

    // Check aria-labels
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

    // Check SVGs for blue verified checkmark colors
    const svgs = cell.querySelectorAll('svg');
    for (const svg of svgs) {
        const svgHtml = svg.outerHTML.toLowerCase();
        if (svgHtml.includes('verified') || svgHtml.includes('1d9bf0')) {
            return true;
        }
    }

    // React user check if accessible
    const userData = getReactUserData(cell);
    if (userData) {
        if (userData.is_blue_verified || userData.verified || userData.ext_is_blue_verified || userData.verified_type) {
            return true;
        }
    }

    return false;
}

// Parse string representation of follower numbers (e.g. "850", "1.2K", "3.5M", "1,200")
function parseFollowerCount(text) {
    if (!text && typeof text !== 'number') return null;
    if (typeof text === 'number') return text;
    
    const cleaned = text.replace(/Followers?/i, '').trim().replace(/,/g, '');
    const match = cleaned.match(/([\d.]+)\s*([KMBkmb])?/);
    if (!match) return null;
    
    const num = parseFloat(match[1]);
    if (isNaN(num)) return null;
    
    const unit = match[2] ? match[2].toUpperCase() : '';
    if (unit === 'K') return Math.round(num * 1000);
    if (unit === 'M') return Math.round(num * 1000000);
    if (unit === 'B') return Math.round(num * 1000000000);
    return Math.round(num);
}

// Retrieve follower count for a UserCell
async function getFollowerCount(cell) {
    // 1. Try React User Data
    const userData = getReactUserData(cell);
    if (userData) {
        const count = userData.followers_count ?? userData.normal_followers_count ?? userData.legacy?.followers_count;
        if (count !== undefined && count !== null) {
            return typeof count === 'number' ? count : parseFollowerCount(String(count));
        }
    }

    // 2. Try HoverCard Triggering
    const userLink = cell.querySelector('a[role="link"][href*="/"]') || cell.querySelector('a[href*="/"]');
    if (userLink) {
        userLink.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        userLink.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

        await sleep(350);

        let count = null;
        const candidateLinks = document.querySelectorAll('a[href$="/followers"], a[href$="/verified_followers"], [data-testid="HoverCard"] *');
        for (const cand of candidateLinks) {
            const text = cand.innerText || cand.textContent || "";
            if (/followers?/i.test(text)) {
                const parsed = parseFollowerCount(text);
                if (parsed !== null) {
                    count = parsed;
                    break;
                }
            }
        }

        userLink.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
        userLink.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));

        const hoverCard = document.querySelector('[data-testid="HoverCard"]');
        if (hoverCard) hoverCard.remove();

        if (count !== null) return count;
    }

    // 3. Check inside cell text as fallback
    const cellText = cell.innerText || "";
    const match = cellText.match(/([\d.,]+[KMBkmb]?)\s*Followers?/i);
    if (match) {
        return parseFollowerCount(match[1]);
    }

    return null;
}

async function startUnfollowing() {
    console.log(`Started Unfollowing Process [Bot Filter: ${botFilterEnabled ? 'ENABLED' : 'DISABLED'}]`);
    
    while (isRunning) {
        const userCells = Array.from(document.querySelectorAll('[data-testid="UserCell"]'));
        let actedOnUser = false;
        let rateLimitDetected = false;

        for (const cell of userCells) {
            if (!isRunning) break;

            if (cell.dataset.processed === "true") continue;
            
            const textContent = cell.innerText || "";
            const isMutual = textContent.includes("Follows you");
            const isPending = textContent.includes("Pending");
            const isGoldVerified = isGoldVerifiedAccount(cell);
            const isVerified = isAccountVerified(cell);

            if (isPending) {
                cell.dataset.processed = "true";
                continue;
            }

            let shouldUnfollow = false;
            let skipReason = "";
            let actionReason = "";

            if (botFilterEnabled) {
                // ============================================
                // BOT FILTER ENABLED LOGIC:
                // 1. If Unverified & < 1000 Followers => Bot! -> Unfollow (even if mutual)
                // 2. If Unverified & >= 1000 Followers => If mutual: Skip. If non-mutual: Unfollow.
                // 3. If Verified (Gold/Blue) => If mutual or gold: Skip. If non-mutual: Unfollow.
                // ============================================
                if (!isVerified) {
                    const followers = await getFollowerCount(cell);
                    console.log(`Checking account: Unverified, Followers: ${followers !== null ? followers : 'Unknown'}, Mutual: ${isMutual}`);

                    if (followers !== null && followers < 1000) {
                        shouldUnfollow = true;
                        actionReason = `Unverified bot account detected (< 1000 followers: ${followers})`;
                    } else {
                        // >= 1000 followers or count not fetched
                        if (isMutual) {
                            skipReason = `Unverified account has >= 1000 followers (${followers || '1k+'}) and is mutual`;
                        } else {
                            shouldUnfollow = true;
                            actionReason = `Unverified non-mutual account (${followers || '1k+'} followers)`;
                        }
                    }
                } else {
                    // Account is verified
                    if (isMutual || isGoldVerified) {
                        skipReason = isGoldVerified ? "Gold verified account (Protected)" : "Verified mutual account";
                    } else {
                        shouldUnfollow = true;
                        actionReason = "Verified non-mutual account";
                    }
                }
            } else {
                // ============================================
                // STANDARD DEFAULT NON-MUTUAL MODE LOGIC:
                // Unfollow anyone who is not mutual and not gold verified
                // ============================================
                if (!isMutual && !isGoldVerified) {
                    shouldUnfollow = true;
                    actionReason = "Non-mutual account";
                } else {
                    skipReason = isGoldVerified ? "Gold verified account" : "Mutual follower";
                }
            }

            if (shouldUnfollow) {
                const followingBtn = cell.querySelector('[data-testid$="-unfollow"]') || 
                                     Array.from(cell.querySelectorAll('[role="button"], button')).find(b => b.textContent.trim() === 'Following');

                if (followingBtn) {
                    cell.style.border = botFilterEnabled && actionReason.includes('bot') ? "2px solid #8b5cf6" : "2px solid #ef4444";
                    console.log(`Unfollowing: ${actionReason}`);
                    
                    // Delay before clicking button
                    await sleep(Math.floor(Math.random() * 800) + 500);
                    followingBtn.click();
                    
                    // Wait for modal confirmation
                    await sleep(Math.floor(Math.random() * 1500) + 1000);
                    
                    const confirmBtn = document.querySelector('[data-testid="confirmationSheetConfirm"]') ||
                                       Array.from(document.querySelectorAll('[role="button"], button')).find(b => b.textContent.trim() === 'Unfollow');
                    if (confirmBtn) {
                        confirmBtn.click();
                        unfollowedCount++;
                        
                        chrome.runtime.sendMessage({ action: 'updateCount', count: unfollowedCount });
                        
                        cell.dataset.processed = "true";
                        actedOnUser = true;
                        
                        // Wait delay to avoid rate limits (3s to 8s)
                        const delay = Math.floor(Math.random() * 5000) + 3000; 
                        console.log(`Unfollowed. Waiting for ${delay}ms...`);
                        await sleep(delay);

                        // Verify if unfollow was successful
                        const buttonStillFollowing = cell.querySelector('[data-testid$="-unfollow"]') || 
                                                     Array.from(cell.querySelectorAll('[role="button"], button')).find(b => b.textContent.trim() === 'Following');
                                                     
                        const toast = document.querySelector('[data-testid="toast"]');
                        const toastText = toast ? toast.innerText.toLowerCase() : "";
                        const hasErrorToast = toastText.includes("error") || toastText.includes("limit") || toastText.includes("wrong") || toastText.includes("locked");
                        
                        if (buttonStillFollowing || hasErrorToast) {
                            console.error("Unfollow failed to stick or error detected. Twitter is blocking actions.");
                            rateLimitDetected = true;
                            break;
                        }

                    } else {
                        console.log("Confirmation dialog not found.");
                        cell.dataset.processed = "true";
                    }
                } else {
                    cell.dataset.processed = "true";
                }
            } else {
                console.log(`Skipping: ${skipReason}`);
                if (isGoldVerified) {
                    cell.style.border = "2px solid #f4c845";
                } else if (isMutual) {
                    cell.style.border = "2px solid #10b981";
                }
                cell.dataset.processed = "true";
            }
        }

        if (!isRunning) break;
        
        if (rateLimitDetected) {
            const pauseDuration = Math.floor(Math.random() * (3 * 60 * 1000)) + (19 * 60 * 1000);
            const resumeTime = Date.now() + pauseDuration;
            
            chrome.storage.local.set({ resumeTime: resumeTime });
            chrome.runtime.sendMessage({ action: 'paused', resumeTime: resumeTime });
            console.log(`Rate limit reached. Pausing until ${new Date(resumeTime).toLocaleTimeString()}...`);
            
            while (isRunning && Date.now() < resumeTime) {
                await sleep(1000); 
            }
            
            if (!isRunning) break;
            
            console.log("Resuming unfollow process...");
            chrome.storage.local.remove('resumeTime');
            chrome.runtime.sendMessage({ 
                action: 'resumed', 
                reason: botFilterEnabled ? 'Bot cleanup in progress...' : 'Unfollowing in progress...' 
            });
            
            continue;
        }

        // If no action was performed on visible users, scroll down
        if (!actedOnUser) {
            console.log("No targets found in current view. Scrolling...");
            window.scrollBy(0, window.innerHeight * (0.5 + Math.random() * 0.5));
            await sleep(Math.floor(Math.random() * 1500) + 1500); 
        }
    }

    if (!isRunning) {
        chrome.storage.local.remove('resumeTime');
        chrome.runtime.sendMessage({ action: 'stopped', reason: 'Manually stopped' });
    }
}
