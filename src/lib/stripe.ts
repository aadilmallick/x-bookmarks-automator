import "server-only";

import Stripe from "stripe";
import { stripeSecretKey } from "@/lib/env";

let client: Stripe | undefined;

/**
 * Stripe client.
 *
 * Pinned to the SDK's bundled API version so upgrades are explicit. Created
 * lazily so a missing key only breaks billing, not the whole build.
 */
export function getStripe(): Stripe {
  if (client) return client;
  client = new Stripe(stripeSecretKey(), {
    appInfo: { name: "MarkVault", version: "1.0.0" },
    maxNetworkRetries: 2,
    timeout: 20_000,
  });
  return client;
}
