import type { Revision } from '../git.ts';
import type { Plan } from '../policy.ts';

export const cases = ['unsafe', 'fixed', 'tampered', 'docs'] as const;
export type Scenario = (typeof cases)[number];
export const choices = ['pending', 'approve', 'reject'] as const;
export type Choice = (typeof choices)[number];
export type Level = 'High' | 'Medium' | 'Low';
export type Observation = {
  flags: string[];
  files: number;
  additions: number;
  deletions: number;
};
export type Report = {
  source: 'Local classifier' | 'Azure OpenAI';
  risk: Level;
  summary: string;
  action: string;
  signals: string[];
  fallback?: string;
};
export type Span = {
  name: string;
  detail: string;
  elapsed: number;
  duration: number;
  state: 'ok' | 'stop' | 'wait';
};
export type Check = {
  id: string;
  label: string;
  status: 'passed' | 'failed' | 'pending';
  detail: string;
};
export type Snapshot = {
  revision: Revision;
  before: string;
  after: string;
  policy: string;
};
export type Samples = Record<Scenario, Snapshot>;
export type Result = {
  id: string;
  scenario: Scenario;
  title: string;
  choice: Choice;
  created: string;
  plan: Plan;
  revision: Revision;
  before: string;
  after: string;
  checks: Check[];
  outcome: 'Blocked' | 'Allowed' | 'In review';
  reasons: string[];
  trace: Span[];
  observation: Observation;
  report: Report;
};
export type Recording = Record<Scenario, Record<Choice, Result>>;
export type Pull = {
  number: number;
  title: string;
  author: string;
  state: string;
  head: string;
  base: string;
  fileCount: number;
  draft: boolean;
};
export type Inspection = {
  pull: Pull;
  paths: string[];
  requirements: string[];
  blockers: string[];
  review: string;
  reviewers: string[];
  ci: string;
  ciId: number | null;
  report: Report;
  observation: Observation;
  trace: Span[];
  id: string;
  checkedAt: string;
};
export const repository = 'qartheeq/qartheeq';
export const repoUrl = 'https://github.com/' + repository;
