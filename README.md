# X Smart Unfollower (v2.2)

A smart, fast, and cross-platform Chrome Extension (Manifest V3) built for **X (formerly Twitter)** to cleanly automate unfollowing on your **Following** page using granular target filters, multi-layered safety protections, adaptive speed modes, and a synchronized RGB glassmorphism UI.

![X Smart Unfollower Logo](icons/icon.png)

---

## 📋 Overview

**X Smart Unfollower** gives you complete control over who stays and who goes on your X Following list. Instead of blindly unfollowing everyone who doesn't follow back, it evaluates **Safety Protections** first (protecting major projects, verified organizations, and affiliated accounts) and then applies your chosen **Unfollow Filters** (Non-Mutuals, Unverified Accounts, and Inactive Accounts).

Works seamlessly across **Desktop** browsers (Chrome, Edge, Brave) and **Mobile** extension browsers (Kiwi, Mises, Lemur, Edge Mobile).

---

## 🚀 Key Features

### 🎯 Unfollow Filters (Toggleable & Combinable)
Enable one or more target filters depending on your cleanup goal (uses **OR** logic across enabled filters):

0. **Unfollow All** *(Default: OFF)*
   - Master cleanup toggle: unfollows **everyone** in your Following list (mutuals, verified, and protected accounts alike) at **Fast Mode** speed (`~1.5–2s` per unfollow), overriding individual filters and safety shields while keeping your previous toggle settings intact.
1. **Non-Mutuals** *(Default: ON)*
   - Automatically targets accounts in your Following list that do not follow you back (no `"Follows you"` indicator).
2. **Unverified Accounts** *(Default: OFF)*
   - Targets accounts without a verification badge (Blue / Gold / Government/Official), **even if they follow you back**.
3. **Inactive Accounts** *(Default: OFF)*
   - Identifies dormant or bot-like accounts that have **0 posts/replies** or haven't posted/replied within your chosen threshold (`1–365` days, default `25` days).
   - Features a preset dropdown (`15d`, `20d`, `25d`, `30d`, `45d`, `60d`, `Custom`) plus a numeric input that supports **instant mouse-wheel scrolling**.
   - **Smart Background Inspection:** Only opens a temporary inactive background tab (`/<handle>/with_replies`) when this filter is enabled and the account wasn't already protected or matched locally. Automatically ignores **Pinned Posts** and ads so old pinned tweets don't cause false positives, and skips protected/suspended accounts safely. When turned **OFF**, zero background tabs are opened.

### 🛡️ Safety Protections (Master Shield — Always Checked First)
Protected accounts are **never unfollowed**, regardless of which unfollow filters are enabled or whether they follow you back:

1. **Affiliate Badge Protection** *(Default: ON)*
   - Detects X Affiliate badges (square organization logos next to the username, `affiliat*` accessibility attributes, or `"Affiliated with"` HoverCard tags) and protects those accounts unconditionally.
2. **Follower Protection Range** *(Default: OFF)*
   - Prevents accidentally unfollowing large projects, brands, or creators who naturally don't follow back.
   - Set custom **Min** and **Max** follower limits (e.g., `5,000` to `200,000`). Leave **Max** empty to protect **all accounts with `>= Min` followers**.
   - **Fail-Safe Guard:** If an account's follower count cannot be read reliably while Follower Protection is ON, it is safely skipped.
3. **Gold Verified Protection** *(Always Active)*
   - Automatically detects and protects Gold-verified official organization accounts.

### ⚡ Dual-Speed Execution Engine
- **Fast Mode (`~1.5–2s` per unfollow):** Automatically activates when `Unfollow All` is enabled, or when only DOM-visible filters (`Non-Mutuals`, `Unverified Accounts`, `Affiliate Badge`) are used with both `Inactive Accounts` and `Follower Protection` turned **OFF**. Uses rapid pre-click timing, fast modal polling (`80ms`), and short cooldowns (`1.15–1.5s`).
- **Safe Mode:** Automatically activates whenever `Inactive Accounts` or `Follower Protection` is **ON**, allowing clean HoverCard inspection and background profile checks without rushing requests.
- **Rate-Limit Auto-Pause & Resume:** Monitors X error/limit toasts and failed unfollow checks; automatically pauses for ~19–22 minutes with a live countdown timer if X blocks an action, then resumes seamlessly.

### 📱 Desktop & Mobile Cross-Device Support
- **Responsive No-Scroll Popup:** `340px` sleek card layout on desktop that dynamically adapts (`100%` width, larger touch targets) on mobile browsers and narrow screens.
- **Mobile Extension Tab Detection:** Automatically detects open X/Twitter `/following` tabs even on Android browsers (such as Kiwi/Mises) that open extension popups in a separate tab, and returns focus to the X tab on start.
- **Mobile Follower Fallback:** Because X disables HoverCards on touch devices, Follower Protection automatically falls back to reading follower counts via the background profile tab on mobile/touch viewports (and combines follower + activity checks into a single tab when both are enabled).

### 🎨 Synchronized RGB Glassmorphism UI
- Frosted-glass cards over a strictly bounded RGB ambient glow matched to the extension's transparent `128×128` squircle logo (`Cyan → Violet → Magenta → Gold`).
- Persistent preferences via `chrome.storage.local` and real-time unfollow counter + status indicator.

---

## 🎨 Visual Border Indicators (On X Following Page)

While running, processed accounts are highlighted directly on the page for instant visibility:

| Border Color | Meaning |
| :--- | :--- |
| 🩷 **Magenta (`#ec4899`)** | Unfollowed — `Unfollow All` mode |
| 🔴 **Red (`#ef4444`)** | Unfollowed — Non-mutual account |
| 🟠 **Orange (`#f97316`)** | Unfollowed — Unverified account |
| 🟣 **Purple (`#8b5cf6`)** | Unfollowed — Inactive / 0-post account |
| 🟡 **Gold (`#f4c845`)** | Protected — Gold verified, Affiliate badge, or inside Follower Protection range |
| 🟢 **Green (`#10b981`)** | Skipped — Mutual / active account matching protections |
| ⚪ **Slate (`#64748b`)** | Safe Skip — Protected/unavailable account or unreadable stats |

---

## 📦 Installation

1. Clone or download this repository to your local machine:
   ```bash
   git clone https://github.com/0xpritom/twitter-x-unfollower.git
   ```
2. Open Chrome (or any Chromium-based desktop/mobile extension browser) and go to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `TwitterUnfollower` folder.

---

## ⚙️ How to Use

1. Open your X (Twitter) Following page (`https://x.com/<your_handle>/following`).
2. Click the **X Smart Unfollower** extension icon.
3. Configure your **Unfollow Filters** (`Non-Mutuals`, `Unverified Accounts`, `Inactive Accounts` + days).
4. Configure **Safety Protection** (`Affiliate Badge`, `Follower Protection` Min/Max range).
5. Click **Start Unfollowing** to begin, or **Stop** at any time to halt immediately (any active background check tab is closed automatically).

---

## 🛠️ Tech Stack

- **Manifest V3** (`background.js` service worker + `content.js` DOM automation)
- **Vanilla JavaScript (ES2022+)**
- **HTML5 & Modern CSS3** (Glassmorphism, Responsive Media Queries, CSS Keyframe Animations)
- **Chrome Extension APIs** (`tabs`, `scripting`, `storage`, `activeTab`)

---

## 📄 Version & Credits

- **Version:** `v2.2`
- **Last Updated:** December 25, 2026
- **License / Copyright:** © 2026 All Rights Reserved by Pritom
