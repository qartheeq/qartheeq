import type { NextApiRequest, NextApiResponse } from 'next';
import data from '../../generated/samples.json';
import { cases, choices, type Samples } from '../../src/center/types.ts';
import { run } from '../../src/center/run.ts';
import { listPulls, inspect } from '../../src/center/github.ts';
import { assist, azureConfig, authorized } from '../../src/center/risk.ts';

export const config = { api: { bodyParser: { sizeLimit: '2kb' } } };
export default async function center(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  if (
    req.headers['content-type']?.split(';')[0] !== 'application/json' ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return res.status(403).end();
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).end();
  const options = azureConfig();
  const ai = body.assist === true;
  if (ai && !authorized(options, req.headers.authorization))
    return res.status(403).json({ message: 'A valid report token is required.' });
  try {
    if (body.mode === 'list') return res.json({ pulls: await listPulls() });
    const reviewers = (process.env.PROOFGATE_REVIEWERS ?? 'qartheeq')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    const result =
      body.mode === 'demo' && cases.includes(body.scenario) && choices.includes(body.choice)
        ? run(data as Samples, body.scenario, body.choice)
        : body.mode === 'github' &&
            Number.isSafeInteger(body.number) &&
            body.number > 0 &&
            body.number <= 99999999
          ? await inspect(body.number, reviewers)
          : null;
    if (!result)
      return res
        .status(400)
        .json({ message: 'Use a demo scenario or a personal repository PR number.' });
    if (ai && options) {
      const begin = performance.now();
      result.report = await assist(result.observation, options);
      const last = result.trace.at(-1)!;
      result.trace.push({
        name: 'Azure OpenAI',
        detail: result.report.fallback || 'Generated an advisory report from structured signals.',
        state: result.report.fallback ? 'wait' : 'ok',
        elapsed: last.elapsed + last.duration,
        duration: Math.round((performance.now() - begin) * 100) / 100,
      });
    }
    return res.json({ result, aiAvailable: !!options });
  } catch {
    return res
      .status(502)
      .json({
        message:
          body.mode === 'demo'
            ? 'The evaluation did not finish. Retry this scenario.'
            : 'GitHub could not verify this snapshot. Check the PR number, request limits and revision, then refresh.',
      });
  }
}
