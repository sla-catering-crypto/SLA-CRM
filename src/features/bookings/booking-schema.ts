import { z } from "zod";
import { SAFE_MEAL_TYPES } from "@/features/drafts/safe-draft";

const amountText = z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter a non-negative amount with up to two decimal places.");
const timeText = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time.");

export const bookingSessionSchema = z.object({
  clientId: z.string().uuid(),
  sessionName: z.string().trim().min(1, "Enter a session name.").max(80),
  mealType: z.enum(SAFE_MEAL_TYPES),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a service date."),
  startTime: timeText,
  endTime: timeText,
  expectedPlates: z.number().int().min(0, "Expected plates cannot be negative."),
  billablePlates: z.number().int().min(0, "Billable plates cannot be negative."),
  pricingMode: z.enum(["per_plate", "fixed_fee"]),
  plateRate: z.string(),
  fixedFee: z.string(),
  menuRows: z.array(z.object({ item: z.string().trim().min(1, "Enter a menu item.").max(120) })).min(1, "Add at least one menu item."),
}).superRefine((session, context) => {
  const activePrice = session.pricingMode === "per_plate" ? session.plateRate : session.fixedFee;
  const result = amountText.safeParse(activePrice);
  if (!result.success) {
    context.addIssue({
      code: "custom",
      path: [session.pricingMode === "per_plate" ? "plateRate" : "fixedFee"],
      message: session.pricingMode === "per_plate" ? "Enter the agreed plate rate." : "Enter the agreed fixed fee.",
    });
  }
});

export const bookingFormSchema = z.object({
  customerName: z.string().trim().min(1, "Enter the customer name.").max(120),
  mobileNumber: z.string().trim().min(10, "Enter a reachable mobile number.").max(16, "Enter a valid mobile number."),
  defaultVenue: z.string().trim().min(1, "Enter the default venue.").max(180),
  vehicleCharges: amountText,
  discount: amountText,
  notes: z.string().max(1000, "Notes must be 1,000 characters or fewer."),
  sessions: z.array(bookingSessionSchema).min(1, "A booking needs at least one meal session."),
});

export type BookingFormValues = z.infer<typeof bookingFormSchema>;
export type BookingSessionValues = BookingFormValues["sessions"][number];

export function createEmptySession(): BookingSessionValues {
  return {
    clientId: crypto.randomUUID(),
    sessionName: "Meal session",
    mealType: "lunch",
    date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    startTime: "12:00",
    endTime: "14:00",
    expectedPlates: 0,
    billablePlates: 0,
    pricingMode: "per_plate",
    plateRate: "",
    fixedFee: "",
    menuRows: [{ item: "" }],
  };
}

export function createBookingDefaults(): BookingFormValues {
  return {
    customerName: "",
    mobileNumber: "",
    defaultVenue: "",
    vehicleCharges: "0.00",
    discount: "0.00",
    notes: "",
    sessions: [createEmptySession()],
  };
}
