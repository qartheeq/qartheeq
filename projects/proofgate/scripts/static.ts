import { cpSync } from 'node:fs';
// Standalone output excludes Next's static assets unless copied explicitly.
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
