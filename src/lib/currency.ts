/**
 * Client-safe multi-currency helpers.
 *
 * Prices are authored in one base currency (see PricingConfig.currency) and
 * converted for display / checkout using rates supplied by the server.
 */

export type CurrencyCode =
  | "NGN"
  | "USD"
  | "GBP"
  | "EUR"
  | "CAD"
  | "AUD"
  | "GHS"
  | "ZAR"
  | "KES";

export const SUPPORTED_CURRENCIES: Array<{
  code: CurrencyCode;
  symbol: string;
  label: string;
}> = [
  { code: "NGN", symbol: "₦", label: "Nigerian Naira" },
  { code: "USD", symbol: "$", label: "US Dollar" },
  { code: "GBP", symbol: "£", label: "British Pound" },
  { code: "EUR", symbol: "€", label: "Euro" },
  { code: "CAD", symbol: "C$", label: "Canadian Dollar" },
  { code: "AUD", symbol: "A$", label: "Australian Dollar" },
  { code: "GHS", symbol: "₵", label: "Ghanaian Cedi" },
  { code: "ZAR", symbol: "R", label: "South African Rand" },
  { code: "KES", symbol: "KSh", label: "Kenyan Shilling" },
];

export const CURRENCY_CODES = SUPPORTED_CURRENCIES.map((c) => c.code);

export function isCurrency(code: string): code is CurrencyCode {
  return (CURRENCY_CODES as string[]).includes(code.toUpperCase());
}

export function currencySymbol(code: string): string {
  return SUPPORTED_CURRENCIES.find((c) => c.code === code.toUpperCase())?.symbol ?? "";
}

/** Country (ISO-3166 alpha-2) → most appropriate checkout currency. */
export const COUNTRY_CURRENCY: Record<string, CurrencyCode> = {
  NG: "NGN",
  GH: "GHS",
  ZA: "ZAR",
  KE: "KES",
  GB: "GBP",
  IE: "EUR",
  FR: "EUR",
  DE: "EUR",
  ES: "EUR",
  IT: "EUR",
  NL: "EUR",
  BE: "EUR",
  PT: "EUR",
  AT: "EUR",
  FI: "EUR",
  GR: "EUR",
  CA: "CAD",
  AU: "AUD",
  NZ: "AUD",
  US: "USD",
};

export function currencyForCountry(country: string | null | undefined): CurrencyCode {
  if (!country) return "USD";
  return COUNTRY_CURRENCY[country.toUpperCase()] ?? "USD";
}

/** Currencies without minor units at checkout — always charged as whole numbers. */
const WHOLE_UNIT: CurrencyCode[] = ["NGN", "KES"];

/** Rates expressed as "how many X for 1 USD". */
export type RateTable = Record<string, number>;

export function convertMoney(
  amount: number,
  from: string,
  to: string,
  rates: RateTable,
): number {
  const source = from.toUpperCase();
  const target = to.toUpperCase();
  if (source === target) return roundMoney(amount, target);
  const fromRate = rates[source];
  const toRate = rates[target];
  if (!fromRate || !toRate) return roundMoney(amount, target);
  return roundMoney((amount / fromRate) * toRate, target);
}

export function roundMoney(amount: number, currency: string): number {
  if ((WHOLE_UNIT as string[]).includes(currency.toUpperCase())) return Math.round(amount);
  return Math.round(amount * 100) / 100;
}

/** Formats with the correct symbol for any supported currency. */
export function formatMoney(amount: number, currency = "USD"): string {
  const code = currency.toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: (WHOLE_UNIT as string[]).includes(code) ? 0 : 2,
      maximumFractionDigits: (WHOLE_UNIT as string[]).includes(code) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currencySymbol(code)}${amount.toLocaleString()}`;
  }
}