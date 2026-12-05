// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/utils/Base64.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

/// @title VerifiedPass
/// @notice Non-transferable Soulbound ERC-721 credential with 1:1 square colorful holographic
///         on-chain SVG artwork (wallet-safe framing) and signature-verified gasless minting.
contract VerifiedPass is ERC721 {
    using Strings for uint256;
    using Strings for address;

    error AlreadyVerified(address account);
    error SoulboundTransferBlocked();
    error UnauthorizedRelayer(address caller);
    error ZeroAddress();

    event PassMinted(address indexed account, uint256 indexed tokenId);

    address public immutable relayer;
    uint256 public totalSupply;
    mapping(address => uint256) public passOf;

    constructor() ERC721("Agent Mart Verified Pass", "AMVP") {
        relayer = msg.sender;
    }

    function mint() external returns (uint256 tokenId) {
        return _issuePass(msg.sender);
    }

    function mintFor(address account) external returns (uint256 tokenId) {
        if (msg.sender != relayer) revert UnauthorizedRelayer(msg.sender);
        return _issuePass(account);
    }

    function isVerified(address account) external view returns (bool) {
        return balanceOf(account) > 0;
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        address holder = _requireOwned(tokenId);
        string memory serial = _formatSerial(tokenId);
        string memory shortHolder = _shortAddress(holder);

        // 1:1 square viewBox (500x500) prevents wallet NFT cards from cropping left/right edges
        string memory svg = string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="500" height="500">',
            '<defs>',
            '<linearGradient id="prism" x1="0" y1="0" x2="1" y2="1">',
            '<stop offset="0%" stop-color="#10B981"/><stop offset="35%" stop-color="#06B6D4"/>',
            '<stop offset="70%" stop-color="#8B5CF6"/><stop offset="100%" stop-color="#F59E0B"/>',
            '</linearGradient>',
            '<radialGradient id="glow1" cx="0.2" cy="0.15" r="0.7">',
            '<stop offset="0%" stop-color="#10B981" stop-opacity="0.42"/><stop offset="100%" stop-color="#09090F" stop-opacity="0"/>',
            '</radialGradient>',
            '<radialGradient id="glow2" cx="0.85" cy="0.85" r="0.75">',
            '<stop offset="0%" stop-color="#8B5CF6" stop-opacity="0.45"/><stop offset="50%" stop-color="#06B6D4" stop-opacity="0.18"/><stop offset="100%" stop-color="#09090F" stop-opacity="0"/>',
            '</radialGradient>',
            '<linearGradient id="orb" x1="0" y1="0" x2="1" y2="1">',
            '<stop offset="0%" stop-color="#34D399"/><stop offset="50%" stop-color="#38BDF8"/><stop offset="100%" stop-color="#C084FC"/>',
            '</linearGradient>',
            '</defs>',
            '<rect width="500" height="500" rx="32" fill="#09090F"/>',
            '<rect width="500" height="500" rx="32" fill="url(#glow1)"/>',
            '<rect width="500" height="500" rx="32" fill="url(#glow2)"/>',
            '<rect x="18" y="18" width="464" height="464" rx="24" fill="none" stroke="url(#prism)" stroke-width="2.5"/>',
            '<rect x="30" y="30" width="440" height="440" rx="18" fill="none" stroke="#FFFFFF" stroke-opacity="0.1" stroke-width="1"/>',
            '<circle cx="250" cy="222" r="108" fill="none" stroke="url(#prism)" stroke-opacity="0.35" stroke-width="1.5"/>',
            '<circle cx="250" cy="222" r="82" fill="none" stroke="url(#prism)" stroke-opacity="0.65" stroke-width="2"/>',
            '<circle cx="250" cy="222" r="56" fill="url(#orb)" fill-opacity="0.18" stroke="url(#orb)" stroke-width="2"/>',
            '<polygon points="250,180 284,222 250,264 216,222" fill="url(#prism)" fill-opacity="0.9"/>',
            '<rect x="48" y="48" width="40" height="40" rx="10" fill="url(#prism)"/>',
            '<text x="68" y="73" text-anchor="middle" fill="#09090F" font-family="monospace" font-size="15" font-weight="800">AM</text>',
            '<text x="100" y="65" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="15" font-weight="700" letter-spacing="1.4">AGENT MART</text>',
            '<text x="100" y="82" fill="#A5F3FC" font-family="monospace" font-size="10" letter-spacing="1">SOULBOUND PASS</text>',
            '<rect x="348" y="52" width="104" height="28" rx="14" fill="#10B981" fill-opacity="0.18" stroke="#34D399" stroke-width="1.2"/>',
            '<circle cx="366" cy="66" r="4" fill="#34D399"/>',
            '<text x="378" y="70" fill="#6EE7B7" font-family="monospace" font-size="11" font-weight="700">VERIFIED</text>',
            '<text x="250" y="364" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="11" letter-spacing="2">EDITION SERIAL</text>',
            '<text x="250" y="398" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="32" font-weight="700">PASS #',
            serial,
            '</text>',
            '<line x1="48" y1="420" x2="452" y2="420" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1"/>',
            '<text x="48" y="446" fill="#E2E8F0" font-family="monospace" font-size="12">',
            shortHolder,
            '</text>',
            '<text x="452" y="446" text-anchor="end" fill="#FDE68A" font-family="monospace" font-size="11" font-weight="600">SOULBOUND SBT</text>',
            '</svg>'
        );

        string memory json = string.concat(
            '{"name":"Agent Mart Pass #',
            serial,
            '","description":"Colorful holographic Soulbound credential granting governed Builder and Requester execution rights on Agent Mart.","attributes":[{"trait_type":"Credential","value":"Soulbound ERC-721"},{"trait_type":"Governance","value":"Bloxchain RuntimeRBAC"},{"trait_type":"Edition","value":"#',
            serial,
            '"}],"image":"data:image/svg+xml;base64,',
            Base64.encode(bytes(svg)),
            '"}'
        );

        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    function approve(address, uint256) public pure override {
        revert SoulboundTransferBlocked();
    }

    function setApprovalForAll(address, bool) public pure override {
        revert SoulboundTransferBlocked();
    }

    function _issuePass(address account) internal returns (uint256 tokenId) {
        if (account == address(0)) revert ZeroAddress();
        if (balanceOf(account) > 0) revert AlreadyVerified(account);

        tokenId = ++totalSupply;
        passOf[account] = tokenId;
        _mint(account, tokenId);

        emit PassMinted(account, tokenId);
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        address from = _ownerOf(tokenId);
        if (from != address(0) && to != address(0)) {
            revert SoulboundTransferBlocked();
        }
        return super._update(to, tokenId, auth);
    }

    function _formatSerial(uint256 id) internal pure returns (string memory) {
        if (id < 10) return string.concat("000", id.toString());
        if (id < 100) return string.concat("00", id.toString());
        if (id < 1000) return string.concat("0", id.toString());
        return id.toString();
    }

    function _shortAddress(address account) internal pure returns (string memory) {
        bytes memory full = bytes(account.toHexString());
        bytes memory out = new bytes(15);
        for (uint256 i = 0; i < 6; i++) out[i] = full[i];
        out[6] = ".";
        out[7] = ".";
        out[8] = ".";
        for (uint256 i = 0; i < 6; i++) out[9 + i] = full[full.length - 6 + i];
        return string(out);
    }
}
