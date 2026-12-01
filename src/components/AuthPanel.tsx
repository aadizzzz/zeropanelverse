"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  loginAction,
  resendVerificationOtpAction,
  signupAction,
  verifyEmailOtpAction,
  type ActionState,
} from "@/lib/actions";
import type { ExperienceLevel } from "@/db/schema";

const EMPTY: ActionState = { ok: false };

const LEVEL_OPTIONS: { value: ExperienceLevel; title: string; copy: string }[] = [
  {
    value: "beginner",
    title: "Beginner",
    copy: "New to anime or manga. Wants clear entry points and zero homework.",
  },
  {
    value: "mediocre",
    title: "Mediocre",
    copy: "A hundred titles in. Reads subtext, cares about pacing and adaptation quality.",
  },
  {
    value: "elite",
    title: "Elite",
    copy: "Five hundred deep. Wants authorial intent, paneling breakdowns and the thesis.",
  },
];

function OtpVerificationCard({
  email,
  pendingProfile,
  initialMessage,
  initialError,
  onReset,
}: {
  email: string;
  pendingProfile?: ActionState["pendingProfile"];
  initialMessage?: string;
  initialError?: string;
  onReset: () => void;
}) {
  const [verifyState, verifySubmit, verifyPending] = useActionState(
    verifyEmailOtpAction,
    EMPTY
  );
  const [resending, setResending] = useState(false);
  const [resendInfo, setResendInfo] = useState<string | null>(null);
  const [resendErr, setResendErr] = useState<string | null>(null);

  const profile = verifyState.pendingProfile ?? pendingProfile;
  const activeError = verifyState.error ?? resendErr ?? (resendInfo ? undefined : initialError);
  const activeMessage = resendInfo ?? verifyState.message ?? initialMessage;

  async function handleResend() {
    if (resending) return;
    setResending(true);
    setResendInfo(null);
    setResendErr(null);
    try {
      const res = await resendVerificationOtpAction(email);
      if (res.ok) {
        setResendInfo(res.message || `Fresh code sent to ${email}.`);
      } else {
        setResendErr(res.error || "Could not resend verification code.");
      }
    } catch {
      setResendErr("Network error sending verification code.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 border border-line bg-ink p-5">
      <div className="border-b border-line pb-3">
        <p className="mono text-[9px] uppercase tracking-wider text-mute">
          Neon Auth · Email Ownership Check
        </p>
        <h2 className="display mt-1 text-2xl text-paper">Verify your email</h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-dim">
          Enter the 6-digit verification code sent to{" "}
          <span className="mono text-paper">{email}</span>. Accounts remain uncreated and blocked
          until verified.
        </p>
      </div>

      <form action={verifySubmit} className="flex flex-col gap-4">
        <input type="hidden" name="email" value={email} />
        {profile ? (
          <>
            <input type="hidden" name="username" value={profile.username} />
            <input type="hidden" name="displayName" value={profile.displayName} />
            <input type="hidden" name="experienceLevel" value={profile.experienceLevel} />
          </>
        ) : null}

        <div>
          <label className="mono mb-1.5 block text-[9px] text-mute">
            6-digit verification code
          </label>
          <input
            className="field mono tracking-[0.25em]"
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            required
          />
        </div>

        {activeMessage ? (
          <p className="mono border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-[10px] text-emerald-300">
            {activeMessage}
          </p>
        ) : null}

        {activeError ? (
          <p className="mono border border-paper/40 px-3 py-2 text-[10px] text-paper">
            {activeError}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={verifyPending}
          className="mono bg-paper px-5 py-3 text-[11px] text-ink transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          {verifyPending ? "Verifying code…" : "Verify & enter archive"}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => void handleResend()}
          disabled={resending}
          className="mono border border-line px-3 py-1.5 text-[9.5px] text-dim transition-colors hover:border-paper hover:text-paper disabled:opacity-40"
        >
          {resending ? "Sending…" : "Resend code"}
        </button>
        <button
          type="button"
          onClick={onReset}
          className="mono text-[9.5px] text-mute underline hover:text-paper"
        >
          Use a different email
        </button>
      </div>
    </div>
  );
}

export function AuthPanel({ mode }: { mode: "login" | "signup" }) {
  const [loginState, loginSubmit, loginPending] = useActionState(loginAction, EMPTY);
  const [signupState, signupSubmit, signupPending] = useActionState(signupAction, EMPTY);
  const [dismissedVerification, setDismissedVerification] = useState(false);

  const activeState = mode === "login" ? loginState : signupState;
  const showOtpStep =
    !dismissedVerification &&
    Boolean(activeState.requiresVerification && activeState.verificationEmail);

  if (showOtpStep && activeState.verificationEmail) {
    return (
      <OtpVerificationCard
        email={activeState.verificationEmail}
        pendingProfile={activeState.pendingProfile}
        initialMessage={activeState.message}
        initialError={activeState.error}
        onReset={() => setDismissedVerification(true)}
      />
    );
  }

  if (mode === "login") {
    return (
      <form
        action={loginSubmit}
        onSubmit={() => setDismissedVerification(false)}
        className="flex flex-col gap-4"
      >
        <div>
          <label className="mono mb-1.5 block text-[9px] text-mute">Username or email</label>
          <input className="field" name="identifier" placeholder="you@email.com or username" required />
        </div>
        <div>
          <label className="mono mb-1.5 block text-[9px] text-mute">Password</label>
          <input className="field" name="password" type="password" placeholder="••••••••" required />
        </div>
        {loginState.error ? (
          <p className="mono border border-paper/40 px-3 py-2 text-[10px] text-paper">
            {loginState.error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={loginPending}
          className="mono bg-paper px-5 py-3 text-[11px] text-ink transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          {loginPending ? "Opening panel…" : "Enter the verse"}
        </button>
        <p className="mono text-[9px] leading-relaxed text-mute">
          Email verification is enforced at sign-up so usernames stay protected.
        </p>
        <p className="text-[13px] text-dim">
          No account yet?{" "}
          <Link href="/signup" className="accent-text underline">
            Create one free
          </Link>
        </p>
      </form>
    );
  }

  return (
    <form
      action={signupSubmit}
      onSubmit={() => setDismissedVerification(false)}
      className="flex flex-col gap-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mono mb-1.5 block text-[9px] text-mute">Display name</label>
          <input className="field" name="displayName" placeholder="Rin" required />
        </div>
        <div>
          <label className="mono mb-1.5 block text-[9px] text-mute">Username</label>
          <input className="field" name="username" placeholder="panelnewbie" required />
        </div>
      </div>
      <div>
        <label className="mono mb-1.5 block text-[9px] text-mute">Email</label>
        <input className="field" name="email" type="email" placeholder="you@email.com" required />
      </div>
      <div>
        <label className="mono mb-1.5 block text-[9px] text-mute">Password</label>
        <input
          className="field"
          name="password"
          type="password"
          placeholder="At least 8 characters"
          required
        />
      </div>

      <div>
        <span className="mono mb-2 block text-[9px] text-mute">Your audience level</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {LEVEL_OPTIONS.map((option, index) => (
            <label
              key={option.value}
              className="cursor-pointer border border-line p-3 transition-colors hover:border-paper has-[:checked]:border-paper has-[:checked]:bg-white/5"
            >
              <input
                type="radio"
                name="experienceLevel"
                value={option.value}
                defaultChecked={index === 0}
                className="sr-only"
              />
              <span className="display block text-sm text-paper">{option.title}</span>
              <span className="mt-1 block text-[11px] leading-snug text-mute">{option.copy}</span>
            </label>
          ))}
        </div>
      </div>

      {signupState.error ? (
        <p className="mono border border-paper/40 px-3 py-2 text-[10px] text-paper">
          {signupState.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={signupPending}
        className="mono bg-paper px-5 py-3 text-[11px] text-ink transition-opacity hover:opacity-80 disabled:opacity-50"
      >
        {signupPending ? "Sending verification code…" : "Create panel & verify email"}
      </button>
      <p className="text-[13px] text-dim">
        Already registered?{" "}
        <Link href="/login" className="accent-text underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
