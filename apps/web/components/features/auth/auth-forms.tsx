"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import type { z } from "zod";
import { forgotPasswordAction, resetPasswordAction, signInAction, signUpAction } from "@/app/actions/auth";
import { applyFieldErrors, Field, FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { forgotPasswordSchema, loginSchema, resetPasswordSchema, signUpSchema } from "@/lib/validation";

function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className="h-10 pr-10" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center text-ink-muted hover:text-ink"
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export interface DemoAccount {
  label: string;
  email: string;
  password: string;
}

export function LoginForm({ next, demoAccounts }: { next?: string; demoAccounts?: DemoAccount[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<z.input<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "", next } });

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await signInAction(values);
      if (result && !result.ok) {
        setError(result.error);
        applyFieldErrors(form, result.fieldErrors);
      }
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={error} />
      <Field label="Email" error={form.formState.errors.email?.message}>
        {(p) => <Input {...p} {...form.register("email")} type="email" autoComplete="email" className="h-10" />}
      </Field>
      <Field label="Password" error={form.formState.errors.password?.message}>
        {(p) => <PasswordInput {...p} {...form.register("password")} autoComplete="current-password" />}
      </Field>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-sm font-medium text-emerald-700 hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" className="h-10" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Log in
      </Button>
      {demoAccounts && demoAccounts.length > 0 && (
        <div className="mt-2 rounded-lg border border-warning/25 bg-warning-50 p-4">
          <p className="text-sm font-semibold text-ink">Demo accounts</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Demo organizations contain only synthetic data and have no administrator access.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {demoAccounts.map((a) => (
              <Button
                key={a.email}
                type="button"
                variant="outline"
                className="h-8 bg-card"
                onClick={() => {
                  form.setValue("email", a.email);
                  form.setValue("password", a.password);
                }}
              >
                Use {a.label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}

export function SignUpForm() {
  const [error, setError] = useState<string | null>(null);
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<z.input<typeof signUpSchema>>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "", acceptTerms: false as unknown as true },
  });

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await signUpAction(values);
      if (!result) return;
      if (!result.ok) {
        setError(result.error);
        applyFieldErrors(form, result.fieldErrors);
      } else if (result.data.needsEmailConfirmation) {
        setConfirmEmail(values.email);
      }
    }),
  );

  if (confirmEmail) {
    return (
      <div className="rounded-xl border border-emerald/25 bg-emerald-50 p-6 text-center">
        <MailCheck className="mx-auto size-8 text-emerald" aria-hidden />
        <h2 className="mt-3 text-lg font-semibold text-forest">Confirm your email</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          We sent a confirmation link to <strong className="text-ink">{confirmEmail}</strong>. Open it to finish creating your account.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={error} />
      <Field label="Your full name" error={form.formState.errors.fullName?.message}>
        {(p) => <Input {...p} {...form.register("fullName")} autoComplete="name" className="h-10" />}
      </Field>
      <Field label="Work email" error={form.formState.errors.email?.message}>
        {(p) => <Input {...p} {...form.register("email")} type="email" autoComplete="email" className="h-10" />}
      </Field>
      <Field label="Password" description="At least 10 characters, with letters and numbers." error={form.formState.errors.password?.message}>
        {(p) => <PasswordInput {...p} {...form.register("password")} autoComplete="new-password" />}
      </Field>
      <Field label="Confirm password" error={form.formState.errors.confirmPassword?.message}>
        {(p) => <PasswordInput {...p} {...form.register("confirmPassword")} autoComplete="new-password" />}
      </Field>
      <div className="flex flex-col gap-1">
        <label className="flex items-start gap-2.5 text-sm text-ink">
          <Checkbox
            checked={Boolean(form.watch("acceptTerms"))}
            onCheckedChange={(v) => form.setValue("acceptTerms", (v === true) as true, { shouldValidate: form.formState.isSubmitted })}
            aria-invalid={Boolean(form.formState.errors.acceptTerms)}
            className="mt-0.5"
          />
          <span>
            I agree to the <Link href="/terms" className="font-medium text-emerald-700 underline" target="_blank">terms</Link> and{" "}
            <Link href="/privacy" className="font-medium text-emerald-700 underline" target="_blank">privacy policy</Link>.
          </span>
        </label>
        {form.formState.errors.acceptTerms && <p className="text-xs font-medium text-danger">{form.formState.errors.acceptTerms.message}</p>}
      </div>
      <Button type="submit" className="h-10" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Create account
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<z.input<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: "" } });
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await forgotPasswordAction(values);
      if (result.ok) setMessage(result.message ?? "Check your email.");
      else setError(result.error);
    }),
  );
  if (message) {
    return (
      <div role="status" className="rounded-xl border border-emerald/25 bg-emerald-50 p-5 text-sm leading-relaxed text-ink">
        {message}
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={error} />
      <Field label="Email" error={form.formState.errors.email?.message}>
        {(p) => <Input {...p} {...form.register("email")} type="email" autoComplete="email" className="h-10" />}
      </Field>
      <Button type="submit" className="h-10" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Send reset link
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<z.input<typeof resetPasswordSchema>>({ resolver: zodResolver(resetPasswordSchema), defaultValues: { password: "", confirmPassword: "", token } });
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await resetPasswordAction(values);
      if (result && !result.ok) {
        setError(result.error);
        applyFieldErrors(form, result.fieldErrors);
      }
    }),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={error} />
      <Field label="New password" description="At least 10 characters, with letters and numbers." error={form.formState.errors.password?.message}>
        {(p) => <PasswordInput {...p} {...form.register("password")} autoComplete="new-password" />}
      </Field>
      <Field label="Confirm new password" error={form.formState.errors.confirmPassword?.message}>
        {(p) => <PasswordInput {...p} {...form.register("confirmPassword")} autoComplete="new-password" />}
      </Field>
      <Button type="submit" className="h-10" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Update password
      </Button>
    </form>
  );
}
