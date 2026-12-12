import Modal from "./Modal.jsx";
import { APP_NAME, BUSINESS_NAME, CONTACT_EMAIL, FREE_CARD_LIMIT, GOVERNING_LAW, LEGAL_EFFECTIVE_DATE } from "../lib/config.js";

const contact = CONTACT_EMAIL ? (
  <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
) : (
  "the contact address listed on this site"
);

function Terms() {
  return (
    <div className="legal">
      <p className="fine">Effective {LEGAL_EFFECTIVE_DATE}</p>
      <p>
        These Terms of Service ("Terms") govern your use of {APP_NAME} (the "Service"), operated by {BUSINESS_NAME} ("we",
        "us"). By creating an account or using the Service you agree to these Terms. If you don't agree, please don't use
        the Service.
      </p>

      <h3>1. The Service</h3>
      <p>
        {APP_NAME} lets you catalogue trading cards, record their condition and estimated value, store photos, and sync
        your binder across devices. Visitors can preview a sample binder without an account.
      </p>

      <h3>2. Accounts</h3>
      <p>
        You need an account to save a binder. You must give accurate information, keep your password secure, and be at
        least 13 years old (or the minimum age for online services where you live). If you are under 18, a parent or
        guardian must agree to these Terms and handle any purchase. You're responsible for activity on your account.
      </p>

      <h3>3. Free and Pro plans</h3>
      <p>
        The free plan holds up to {FREE_CARD_LIMIT} cards. Pro adds unlimited cards, live market price lookups with
        price history, and CSV/JSON exports. Pro is offered as a monthly subscription or a one-time lifetime unlock.
        Features may change over time; we won't remove the core binder features you paid for while the Service runs.
      </p>

      <h3>4. Payments, renewals and refunds</h3>
      <p>
        Payments are processed by Stripe. Prices are shown at checkout and include any applicable taxes Stripe
        calculates. <b>Monthly subscriptions renew automatically</b> each month until you cancel. You can cancel any time
        from Account → Manage subscription; Pro stays active until the end of the period you've paid for. A lifetime
        unlock is a single payment that gives Pro for as long as the Service is operated. Except where the law requires
        otherwise, payments are non-refundable, but contact us at {contact} if something went wrong and we'll look at it
        fairly. If a payment is refunded or reversed, Pro access for that payment ends.
      </p>

      <h3>5. Your content</h3>
      <p>
        You keep ownership of the cards, notes and photos you add ("Your Content"). You give us permission to store,
        process and display Your Content only to run the Service for you. Only upload photos you took or have the right
        to use. You can export (Pro) or delete Your Content, and you can delete your account at any time.
      </p>

      <h3>6. Acceptable use</h3>
      <p>
        Don't misuse the Service: no attempts to access other people's data, overload or probe our systems, scrape the
        Service, resell access, or upload unlawful, infringing or harmful material. We may suspend accounts that do.
      </p>

      <h3>7. Prices are estimates</h3>
      <p>
        Card values, graded prices and market prices are estimates drawn from third-party sources and your own entries.
        They may be out of date or wrong and are not financial, investment or appraisal advice. Check current sales
        before buying, selling or insuring cards.
      </p>

      <h3>8. Trademarks</h3>
      <p>
        {APP_NAME} is an independent fan tool and is not affiliated with, endorsed or sponsored by Nintendo, Creatures
        Inc., GAME FREAK inc., The Pokémon Company, or TCGplayer. Pokémon and all related names are trademarks of their
        respective owners and are used only to identify cards.
      </p>

      <h3>9. Availability and changes</h3>
      <p>
        We work to keep the Service available and your data safe, but we can't promise it will be uninterrupted or
        error-free. Keep your own exports of anything important. We may change or discontinue the Service; if we shut it
        down we'll give reasonable notice so you can export your data.
      </p>

      <h3>10. Disclaimers and liability</h3>
      <p>
        The Service is provided "as is" and "as available", without warranties of any kind to the extent the law allows.
        To the extent the law allows, we aren't liable for indirect, incidental or consequential losses, or for lost
        data or profits, and our total liability for any claim is limited to the amount you paid us in the 12 months
        before the claim. Nothing in these Terms limits rights you have under consumer law that can't be waived.
      </p>

      <h3>11. Ending your use</h3>
      <p>
        You can stop using the Service and delete your account at any time. We may suspend or close accounts that break
        these Terms. Sections 5, 7, 8 and 10 continue to apply after your account ends.
      </p>

      <h3>12. Governing law</h3>
      <p>
        {GOVERNING_LAW
          ? `These Terms are governed by the laws of ${GOVERNING_LAW}, without regard to conflict-of-law rules.`
          : `These Terms are governed by the laws of the place where ${BUSINESS_NAME} is established, without regard to conflict-of-law rules.`}{" "}
        If you live in a place whose consumer laws give you the right to bring claims locally, you keep that right.
      </p>

      <h3>13. Changes to these Terms</h3>
      <p>
        We may update these Terms. If a change is significant we'll tell you in the app or by email before it takes
        effect. Continuing to use the Service after that means you accept the new Terms.
      </p>

      <h3>14. Contact</h3>
      <p>Questions about these Terms: {contact}.</p>
    </div>
  );
}

function Privacy() {
  return (
    <div className="legal">
      <p className="fine">Effective {LEGAL_EFFECTIVE_DATE}</p>
      <p>
        This Privacy Policy explains what {BUSINESS_NAME} ("we") collects when you use {APP_NAME}, why, and the choices
        you have.
      </p>

      <h3>What we collect</h3>
      <ul>
        <li>
          <b>Account details:</b> your email address and a securely hashed password, or your Google account email and
          name if you sign in with Google.
        </li>
        <li>
          <b>Your binder:</b> the cards, notes, quantities, prices and photos you add, and the price history created when
          you refresh prices.
        </li>
        <li>
          <b>Billing details:</b> if you buy Pro, Stripe collects your payment information. We receive only your Stripe
          customer ID, plan, subscription status and renewal date. We never see or store your full card number.
        </li>
        <li>
          <b>Technical data:</b> our hosting and database providers keep standard server logs (such as IP address,
          browser type and time of request) for security and troubleshooting.
        </li>
      </ul>

      <h3>How we use it</h3>
      <ul>
        <li>To run your account, save and sync your binder, and show it only to you.</li>
        <li>To process payments and unlock Pro.</li>
        <li>To look up market prices when you ask: we send the card's name, number and set to the Pokémon TCG API.</li>
        <li>To send account emails such as sign-up confirmation and password resets.</li>
        <li>To keep the Service secure and fix problems.</li>
      </ul>
      <p>We don't sell your personal information, and we don't use it for advertising.</p>

      <h3>Who processes it for us</h3>
      <ul>
        <li>
          <b>Supabase</b>: database, file storage and sign-in.
        </li>
        <li>
          <b>Vercel</b>: website and server hosting.
        </li>
        <li>
          <b>Stripe</b>: payments and subscription management.
        </li>
        <li>
          <b>Google</b>: only if you choose "Continue with Google".
        </li>
        <li>
          <b>Pokémon TCG API (pokemontcg.io)</b>: card price lookups (no personal details are sent).
        </li>
      </ul>
      <p>These providers may process data in the United States and other countries, under their own safeguards.</p>

      <h3>Cookies and local storage</h3>
      <p>
        We use your browser's local storage to keep you signed in and to cache the app for offline loading. We don't use
        advertising or tracking cookies. Stripe sets its own cookies on its checkout pages for fraud prevention.
      </p>

      <h3>Security</h3>
      <p>
        Data is encrypted in transit. Database rules (Row-Level Security) let each account read and change only its own
        cards and photos, and photos are stored privately behind short-lived links.
      </p>

      <h3>How long we keep it</h3>
      <p>
        We keep your data while your account is open. When you delete your account, your profile, cards, price history
        and photos are deleted right away from our live systems; provider backups roll off on their normal schedule.
        Stripe keeps payment records as the law requires.
      </p>

      <h3>Your choices and rights</h3>
      <ul>
        <li>View and edit your binder at any time in the app.</li>
        <li>Export your data (Pro), or ask us for a copy at {contact}.</li>
        <li>Delete your account in Account → Delete account.</li>
        <li>
          Depending on where you live (for example under the GDPR or California law), you may have rights to access,
          correct, delete or port your data, or to object to certain processing. Contact us to use them; you can also
          complain to your local data-protection authority.
        </li>
      </ul>

      <h3>Children</h3>
      <p>
        The Service isn't directed to children under 13, and we don't knowingly collect their personal information. If
        you believe a child under 13 has given us data, contact us and we'll delete it.
      </p>

      <h3>Changes</h3>
      <p>If we change this policy in a significant way, we'll tell you in the app or by email before it takes effect.</p>

      <h3>Contact</h3>
      <p>Privacy questions or requests: {contact}.</p>
    </div>
  );
}

export function LegalModal({ which, onClose }) {
  return (
    <Modal open={Boolean(which)} onClose={onClose} title={which === "privacy" ? "Privacy Policy" : "Terms of Service"}>
      {which === "privacy" ? <Privacy /> : which === "terms" ? <Terms /> : null}
    </Modal>
  );
}

export function Footer({ onShow }) {
  return (
    <footer className="site-footer">
      <button type="button" className="link-btn" onClick={() => onShow("terms")}>
        Terms of Service
      </button>
      <span aria-hidden="true">·</span>
      <button type="button" className="link-btn" onClick={() => onShow("privacy")}>
        Privacy Policy
      </button>
      {CONTACT_EMAIL && (
        <>
          <span aria-hidden="true">·</span>
          <a href={`mailto:${CONTACT_EMAIL}`}>Contact</a>
        </>
      )}
      <p>
        © {new Date().getFullYear()} {BUSINESS_NAME}. Not affiliated with Nintendo, The Pokémon Company or TCGplayer.
      </p>
    </footer>
  );
}
