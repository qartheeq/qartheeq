// This contract is owned by the runner, independent of model output or review state.
export function checkAccess(raw: string, checkId: 'regression' | 'auth-contract') {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { result: 'fail' as const, artifact: 'fixture data could not be parsed' };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return { result: 'fail' as const, artifact: 'invalid policy object' };
  const roles = value as Record<string, unknown>;
  const keys = Object.keys(roles).sort().join(',');
  const actions = (x: unknown): x is string[] =>
    Array.isArray(x) && x.every((a) => typeof a === 'string' && ['read', 'write'].includes(a));
  const schemaOk =
    keys === 'guest,owner,viewer' &&
    actions(roles.owner) &&
    actions(roles.viewer) &&
    actions(roles.guest);
  if (!schemaOk) return { result: 'fail' as const, artifact: 'invalid role/action schema' };
  const owner = roles.owner as string[],
    viewer = roles.viewer as string[],
    guest = roles.guest as string[];
  const basic =
    owner.includes('read') &&
    owner.includes('write') &&
    viewer.includes('read') &&
    !viewer.includes('write');
  const guestDenied = guest.length === 0;
  const pass = checkId === 'regression' ? basic : basic && guestDenied;
  return {
    result: pass ? ('pass' as const) : ('fail' as const),
    artifact: JSON.stringify({
      fixture: 'access-policy',
      check: checkId,
      schemaOk,
      basic,
      ...(checkId === 'auth-contract' ? { guestDenied } : {}),
    }),
  };
}
