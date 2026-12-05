// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import "forge-std/Script.sol";
import "../src/VerifiedPass.sol";
import "../src/AgentMartGuard.sol";
import "../src/AgentMartEscrow.sol";

contract DeployAgentMart is Script {
    function run()
        external
        returns (VerifiedPass pass, AgentMartGuard guard, AgentMartEscrow escrow)
    {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address owner = vm.addr(deployerKey);
        address broadcaster = vm.envOr("BLOXCHAIN_BROADCASTER", address(0xB0ADCa5700000000000000000000000000000001));
        address recovery = vm.envOr("BLOXCHAIN_RECOVERY", address(0x5Ec07e5700000000000000000000000000000002));
        uint256 maxSpend = vm.envOr("MAX_ESCROW_SPEND", uint256(10_000 ether));

        vm.startBroadcast(deployerKey);

        pass = new VerifiedPass();
        guard = new AgentMartGuard(address(pass), maxSpend);
        guard.initialize(owner, broadcaster, recovery, 1 days, address(0));
        escrow = new AgentMartEscrow(address(pass), address(guard));
        guard.bindEscrow(address(escrow));

        vm.stopBroadcast();
    }
}
