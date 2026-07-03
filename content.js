let isRunning = false;
let unfollowedCount = 0;
const LIMIT = 40;

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'start') {
        if (!isRunning) {
            isRunning = true;
            unfollowedCount = 0;
            startUnfollowing();
            sendResponse({ status: 'started' });
        }
    } else if (request.action === 'stop') {
        isRunning = false;
        sendResponse({ status: 'stopped' });
    }
    return true;
});

// Helper to wait
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function startUnfollowing() {
    console.log("Started Unfollowing Process");
    
    // Randomize the batch limit between 35 and 45 to look less like a bot
    let targetLimit = Math.floor(Math.random() * 11) + 35; 
    
    while (isRunning && unfollowedCount < targetLimit) {
        
        // Find all user cells on the screen
        const userCells = Array.from(document.querySelectorAll('[data-testid="UserCell"]'));
        let actedOnUser = false;

        for (const cell of userCells) {
            if (!isRunning || unfollowedCount >= targetLimit) break;

            // Check if we've already processed this cell
            if (cell.dataset.processed === "true") continue;
            
            // Check if "Follows you" badge exists inside this cell
            // Usually it's a span or div with text "Follows you"
            const followsYouBadge = Array.from(cell.querySelectorAll('*')).find(el => el.textContent === 'Follows you');
            
            // Wait, an easier way is to just look for the text in the cell's innerText
            // But checking innerText might be slow or unreliable.
            const textContent = cell.innerText || "";
            const isMutual = textContent.includes("Follows you");
            const isPending = textContent.includes("Pending");

            // Check for gold verified badge
            let isGoldVerified = false;
            
            // 1. Check aria-labels across all elements in the cell
            const labelledElements = cell.querySelectorAll('[aria-label]');
            for (const el of labelledElements) {
                const label = el.getAttribute('aria-label').toLowerCase();
                if (label.includes('organization') || label.includes('gold checkmark') || label === 'verified organization') {
                    isGoldVerified = true;
                    break;
                }
            }

            if (!isGoldVerified) {
                // 2. Check SVGs for gold hex colors and computed colors (including all child paths)
                const svgs = cell.querySelectorAll('svg');
                for (const svg of svgs) {
                    const svgHtml = svg.outerHTML.toLowerCase();
                    // Twitter's typical gold badge hex colors and gradients
                    const goldHexes = ['#f4c845', '#df9319', '#f9ca57', '#d8a53b', '#ce9b1f', '#dca932', '#cba543', '#e4b63f', '#edd55b', '#ffad1f'];
                    if (goldHexes.some(hex => svgHtml.includes(hex))) {
                        isGoldVerified = true;
                        break;
                    }
                    
                    // 3. Check Computed Color and Fill for SVG and ALL its internal elements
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
                                // Detect gold-like rgb: R is high, B is low, R > G > B
                                if (r > 170 && g > 110 && b < 130 && r >= g && g > b) {
                                    isGoldVerified = true;
                                    break;
                                }
                            }
                        }
                        if (isGoldVerified) break;
                    }
                    if (isGoldVerified) break;
                }
            }

            if (!isMutual && !isPending && !isGoldVerified) {
                // Find the unfollow button
                // It usually has an aria-label containing "Following" or data-testid ending in "-unfollow"
                const followingBtn = cell.querySelector('[data-testid$="-unfollow"]') || 
                                     Array.from(cell.querySelectorAll('[role="button"], button')).find(b => b.textContent.trim() === 'Following');

                if (followingBtn) {
                    cell.style.border = "2px solid red"; // Visual feedback for debugging
                    console.log("Unfollowing non-mutual user.");
                    // Randomize delay before clicking to simulate human reading/reaction time
                    await sleep(Math.floor(Math.random() * 800) + 500);
                    followingBtn.click();
                    
                    // Wait a randomized bit for the modal to appear (1s to 2.5s)
                    await sleep(Math.floor(Math.random() * 1500) + 1000);
                    
                    // Click confirm button on the modal
                    const confirmBtn = document.querySelector('[data-testid="confirmationSheetConfirm"]') ||
                                       Array.from(document.querySelectorAll('[role="button"], button')).find(b => b.textContent.trim() === 'Unfollow');
                    if (confirmBtn) {
                        confirmBtn.click();
                        unfollowedCount++;
                        
                        // Update popup
                        chrome.runtime.sendMessage({ action: 'updateCount', count: unfollowedCount });
                        
                        // Mark cell as processed so we don't try again
                        cell.dataset.processed = "true";
                        actedOnUser = true;
                        
                        // Adding longer, highly randomized delay to prevent aggressive unfollowing (3s to 8s)
                        const delay = Math.floor(Math.random() * 5000) + 3000; 
                        console.log(`Unfollowed. Waiting for ${delay}ms...`);
                        await sleep(delay);

                        // Safety check: verify if the unfollow actually worked after the delay
                        // If it failed, React will have reverted the button back to "Following"
                        const buttonStillFollowing = cell.querySelector('[data-testid$="-unfollow"]') || 
                                                     Array.from(cell.querySelectorAll('[role="button"], button')).find(b => b.textContent.trim() === 'Following');
                                                     
                        const toast = document.querySelector('[data-testid="toast"]');
                        const toastText = toast ? toast.innerText.toLowerCase() : "";
                        const hasErrorToast = toastText.includes("error") || toastText.includes("limit") || toastText.includes("wrong") || toastText.includes("locked");
                        
                        if (buttonStillFollowing || hasErrorToast) {
                            console.error("Unfollow failed to stick or error detected. Halting completely to protect account.");
                            chrome.runtime.sendMessage({ action: 'stopped', reason: 'Action blocked by X. Halting to protect account.' });
                            chrome.storage.local.set({ isRunning: false });
                            isRunning = false;
                            break; // Breaks the inner cell loop
                        }

                    } else {
                        console.log("Confirmation dialog not found.");
                        cell.dataset.processed = "true";
                    }
                } else {
                    cell.dataset.processed = "true";
                }
            } else {
                // Mark mutuals, pending, and gold verified as processed too so we don't keep checking them
                if (isGoldVerified) {
                    console.log("Skipping gold verified account.");
                    cell.style.border = "2px solid gold"; // Visual feedback for skipped gold accounts
                }
                cell.dataset.processed = "true";
            }
        }

        if (!isRunning) break;
        
        if (unfollowedCount >= targetLimit) {
            chrome.runtime.sendMessage({ action: 'paused', reason: `Limit of ${targetLimit} reached. Pausing for 20 minutes...` });
            console.log(`Limit reached (${targetLimit}). Pausing for 20 minutes...`);
            
            // Wait for 20 minutes (20 * 60 * 1000 milliseconds)
            await sleep(20 * 60 * 1000); 
            
            if (!isRunning) break; // Check if stopped during the wait
            
            console.log("Resuming unfollow process...");
            unfollowedCount = 0; // Reset counter for the next batch
            targetLimit = Math.floor(Math.random() * 11) + 35; // Generate new random limit for the next batch
            chrome.runtime.sendMessage({ action: 'updateCount', count: unfollowedCount });
            chrome.runtime.sendMessage({ action: 'resumed', reason: 'Unfollowing in progress...' });
            
            continue; // Continue the loop
        }

        // If we didn't act on any user in the current view, we should scroll down randomly
        if (!actedOnUser) {
            console.log("No non-mutuals found in current view. Scrolling...");
            // Scroll a random amount between half a screen and a full screen
            window.scrollBy(0, window.innerHeight * (0.5 + Math.random() * 0.5));
            
            // Random delay after scrolling (1.5s to 3s)
            await sleep(Math.floor(Math.random() * 1500) + 1500); 
        }
    }

    if (!isRunning && unfollowedCount < targetLimit) {
        chrome.runtime.sendMessage({ action: 'stopped', reason: 'Manually stopped' });
    }
}
