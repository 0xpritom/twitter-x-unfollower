document.addEventListener('DOMContentLoaded', () => {
    const startBtn = document.getElementById('start-btn');
    const stopBtn = document.getElementById('stop-btn');
    const statusMsg = document.getElementById('status-message');
    const countSpan = document.getElementById('unfollowed-count');
    const indicator = document.getElementById('status-indicator');

    // Retrieve the state from local storage when popup opens
    chrome.storage.local.get(['isRunning', 'unfollowedCount'], (result) => {
        if (result.isRunning) {
            updateUI(true);
            statusMsg.textContent = 'Unfollowing in progress...';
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
            statusMsg.textContent = request.reason || 'Built by - Pritom';
            setIndicator(request.reason ? 'error' : '');
        } else if (request.action === 'paused') {
            statusMsg.textContent = request.reason;
            setIndicator('paused');
        } else if (request.action === 'resumed') {
            statusMsg.textContent = request.reason;
            setIndicator('running');
        }
    });

    startBtn.addEventListener('click', async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        
        if (!tab.url.includes("twitter.com") && !tab.url.includes("x.com")) {
            statusMsg.textContent = "Please go to X (Twitter) following page.";
            return;
        }

        updateUI(true);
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
