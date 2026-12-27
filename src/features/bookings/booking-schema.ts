import { z } from "zod";
import Decimal from "decimal.js";
import { SAFE_MEAL_TYPES } from "@/features/drafts/safe-draft";

const amountText = z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter a non-negative amount with up to two decimal places.");
const amountOrBlank = amountText.or(z.literal(""));
const timeText = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time.");
const serviceDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a service date.").refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}, "Choose a real calendar date.");
const indianMobile = z.string().trim().max(20).refine((value) => {
  const digits = value.replace(/\D/g, "");
  const normalized = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(normalized);
}, "Enter a valid Indian mobile number, with or without +91.");

const paymentMethod = z.enum(["", "cash", "upi", "bank_transfer"]);
const paymentDate = serviceDate;
const positiveAmount = amountText.refine((value) => new Decimal(value).greaterThan(0), "Enter an amount greater than zero.");
const receivingAccountId = z.string().uuid();
const paymentReference = z.string().trim().max(120);
const paymentMetadata = z.object({
  date: paymentDate,
  time: timeText,
  senderName: z.string().trim().max(120),
  proofPath: z.string().max(500),
  notes: z.string().max(1000),
});

export const paymentDetailsSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none"), amount: amountText, selectedMethod: paymentMethod })
    .refine((value) => new Decimal(value.amount).isZero(), { path: ["amount"], message: "Payment details are required for an amount above zero." }),
  z.object({ kind: z.literal("cash"), amount: positiveAmount, accountId: receivingAccountId, reference: paymentReference, ...paymentMetadata.shape }),
  z.object({ kind: z.literal("upi"), amount: positiveAmount, accountId: receivingAccountId, upiAccountId: receivingAccountId, reference: paymentReference.min(1, "Enter the UPI transaction ID or UTR."), ...paymentMetadata.shape }),
  z.object({ kind: z.literal("bank_transfer"), amount: positiveAmount, accountId: receivingAccountId, transferMethod: z.enum(["neft", "rtgs", "imps", "internal_bank_transfer", "other"]), reference: paymentReference.min(1, "Enter the transfer reference or UTR."), ...paymentMetadata.shape }),
]);

const draftSessionSchema = z.object({
  clientId: z.string().uuid(),
  sessionName: z.string().trim().max(80),
  mealType: z.enum(SAFE_MEAL_TYPES),
  date: z.string().max(10),
  startTime: z.string().max(5),
  endTime: z.string().max(5),
  expectedPlates: z.number().int().min(0).max(1_000_000),
  billablePlates: z.number().int().min(0).max(1_000_000),
  servedPlates: z.number().int().min(0).max(1_000_000),
  pricingMode: z.enum(["per_plate", "fixed_fee"]),
  plateRate: amountOrBlank,
  fixedFee: amountOrBlank,
  menuPending: z.boolean(),
  menuRows: z.array(z.object({
    item: z.string().trim().max(120),
    foodType: z.enum(["vegetarian", "non_vegetarian"]),
    category: z.string().trim().max(60),
    notes: z.string().max(500),
  })).max(50),
});

export const bookingDraftSchema = z.object({
  bookingType: z.enum(["regular", "outside_vanta"]),
  customerId: z.string().uuid().or(z.literal("")),
  customerName: z.string().trim().max(120),
  mobileNumber: z.string().trim().max(20),
  alternateMobile: z.string().trim().max(20),
  customerAddress: z.string().max(1000),
  defaultVenue: z.string().trim().max(180),
  cookingLocation: z.string().trim().max(240),
  ingredientsSuppliedBy: z.enum(["customer", "sla", "both"]),
  specialInstructions: z.string().max(4000),
  functionType: z.string().trim().max(100),
  locationUrl: z.string().trim().max(2048),
  vehicleCharges: amountOrBlank,
  additionalCharges: amountOrBlank,
  discountType: z.enum(["fixed", "percentage"]),
  discount: amountOrBlank,
  advanceAmount: amountOrBlank,
  paymentMethod: z.enum(["", "cash", "upi", "bank_transfer"]),
  receivingAccountId: z.string().uuid().or(z.literal("")),
  upiAccountId: z.string().uuid().or(z.literal("")),
  paymentDate: z.string().max(10),
  paymentTime: z.string().max(5),
  paymentReference: z.string().trim().max(120),
  paymentSenderName: z.string().trim().max(120),
  transferMethod: z.enum(["", "neft", "rtgs", "imps", "internal_bank_transfer", "other"]),
  paymentProofPath: z.string().max(500),
  paymentNotes: z.string().max(1000),
  notes: z.string().max(1000),
  sessions: z.array(draftSessionSchema).max(20),
}).superRefine((values, context) => {
  if (values.discount !== "" && values.discountType === "percentage" && new Decimal(values.discount).greaterThan(100)) {
    context.addIssue({ code: "custom", path: ["discount"], message: "Percentage discounts must be between 0 and 100." });
  }
});

export const bookingFormSchema = bookingDraftSchema.superRefine((values, context) => {
  if (!values.customerName) context.addIssue({ code: "custom", path: ["customerName"], message: "Enter the customer name." });
  if (!indianMobile.safeParse(values.mobileNumber).success) context.addIssue({ code: "custom", path: ["mobileNumber"], message: "Enter a valid Indian mobile number, with or without +91." });
  if (values.alternateMobile !== "" && !indianMobile.safeParse(values.alternateMobile).success) {
    context.addIssue({ code: "custom", path: ["alternateMobile"], message: "Enter a valid alternate mobile number." });
  }
  if (!values.defaultVenue) context.addIssue({ code: "custom", path: ["defaultVenue"], message: "Enter the default venue." });
  if (values.bookingType === "outside_vanta" && !values.cookingLocation.trim()) {
    context.addIssue({ code: "custom", path: ["cookingLocation"], message: "Enter the cooking location." });
  }
  if (!values.functionType) context.addIssue({ code: "custom", path: ["functionType"], message: "Choose a function type." });
  if (values.locationUrl !== "" && !/^https:\/\//i.test(values.locationUrl)) {
    context.addIssue({ code: "custom", path: ["locationUrl"], message: "Use an HTTPS map link." });
  }
  for (const field of ["vehicleCharges", "additionalCharges", "discount", "advanceAmount"] as const) {
    if (!amountText.safeParse(values[field]).success) context.addIssue({ code: "custom", path: [field], message: "Enter a non-negative amount with up to two decimal places." });
  }
  if (values.sessions.length === 0) context.addIssue({ code: "custom", path: ["sessions"], message: "A booking needs at least one meal session." });
  values.sessions.forEach((session, index) => {
    if (!session.sessionName) context.addIssue({ code: "custom", path: ["sessions", index, "sessionName"], message: "Enter a session name." });
    if (!serviceDate.safeParse(session.date).success) context.addIssue({ code: "custom", path: ["sessions", index, "date"], message: "Choose a valid service date." });
    if (!timeText.safeParse(session.startTime).success) context.addIssue({ code: "custom", path: ["sessions", index, "startTime"], message: "Enter a valid start time." });
    if (!timeText.safeParse(session.endTime).success) context.addIssue({ code: "custom", path: ["sessions", index, "endTime"], message: "Enter a valid end time." });
    if (session.startTime === session.endTime) context.addIssue({ code: "custom", path: ["sessions", index, "endTime"], message: "Start and end times cannot be the same." });
    const activePrice = session.pricingMode === "per_plate" ? session.plateRate : session.fixedFee;
    if (!amountText.safeParse(activePrice).success) context.addIssue({ code: "custom", path: ["sessions", index, session.pricingMode === "per_plate" ? "plateRate" : "fixedFee"], message: session.pricingMode === "per_plate" ? "Enter the agreed plate rate." : "Enter the agreed fixed fee." });
    if (!session.menuPending && (session.menuRows.length === 0 || session.menuRows.some((row) => row.item.length === 0 || row.category.length === 0))) {
      context.addIssue({ code: "custom", path: ["sessions", index, "menuRows"], message: "Add menu items or mark the menu as pending." });
    }
  });
  const amountIsZero = new Decimal(values.advanceAmount || "0").isZero();
  const paymentDetails = amountIsZero
    ? paymentDetailsSchema.safeParse({ kind: "none", amount: values.advanceAmount || "0", selectedMethod: values.paymentMethod })
    : paymentDetailsSchema.safeParse({
      kind: values.paymentMethod,
      amount: values.advanceAmount,
      accountId: values.receivingAccountId,
      upiAccountId: values.upiAccountId,
      transferMethod: values.transferMethod,
      reference: values.paymentReference,
      date: values.paymentDate,
      time: values.paymentTime,
      senderName: values.paymentSenderName,
      proofPath: values.paymentProofPath,
      notes: values.paymentNotes,
    });
  if (!paymentDetails.success) {
    for (const issue of paymentDetails.error.issues) {
      const field = issue.path[0];
      const target = field === "accountId" ? "receivingAccountId"
        : field === "date" ? "paymentDate"
          : field === "time" ? "paymentTime"
            : field === "senderName" ? "paymentSenderName"
              : field === "proofPath" ? "paymentProofPath"
                : field === "notes" ? "paymentNotes"
                  : field === "selectedMethod" ? "paymentMethod"
                    : field === "kind" ? "paymentMethod"
                      : field === "transferMethod" ? "transferMethod"
                        : field === "upiAccountId" ? "upiAccountId"
                          : field === "amount" ? "advanceAmount"
                            : field === "reference" ? "paymentReference"
                              : "paymentMethod";
      context.addIssue({ code: "custom", path: [target], message: issue.message });
    }
  }
});

export type BookingDraftValues = z.infer<typeof bookingDraftSchema>;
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
    servedPlates: 0,
    pricingMode: "per_plate",
    plateRate: "",
    fixedFee: "",
    menuPending: false,
    menuRows: [{ item: "", foodType: "vegetarian", category: "other", notes: "" }],
  };
}

export function createBookingDefaults(): BookingFormValues {
  return {
    bookingType: "regular",
    customerId: "",
    customerName: "",
    mobileNumber: "",
    alternateMobile: "",
    customerAddress: "",
    defaultVenue: "",
    cookingLocation: "",
    ingredientsSuppliedBy: "customer",
    specialInstructions: "",
    functionType: "Other",
    locationUrl: "",
    vehicleCharges: "0.00",
    additionalCharges: "0.00",
    discountType: "fixed",
    discount: "0.00",
    advanceAmount: "0.00",
    paymentMethod: "",
    receivingAccountId: "",
    upiAccountId: "",
    paymentDate: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    paymentTime: new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }),
    paymentReference: "",
    paymentSenderName: "",
    transferMethod: "",
    paymentProofPath: "",
    paymentNotes: "",
    notes: "",
    sessions: [createEmptySession()],
  };
}
