// ui/AuthShell.jsx — Authentication forms (sign-in, sign-up, password recovery)
import { useState, useCallback } from "react";
import { GOOGLE_FONT_URL } from "./shared/tokens.js";
import { signIn, signUp, resetPassword, updateUserPassword } from "../db/auth.js";
import { useTheme } from "./shared/ThemeContext.jsx";

// What brought a signed-out visitor to the sign-in page, read from the link they
// followed. Used only to explain why an account is being asked for.
export function describeIncomingLink(hash, stored = {}) {
  const h = hash || "";
  const m = h.match(/^#model\/([^/?]+)/);
  const id = m ? m[1] : stored.modelId || null;
  const viewer = m ? /[?&]view=1(?:&|$)/.test(h) : stored.view === "1";
  if (id) return { kind: viewer ? "viewer" : "model", publicHash: `#/published/${id}` };
  if (h.startsWith("#import")) return { kind: "import" };
  return null;
}

function ReassuranceItem({ C, title, children }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 2 }}>{title}</div>
      <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.6 }}>{children}</div>
    </div>
  );
}

export function AuthShell({ isRecoverySession, onRecoveryComplete, signOut }) {
  const { C, FONT } = useTheme();
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [showResetSent, setShowResetSent] = useState(false);
  const [showVerifyPrompt, setShowVerifyPrompt] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [incoming] = useState(() => {
    let stored = {};
    try { stored = { modelId: sessionStorage.getItem("des.pendingModelId"), view: sessionStorage.getItem("des.pendingModelView") }; } catch (_) { /* storage blocked */ }
    return describeIncomingLink(window.location.hash, stored);
  });

  const handleAuth = useCallback(async () => {
    setAuthError("");
    try {
      if (authMode === "signin") {
        await signIn(authEmail, authPassword);
      } else {
        await signUp(authEmail, authPassword);
        setShowVerifyPrompt(true);
        return;
      }
    } catch (e) { setAuthError(e.message); }
  }, [authMode, authEmail, authPassword]);

  const handleForgotPassword = useCallback(async () => {
    setAuthError("");
    if (!authEmail) { setAuthError("Enter your email address first."); return; }
    try {
      const redirectTo = window.location.origin + window.location.pathname;
      await resetPassword(authEmail, redirectTo);
      setShowResetSent(true);
    } catch (e) { setAuthError(e.message); }
  }, [authEmail]);

  const handlePasswordReset = useCallback(async () => {
    setAuthError("");
    if (newPassword.length < 8) { setAuthError("Password must be at least 8 characters."); return; }
    if (newPassword !== newPasswordConfirm) { setAuthError("Passwords do not match."); return; }
    try {
      await updateUserPassword(newPassword);
      onRecoveryComplete?.();
      setNewPassword(""); setNewPasswordConfirm("");
    } catch (e) { setAuthError(e.message); }
  }, [newPassword, newPasswordConfirm, onRecoveryComplete]);

  const navBar = (
    <div style={{ background: C.surface, borderBottom: `1px solid ${C.border}`, padding: "0 24px", display: "flex", alignItems: "center", gap: 16, height: 52 }}>
      <div>
        <div style={{ fontWeight: 700, fontSize: 14, color: C.accent, letterSpacing: 2, fontFamily: FONT, lineHeight: 1.1 }}>flow</div>
      </div>
      <div style={{ flex: 1 }} />
    </div>
  );

  if (isRecoverySession) {
    return (
      <div style={{ background: C.bg, minHeight: "100vh", color: C.text, fontFamily: FONT }}>
        <style>{`*{box-sizing:border-box;margin:0;padding:0;}@import url('${GOOGLE_FONT_URL}');`}</style>
        <div style={{ background: C.surface, borderBottom: `1px solid ${C.border}`, padding: "0 24px", display: "flex", alignItems: "center", height: 52 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: C.accent, letterSpacing: 2, fontFamily: FONT, lineHeight: 1.1 }}>flow</div>
        </div>
        <div style={{ maxWidth: 400, margin: "0 auto", padding: "60px 24px" }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 20 }}>Set new password</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input type="password" placeholder="New password (min 8 chars)" value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 4, color: C.text, fontFamily: FONT, fontSize: 13, padding: "8px 10px" }} />
            <input type="password" placeholder="Confirm new password" value={newPasswordConfirm}
              onChange={e => setNewPasswordConfirm(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") handlePasswordReset(); }}
              style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 4, color: C.text, fontFamily: FONT, fontSize: 13, padding: "8px 10px" }} />
            {authError && <div style={{ fontSize: 11, color: C.red }}>{authError}</div>}
            <button type="button" onClick={handlePasswordReset}
              style={{ background: C.accent, color: C.bg, border: "none", borderRadius: 4, fontFamily: FONT, fontSize: 13, padding: "8px 16px", cursor: "pointer", fontWeight: 600 }}>
              Update Password
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.text, fontFamily: FONT }}>
      <style>{`*{box-sizing:border-box;margin:0;padding:0;}::-webkit-scrollbar{width:6px;}::-webkit-scrollbar-track{background:${C.bg};}::-webkit-scrollbar-thumb{background:${C.border};border-radius:3px;}@import url('${GOOGLE_FONT_URL}');`}</style>
      {navBar}
      <div style={{ maxWidth: 480, margin: "0 auto", padding: "40px 20px 60px", textAlign: "center" }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: C.text, marginBottom: 12 }}>flow</div>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6, marginBottom: 20 }}>
          Flow lets you build a simulation of a queue, service or process (patients, customers, orders), run it, and see what happens when you change things. It runs in your web browser.
        </div>
        {incoming && (
          <div data-testid="auth-incoming" style={{ background: C.panel, border: `1px solid ${C.accent}44`, borderRadius: 8, padding: "12px 14px", textAlign: "left", marginBottom: 20, fontSize: 12, lineHeight: 1.6, color: C.text }}>
            {incoming.kind === "import" ? (
              <>You followed a link that adds a model to your Flow library. Flow needs to know whose library to put it in, so it asks you to sign in or create an account first. Nothing is added until you have looked at it and confirmed.</>
            ) : (
              <>
                {incoming.kind === "viewer" ? "You followed a link to open a model in Flow." : "Someone has shared a model with you."}{" "}
                Opening it here needs an account, so Flow can save your work and check what you have been given access to.{" "}
                <strong>If the model was published, you can look at it and run it now without an account:</strong>{" "}
                <a href={incoming.publicHash} style={{ color: C.accent, fontWeight: 700 }}>open the public page</a>.
              </>
            )}
          </div>
        )}
        {!showAuth ? (
          <button type="button" onClick={() => setShowAuth(true)}
            style={{ background: C.accent, color: C.bg, border: "none", borderRadius: 6, fontFamily: FONT, fontSize: 14, padding: "10px 28px", cursor: "pointer", fontWeight: 700 }}>
            Sign In / Sign Up
          </button>
        ) : (
          <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8, padding: 20, textAlign: "left" }}>
            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              <button type="button" onClick={() => { setAuthMode("signin"); setAuthError(""); }}
                style={{ flex: 1, background: authMode === "signin" ? C.accent + "18" : "none", border: authMode === "signin" ? `1px solid ${C.accent}44` : `1px solid ${C.border}`, borderRadius: 4, color: authMode === "signin" ? C.accent : C.muted, fontFamily: FONT, fontSize: 12, padding: "6px 12px", cursor: "pointer", fontWeight: 600 }}>Sign In</button>
              <button type="button" onClick={() => { setAuthMode("signup"); setAuthError(""); }}
                style={{ flex: 1, background: authMode === "signup" ? C.accent + "18" : "none", border: authMode === "signup" ? `1px solid ${C.accent}44` : `1px solid ${C.border}`, borderRadius: 4, color: authMode === "signup" ? C.accent : C.muted, fontFamily: FONT, fontSize: 12, padding: "6px 12px", cursor: "pointer", fontWeight: 600 }}>Sign Up</button>
            </div>
            {showVerifyPrompt ? (
              <div style={{ fontSize: 12, color: C.green, lineHeight: 1.6 }}>
                A verification email has been sent to <strong>{authEmail}</strong>. Please check your inbox and click the link to activate your account.
              </div>
            ) : showResetSent ? (
              <div style={{ fontSize: 12, color: C.green, lineHeight: 1.6 }}>
                Password reset email sent. Check your inbox and click the link to set a new password.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <input type="email" placeholder="Email" value={authEmail} onChange={e => setAuthEmail(e.target.value)}
                  style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 4, color: C.text, fontFamily: FONT, fontSize: 13, padding: "8px 10px" }} />
                <input type="password" placeholder="Password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} onKeyDown={e => { if (e.key === "Enter") handleAuth(); }}
                  style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 4, color: C.text, fontFamily: FONT, fontSize: 13, padding: "8px 10px" }} />
                {authError && <div style={{ fontSize: 11, color: C.red }}>{authError}</div>}
                <button type="button" onClick={handleAuth}
                  style={{ background: C.accent, color: C.bg, border: "none", borderRadius: 4, fontFamily: FONT, fontSize: 13, padding: "8px 16px", cursor: "pointer", fontWeight: 600 }}>
                  {authMode === "signin" ? "Sign In" : "Sign Up"}
                </button>
                {authMode === "signin" && (
                  <button type="button" onClick={handleForgotPassword}
                    style={{ background: "none", border: "none", color: C.muted, fontFamily: FONT, fontSize: 11, cursor: "pointer", textAlign: "left", padding: 0 }}>
                    Forgot password?
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <div style={{ textAlign: "left", marginTop: 28, paddingTop: 20, borderTop: `1px solid ${C.border}` }}>
          <ReassuranceItem C={C} title="Why an account?">
            An account lets Flow save your models and results and keep them yours. You do not need one to look at or run a published model, or to browse the{" "}
            <a href="#/published" style={{ color: C.accent }}>published gallery</a>.
          </ReassuranceItem>
          <ReassuranceItem C={C} title="What does it cost?">
            Creating an account is free, and Flow does not ask for card details. For AI features other than Help you can already use your own Anthropic key (in Settings). AI is free for everyone at the moment, but using your own key may become required; Help stays free.
          </ReassuranceItem>
          <ReassuranceItem C={C} title="What is stored, and who can see it?">
            Your email address, a password (kept in scrambled form), and the models and results you save. A model and its saved results are private to you until you make the model public, share it with someone, or publish it. Flow's own screens give administrators no way to open your private models, but as with any online service, whoever runs the database could technically read what is stored. The people who run Flow can see your email address; other signed-in users can see your display name but not your email. If you use an AI feature, what you type, plus the details and results of the model it is working on, are sent to Anthropic to get an answer.
          </ReassuranceItem>
          <ReassuranceItem C={C} title="What happens next?">
            You enter an email address and a password, and Flow emails you a link to confirm the address. Then you can sign in.
          </ReassuranceItem>
        </div>
      </div>
    </div>
  );
}
