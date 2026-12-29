import Decimal from "decimal.js";

const small = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function underThousand(value: number): string {
  if (value < 20) return small[value];
  if (value < 100) return `${tens[Math.floor(value / 10)]}${value % 10 ? `-${small[value % 10]}` : ""}`;
  return `${small[Math.floor(value / 100)]} Hundred${value % 100 ? ` ${underThousand(value % 100)}` : ""}`;
}

export function inrAmountInWords(value: string): string {
  const decimal = new Decimal(value);
  if (!decimal.isFinite()) throw new Error("Amount is invalid");
  const negative = decimal.isNegative();
  const absolute = decimal.abs().toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const rupees = BigInt(absolute.trunc().toFixed(0));
  const paise = Number(absolute.mod(1).times(100).toFixed(0));
  if (rupees > 999999999999n) throw new Error("Amount exceeds supported word formatting range");
  let remaining = Number(rupees);
  const crore = Math.floor(remaining / 10000000); remaining %= 10000000;
  const lakh = Math.floor(remaining / 100000); remaining %= 100000;
  const thousand = Math.floor(remaining / 1000); remaining %= 1000;
  const sections = [
    crore ? `${underThousand(crore)} Crore` : "",
    lakh ? `${underThousand(lakh)} Lakh` : "",
    thousand ? `${underThousand(thousand)} Thousand` : "",
    remaining ? underThousand(remaining) : "",
  ].filter(Boolean);
  const rupeeWords = sections.join(" ") || "Zero";
  const paiseWords = paise ? ` and ${underThousand(paise)} Paise` : "";
  const currencyWord = rupees === 1n ? "Rupee" : "Rupees";
  return `${negative ? "Minus " : ""}${rupeeWords} ${currencyWord}${paiseWords} Only`;
}
