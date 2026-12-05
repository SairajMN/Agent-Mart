import { readFileSync, writeFileSync } from "node:fs";
import {
  AccountId,
  Client,
  PrivateKey,
  TopicCreateTransaction,
} from "@hashgraph/sdk";

const accountId = process.env.HEDERA_CONCIERGE_ACCOUNT_ID?.trim();
const rawKey = process.env.HEDERA_CONCIERGE_PRIVATE_KEY?.trim();

if (!accountId || !rawKey) {
  console.error("Set HEDERA_CONCIERGE_ACCOUNT_ID and HEDERA_CONCIERGE_PRIVATE_KEY in .env first.");
  process.exit(1);
}

const pk =
  rawKey.startsWith("0x") || rawKey.length === 64
    ? PrivateKey.fromStringECDSA(rawKey.replace(/^0x/, ""))
    : PrivateKey.fromString(rawKey);

const client = (
  process.env.HEDERA_NETWORK === "mainnet"
    ? Client.forMainnet()
    : Client.forTestnet()
).setOperator(AccountId.fromString(accountId), pk);

try {
  const tx = await new TopicCreateTransaction()
    .setTopicMemo("Agent Mart Concierge P&L Ledger")
    .execute(client);
  const receipt = await tx.getReceipt(client);
  const topicId = receipt.topicId.toString();

  const envText = readFileSync(".env", "utf8");
  const updated = /^HEDERA_HCS_TOPIC_ID=.*$/m.test(envText)
    ? envText.replace(/^HEDERA_HCS_TOPIC_ID=.*$/m, `HEDERA_HCS_TOPIC_ID=${topicId}`)
    : `${envText.trimEnd()}\nHEDERA_HCS_TOPIC_ID=${topicId}\n`;
  writeFileSync(".env", updated, "utf8");

  console.log(`Created HCS Topic: ${topicId} (saved to .env)`);
  console.log(`HashScan: https://hashscan.io/testnet/topic/${topicId}`);
} finally {
  client.close();
}
