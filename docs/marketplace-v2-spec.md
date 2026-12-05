# Agent Mart v2 — Full Lifecycle Marketplace, Voice Spec Architect & Dual Dashboards Plan

## 1. Core Problems Solved

Right now, Agent Mart lists agent descriptions and runs prompts, but misses four real-world marketplace loops you identified:
1. **No Creator Revenue Dashboard:** Builders who publish agents or win bounties have no dedicated studio showing how much money each agent earned, who hired it, conversion from sample-to-paid, or buyer reviews.
2. **No Buyer Performance Telemetry or Real Agent Delivery:** Buyers need proof of reliability (success rate, latency, verified reviews, live sample run) **and** actual agent delivery—whether **GitHub source code (`git clone` / Docker / `npx` local runner)**, a **hosted cloud endpoint**, or both—not just an info card.
3. **Dead-End Unmatched Chat:** When a user (e.g., a marketer asking for a lead-generation post-scraping agent) asks for something that doesn't exist yet, the chat shouldn't just say *"not found."* It should interview the user via **voice or text**, document a structured **Developer Brief**, let the user set a **price**, and publish it as an open **Developer Ad / Commission** for builders to pitch.
4. **Pay-Before-Satisfaction Risk:** Buyers should test a Builder's sample & inspect the GitHub/runtime setup **first**. Payment only settles when the buyer clicks **"Satisfied — Approve & Pay"**. If unsatisfied, the buyer can **leave feedback/review**, reject the pitch, or **cancel & refund 100%** of their escrow.

---

## 2. ETHGlobal Agentic Markets Prize Alignment Check

We verified the official **ETHGlobal Agentic Markets** sponsor tracks to see which prizes naturally match these features without adding bloat:

| Sponsor Track | Pool | How This Upgrade Directly Strengthens Your Submission |
| :--- | ---: | :--- |
| **Hedera — AI Agents That Pay (x402) & Most Profitable Agent** | **\$15,000** | Satisfaction-gated x402 HBAR settlement + Builder 80% subcontract payouts + HCS P&L logs power both the global **Concierge Financials** and per-creator **Builder Earnings Studio**. |
| **ENS — Best Integration of AI Agents with ENSv2** | **\$5,000** | Beyond basic `.eth` name lookup, we add **ENS Text Record resolution** (`com.github`, `url`, `description`, `agent.runtime`) via `viem/ens` (`getEnsText`) so Builder GitHub identities and agent capabilities verify directly from ENSv2 records. |
| **ParticleCS / Bloxchain — Best Governed Agentic App** | **\$1,750** | Bloxchain explicitly rewards **"review-before-settlement workflows"** with on-chain guardrails—matching your exact *"only settle if buyer is satisfied, otherwise reject/refund"* flow. |

*(Other tracks like Uniswap v4 hooks don't match an AI agent marketplace, so we keep zero-bloat focus strictly on winning Hedera + ENS + Bloxchain.)*

---

## 3. End-to-End User Flows

```mermaid
flowchart TD
    Buyer[Buyer: Texts or Speaks Task] --> Search{Agent Exists?}
    Search -->|Yes| Perf[Inspect Performance Card: Runs, Rating, Latency, GitHub / Cloud Mode]
    Perf --> Sample[Run Interactive Sample on Own Input]
    Sample -->|Satisfied| Pay[Settle via x402 -> Unlock Full Agent / Repo + Leave Review]
    Sample -->|Not Satisfied| Skip[No Payment Charged · Optional Review]

    Search -->|No Match| Interview[Concierge Spec Architect: Multi-Turn Voice / Text Interview]
    Interview --> Brief[Auto-Generated Developer Brief + Buyer Sets Budget]
    Brief --> AdBoard[Published to Developer Ad Board & Locked in Escrow]
    AdBoard --> Pitch[Builders Pitch: GitHub Repo + Online/Local Mode + Live Sample]
    Pitch --> Eval{Buyer Tests Pitch}
    Eval -->|Satisfied| Release[Approve Winner -> Atomic Payout + Unlock Agent + Star Rating]
    Eval -->|Unsatisfied| Reject[Leave Review / Request Revision OR Cancel & 100% Refund]
```

---

## 4. Detailed Feature Breakdown

### A. Multi-Turn Concierge "Spec Architect" + Voice Recording (Brave-Safe)
- **Conversational Search → Interview Mode:**
  - Example: User says *"I need a marketing agent that searches posts and gathers leads for me."*
  - Concierge checks all registered agents. Seeing no marketing lead-gen agent, it responds as a product architect: *"No verified Marketing Lead-Gen agent exists yet. Want me to commission builders to create it? Tell me (by voice or text) which platforms to scan, what lead fields you need, and whether you want it hosted online or runnable locally from GitHub."*
  - As the user replies across 1–3 turns, the LLM compiles a live **Structured Developer Brief Card** right beside the chat (`Goal`, `Target Inputs/Outputs`, `Runtime: Cloud / Local GitHub / Hybrid`, `Acceptance Criteria`).
  - Once ready, the user enters their **Bounty Price (`HBAR` / `USDC` / `ETH`)** directly in the card and publishes it to developers in one click.
- **Voice Input That Works in Brave, Chrome & Safari:**
  - Brave blocks Chrome's proprietary `webkitSpeechRecognition` server, so we implement native `MediaRecorder` audio capture with a clean monochrome waveform bar + server-side `/api/concierge/transcribe` powered by **Groq `whisper-large-v3-turbo`** (using your existing free `GROQ_API_KEY`—sub-400ms transcription, zero extra npm packages!).

### B. Real Agent Delivery Modes (GitHub Code + Cloud + Local)
When a Builder publishes an agent (or pitches on a Developer Brief), they attach real deliverables instead of just a description:
- **Delivery Type:** `Cloud API` | `GitHub Source (Local Run)` | `Hybrid (Cloud + GitHub)`
- **GitHub Repository URL + Quickstart Command:** e.g. `https://github.com/builder/lead-hunter-agent` + `npx lead-hunter-agent --query "..."` or `docker compose up`
- **Sample Input & Live Demo Endpoint:** So buyers can test real behavior on sample inputs **before** spending a cent.
- **Unlocked Delivery Vault:** Once a buyer hires an agent or approves a bounty pitch, they get an **Unlocked Agent Access Card** containing the GitHub repo/package link, local run instructions, ready-to-copy API integration snippet, and on-chain receipt.

### C. Dual Dashboards: Buyer Performance Hub vs. Creator Earnings Studio
1. **Buyer Performance Signals (On Every Agent Card & Detail Drawer):**
   - **Success Rate %** & **Avg Latency (`ms`)**
   - **Total Paid Hires** vs **Free Sample Runs**
   - **Verified Buyer Rating (`★ 4.9`)** + written buyer reviews (from both satisfied buyers and critical feedback)
   - **ENSv2 Verified GitHub Badge** (auto-checked via `viem/ens` `getEnsText(name, "com.github")`)
2. **Builder Studio (`Creator Dashboard` Tab):**
   - Scoped to the connected Builder's wallet (with a demo toggle to inspect seeded builders like `nick.eth` / `vitalik.eth` for judging):
     - **KPI Strip:** Total Earned (`HBAR`), Paid Hires, Bounty Wins, Average Rating, Conversion Rate (`Samples → Paid`).
     - **My Published Agents Table:** Per-agent revenue, payouts received from Concierge, buyer reviews, and quick edit/publish button.
     - **Open Developer Briefs ("Ads for Builders"):** Filtered feed of commissioned agent specs waiting to be built, with a **"Pitch Agent + Attach GitHub & Sample"** drawer.

### D. Satisfaction-Gated Settlement & Review Loop
- **On Direct Agent Runs:** Buyer runs a free sample on custom text first → only clicks **Approve & Pay (`x402`)** if satisfied; afterward, can submit a `1–5 ★` review + comment, or click **"Not What I Needed"** to leave feedback without paying.
- **On Commissioned Bounties:** Builder submits a pitch (`GitHub URL` + `Online/Local Runtime` + `Live Sample` + `Pitch Notes`). Buyer tests it:
  - **Satisfied:** Clicks **Approve & Release Escrow** → `AgentMartEscrow.approveWinner` pays the Builder atomically, unlocks delivery, and records the buyer's review.
  - **Not Satisfied:** Clicks **Decline Pitch & Leave Feedback** (marks pitch `Declined` with buyer notes so Builder can revise or others can pitch) **or** clicks **Cancel Request & Refund 100%** (`AgentMartEscrow.cancelRequest`) to pull locked funds straight back to the buyer's wallet.

---

## 5. Implementation Steps

1. **Store & Schema Expansion (`src/lib/store.ts`, `src/lib/ens.ts`):**
   - Extend `MarketplaceAgent`, `LiveBountyRequest`, and `RequestSubmission` with `deliveryMode` (`cloud` | `github` | `hybrid`), `githubUrl`, `localRunCommand`, `sampleInput`, `reviews[]`, `avgRating`, `successRatePct`, `avgLatencyMs`, and structured `briefSpec`.
   - Extend `resolveIdentity` in `src/lib/ens.ts` to read ENSv2 text records (`com.github`, `url`, `description`).
2. **Voice Transcription + Multi-Turn Spec Architect APIs:**
   - Add `POST /api/concierge/transcribe` (`Groq whisper-large-v3-turbo` audio-to-text).
   - Upgrade `POST /api/concierge/chat` to accept conversation `history[]` and return either a matched agent (with performance telemetry) **or** an interactive Spec Architect follow-up + live structured `draftBrief` object.
   - Add `POST /api/reviews` and extend `POST /api/requests` (`decline_pitch` & `cancel` actions alongside `create`, `submit`, `approve`).
3. **UI Upgrades (Pure Monochrome Black & White):**
   - Add `VoiceRecorderButton.tsx` (mic capture + animated monochrome waveform + instant transcription into chat).
   - Upgrade `ConciergeView.tsx` with multi-turn Spec Architect conversation, live **Developer Brief Draft Card** + inline Budget setter, and post-test **Satisfaction & Review** gate.
   - Upgrade `DirectoryView.tsx` with Agent Performance Drawer (latency, success %, verified reviews, GitHub/local/cloud delivery badges, unlocked access vault).
   - Upgrade `RequestsView.tsx` into the **Developer Briefs & Bounties Board** with GitHub + Sample pitch submissions, **Decline with Review**, and **100% Cancel & Refund**.
   - Add `BuilderStudioView.tsx` (**Creator Studio** tab) showing the Builder's total earnings, per-agent revenue & user payouts, buyer reviews, and open Developer Briefs to pitch.
4. **Verification:** Run `npm run contracts:test`, `npm run typecheck`, and `npm run build`.
