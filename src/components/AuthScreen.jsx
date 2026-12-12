import { useState } from "react";
import { supabase } from "../lib/supabase.js";
import { APP_NAME, GOOGLE_ENABLED } from "../lib/config.js";

const MIN_PASSWORD = 8;

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export default function AuthScreen({ initialMode = "signin", onBack, onShowLegal }) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const redirect = window.location.origin + "/";

  const go = (m) => {
    setMode(m);
    setError("");
    setInfo("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    const em = email.trim();
    if (mode !== "reset" && !/^\S+@\S+\.\S+$/.test(em)) {
      setError("Enter a valid email address.");
      return;
    }
    if ((mode === "signup" || mode === "reset") && password.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters for your password.`);
      return;
    }
    if (mode === "signup" && !agree) {
      setError("Please agree to the Terms of Service and Privacy Policy.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: err } = await supabase.auth.signInWithPassword({ email: em, password });
        if (err) throw err;
      } else if (mode === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email: em,
          password,
          options: { emailRedirectTo: redirect },
        });
        if (err) throw err;
        if (!data.session) {
          setInfo("Check your email for a link to confirm your account, then come back and sign in.");
          setMode("signin");
          setPassword("");
        }
      } else if (mode === "forgot") {
        const { error: err } = await supabase.auth.resetPasswordForEmail(em, { redirectTo: redirect });
        if (err) throw err;
        setInfo("If that email has an account, a reset link is on its way.");
      } else if (mode === "reset") {
        const { error: err } = await supabase.auth.updateUser({ password });
        if (err) throw err;
        setInfo("Password updated.");
        window.history.replaceState(null, "", "/");
      }
    } catch (x) {
      const msg = x?.message || "";
      if (/invalid login/i.test(msg)) setError("That email and password don't match.");
      else if (/email not confirmed/i.test(msg)) setError("Confirm your email first. Check your inbox for the link.");
      else if (/already registered/i.test(msg)) setError("That email already has an account. Try signing in.");
      else if (/rate limit/i.test(msg)) setError("Too many attempts. Please wait a minute and try again.");
      else if (/load failed|failed to fetch|networkerror|network request failed/i.test(msg))
        setError("Couldn't reach the sign-in server. Check your connection; if it keeps happening, the app's database address may be set up wrong.");
      else setError(msg || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError("");
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirect },
    });
    if (err) setError(err.message || "Google sign-in isn't available right now.");
  };

  const titles = {
    signin: "Sign in",
    signup: "Create your free account",
    forgot: "Reset your password",
    reset: "Choose a new password",
  };

  return (
    <section className="auth" aria-labelledby="auth-title">
      <div className="auth-card">
        {onBack && mode !== "reset" && (
          <button type="button" className="link-btn back" onClick={onBack}>
            ‹ Back
          </button>
        )}
        <p className="auth-brand">{APP_NAME}</p>
        <h1 id="auth-title">{titles[mode]}</h1>

        {(mode === "signin" || mode === "signup") && GOOGLE_ENABLED && (
          <>
            <button type="button" className="btn google" onClick={google}>
              <GoogleMark /> Continue with Google
            </button>
            <div className="or" aria-hidden="true">
              <span>or</span>
            </div>
          </>
        )}

        <form className="auth-form" onSubmit={submit} noValidate>
          {mode !== "reset" && (
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
          )}
          {mode !== "forgot" && (
            <label>
              {mode === "reset" ? "New password" : "Password"}
              <input
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={mode === "signin" ? undefined : MIN_PASSWORD}
                required
              />
            </label>
          )}
          {mode === "signup" && (
            <label className="check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>
                I agree to the{" "}
                <button type="button" className="link-btn" onClick={() => onShowLegal("terms")}>
                  Terms of Service
                </button>{" "}
                and{" "}
                <button type="button" className="link-btn" onClick={() => onShowLegal("privacy")}>
                  Privacy Policy
                </button>
                .
              </span>
            </label>
          )}

          {error && (
            <p className="form-err" role="alert">
              {error}
            </p>
          )}
          {info && (
            <p className="form-info" role="status">
              {info}
            </p>
          )}

          <button type="submit" className="btn primary wide" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "signin"
              ? "Sign in"
              : mode === "signup"
              ? "Create account"
              : mode === "forgot"
              ? "Send reset link"
              : "Save new password"}
          </button>
        </form>

        <div className="auth-links">
          {mode === "signin" && (
            <>
              <button type="button" className="link-btn" onClick={() => go("forgot")}>
                Forgot password?
              </button>
              <button type="button" className="link-btn" onClick={() => go("signup")}>
                New here? Create an account
              </button>
            </>
          )}
          {mode === "signup" && (
            <button type="button" className="link-btn" onClick={() => go("signin")}>
              Already have an account? Sign in
            </button>
          )}
          {mode === "forgot" && (
            <button type="button" className="link-btn" onClick={() => go("signin")}>
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
