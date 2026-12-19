# ProofGate · AI Engineering Control Center

**An approved change can still expose protected data.** This full-stack TypeScript lab demonstrates how to catch that mistake, explain the decision and verify a fix.

The dashboard uses React and Next.js. A separate Node.js verifier checks signatures, scope and test results. AI assists risk triage. Only deterministic checks and authorized receipts determine the gate outcome.

![ProofGate blocks a proposed guest permission even though the baseline tests passed](docs/control-center.png)

## Try the review

Use Git and Node.js 24. The default demo runs locally without cloud credentials.

```bash
git clone https://github.com/qartheeq/qartheeq.git
cd qartheeq/projects/proofgate
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Start with **Guest access**.

1. Select **Approve**. Owner and viewer tests pass, but a guest can now read protected data. The release stays blocked.
2. Select **Apply fix**. The proposal now keeps guest access empty. Notice the new commit ID and the pending review.
3. Select **Approve** again. This time every required check passes. Open **Agent trace** or export the run as JSON.
4. Try **Altered evidence**. The contract passes but the artifact no longer matches its signed digest. The verifier blocks it.

For a portable walkthrough, run `npm run demo:html` and open `dist/ProofGate.html`. Or download the **proofgate-review** artifact from a successful [Portfolio CI run](https://github.com/qartheeq/qartheeq/actions/workflows/portfolio-ci.yml). GitHub keeps the artifact for 14 days. The file replays recorded decisions offline. Live PR inspection and Azure calls require the web server.

## How the decision works

```mermaid
flowchart TD
    A[Synthetic Git revisions] --> B[Change policy]
    B --> C[Independent role contracts]
    B --> D[Simulated reviewer]
    C --> E[Signed evidence verifier]
    D --> E
    E --> F[Release decision]
    F --> G[Dashboard and trace]
    E --> H[Advisory risk report]
    H --> G
    J[GitHub files, reviews and CI] --> K[Read-only PR snapshot]
    K --> G
    K --> H
```

| Component | What it does | Boundary |
| --- | --- | --- |
| [Snapshot builder](src/center/samples.ts) | Creates real disposable Git commits and reads their diff and policy data at build time | No Git executable, workspace access or repository credentials are needed by the runtime |
| [Runner](src/center/run.ts) | Runs baseline and authorization contracts and signs the results | Synthetic policies, separate ephemeral keys in one process and simulated human decisions |
| [Verifier](src/evidence.ts) | Checks pinned signer roles, expiry, artifact digest, policy and exact revision identity | A signature authenticates an assertion. Test quality and signer isolation remain operational responsibilities |
| [Risk report](src/center/risk.ts) | Scores structured observations locally or requests structured Azure OpenAI output | Advice has no path to the release verdict |
| [PR adapter](src/center/github.ts) | Correlates a PR with file paths, reviews and matching workflow evidence | Limited to public, same-repository PRs in `qartheeq/qartheeq`. No write or merge access |
| [Trace viewer](web/GatewayTrace.tsx) | Presents check timings, failures, history and imported agent events | Twenty demo actions per tab, no persistent audit database. Imported files stay in the browser |

## GitHub review workflow

Choose **GitHub** to list open PRs or inspect a specific number. Open the review on GitHub, submit the decision there and refresh the snapshot. This keeps reviewer identity and review history with GitHub.

- The server ignores bots, self-approvals and users outside `PROOFGATE_REVIEWERS` (comma-separated, default `qartheeq`). An author needs another trusted person. Dismissal, a later change request or a different head invalidates approval.
- CI evidence must match the PR number, head and base. A second read detects a moving revision. The adapter refuses incomplete file lists, more than 100 files or reviews, unsupported forks and failed API calls. Public GitHub requests are subject to rate limits.
- REST snapshots are advisory. GitHub file metadata omits mode information. A review or green CI status does not become a signed release receipt.
- The separate [PR policy workflow](../../.github/workflows/proofgate-policy.yml) uses the trusted base version of the scanner, reads Git objects and checks the expected head. It fails on forbidden paths, unsupported modes or a base that is no longer an ancestor. It never checks out or runs proposal code. Branch protection and a production signing service are outside this lab.

## AI and agent observability

The default report uses a Bernoulli naive Bayes classifier with 36 synthetic feature examples. Explanations and next actions come from the highest-priority matching signal. The examples exercise the plumbing. Risk labels have no measured production accuracy. A policy violation can block a change at any model risk level.

For optional generative reports, see [Azure setup](docs/AZURE.md). The adapter sends aggregate counts and allowlisted flags only. Timeouts, provider errors and invalid output visibly fall back to the local model. These paths have mocked response tests.

Open **Agent trace → Load example trace** to follow a ticket update through approval, execution and a denied replay. To generate a fresh trace with the adjacent [Agent Tool Gateway](../agent-tool-gateway), run `npm run trace:gateway` and import `dist/gateway-audit.json`. The viewer accepts up to 200 ordered gateway events within 64 KiB, removes identifiers and shows relative times. Imported data can never authorize a change.

## Verification

```bash
npm run check          # prepare fixtures and type-check the whole application
npm test               # verifier, CLI, GitHub, risk and audit tests
npm run evaluate       # 11 deterministic policy and evidence scenarios
npm run build          # Next.js standalone production output
npm start              # run production server after building
```

For browser tests, run `npm run build`, `npm run demo:html`, `npm run trace:gateway` and `npm run test:ui` from a full checkout. The test starts its own server on port 3217 and uses Chrome by default. It checks desktop, mobile, the offline file, JSON export, gateway import and a mocked GitHub empty state. A separate CI job builds the non-root container and checks the health endpoint and blocked response.

## Verify signed evidence with the CLI

Run the verifier from a **trusted, separately controlled checkout**, not from the untrusted change being evaluated. The base/head revisions and repository ID must come from the trusted host.

```bash
npm run plan -- --repo /path/to/repo --repository-id team/service --base BASE_SHA --head HEAD_SHA
npm run gate -- --repo /path/to/repo --repository-id team/service --base BASE_SHA --head HEAD_SHA \
  --trust /trusted/config/public-signers.json --evidence /trusted/results/evidence.json
```

The plan outputs required checks, findings, and precise revision scope. The gate independently derives that plan, and returns code **0** for a passing bundle, **1** for a blocked decision, or **2** for invalid input/inspection errors. It never runs a shell command from the proposal, installs its dependencies, or calls a model. The `makeReceipt` API in `src/evidence.ts` creates evidence for use by an authorized signer after a real check. See [the security model](THREAT_MODEL.md) for trust configuration and integration requirements.


## Engineering notes

The product question came from public discussions about [review capacity](https://www.reddit.com/r/ExperiencedDevs/comments/1xnl43h/the_agentic_code_review_dilemma/) and [maintaining human understanding](https://news.ycombinator.com/item?id=50073633). The design also draws on [DORA research](https://dora.dev/research/2025/dora-report/) and [OWASP agentic application risks](https://genai.owasp.org/top-10-for-agentic-applications-2026/).

This is original, AI-assisted portfolio work with synthetic fixtures. The lab has no employer data, production credentials or live customer deployment. Read the [threat model](THREAT_MODEL.md) for the remaining trust assumptions.
