import { z } from "zod";

function isIndianMobile(value: string) {
  const digits = value.replace(/\D/g, "");
  const normalized = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(normalized);
}

export const customerSchema = z.object({
  fullName: z.string().trim().min(1, "Enter the customer's name.").max(120),
  mobile: z.string().trim().min(1, "Enter a mobile number.").max(20).refine(isIndianMobile, "Enter a valid Indian mobile number, with or without +91."),
  alternateMobile: z.string().trim().max(20).refine((value) => value === "" || isIndianMobile(value), "Enter a valid Indian mobile number, with or without +91."),
  address: z.string().max(1000),
  notes: z.string().max(2000),
});

export type CustomerFormValues = z.infer<typeof customerSchema>;
