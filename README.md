# Twitter (X) Non-Mutual & Bot Unfollower Extension

A premium, highly-customized Google Chrome extension designed to cleanly and safely automate the process of removing non-mutual connections and bot accounts on X (formerly Twitter).

![X Unfollower Logo](icons/icon.png)

## 🚀 Features

- **Automated Non-Mutual Cleanup**: Automatically scrolls through your "Following" list and removes accounts that do not follow you back.
- **Unverified Bot Accounts Toggle**:
  - Optional toggle switch to enable/disable bot detection.
  - When enabled, unfollows **Unverified accounts with fewer than 1,000 followers (< 1,000)** automatically (whether mutual or not).
  - Skips unverified mutual accounts that have 1,000 or more followers (≥ 1,000).
  - Unfollows unverified non-mutual accounts with ≥ 1,000 followers.
  - Safeguards and preserves verified (Blue/Gold/Official) mutual accounts.
- **Smart Anti-Detection System**: Simulates human behavior with randomized click hesitations and randomized cooldowns (3-8 seconds) to prevent rate limits and bot detection.
- **Gold & Verified Protection**: Built-in SVG and badge detection safely identifies and skips premium Gold-verified organization accounts and verified accounts.
- **Account Safeguards**: Actively monitors for Twitter error banners (toasts) or blocked actions. If Twitter stops an action, the script instantly pauses itself to protect your account.
- **Auto-Resume**: Automatically pauses for ~20 minutes when rate limit or blocks are detected, then seamlessly resumes.
- **Premium Glassmorphism UI**: Features a beautiful, minimalist, lightweight popup interface with live status indicators, toggle switch, and real-time statistic tracking.

## 📦 Installation

Since this is a custom extension, install it via Chrome's Developer Mode:

1. Clone or download this repository to your local machine.
2. Open Google Chrome and navigate to `chrome://extensions/`
3. Toggle on **Developer mode** in the top right corner.
4. Click the **Load unpacked** button.
5. Select this project directory (`TwitterUnfollower`).
6. The extension is now installed and ready to use!

## ⚙️ How to Use

1. Navigate to your [Twitter / X Following page](https://twitter.com/following).
2. Click the extension icon to open the popup.
3. (Optional) Toggle **Unverified Bot accounts** ON if you wish to clean bot accounts (<1000 followers) alongside non-mutuals.
4. Click **Start Unfollowing**.
5. Click **Stop** at any time to pause or halt the process.

## 🛠️ Built With

- Vanilla JavaScript
- HTML5 & CSS3
- Chrome Extension API (Manifest V3)

---
*Built by - Pritom*
