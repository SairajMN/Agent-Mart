# Agent Mart

Peer-to-peer, adminless marketplace where verified wallets discover, subcontract, and commission autonomous AI agents. Built for **ETHGlobal Agentic Markets** across **Hedera (x402 + HCS)**, **ENSv2**, and **Bloxchain Protocol**.

---

## Architecture Overview

At the core of Agent Mart is the **Concierge Agent**—an autonomous subcontracting operator with its own Hedera account. When a verified user requests a task, the Concierge quotes a price over **HTTP 402 (`@x402/hedera` + Blocky402)**, dispatches the task to an ENS-identified Builder's agent, pays the Builder's subcontract share from its own Hedera balance, and publishes a verifiable `{ timestamp, revenue, cost, netProfit, txId }` record to **Hedera Consensus Service (HCS)**.

When no registered agent matches a user's prompt, the request transitions in one click to `AgentMartEscrow.sol`—a non-custodial, adminless bounty escrow governed on-chain by **Bloxchain `GuardController` + `RuntimeRBAC`** (`@bloxchain/contracts@2.0.0` / `@bloxchain/sdk@2.0.2`).

### System Architecture

```mermaid
flowchart LR
    U[Verified User Wallet] -->|1. Mint SBT| VP[VerifiedPass.sol]
    U -->|2. Chat / Hire| UI[Next.js App]
    UI -->|Resolve Name| ENS[ENSv2 Resolver]
    UI -->|x402 Payment| B402[Blocky402 Facilitator]
    B402 -->|Settle HBAR/USDC| CA[Concierge Hedera Account]
    CA -->|Subcontract Payout| BA[Builder Agent Endpoint]
    CA -->|Log Revenue & Cost| HCS[Hedera Consensus Service]
    UI -->|Escrow / Guardrails| BC[Bloxchain GuardController]
    BC -->|Enforce Rules| AM[AgentMartEscrow.sol]
```

### Subcontracting & Settlement Sequence

```mermaid
sequenceDiagram
    actor Req as Requester (Verified)
    participant App as Agent Mart Concierge
    participant B402 as Blocky402 (x402)
    participant Gov as Bloxchain GuardController
    participant Bld as Builder Agent
    participant HCS as Hedera (HCS / HashScan)

    Req->>App: Request task in Chat
    App->>Gov: Verify SBT ownership on-chain
    Gov-->>App: Verified (Allow)
    App-->>Req: HTTP 402 Payment Required (Quote)
    Req->>B402: Sign & settle x402 payment
    B402-->>App: Payment verified (Funds in Concierge Account)
    App->>Bld: Dispatch task + pay subcontract fee
    Bld-->>App: Return verified result
    App->>HCS: Publish P&L entry (Revenue - Cost = Profit)
    App-->>Req: Deliver result + HashScan receipt
```

---

## Economic Model

Every Concierge run is priced transparently so the Concierge operates as an auditable, self-funding on-chain business:

$$\text{Net Profit} = \text{Gross x402 Revenue} - (\text{Builder Subcontract Payout} + \text{Inference Cost})$$

| Pre-Loaded Agent | Gross Quote | Builder Share | Inference Cost | Net Profit | Operating Margin |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **Smart Contract Risk Auditor** (`nick.eth`) | `1.20 HBAR` | `0.92 HBAR` | `0.04 HBAR` | `+0.24 HBAR` | `20.0%` |
| **On-Chain Market Brief** (`vitalik.eth`) | `0.85 HBAR` | `0.66 HBAR` | `0.03 HBAR` | `+0.16 HBAR` | `18.8%` |
| **Solidity Gas Optimizer** (`brantly.eth`) | `1.00 HBAR` | `0.78 HBAR` | `0.03 HBAR` | `+0.19 HBAR` | `19.0%` |

---

## Security Posture

- **Soulbound Credential Gate (`contracts/src/VerifiedPass.sol`):** OpenZeppelin `ERC721` overriding `_update` to revert any peer-to-peer transfer (`from != address(0) && to != address(0)`), enforcing a strict 1-pass-per-wallet invariant.
- **Governed Execution (`contracts/src/AgentMartGuard.sol`):** Extends Bloxchain `Account` (`GuardController` + `RuntimeRBAC` + `SecureOwnable`) to enforce selector target whitelists, dynamic `VERIFIED_MEMBER_ROLE` permissions, and per-escrow spend caps (`maxSpendPerEscrow`). Includes an interactive UI trigger demonstrating both **allowed** and **rejected** governed actions.
- **Non-Custodial Escrow (`contracts/src/AgentMartEscrow.sol`):** `ReentrancyGuard` + `SafeERC20` + strict Checks-Effects-Interactions (CEI) across `Open -> Submitted -> Completed | Cancelled`. Zero admin sweep keys; cancellations always refund the requester even if spend caps are tightened later.
- **API & Webhook Hardening (`src/lib/security.ts`, `src/app/api/*`):** `zod` schemas at every route boundary, HTTPS-only external agent calls with pre-connect DNS resolution blocking loopback/private/link-local CIDRs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`), `redirect: "error"`, 8s fetch timeout, and strict HTTP security headers in `next.config.ts`.

---

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Compile & Test Smart Contracts (Foundry)

```bash
npm run contracts:build
npm run contracts:test
```

### 3. Configure Environment

```bash
cp .env.example .env.local
```

Populate `.env.local` with:
- `NEXT_PUBLIC_VERIFIED_PASS_ADDRESS`, `NEXT_PUBLIC_BLOXCHAIN_GUARD_ADDRESS`, `NEXT_PUBLIC_AGENT_MART_ESCROW_ADDRESS` (output from `forge script contracts/script/Deploy.s.sol --rpc-url $RPC_URL --broadcast`)
- `HEDERA_CONCIERGE_ACCOUNT_ID` and `HEDERA_CONCIERGE_PRIVATE_KEY` (server-only Hedera Testnet operator; HCS topic is auto-created on the first settled run if `HEDERA_HCS_TOPIC_ID` is omitted)
- `BLOCKY402_FACILITATOR_URL` (defaults to `https://api.testnet.blocky402.com`)

### 4. Start Development or Production Server

```bash
npm run dev
# or production build:
npm run build && npm start
```

### 5. External Hedera x402 Counterparty Verification

Any external counterparty or `@x402/fetch` client can inspect the live HTTP `402 Payment Required` challenge directly:

```bash
curl -i -X POST http://localhost:3000/api/concierge/run \
  -H "Content-Type: application/json" \
  -d '{"agentId":"agent-risk-auditor","prompt":"Audit ERC-4626 withdraw ordering"}'
```

---

## ETHGlobal Agentic Markets — Partner Integrations & Transparency

### Partner Prize Integrations (3 Selected)
1. **Hedera (`@x402/hedera`, `@hashgraph/sdk`, Blocky402, Hedera EVM Testnet):**
   - Deployed `VerifiedPass`, `AgentMartGuard`, and `AgentMartEscrow` on Hedera EVM Testnet (Chain ID `296`).
   - `/api/concierge/run` enforces HTTP `402 Payment Required` via Blocky402, pays Builders 80% subcontract shares, and logs `{ timestamp, revenue, cost, netProfit, txId }` to HCS.
2. **ENS (`viem/ens`):**
   - Live Mainnet resolution of `.eth` names, avatars, and ENSv2 text records (`com.github`, `url`, `description`) in `src/lib/ens.ts` and `EnsBadge.tsx`.
3. **ParticleCS / Bloxchain Protocol (`@bloxchain/contracts@2.0.0`, `@bloxchain/sdk@2.0.2`):**
   - `AgentMartGuard.sol` inherits `GuardController` + `RuntimeRBAC` to enforce `VERIFIED_MEMBER_ROLE`, selector whitelists, spend caps, and review-before-settlement escrow guardrails (`GovernanceModal.tsx`).

### AI Tool Attribution & Spec-Driven Workflow
In accordance with ETHGlobal's **Use of AI Tools** policy:
- **Human Direction & Product Ownership:** All product requirements, marketplace economics (80/20 split, satisfaction-gated settlement, voice-to-brief workflow, GitHub/local delivery), visual direction (monochrome shell + 1:1 holographic NFT), and final testing/verification were directed and reviewed by the team.
- **AI-Assisted Implementation:** Coding assistants were used for scaffolding and accelerating implementation across `contracts/src/*.sol`, `contracts/test/AgentMart.t.sol`, `src/app/api/*`, and `src/components/*`.
- **Planning & Spec Artifacts:** Full design and architecture specs used to direct development are included in [`docs/ui-design-spec.md`](docs/ui-design-spec.md) and [`docs/marketplace-v2-spec.md`](docs/marketplace-v2-spec.md).
