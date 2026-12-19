# ProofGate — revision-bound change assurance lab

**AI accelerates implementation. Can we prove a risky change was independently checked before release?**

ProofGate is a dependency-free-at-runtime TypeScript experiment in evidence-driven release decisions. It inspects the actual committed Git change set, maps changed files to a trusted policy, and verifies short-lived Ed25519-signed evidence tied to the exact repository, base commit, head commit, head tree, policy, check and artifact digest. The reviewer and runner have distinct authorized keys.

It is not an LLM code reviewer, a security scanner, or a production security boundary. It refuses to substitute an agent's self-reported success for evidence from a separately trusted authority.

## Why this matters

- Developers discussing [AI-assisted code review on Reddit](https://www.reddit.com/r/ExperiencedDevs/comments/1xnl43h/the_agentic_code_review_dilemma/) and [quality pressure from AI-generated changes](https://www.reddit.com/r/ExperiencedDevs/comments/1w83agc/writing_code_cheap_but_the_pressure_on_the/) describe review capacity and subtle behavioral failures as recurring concerns.
- [Hacker News discussion about AI and source control](https://news.ycombinator.com/item?id=50073633) explores whether code does what the description claims and the difficulty of maintaining human understanding.
- [DORA's 2025 research](https://dora.dev/research/2025/dora-report/) describes AI adoption as an amplifier of underlying engineering practices.
- [OWASP's agentic application risks](https://genai.owasp.org/top-10-for-agentic-applications-2026/) highlight misuse of legitimate tools, identity, privilege and supply-chain risks.
- [OpenAI's forward deployed engineering description](https://openai.com/business/forward-deployed-engineering/) emphasizes connecting real workflows, evaluating solutions and measuring operational outcomes.

These are problem-discovery signals, not evidence that this prototype is solving the entire industry's problems.

## Run the experiment

Prerequisites: Git and Node.js 24+. No model API, cloud account, network call, or runtime dependency needed.

```bash
npm test
npm run evaluate
npm run demo
```

For a full static type check:

```bash
npm install
npm run check
```

The demo creates a disposable **synthetic Git repository**, with a tiny authorization policy as JSON. A trusted fixture evaluator reads the committed policy as data and checks invariants. The baseline regression suite checks owner and viewer permissions, while the authorization suite checks that guests have no access. The separate reviewer is **simulated**, using another ephemeral key.

| Proposed change | Baseline | Authorization invariant | Separate reviewer | Decision |
|---|---|---|---|---|
| Documentation improvement | Pass | Not required | Not required | ALLOW |
| Guest is granted read access | Pass | **Fail** | Simulated approval | **BLOCK** |
| Authorization corrected and reviewed | Pass | Pass | Simulated approval | ALLOW |

This shows a concrete limitation of generic regression tests: the unsafe change can appear healthy under the baseline test while violating a more specific business invariant.

## Architecture

```mermaid
flowchart LR
  G[Untrusted proposed Git commit] --> S[Read-only Git change scanner]
  P[Trusted path policy] --> S
  S --> C[Required checks by change risk]
  G --> R[Independent isolated evaluator]
  R --> E[Signed runner receipt]
  H[Separate authorized reviewer] --> A[Signed review receipt]
  C --> V[ProofGate verifier]
  E --> V
  A --> V
  T[Trusted public keys] --> V
  V -->|Exit 0| Y[Allow]
  V -->|Exit 1| N[Block and explain]
```

The implementation includes:

- **Git inspection:** immutable commit/tree identity, ancestor verification, raw NUL-delimited diff parsing, no renamed-path hiding (rename becomes deletion plus addition), and no execution of proposed code.
- **Policy routing:** baseline regressions for all changes; targeted checks for authentication, database/infra, dependency, control-plane, deletion and oversized changes. Suspicious credential filenames and symlink/submodule changes are blocked by this lab policy.
- **Evidence:** separately pinned Ed25519 signer roles, expiry, signature verification, exact revision & policy binding, artifact integrity, duplicate-receipt rejection and explicit reason codes.
- **Evaluation:** a deterministic fixture with a test matrix and negative cases. No LLM-as-judge, self-reported pass, or network execution is trusted.

## Use the CLI against a repository

Run the verifier from a **trusted, separately controlled checkout**, not from the untrusted change being evaluated. The base/head revisions and repository ID must come from the trusted host.

```bash
npm run plan -- --repo /path/to/repo --repository-id team/service --base BASE_SHA --head HEAD_SHA
npm run gate -- --repo /path/to/repo --repository-id team/service --base BASE_SHA --head HEAD_SHA \
  --trust /trusted/config/public-signers.json --evidence /trusted/results/evidence.json
```

The plan outputs required checks, findings, and precise revision scope. The gate independently derives that plan, and returns code **0** for a passing bundle, **1** for a blocked decision, or **2** for invalid input/inspection errors. It never runs a shell command from the proposal, installs its dependencies, or calls a model. The `makeReceipt` API in `src/evidence.ts` creates evidence for use by an authorized signer after a real check. See [the security model](THREAT_MODEL.md) for trust configuration and integration requirements.

## Evaluation and limitations

The evaluation matrix covers baseline and authorization behavior, absent review, previous-revision replay, artifact tampering, edited failure results, signer role spoofing, expired and duplicate receipts. Run it with `npm run evaluate`; to save actual output:

```bash
npm run evaluate -- --json /tmp/proofgate-evaluation.json
```

This measures **deterministic fixture policy decisions**, not model safety, developer productivity, production defect rates or resistance to every attack. A signature proves that the configured key signed an assertion, not that an underlying check was good or that a human really approved it. Trusted fixtures and meaningful coverage still matter. Path rules are heuristic, the policy is a small static example, and Git metadata plus signatures cannot establish semantic correctness.

The prototype uses independently implemented original code and AI assistance; sources linked above are inspiration and documentation, not copied repositories. No employer data or live secrets are included.
