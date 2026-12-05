import { type Address, toFunctionSelector } from "viem";

export const VERIFIED_PASS_ABI = [
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [{ name: "tokenId", type: "uint256" }],
  },
  {
    type: "function",
    name: "mintFor",
    stateMutability: "nonpayable",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "tokenId", type: "uint256" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "isVerified",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "passOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalSupply",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "tokenURI",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "event",
    name: "PassMinted",
    inputs: [
      { name: "account", type: "address", indexed: true },
      { name: "tokenId", type: "uint256", indexed: true },
    ],
  },
  { type: "error", name: "AlreadyVerified", inputs: [{ name: "account", type: "address" }] },
  { type: "error", name: "SoulboundTransferBlocked", inputs: [] },
  { type: "error", name: "ZeroAddress", inputs: [] },
] as const;

export const AGENT_MART_GUARD_ABI = [
  {
    type: "function",
    name: "VERIFIED_MEMBER_ROLE",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "maxSpendPerEscrow",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "governedEscrow",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "hasRole",
    stateMutability: "view",
    inputs: [
      { name: "roleHash", type: "bytes32" },
      { name: "wallet", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "checkPolicy",
    stateMutability: "view",
    inputs: [
      { name: "caller", type: "address" },
      { name: "selector", type: "bytes4" },
      { name: "target", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [
      { name: "allowed", type: "bool" },
      { name: "reason", type: "string" },
    ],
  },
  {
    type: "function",
    name: "executeGovernedProbe",
    stateMutability: "nonpayable",
    inputs: [
      { name: "selector", type: "bytes4" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  { type: "error", name: "UnverifiedAccount", inputs: [{ name: "caller", type: "address" }] },
  { type: "error", name: "AccountSuspended", inputs: [{ name: "caller", type: "address" }] },
  {
    type: "error",
    name: "SpendLimitExceeded",
    inputs: [
      { name: "requested", type: "uint256" },
      { name: "maxAllowed", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "TargetNotWhitelisted",
    inputs: [
      { name: "selector", type: "bytes4" },
      { name: "target", type: "address" },
    ],
  },
] as const;

export const AGENT_MART_ESCROW_ABI = [
  {
    type: "function",
    name: "registerAgent",
    stateMutability: "nonpayable",
    inputs: [
      { name: "name", type: "string" },
      { name: "ensName", type: "string" },
      { name: "endpointUrl", type: "string" },
      { name: "pricePerRun", type: "uint256" },
      { name: "tags", type: "string[]" },
    ],
    outputs: [{ name: "agentId", type: "uint256" }],
  },
  {
    type: "function",
    name: "createRequest",
    stateMutability: "payable",
    inputs: [
      { name: "token", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "prompt", type: "string" },
    ],
    outputs: [{ name: "requestId", type: "uint256" }],
  },
  {
    type: "function",
    name: "submitToRequest",
    stateMutability: "nonpayable",
    inputs: [
      { name: "requestId", type: "uint256" },
      { name: "agentId", type: "uint256" },
      { name: "endpointUrl", type: "string" },
      { name: "previewSummary", type: "string" },
    ],
    outputs: [{ name: "submissionIndex", type: "uint256" }],
  },
  {
    type: "function",
    name: "approveWinner",
    stateMutability: "nonpayable",
    inputs: [
      { name: "requestId", type: "uint256" },
      { name: "submissionIndex", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "cancelRequest",
    stateMutability: "nonpayable",
    inputs: [{ name: "requestId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "agentCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "requestCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "error",
    name: "UnverifiedCaller",
    inputs: [{ name: "caller", type: "address" }],
  },
] as const;

export const ESCROW_SELECTORS = {
  registerAgent: toFunctionSelector("registerAgent(string,string,string,uint256,string[])"),
  createRequest: toFunctionSelector("createRequest(address,uint256,string)"),
  submitToRequest: toFunctionSelector("submitToRequest(uint256,uint256,string,string)"),
  approveWinner: toFunctionSelector("approveWinner(uint256,uint256)"),
  cancelRequest: toFunctionSelector("cancelRequest(uint256)"),
} as const;

function parseEnvAddress(value: string | undefined): Address | null {
  if (!value || !/^0x[a-fA-F0-9]{40}$/.test(value)) return null;
  return value as Address;
}

export const CONTRACT_ADDRESSES = {
  verifiedPass: parseEnvAddress(process.env.NEXT_PUBLIC_VERIFIED_PASS_ADDRESS),
  guard: parseEnvAddress(process.env.NEXT_PUBLIC_BLOXCHAIN_GUARD_ADDRESS),
  escrow: parseEnvAddress(process.env.NEXT_PUBLIC_AGENT_MART_ESCROW_ADDRESS),
} as const;
