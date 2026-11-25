"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/errors";

type ButtonProps = React.ComponentProps<typeof Button>;

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  reason?: { label: string; placeholder?: string; minLength?: number; required?: boolean };
}

/**
 * Runs a server action, optionally behind a confirmation dialog, shows the
 * server's actual result as a toast and refreshes server components.
 */
export function ActionButton<T>({
  action,
  payload,
  reasonKey,
  children,
  confirm,
  successMessage,
  onSuccess,
  ...buttonProps
}: Omit<ButtonProps, "onClick" | "action"> & {
  /** A server action (passed by reference — it must be serializable from Server Components). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  action: (input?: any) => Promise<ActionResult<T>>;
  /** Serializable argument for the action. */
  payload?: unknown;
  /** When set, the confirmation reason is merged into the payload under this key. */
  reasonKey?: string;
  confirm?: ConfirmOptions;
  successMessage?: string;
  onSuccess?: (data: T) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  const run = () =>
    startTransition(async () => {
      const input = reasonKey ? { ...(payload as Record<string, unknown>), [reasonKey]: reason.trim() || undefined } : payload;
      const result = await action(input);
      if (result.ok) {
        toast.success(successMessage ?? result.message ?? "Done");
        setOpen(false);
        setReason("");
        onSuccess?.(result.data);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  if (!confirm) {
    return (
      <Button {...buttonProps} disabled={pending || buttonProps.disabled} onClick={run}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {children}
      </Button>
    );
  }

  const minLength = confirm.reason?.minLength ?? (confirm.reason?.required ? 3 : 0);
  const reasonInvalid = Boolean(confirm.reason) && reason.trim().length < minLength;

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button {...buttonProps} disabled={pending || buttonProps.disabled}>
          {children}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirm.title}</AlertDialogTitle>
          {confirm.description && <AlertDialogDescription>{confirm.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {confirm.reason && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="confirm-reason">{confirm.reason.label}</Label>
            <Textarea
              id="confirm-reason"
              value={reason}
              maxLength={500}
              placeholder={confirm.reason.placeholder}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
            />
            {minLength > 0 && <p className="text-xs text-ink-muted">At least {minLength} characters.</p>}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button variant={confirm.destructive ? "destructive" : "default"} onClick={run} disabled={pending || reasonInvalid}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {confirm.confirmLabel ?? "Confirm"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
