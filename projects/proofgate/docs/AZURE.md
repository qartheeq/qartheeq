# Manual Azure Container Apps deployment

The [deployment workflow](../../../.github/workflows/proofgate-azure.yml) runs only when manually dispatched on `master` in `qartheeq/qartheeq`. Ordinary pushes build and test the image on GitHub. They do not deploy anything to Azure.

## Validate without cloud access

```bash
docker build -t proofgate:local .
docker run --rm -p 127.0.0.1:3000:3000 proofgate:local
```

Check [the dashboard](http://localhost:3000/) and [health endpoint](http://localhost:3000/api/health). The image runs the standalone Next.js server as the unprivileged Node user. Application state and demo signing keys are disposable.

## When a personal environment is available

1. Choose an existing, isolated resource group in a personal subscription. Confirm the budget first. `az containerapp up --source` can provision a registry, environment, logging resources and an externally reachable app, with ongoing charges. Use a dedicated app name. Reusing an existing name can update it.
2. Configure [GitHub OIDC for Azure](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect). Scope the federated identity to the intended resource group and the subject `repo:qartheeq/qartheeq:environment:proofgate-azure`. Register the relevant Azure resource providers separately if needed. Restrict deployment to the protected default branch.
3. Create the GitHub environment `proofgate-azure`. Configure the environment variables below. Set a required reviewer if supported.
4. Review CI for the target revision. From **Actions → Deploy ProofGate to Azure**, select **Run workflow** on `master` only after approving potential costs. The workflow checks the group, sends tracked project files, deploys the Dockerfile on port 3000, and verifies the HTTPS health response. It prints the URL on success.
5. Verify the browser walkthrough. For a failed rollout, direct traffic back to a known healthy revision where available, or redeploy a reviewed revert. Check the registry, environment and logging costs when retiring the lab. Remove only resources created for this application.

| GitHub environment variable | Value |
| --- | --- |
| AZURE_CLIENT_ID | Application or managed identity client ID |
| AZURE_TENANT_ID | Personal directory tenant ID |
| AZURE_SUBSCRIPTION_ID | Personal subscription ID |
| AZURE_RESOURCE_GROUP | Existing isolated resource group |
| AZURE_LOCATION | Region supported by the subscription and service |
| AZURE_CONTAINER_APP | Unique application name in that environment |

The workflow enables external ingress. Keep it limited to synthetic fixtures and public metadata. Configure authentication, rate and cost limits, and a private logging policy before any wider use. A successful image build only checks local container behavior. Cloud role assignments, network policy, quotas and live rollout still need validation.

## Optional Azure OpenAI reports

The server defaults to the local classifier. To opt into metered model calls, set these server-side settings through secret references or a private local environment. Never add credentials to the repository or use a `NEXT_PUBLIC_` prefix.

| Setting | Purpose |
| --- | --- |
| PROOFGATE_AZURE_RESOURCE | Resource name only, excluding the domain |
| PROOFGATE_AZURE_DEPLOYMENT | Deployment supporting structured chat completions |
| PROOFGATE_AZURE_KEY | Model service API key, server only |
| PROOFGATE_REPORT_TOKEN | A separate randomly generated access token, at least 32 characters |

The dashboard prompts for the **report access token** when all settings are present. Never enter the model API key there. The report token grants access to a paid operation and should be used only over HTTPS or localhost in a trusted setting. The UI clears the input after submission. A shared token is suitable for a personal lab. Multi-user deployment would need per-user identity, access controls, usage quotas, auditing and rotation.

The model receives only file counts, change counts and a finite list of derived signals. No raw code, PR descriptions, user names or imported traces enter the prompt. No tool or decision permissions are available to the model.

References include [Container Apps source deployment](https://learn.microsoft.com/azure/container-apps/containerapp-up), [Azure chat API](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/latest), [structured outputs](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/how-to/structured-outputs), and [Next.js standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output).
