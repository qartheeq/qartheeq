# Threat model and deployment contract

## Intended boundary

An AI coding agent or ordinary developer may propose a commit and supply arbitrary, even fabricated, evidence. ProofGate trusts a **separately controlled** verifier, selected base/head revisions and repository identity, policy source, pinned public keys and trustworthy clock. A safe-looking PR body is not an input to the gate.

The in-process signed fixture is deliberately a demonstration, not an independent production environment.

| Threat in the lab | Control | Remaining risk |
|---|---|---|
| Invented test output | Authorized signed receipt and matching artifact digest | Trusted signer can still be wrong or dishonest |
| Reusing evidence after code changes | Repository identity, base, head commit, tree and policy digest are signed | Host must supply the correct merge candidate |
| Changing test output or result | Signature covers result and artifact hash; verifier recomputes hash | Evidence contents are not a semantic proof |
| Combining runner and reviewer privileges | Distinct pinned public keys; roles and per-check allowlists | Key compromise, collusion and good reviewer identity are outside the lab |
| Approval reuse | Expiry and exact change identity | Receipts within the same scope and validity window may be rechecked |
| Changes to CI/tests/supply-chain files | Targeted review requirements | Path-based classification misses many semantic changes |
| Secret-looking file or symlink/submodule | Fail-closed filename/mode rules | Not a content scanner; unusual layouts need stronger policy |
| Malicious test harness | Verifier never executes proposed code; fixture reads JSON as data | Git itself and host environment still need isolation |

## Integrating with a real CI system

1. **Control plane:** Keep verifier code, trust configuration and policy outside agent-controlled branches, pin/review their versions, and protect the final required check. Use a trusted repository identity and immutable merge-candidate SHA.
2. **Execution plane:** Run independent, version-controlled suites on the exact candidate tree in a disposable sandbox, with no production credentials, restricted network, and resource limits. Never grant the candidate's code signing keys or the ability to write trust configuration.
3. **Signing plane:** Trusted infrastructure authenticates the evaluator's completion and signs a short-lived receipt. A separate authorized review service signs approval only after reviewing the exact proposal. Never let an untrusted process assert its own result.
4. **Decision:** The protected verifier re-derives the plan from Git, checks the receipt scope, and blocks missing, stale, failed, or invalid evidence. Require this result before merging/deploying.
5. **Monitor:** Record redacted reason codes, check execution and decisions; revoke/rotate compromised keys and revisit gaps based on incidents. Do not store sensitive test logs in public receipts.

Example trusted key configuration: each entry contains `id`, `role` (runner/reviewer), `publicKey` (Ed25519 SPKI PEM) and `checks` (an allowlist of IDs). These keys must be provided by the trusted host, never the proposed code. Duplicate keys are rejected even under different identities.

The signer calls `makeReceipt({scope, checkId, signerId, result, artifact, issuedAt, expiresAt, privateKey})` using an authorized Ed25519 private key. `artifact` must be redacted, bounded evidence; the caller is responsible for authenticating actual test execution. Receipts are signed over the following fields in the claim: version, signer ID, scope, result, check ID, time window and artifact hash, using deterministic JSON serialization. The gate verifies both the signature and the attached artifact digest. The receipt format is a teaching format, not a claim of SLSA/in-toto compatibility.

## Design choices

- **No AI required in the verifier:** make the safety decision deterministic, repeatable and explainable.
- **No general patch execution:** the Git scanner compares committed objects, not working tree files. The demonstrator only evaluates a known synthetic JSON configuration.
- **Role separation:** both identities and checks are enforced; a runner can never substitute for a reviewer merely by issuing another signature.
- **Fail closed:** unfamiliar Git diff record types/paths, invalid trust configuration, missing required checks, failed artifacts, unsupported file modes, and ambiguous duplicates fail or block. A denied release is a prompt to investigate, not proof of malicious intent.
- **Deliberately small policy:** the included rule list demonstrates control-plane, authorization, data, dependencies, deletion, and scope controls. It is not an exhaustive taxonomy or configurable production policy engine.

The project does not implement actual sandbox provisioning, identity-provider integration, remote key management, a tamper-resistant decision store, a write-capable pull-request bot, secret scanner, dependency scanner, or a production merge protection mechanism. These are deployment and future engineering tasks, not features delivered by this lab.

## Control Center trust boundaries

- The web demo uses build-time snapshots from disposable synthetic commits. It accepts a scenario and simulated review choice. Keys are generated in process per run. The server discards submitted claims, custom repositories and override verdicts. Anyone using the demo can act as the simulated reviewer.
- GitHub review events stay on GitHub. The live adapter reads public metadata from one fixed repository with no access token. It checks identity, review order and commit scope. Snapshot results can become stale immediately after the final API read. The dashboard cannot merge or sign a PR.
- The PR policy workflow reads immutable objects from a same-repository proposal using the base scanner. The separate general CI jobs run project tests from the proposed source with read-only contents permissions. They are useful engineering checks, and are not a protected signing service.
- Model reports are downstream of verification. The web app renders plain text, never executes model output and sanitizes inputs through an allowlist of structural signals. External reports require a separate bearer token. They have timeouts and a local fallback. A public deployment still needs limits on paid calls and anonymous traffic.
- Span durations are server measurements or recorded replay data. A tab keeps only recent demo runs. Downloaded reports and imported gateway traces are untrusted observations without signature authority. The browser parses gateway events locally and omits raw operation IDs.
