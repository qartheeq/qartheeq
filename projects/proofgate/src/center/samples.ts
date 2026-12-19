import { makeFixture } from '../fixture.ts';
import { readRevision, readDataBlob } from '../git.ts';
import type { Samples, Snapshot } from './types.ts';

// Materialize only synthetic commits during build. No Git, checkout or private
// key is required at request time. The signing keys exist for one demo run.
export function buildSamples(): Samples {
  const f = makeFixture();
  const path = 'src/auth/access.json';
  function access(viewer: string[], guest: string[]) {
    return (
      '{\n  "owner": ["read", "write"],\n  "viewer": ' +
      JSON.stringify(viewer) +
      ',\n  "guest": ' +
      JSON.stringify(guest) +
      '\n}\n'
    );
  }
  function snapshot(base: string, head: string, file = path): Snapshot {
    return {
      revision: readRevision(f.repo, 'fixture/access-service', base, head),
      before: readDataBlob(f.repo, base, file),
      after: readDataBlob(f.repo, head, file),
      policy: readDataBlob(f.repo, head, path),
    };
  }
  try {
    f.write(path, access([], []));
    const base = f.commit('Start with an owner-only policy');
    f.write(path, access(['read'], ['read']));
    const unsafe = f.commit('Enable read access for viewers and guests');
    f.write(path, access(['read'], []));
    const fixed = f.commit('Restrict read access to viewers');
    return {
      unsafe: snapshot(base, unsafe),
      fixed: snapshot(base, fixed),
      tampered: snapshot(base, fixed),
      docs: snapshot(f.base, f.docs, 'docs/readme.md'),
    };
  } finally {
    f.cleanup();
  }
}
