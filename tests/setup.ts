/**
 * Global test setup.
 *
 * Values are deterministic fakes: no test ever reaches a real service. If a
 * test needs a different key it passes one explicitly.
 */

// Vitest already sets NODE_ENV=test; assigning it here is both redundant and
// rejected by @types/node (readonly) and by process.env's descriptor rules.
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
process.env.TOKEN_ENCRYPTION_KEY = "0123456789abcdef".repeat(4); // 64 hex chars
process.env.STRIPE_SECRET_KEY = "sk_test_unit_tests";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_unit_tests";
process.env.STRIPE_PRICE_ID = "price_unit_tests";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://unit-tests.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_tests";
process.env.SUPABASE_SECRET_KEY = "sb_secret_tests";
process.env.X_PLATFORM_CLIENT_ID = "platform-client-id";
process.env.X_PLATFORM_CLIENT_SECRET = "platform-client-secret";
process.env.AI_GATEWAY_MODEL = "nvidia/nemotron-3.5-lightning-free";
