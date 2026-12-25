document.addEventListener('DOMContentLoaded', () => {
    const startBtn = document.getElementById('start-btn');
    const stopBtn = document.getElementById('stop-btn');

    const unfollowAllToggle = document.getElementById('unfollow-all-toggle');
    const unfollowAllRow = document.getElementById('unfollow-all-row');
    const nonMutualRow = document.getElementById('non-mutual-row');
    const unverifiedRow = document.getElementById('unverified-row');
    const inactiveGroup = document.getElementById('inactive-group');
    const affiliateRow = document.getElementById('affiliate-row');
    const protectionGroup = document.getElementById('protection-group');

    const nonMutualToggle = document.getElementById('non-mutual-toggle');
    const unverifiedToggle = document.getElementById('unverified-toggle');
    const inactiveToggle = document.getElementById('inactive-toggle');
    const inactiveConfig = document.getElementById('inactive-config');
    const inactivePreset = document.getElementById('inactive-days-preset');
    const inactiveDaysInput = document.getElementById('inactive-days');

    const affiliateToggle = document.getElementById('affiliate-toggle');
    const protectionToggle = document.getElementById('protection-toggle');
    const protectionConfig = document.getElementById('protection-config');
    const protectionNote = document.getElementById('protection-note');
    const minFollowersInput = document.getElementById('min-followers');
    const maxFollowersInput = document.getElementById('max-followers');

    const statusMsg = document.getElementById('status-message');
    const countSpan = document.getElementById('unfollowed-count');
    const indicator = document.getElementById('status-indicator');
    const footerMeta = document.getElementById('footer-meta');

    let countdownInterval = null;
    const PRESET_VALUES = ['15', '20', '25', '30', '45', '60'];
    const LAST_UPDATED_TEXT = 'Dec 25, 2026';

    // Sync version from manifest.json
    const manifestVersion = chrome.runtime.getManifest()?.version || '2.2';
    if (footerMeta) footerMeta.textContent = `v${manifestVersion} • Last Updated: ${LAST_UPDATED_TEXT}`;

    const DEFAULT_FILTERS = {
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

    function syncSubPanels() {
        const isAll = unfollowAllToggle.checked;
        unfollowAllRow.classList.toggle('active-danger', isAll);
        nonMutualRow.classList.toggle('disabled-panel', isAll);
        unverifiedRow.classList.toggle('disabled-panel', isAll);
        inactiveGroup.classList.toggle('disabled-panel', isAll);
        affiliateRow.classList.toggle('disabled-panel', isAll);
        protectionGroup.classList.toggle('disabled-panel', isAll);

        inactiveConfig.classList.toggle('disabled-panel', isAll || !inactiveToggle.checked);
        protectionConfig.classList.toggle('disabled-panel', isAll || !protectionToggle.checked);
        protectionNote.classList.toggle('disabled-panel', isAll || !protectionToggle.checked);
    }

    function syncPresetFromDays(daysStr) {
        if (PRESET_VALUES.includes(String(daysStr))) {
            inactivePreset.value = String(daysStr);
        } else {
            inactivePreset.value = 'custom';
        }
    }

    function readFiltersFromUI() {
        const parsedDays = parseInt(inactiveDaysInput.value, 10);
        const inactiveDays = !isNaN(parsedDays) && parsedDays >= 1 ? Math.min(365, parsedDays) : 25;

        const minRaw = minFollowersInput.value.trim();
        const maxRaw = maxFollowersInput.value.trim();

        return {
            unfollowAll: unfollowAllToggle.checked,
            nonMutual: nonMutualToggle.checked,
            unverified: unverifiedToggle.checked,
            inactive: inactiveToggle.checked,
            inactiveDays,
            affiliateProtection: affiliateToggle.checked,
            protectionEnabled: protectionToggle.checked,
            minFollowers: minRaw === '' ? '' : Math.max(0, parseInt(minRaw, 10) || 0),
            maxFollowers: maxRaw === '' ? '' : Math.max(0, parseInt(maxRaw, 10) || 0)
        };
    }

    function saveFilters() {
        const filters = readFiltersFromUI();
        chrome.storage.local.set({ filters });
        return filters;
    }

    // Load saved settings and running state
    chrome.storage.local.get(['isRunning', 'filters', 'unfollowedCount', 'resumeTime'], (result) => {
        const f = { ...DEFAULT_FILTERS, ...(result.filters || {}) };

        unfollowAllToggle.checked = !!f.unfollowAll;
        nonMutualToggle.checked = !!f.nonMutual;
        unverifiedToggle.checked = !!f.unverified;
        inactiveToggle.checked = !!f.inactive;
        inactiveDaysInput.value = f.inactiveDays || 25;
        syncPresetFromDays(inactiveDaysInput.value);

        affiliateToggle.checked = f.affiliateProtection !== false;
        protectionToggle.checked = !!f.protectionEnabled;
        minFollowersInput.value = f.minFollowers !== '' && f.minFollowers !== null && f.minFollowers !== undefined ? f.minFollowers : '';
        maxFollowersInput.value = f.maxFollowers !== '' && f.maxFollowers !== null && f.maxFollowers !== undefined ? f.maxFollowers : '';

        syncSubPanels();

        if (result.isRunning) {
            updateUI(true);
            if (result.resumeTime && Date.now() < result.resumeTime) {
                startCountdown(result.resumeTime);
            } else {
                statusMsg.textContent = getRunningStatusText(f);
            }
        }

        if (result.unfollowedCount !== undefined) {
            countSpan.textContent = result.unfollowedCount;
        }
    });

    function getRunningStatusText(filters) {
        if (filters.unfollowAll) {
            return 'Fast Running: Unfollow All';
        }
        const active = [];
        if (filters.nonMutual) active.push('Non-Mutuals');
        if (filters.unverified) active.push('Unverified');
        if (filters.inactive) active.push(`Inactive ${filters.inactiveDays}d`);
        return active.length ? `Running: ${active.join(', ')}` : 'Unfollowing in progress...';
    }

    // Save preference on change
    [unfollowAllToggle, nonMutualToggle, unverifiedToggle, inactiveToggle, affiliateToggle, protectionToggle].forEach((el) => {
        el.addEventListener('change', () => {
            syncSubPanels();
            saveFilters();
        });
    });

    inactivePreset.addEventListener('change', () => {
        if (inactivePreset.value !== 'custom') {
            inactiveDaysInput.value = inactivePreset.value;
            saveFilters();
        } else {
            inactiveDaysInput.focus();
        }
    });

    inactiveDaysInput.addEventListener('input', () => {
        syncPresetFromDays(inactiveDaysInput.value);
        saveFilters();
    });

    inactiveDaysInput.addEventListener('blur', () => {
        const val = parseInt(inactiveDaysInput.value, 10);
        const clamped = isNaN(val) || val < 1 ? 25 : Math.min(365, val);
        inactiveDaysInput.value = clamped;
        syncPresetFromDays(clamped);
        saveFilters();
    });

    // Instant mouse-wheel / roller adjustment for inactive days
    function handleWheelDays(e) {
        if (inactiveDaysInput.disabled || !inactiveToggle.checked) return;
        e.preventDefault();
        const current = parseInt(inactiveDaysInput.value, 10) || 25;
        const delta = e.deltaY < 0 ? 1 : -1;
        const next = Math.max(1, Math.min(365, current + delta));
        inactiveDaysInput.value = next;
        syncPresetFromDays(next);
        saveFilters();
    }

    inactiveDaysInput.addEventListener('wheel', handleWheelDays, { passive: false });
    inactivePreset.addEventListener('wheel', handleWheelDays, { passive: false });

    [minFollowersInput, maxFollowersInput].forEach((el) => {
        el.addEventListener('input', saveFilters);
    });

    // Listen for messages from content script
    chrome.runtime.onMessage.addListener((request) => {
        if (request.action === 'updateCount') {
            countSpan.textContent = request.count;
        } else if (request.action === 'statusUpdate') {
            if (request.text) {
                statusMsg.textContent = request.text;
            }
        } else if (request.action === 'finished' || request.action === 'stopped') {
            updateUI(false);
            stopCountdown();
            statusMsg.textContent = request.reason || 'Ready to start';
            setIndicator(request.reason && request.reason !== 'Manually stopped' ? 'error' : '');
        } else if (request.action === 'paused') {
            if (request.resumeTime) {
                startCountdown(request.resumeTime);
            } else {
                statusMsg.textContent = request.reason;
                setIndicator('paused');
            }
        } else if (request.action === 'resumed') {
            stopCountdown();
            statusMsg.textContent = request.reason;
            setIndicator('running');
        }
    });

    function startCountdown(resumeTime) {
        setIndicator('paused');
        stopCountdown();

        const updateTimer = () => {
            const now = Date.now();
            if (now >= resumeTime) {
                stopCountdown();
                statusMsg.textContent = 'Resuming...';
                return;
            }
            const diff = Math.ceil((resumeTime - now) / 1000);
            const m = Math.floor(diff / 60);
            const s = (diff % 60).toString().padStart(2, '0');
            statusMsg.textContent = `Paused. Resuming in ${m}:${s}`;
        };

        updateTimer();
        countdownInterval = setInterval(updateTimer, 1000);
    }

    function stopCountdown() {
        if (countdownInterval) {
            clearInterval(countdownInterval);
            countdownInterval = null;
        }
    }

    function isXUrl(url) {
        return typeof url === 'string' && (url.includes('twitter.com') || url.includes('x.com'));
    }

    async function findTargetXTab() {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (activeTab && isXUrl(activeTab.url)) {
            return { tab: activeTab, openedAsSeparateTab: false };
        }

        // On some mobile browsers (e.g. Kiwi / Mises), the popup opens as its own extension tab.
        const openedAsSeparateTab = !!(activeTab?.url?.startsWith('chrome-extension://') || activeTab?.url?.startsWith('moz-extension://'));
        const allTabs = await chrome.tabs.query({});
        const xTabs = allTabs.filter((t) => isXUrl(t.url));
        if (xTabs.length === 0) {
            return { tab: null, openedAsSeparateTab };
        }

        // Prefer a /following tab, then most recently accessed / highest tab id
        xTabs.sort((a, b) => {
            const aFollowing = a.url.includes('/following') ? 1 : 0;
            const bFollowing = b.url.includes('/following') ? 1 : 0;
            if (aFollowing !== bFollowing) return bFollowing - aFollowing;
            return (b.lastAccessed || b.id || 0) - (a.lastAccessed || a.id || 0);
        });

        return { tab: xTabs[0], openedAsSeparateTab };
    }

    startBtn.addEventListener('click', async () => {
        const filters = saveFilters();

        if (!filters.unfollowAll && !filters.nonMutual && !filters.unverified && !filters.inactive) {
            setIndicator('error');
            statusMsg.textContent = 'Enable at least one unfollow filter.';
            return;
        }

        if (!filters.unfollowAll && filters.protectionEnabled) {
            const hasMin = filters.minFollowers !== '';
            const hasMax = filters.maxFollowers !== '';
            if (!hasMin && !hasMax) {
                setIndicator('error');
                statusMsg.textContent = 'Enter Min or Max followers to protect.';
                return;
            }
            if (hasMin && hasMax && Number(filters.minFollowers) > Number(filters.maxFollowers)) {
                setIndicator('error');
                statusMsg.textContent = 'Min followers cannot exceed Max.';
                return;
            }
        }

        const { tab, openedAsSeparateTab } = await findTargetXTab();

        if (!tab) {
            setIndicator('error');
            statusMsg.textContent = 'Please go to X (Twitter) following page.';
            return;
        }

        updateUI(true);
        stopCountdown();
        statusMsg.textContent = 'Initializing...';
        setIndicator('running');

        chrome.storage.local.set({
            isRunning: true,
            filters,
            targetTabId: tab.id,
            unfollowedCount: 0
        });
        countSpan.textContent = '0';

        chrome.tabs.sendMessage(tab.id, { action: 'start', filters }, () => {
            if (chrome.runtime.lastError) {
                statusMsg.textContent = 'Please refresh the X page and try again.';
                updateUI(false);
                setIndicator('error');
                chrome.storage.local.set({ isRunning: false });
            } else if (openedAsSeparateTab) {
                // On mobile tab-popups, focus back to the X tab so the user can watch progress
                chrome.tabs.update(tab.id, { active: true }).catch(() => {});
            }
        });
    });

    stopBtn.addEventListener('click', async () => {
        const { tab } = await findTargetXTab();

        updateUI(false);
        stopCountdown();
        statusMsg.textContent = 'Stopping...';
        setIndicator('');

        chrome.storage.local.get(['targetTabId'], (res) => {
            const targetId = tab?.id || res?.targetTabId;
            chrome.storage.local.set({ isRunning: false }, () => {
                if (statusMsg.textContent === 'Stopping...') {
                    statusMsg.textContent = 'Ready to start';
                }
            });

            chrome.runtime.sendMessage({ action: 'abortInactiveCheck' });

            if (targetId) {
                chrome.tabs.sendMessage(targetId, { action: 'stop' });
            }
        });
    });

    function updateUI(isRunning) {
        startBtn.disabled = isRunning;
        stopBtn.disabled = !isRunning;

        unfollowAllToggle.disabled = isRunning;
        nonMutualToggle.disabled = isRunning;
        unverifiedToggle.disabled = isRunning;
        inactiveToggle.disabled = isRunning;
        inactivePreset.disabled = isRunning;
        inactiveDaysInput.disabled = isRunning;
        affiliateToggle.disabled = isRunning;
        protectionToggle.disabled = isRunning;
        minFollowersInput.disabled = isRunning;
        maxFollowersInput.disabled = isRunning;

        if (isRunning) {
            setIndicator('running');
        } else {
            setIndicator('');
        }
    }

    function setIndicator(state) {
        indicator.className = 'status-indicator ' + state;
    }
});
