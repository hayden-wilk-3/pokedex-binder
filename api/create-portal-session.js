// POST /api/create-portal-session
// Opens Stripe's customer portal so a subscriber can update their card, see invoices or cancel.
import { HttpError, appUrl, getProfile, handle, json, requireUser, stripe } from "./_lib/server.js";

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const profile = await getProfile(user.id);
  if (!profile.stripe_customer_id) throw new HttpError(404, "There's no billing account to manage yet.");
  const session = await stripe().billingPortal.sessions.create({
    customer: profile.stripe_customer_id,
    return_url: `${appUrl(request)}/?portal=return`,
  });
  return json({ url: session.url });
});
