// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VaultHonkVerifier} from "../src/VaultHonkVerifier.sol";
import {Proofs} from "./Proofs.sol";

/// The proof verifier accepts real proofs and refuses every changed one. No libraries: plain Foundry.
contract VerifierTest {
    VaultHonkVerifier v;

    function setUp() public {
        v = new VaultHonkVerifier();
    }

    function _load(uint256 k) internal pure returns (bytes memory, bytes32[] memory) {
        if (k == 0) return Proofs.deposit();
        if (k == 1) return Proofs.transfer();
        if (k == 2) return Proofs.withdraw();
        return Proofs.swap();
    }

    function _ok(bytes memory proof, bytes32[] memory pub) internal view returns (bool) {
        try v.verify(proof, pub) returns (bool r) {
            return r;
        } catch {
            return false;
        }
    }

    function test_realProofsAreAccepted() public view {
        for (uint256 k; k < 4; k++) {
            (bytes memory p, bytes32[] memory pub) = _load(k);
            require(_ok(p, pub), "a real proof was refused");
        }
    }

    /// root, amount, token, relayer fee, fee token, external data hash (recipient, fee, chain, vault), nullifiers, notes
    function test_everyPublicInputIsBound() public view {
        (bytes memory p, bytes32[] memory pub) = _load(2);
        for (uint256 i; i < 12; i++) {
            bytes32 was = pub[i];
            pub[i] = bytes32(uint256(was) ^ 1);
            require(!_ok(p, pub), "a changed public input was accepted");
            pub[i] = was;
        }
        require(_ok(p, pub), "control");
    }

    function testFuzz_changedProofByteIsRefused(uint256 k, uint256 at, uint8 x) public view {
        (bytes memory p, bytes32[] memory pub) = _load(k % 4);
        at = at % p.length;
        p[at] = bytes1(uint8(p[at]) ^ (x == 0 ? 1 : x));
        require(!_ok(p, pub), "a changed proof was accepted");
    }

    function test_proofOfAnotherTransactionIsRefused() public view {
        (bytes memory p,) = _load(1);
        (, bytes32[] memory pub) = _load(2);
        require(!_ok(p, pub), "a proof was accepted for another transaction");
    }

    function test_shortAndEmptyProofsAreRefused() public view {
        (bytes memory p, bytes32[] memory pub) = _load(0);
        require(!_ok("", pub), "empty");
        assembly {
            mstore(p, sub(mload(p), 32))
        }
        require(!_ok(p, pub), "short");
    }
}
