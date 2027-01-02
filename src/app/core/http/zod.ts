import { config } from 'zod';

// Disable Zod's JIT `new Function` probe before schemas initialize so strict
// CSP without `'unsafe-eval'` never emits a `securitypolicyviolation`.
config({ jitless: true });

export * from 'zod';
