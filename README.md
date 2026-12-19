# Kartheek Kadaru

**Software engineer · TypeScript, React & Node.js · AI-enabled developer tooling**

Metro Vancouver, Canada · Open to software engineering, senior frontend, full-stack and AI-focused engineering opportunities.

I build web applications, API integrations and user-facing workflows. My portfolio explores **the engineering problems created by the adoption of AI**: trustworthy changes, measurable reliability, and safe automation.

[![Portfolio CI](https://github.com/qartheeq/qartheeq/actions/workflows/portfolio-ci.yml/badge.svg)](https://github.com/qartheeq/qartheeq/actions/workflows/portfolio-ci.yml)

## ProofGate · AI Engineering Control Center

[**Explore the project**](https://github.com/qartheeq/qartheeq/tree/master/projects/proofgate) · [Run the demo](https://github.com/qartheeq/qartheeq/tree/master/projects/proofgate#try-the-review) · [Review the architecture](https://github.com/qartheeq/qartheeq/tree/master/projects/proofgate#how-the-decision-works)

A proposed change lets guests read protected data. The usual tests pass and a reviewer approves it. ProofGate catches the access violation, blocks release and asks for a new review after the fix.

[![ProofGate dashboard showing a blocked permission change and the failed authorization contract](https://raw.githubusercontent.com/qartheeq/qartheeq/master/projects/proofgate/docs/control-center.png)](https://github.com/qartheeq/qartheeq/tree/master/projects/proofgate)

Built with Next.js, React, TypeScript and Node.js. The lab includes read-only GitHub PR inspection, advisory AI reports, signed evaluation results, agent traces and a manual Azure Container Apps workflow.

## More projects

| Project | What it demonstrates |
| --- | --- |
| [**Checkout reliability lab**](https://github.com/qartheeq/qartheeq/tree/master/projects/checkout-reliability-lab) | React + TypeScript/Node.js experiment in ambiguous checkout failures, durable SQLite idempotency, cross-process retries, restart recovery and event telemetry. |
| [**Agent tool gateway**](https://github.com/qartheeq/qartheeq/tree/master/projects/agent-tool-gateway) | TypeScript agent policy engine, human approval boundary, MCP stdio transport experiment, audit logs, and deterministic policy evaluations. |
| [**Beam stress simulation**](https://github.com/qartheeq/beam-stress-simulation) | Educational Python pipeline for geometry, meshing, numerical analysis, and visualization. |

The portfolio labs use synthetic data and are AI-assisted portfolio prototypes. Reproducible instructions, design trade-offs and automated checks are included in their project READMEs. [Continuous integration](https://github.com/qartheeq/qartheeq/actions) checks the checkout lab's tests and production build, the agent gateway's tests and policy evaluations, and ProofGate’s verifier, browser workflows and container.

## Technical focus

- **Frontend:** React, Next.js, TypeScript, Redux Toolkit, accessible and responsive interfaces
- **Backend & platform:** Node.js, REST APIs, Azure, CI/CD, automated testing and production troubleshooting
- **AI engineering:** OCR integrations, coding agents, MCP, evaluation and human-in-the-loop workflows

## What I'm exploring

- Reliable ecommerce workflows and resilient API integrations
- Agent evaluation, evidence-driven release decisions, human approval, and observability
- Accessible user experiences backed by measurable engineering quality

Earlier learning project: [React / MERN blog](https://github.com/qartheeq/mern_blog).

### Reproduce the labs

Clone this repository and follow the instructions in each project folder.
```bash
git clone https://github.com/qartheeq/qartheeq.git
cd qartheeq/projects/proofgate
npm ci
npm run dev
```
