import { toast } from "sonner";

/** Shown when a signed-out visitor tries to use an AI feature. */
export function promptSignIn(what = "use BQ Sqwad AI") {
  toast.info(`Sign in or create a free account to ${what}.`, {
    id: "sign-in-required",
    duration: 8000,
    action: { label: "Sign in", onClick: () => { window.location.href = "/login"; } },
  });
}
