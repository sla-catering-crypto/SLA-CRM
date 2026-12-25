import { formatINR } from "@/lib/format/india";

export function FinancialAmount({ value, className = "" }: Readonly<{ value: string; className?: string }>) {
  return <span className={`financial-amount ${className}`}>{formatINR(value)}</span>;
}
