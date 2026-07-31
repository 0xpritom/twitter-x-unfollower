document.addEventListener('DOMContentLoaded', () => {
    const startBtn = document.getElementById('start-btn');
    const stopBtn = document.getElementById('stop-btn');
    const statusMsg = document.getElementById('status-message');
    const countSpan = document.getElementById('unfollowed-count');
    const indicator = document.getElementById('status-indicator');

    let countdownInterval = null;

    // Retrieve the state from local storage when popup opens
    chrome.storage.local.get(['isRunning', 'unfollowedCount', 'resumeTime'], (result) => {
        if (result.isRunning) {
            updateUI(true);
            if (result.resumeTime && Date.now() < result.resumeTime) {
                startCountdown(result.resumeTime);
            } else {
                statusMsg.textContent = 'Unfollowing in progress...';
            }
        }
        if (result.unfollowedCount !== undefined) {
            countSpan.textContent = result.unfollowedCount;
        }
    });

    // Listen for messages from content script
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'updateCount') {
            countSpan.textContent = request.count;
        } else if (request.action === 'finished' || request.action === 'stopped') {
            updateUI(false);
            stopCountdown();
            statusMsg.textContent = request.reason || 'Built by - Pritom';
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

    startBtn.addEventListener('click', async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        
        if (!tab.url.includes("twitter.com") && !tab.url.includes("x.com")) {
            statusMsg.textContent = "Please go to X (Twitter) following page.";
            return;
        }

        updateUI(true);
        stopCountdown();
        statusMsg.textContent = 'Initializing...';
        setIndicator('running');
        
        chrome.storage.local.set({ isRunning: true, unfollowedCount: 0 });
        countSpan.textContent = '0';

        chrome.tabs.sendMessage(tab.id, { action: "start" }, (response) => {
            if (chrome.runtime.lastError) {
                statusMsg.textContent = "Please refresh the page and try again.";
                updateUI(false);
            }
        });
    });

    stopBtn.addEventListener('click', async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        
        updateUI(false);
        stopCountdown();
        statusMsg.textContent = 'Stopping...';
        setIndicator('');
        
        chrome.storage.local.set({ isRunning: false }, () => {
            if (statusMsg.textContent === 'Stopping...') {
                statusMsg.textContent = 'Built by - Pritom';
            }
        });

        chrome.tabs.sendMessage(tab.id, { action: "stop" });
    });

    function updateUI(isRunning) {
        startBtn.disabled = isRunning;
        stopBtn.disabled = !isRunning;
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
