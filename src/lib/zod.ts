import { z } from "zod";

/**
 * Disable Zod v4 JIT `new Function()` compilation so strict Content-Security-Policy
 * headers (without `'unsafe-eval'`) never trigger `securitypolicyviolation` events.
 */
z.config({ jitless: true });

export { z };
