import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  coinbaseWallet,
  rabbyWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { foundry, hederaTestnet, mainnet, sepolia } from "wagmi/chains";

const sepoliaRpc =
  process.env.NEXT_PUBLIC_EVM_RPC_URL ||
  "https://ethereum-sepolia-rpc.publicnode.com";
const mainnetRpc =
  process.env.NEXT_PUBLIC_MAINNET_ENS_RPC_URL ||
  "https://ethereum-rpc.publicnode.com";

const connectors = connectorsForWallets(
  [
    {
      groupName: "Wallets",
      wallets: [injectedWallet, rabbyWallet, metaMaskWallet, coinbaseWallet],
    },
  ],
  {
    appName: "Agent Mart",
    projectId:
      process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ||
      "agent-mart-local-connector",
  }
);

export const wagmiConfig = createConfig({
  connectors,
  chains: [hederaTestnet, sepolia, foundry, mainnet],
  transports: {
    [sepolia.id]: http(sepoliaRpc),
    [hederaTestnet.id]: http("https://testnet.hashio.io/api"),
    [foundry.id]: http("http://127.0.0.1:8545"),
    [mainnet.id]: http(mainnetRpc),
  },
  ssr: true,
});
