import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  coinbaseWallet,
  rabbyWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { hederaTestnet, mainnet, sepolia } from "wagmi/chains";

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
  chains: [hederaTestnet, sepolia, mainnet],
  transports: {
    [hederaTestnet.id]: http("https://testnet.hashio.io/api"),
    [sepolia.id]: http(sepoliaRpc),
    [mainnet.id]: http(mainnetRpc),
  },
  ssr: true,
});
