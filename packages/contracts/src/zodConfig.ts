// Pre-populate zod's shared global config before any schema module evaluates.
// `jitless` skips zod's `new Function` capability probe — under a strict CSP
// that probe logs a benign `securitypolicyviolation` console error even though
// the throw is swallowed (zod's own comment on the probe). Setting the global
// before zod loads is the documented mechanism (no direct zod import here, so
// this module evaluates first).
(globalThis as unknown as { __zod_globalConfig?: { jitless?: boolean } }).__zod_globalConfig = {
  jitless: true,
};