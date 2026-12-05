# Agent Mart — Designer UI, Motion & NFT Overhaul Plan

## 1. Honest Diagnosis: Why the Current UI Feels Bad (And What Gets Cut)

Right now, the interface reads like an engineer's debug console rather than a crafted product:
- **Boxy, monotonous wireframe grid:** Every element is a sharp `0px` dark rectangle (`#111113` + `#27272A`) with ALL-CAPS monospace labels, zero surface hierarchy, and raw `<pre>` text dumps.
- **Scary developer jargon in user flows:** Asking users for `amountTinybars`, `ECDSA / DER Private Key`, `ESCROW_SELECTORS`, and `Base64 PAYMENT-SIGNATURE` inside primary screens breaks trust and usability.
- **Zero visual identity on the NFT:** The Verified Pass—the core credential of the entire marketplace—is currently reduced to a tiny `11px` header pill instead of feeling like a collectible, high-craft membership artifact.
- **Static hover states:** Cards sit flat on the canvas with no cursor responsiveness, no spatial feedback, and no hover preview pop-ups.

> [!IMPORTANT]
> **Anti-AI-Slop Rules Strictly Enforced:** No purple/cyan gradients, no glowing neon blobs, no floating robot icons, no fake SaaS marketing slogans, and no generic glassmorphic cards. Think **Linear + Family Wallet + Apple Wallet Titanium Pass**.

---

## 2. Visual System & Craft Direction

- **Layered Surface Depth (Not Flat Boxes):**
  - Canvas `#09090B` with subtle warm-graphite micro-grain texture (`opacity: 0.025`) and architectural hairlines.
  - Cards use `14px` outer radius (`rounded-[14px]`), `#121215` fill, `1px` border `#232329`, and a `1px` top inner specular highlight (`inset 0 1px 0 rgba(255,255,255,0.06)`) so surfaces feel machined rather than drawn.
- **Editorial Typography & Scannable Hierarchy:**
  - Crisp `Geist` display headlines (`tracking-[-0.03em]`, high contrast `#FAFAFA`), calm `#9CA3AF` prose, and `Geist Mono` (`tabular-nums`) strictly reserved for prices, live P&L numbers, ENS handles, and serial IDs.
  - Agent outputs render as clean, structured cards (severity badges, metric pills, formatted code blocks with copy buttons)—never raw `<pre>` dumps.

---

## 3. Signature Soulbound NFT Design: "The Obsidian Pass"

We will make the **Verified Pass SBT** a centerpiece artifact both **in the UI** and **on-chain**:

1. **Interactive 3D Brushed-Obsidian Pass (`VerifiedPassCard.tsx`):**
   - Rendered in physical credit-card aspect ratio (`1.586 : 1`, like an Apple Card / Stripe Press pass) with precision guilloché vector linework, engraved serial number (`PASS #0001`), live-resolved ENS name + avatar, wallet fingerprint, and an emerald `#10B981` cryptographic seal.
   - **3D Cursor Physics:** Uses `useMotionValue` + `useSpring` (`stiffness: 260, damping: 24`) to tilt in 3D perspective (`rotateX`, `rotateY`) following the mouse cursor, paired with a cursor-driven metallic specular sheen sweeping across the card surface.
   - **Click-to-Flip Inspection:** Clicking flips the pass `180deg` in 3D space to reveal the back of the credential: Soulbound transfer lock status (`NON-TRANSFERABLE`), Bloxchain `VERIFIED_MEMBER_ROLE` badge, contract address, and direct HashScan link.
   - **Tactile Mint Ceremony:** One-click mint triggers an animated stamp & emerald foil reveal transition from *"Unissued Blank Pass"* → *"Minted & Sealed On-Chain"*.
2. **On-Chain Dynamic SVG `tokenURI` (`VerifiedPass.sol`):**
   - Upgrade [VerifiedPass.sol](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/contracts/src/VerifiedPass.sol) to generate a crisp, self-contained Base64 SVG + JSON `tokenURI(tokenId)` directly on-chain (using OpenZeppelin `Strings` & `Base64`), so wallets and block explorers render the exact same precision obsidian/emerald pass artwork natively.

---

## 4. Mouse Pop-Up & Micro-Interaction Choreography (`motion/react`)

Every interaction will feel alive, physical, and restrained:

1. **Spring Cursor Follower Pop-Up (`CursorFollower.tsx`):**
   - A custom spring-smoothed floating pill (`stiffness: 520, damping: 36, mass: 0.35`) offset `14px` from the pointer that smoothly morphs in (`scale: 0.88 -> 1`, `opacity: 0 -> 1`) when hovering interactive targets:
     - Hovering an **Agent Card** → pops up `"Click to Test · 1.20 HBAR"` with live margin badge.
     - Hovering a **Builder ENS Badge** → pops up a rich mini **ENS Identity Popover** (resolved avatar, full `.eth` name, truncated `0x` address, verified builder check, completed runs).
     - Hovering a **HashScan / HCS Ledger Row** → pops up `"Verify Receipt on HashScan ↗"`.
     - Hovering the **Verified Pass** → pops up `"Flip Credential ↻"` or `"Mint Free Pass ✦"`.
2. **Cursor-Tracked Specular Rim Light (`SpotlightCard.tsx`):**
   - Tracks pointer `(x, y)` inside each card via CSS custom properties (`--mx`, `--my`) with zero React re-renders, illuminating a crisp `1px` metallic border catchlight right under the mouse cursor + subtle `-2px` spring hover lift.
3. **Magnetic Tactile Buttons & Segmented Pill Nav:**
   - Pill-shaped top navigation switcher with `layoutId` spring capsule (`bg-[#1C1C21]` + inner highlight) instead of a thin underline.
   - Tactile press compression (`whileTap={{ scale: 0.97 }}`) and step-by-step animated statusstepper (`Quote → x402 Signed → Settled → HCS Logged`) during payments.

---

## 5. Human-First UX Overhaul (4 Views)

| View | Current Friction | Redesigned User-Friendly Experience |
| :--- | :--- | :--- |
| **Header + Pass Drawer** | Cramped buttons + text banner | Clean floating header bar: Brand mark, smooth Segmented Pill Nav, clickable **Mini Pass Chip** (opens the interactive 3D Verified Pass showcase drawer), subtle Shield icon for governance, and clean wallet pill. |
| **1. Ask Concierge** | Intimidating textarea + raw JSON/tinybar 402 form | Clean conversational workspace with **1-click Task Starter Cards** (with icons & price tags). Matched agent appears as a polished **Quote Ticket** with visual split bar (`80% Builder / 20% Concierge`) and two clear buttons: **Instant Free Try** & **Hire Agent (`1.20 HBAR`)**. Advanced raw key/header inputs are tucked inside a clean *"Pay with Hedera Testnet Account"* modal with an optional *"Developer / Counterparty CLI"* collapsible tab. |
| **2. Explore Agents** | Dense wall of text + raw `<pre>` output | Curated 3-column **Spotlight Bento Grid** with category pills, hover pop-up previews, clean formatted Markdown/Audit result drawer (severity chips + copyable code), and a slide-over **Publish Agent** sheet. |
| **3. Bounty Board** | Confusing disabled buttons + raw inputs | Visual **3-Stage Progress Tracker** (`Open → In Review → Paid Out`) on every bounty card, clear bounty price tags, 1-click **Test Builder Submission** side-by-side preview, and an obvious **Release Bounty** action. |
| **4. Live Financials (P&L)** | Looks like a raw SQL table | Refined fintech statement: Hero **Net Profit & Margin Card** with visual revenue-vs-cost breakdown bar, live Concierge treasury status pill, and clean receipt rows with mouse-hover HashScan pop-ups. |

---

## 6. Implementation Plan

1. **Contract Artwork Upgrade:** Add dynamic on-chain SVG `tokenURI` to [VerifiedPass.sol](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/contracts/src/VerifiedPass.sol), verify `forge test`, and redeploy `VerifiedPass` + bind on Hedera Testnet.
2. **Motion & Surface Primitives:**
   - `src/components/ui/CursorFollower.tsx` — Context-driven spring mouse pop-up pill & ENS hover card.
   - `src/components/ui/SpotlightCard.tsx` — Zero-rerender mouse-tracked specular rim border + spring lift card.
   - `src/components/ui/FormattedResult.tsx` — Structured renderer turning agent Markdown/tables/severity tags into crisp UI blocks instead of `<pre>`.
   - `src/components/VerifiedPassCard.tsx` — 3D cursor-tilt + flip + holographic foil Soulbound NFT pass card & mint ceremony modal.
3. **Redesign All 4 Views & Shell:**
   - Rewrite [AgentMartShell.tsx](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/src/components/AgentMartShell.tsx), [EnsBadge.tsx](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/src/components/EnsBadge.tsx), [GovernanceModal.tsx](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/src/components/GovernanceModal.tsx), [ConciergeView.tsx](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/src/components/views/ConciergeView.tsx), [DirectoryView.tsx](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/src/components/views/DirectoryView.tsx), [RequestsView.tsx](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/src/components/views/RequestsView.tsx), and [BooksView.tsx](file:///Users/sahil/Desktop/HACKATHON/Agent-Mart/src/components/views/BooksView.tsx).
4. **Verify Build & Tests:** Run `npm run contracts:test`, `npm run typecheck`, and `npm run build`.
