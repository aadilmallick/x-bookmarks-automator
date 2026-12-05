import { getAuthContext, getProfile } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk } from "@/lib/api";
import { appUrl } from "@/lib/env";
import { getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/** Open the Stripe Customer Portal to manage or cancel the subscription. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to manage billing.", 401);

  const profile = await getProfile(auth.supabase, auth.user.id);
  const customerId = profile?.stripe_customer_id;

  if (!customerId) {
    return jsonError("You do not have a billing account yet. Subscribe first.", 409);
  }

  try {
    const session = await getStripe().billingPortal.sessions.create({
      customer: customerId,
      return_url: `${appUrl()}/billing`,
    });

    return jsonOk({ url: session.url });
  } catch (error) {
    console.error("[stripe/portal] failed", error instanceof Error ? error.message : error);
    return jsonError("Could not open the billing portal.", 502);
  }
}
