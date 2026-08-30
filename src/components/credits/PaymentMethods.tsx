/**
 * Visual, clickable Paystack payment-method picker.
 *
 * Each method shows its real brand mark (inline SVG so it stays crisp and
 * needs no network request) instead of plain text. The selected channel is
 * passed to the server, which forwards it to Paystack at checkout.
 */
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

export type PaymentChannel =
  | "card"
  | "bank"
  | "bank_transfer"
  | "ussd"
  | "qr"
  | "mobile_money"
  | "eft"
  | "apple_pay"
  | "google_pay";

function Visa() {
  return (
    <svg viewBox="0 0 48 16" className="h-4 w-auto" role="img" aria-label="Visa">
      <text
        x="0"
        y="13"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="14"
        fontWeight="700"
        fontStyle="italic"
        fill="#EDEDED"
      >
        VISA
      </text>
    </svg>
  );
}

function Mastercard() {
  return (
    <svg viewBox="0 0 40 24" className="h-5 w-auto" role="img" aria-label="Mastercard">
      <circle cx="15" cy="12" r="9" fill="#EB001B" />
      <circle cx="25" cy="12" r="9" fill="#F79E1B" />
      <path d="M20 4.6a9 9 0 000 14.8A9 9 0 0020 4.6z" fill="#FF5F00" />
    </svg>
  );
}

function Verve() {
  return (
    <svg viewBox="0 0 54 16" className="h-4 w-auto" role="img" aria-label="Verve">
      <rect width="54" height="16" rx="3" fill="#00425F" />
      <path d="M6 4l3 6 3-6" stroke="#EE3124" strokeWidth="2" fill="none" />
      <text
        x="15"
        y="12"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="9"
        fontWeight="700"
        fill="#fff"
      >
        verve
      </text>
    </svg>
  );
}

function ApplePay() {
  return (
    <svg viewBox="0 0 46 20" className="h-5 w-auto" role="img" aria-label="Apple Pay">
      <path
        d="M12.2 5.6c-.7.8-1.8 1.5-2.9 1.4-.1-1.1.4-2.2 1-2.9.7-.8 1.9-1.4 2.9-1.5.1 1.2-.4 2.3-1 3zM13.2 7.2c-1.6-.1-3 .9-3.8.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.1.9-3.9 2.4-1.7 2.9-.4 7.2 1.2 9.5.8 1.1 1.7 2.4 3 2.3 1.2 0 1.7-.8 3.2-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.1-1.2 2.9-2.3.9-1.3 1.3-2.5 1.3-2.6-2.8-1.1-3.2-4.9-.4-6.4-.8-1.8-2.3-2.9-3.5-3z"
        fill="currentColor"
      />
      <text
        x="21"
        y="15"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="12"
        fontWeight="600"
        fill="currentColor"
      >
        Pay
      </text>
    </svg>
  );
}

function GooglePay() {
  return (
    <svg viewBox="0 0 52 20" className="h-5 w-auto" role="img" aria-label="Google Pay">
      <circle
        cx="10"
        cy="10"
        r="8"
        fill="none"
        stroke="#4285F4"
        strokeWidth="3.4"
        strokeDasharray="30 60"
      />
      <circle
        cx="10"
        cy="10"
        r="8"
        fill="none"
        stroke="#34A853"
        strokeWidth="3.4"
        strokeDasharray="14 60"
        strokeDashoffset="-30"
      />
      <circle
        cx="10"
        cy="10"
        r="8"
        fill="none"
        stroke="#FBBC05"
        strokeWidth="3.4"
        strokeDasharray="10 60"
        strokeDashoffset="-44"
      />
      <circle
        cx="10"
        cy="10"
        r="8"
        fill="none"
        stroke="#EA4335"
        strokeWidth="3.4"
        strokeDasharray="12 60"
        strokeDashoffset="-54"
      />
      <text
        x="23"
        y="15"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="12"
        fontWeight="600"
        fill="currentColor"
      >
        Pay
      </text>
    </svg>
  );
}

function BankMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" role="img" aria-label="Bank">
      <path d="M12 3l9 5H3l9-5z" fill="currentColor" />
      <rect x="5" y="10" width="2.5" height="8" fill="currentColor" />
      <rect x="10.7" y="10" width="2.5" height="8" fill="currentColor" />
      <rect x="16.4" y="10" width="2.5" height="8" fill="currentColor" />
      <rect x="3" y="19" width="18" height="2" fill="currentColor" />
    </svg>
  );
}

function TransferMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" role="img" aria-label="Bank transfer">
      <path d="M4 9h13l-3-3 1.4-1.4L20.8 10 15.4 15.4 14 14l3-3H4V9z" fill="currentColor" />
      <path
        d="M20 15H7l3 3-1.4 1.4L3.2 14 8.6 8.6 10 10l-3 3h13v2z"
        fill="currentColor"
        opacity="0.55"
      />
    </svg>
  );
}

function UssdMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" role="img" aria-label="USSD">
      <rect
        x="6"
        y="2"
        width="12"
        height="20"
        rx="2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <text
        x="12"
        y="15"
        textAnchor="middle"
        fontFamily="Arial"
        fontSize="8"
        fontWeight="700"
        fill="currentColor"
      >
        *#
      </text>
    </svg>
  );
}

function QrMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" role="img" aria-label="QR code">
      <rect x="3" y="3" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="14" y="3" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3" y="14" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="14.5" y="14.5" width="2.5" height="2.5" fill="currentColor" />
      <rect x="18.5" y="18.5" width="2.5" height="2.5" fill="currentColor" />
    </svg>
  );
}

function MobileMoneyMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" role="img" aria-label="Mobile money">
      <rect
        x="6"
        y="2"
        width="12"
        height="20"
        rx="2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="11" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 9v4M10.6 10.2h2.8M10.6 11.8h2.8" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

type Method = {
  channel: PaymentChannel;
  title: string;
  subtitle: string;
  marks: React.ReactNode;
};

const METHODS: Method[] = [
  {
    channel: "card",
    title: "Debit / Credit card",
    subtitle: "Visa, Mastercard, Verve",
    marks: (
      <div className="flex items-center gap-2 rounded-md border border-white/10 bg-white/5 px-2 py-1">
        <Visa />
        <Mastercard />
        <Verve />
      </div>
    ),
  },
  {
    channel: "bank_transfer",
    title: "Bank transfer",
    subtitle: "Pay from your banking app",
    marks: <TransferMark />,
  },
  { channel: "bank", title: "Bank account", subtitle: "Direct debit", marks: <BankMark /> },
  { channel: "ussd", title: "USSD", subtitle: "Dial a code to pay", marks: <UssdMark /> },
  {
    channel: "mobile_money",
    title: "Mobile money",
    subtitle: "MTN, Vodafone, AirtelTigo",
    marks: <MobileMoneyMark />,
  },
  { channel: "qr", title: "QR code", subtitle: "Scan and pay", marks: <QrMark /> },
  { channel: "eft", title: "EFT", subtitle: "Instant bank EFT", marks: <BankMark /> },
  {
    channel: "apple_pay",
    title: "Apple Pay",
    subtitle: "Face ID / Touch ID",
    marks: (
      <div className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-foreground">
        <ApplePay />
      </div>
    ),
  },
  {
    channel: "google_pay",
    title: "Google Pay",
    subtitle: "One-tap checkout",
    marks: (
      <div className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-foreground">
        <GooglePay />
      </div>
    ),
  },
];

/**
 * Apple Pay is only offered by Paystack on Apple devices/browsers that expose
 * a usable ApplePaySession. We mirror that check client-side so the tile never
 * appears where the sheet could not open (Android, Windows, Firefox, …).
 */
function useApplePaySupported() {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    try {
      const session = (
        window as unknown as {
          ApplePaySession?: {
            canMakePayments?: () => boolean;
            supportsVersion?: (v: number) => boolean;
          };
        }
      ).ApplePaySession;
      if (!session || typeof session.canMakePayments !== "function") return;
      if (typeof session.supportsVersion === "function" && !session.supportsVersion(3)) return;
      setSupported(Boolean(session.canMakePayments()));
    } catch {
      /* Apple Pay unavailable in this context (e.g. insecure origin) */
    }
  }, []);
  return supported;
}

export function PaymentMethods({
  available,
  selected,
  onSelect,
}: {
  /** Channels the account has enabled; empty means "all, Paystack decides". */
  available: string[];
  selected: PaymentChannel | null;
  onSelect: (channel: PaymentChannel | null) => void;
}) {
  const applePay = useApplePaySupported();
  const base = available.length ? METHODS.filter((m) => available.includes(m.channel)) : METHODS;
  const list = base.filter((m) => m.channel !== "apple_pay" || applePay);

  useEffect(() => {
    if (selected === "apple_pay" && !applePay) onSelect(null);
  }, [applePay, selected, onSelect]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-foreground/80">Choose how you want to pay</p>
        {selected && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="text-[11px] text-neon underline-offset-2 hover:underline"
          >
            Show all methods at checkout
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {list.map((m) => {
          const active = selected === m.channel;
          return (
            <button
              key={m.channel}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(active ? null : m.channel)}
              className={cn(
                "flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition",
                active
                  ? "border-neon bg-neon/10 shadow-[0_0_20px_-6px_hsl(var(--neon)/0.6)]"
                  : "border-border/60 bg-card/40 hover:border-neon/50 hover:bg-card/70",
              )}
            >
              <span className="flex min-h-7 items-center text-muted-foreground">{m.marks}</span>
              <span className="text-xs font-semibold leading-tight">{m.title}</span>
              <span className="text-[10px] leading-tight text-muted-foreground">{m.subtitle}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Read-only strip of the real brand marks, shown before the buyer is sent to
 * the secure checkout page so they can see which methods are accepted.
 */
export function PaymentBrandStrip({ className }: { className?: string }) {
  const applePay = useApplePaySupported();
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-card/60 px-3 py-2",
        className,
      )}
      aria-label="Accepted payment methods"
    >
      <Visa />
      <Mastercard />
      <Verve />
      <BankMark />
      <TransferMark />
      <UssdMark />
      <MobileMoneyMark />
      <span className="text-foreground">
        <GooglePay />
      </span>
      {applePay ? (
        <span className="text-foreground">
          <ApplePay />
        </span>
      ) : null}
    </div>
  );
}

