"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useFieldArray, useForm, useWatch, type Control, type FieldErrors, type UseFormRegister, type UseFormSetValue } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Accordion,
  AccordionItem,
  Button,
  Checkbox,
  FileUploader,
  InlineNotification,
  Modal,
  Search,
  Select,
  SelectItem,
  Tag,
  TextArea,
  TextInput,
} from "@carbon/react";
import { Add, Copy, TrashCan } from "@carbon/icons-react";
import { ConfirmationModal } from "@/components/confirmation-modal";
import { DraftRecoveryNotification } from "@/components/draft-recovery-notification";
import { FormSection, PageContainer, PageHeader } from "@/components/page-layout";
import { formatINR } from "@/lib/format/india";
import { calculateBookingAmounts, calculateCustomerBalance } from "@/lib/money/booking";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { deleteSafeDraft, readSafeDraft, saveSafeDraft } from "@/features/drafts/indexed-db";
import { acknowledgeBookingScheduleConflicts, confirmBooking, saveBookingDraft, searchBookingCustomers, type BookingCustomerOption, type BookingDraftResult, type BookingFinancialResult } from "./actions";
import { savePaymentAccount, saveUpiPaymentAccount } from "@/features/settings/payment-account-actions";
import type { PaymentAccountInput, UpiPaymentAccountInput } from "@/features/settings/payment-account-schema";
import { type SafeDraftSession } from "@/features/drafts/safe-draft";
import { bookingDraftSchema, bookingFormSchema, createBookingDefaults, createEmptySession, type BookingFormValues, type BookingSessionValues } from "./booking-schema";
import { StaffAssignmentEditor } from "@/features/staff/staff-assignment-editor";
import type { StaffAssignmentDraft } from "@/features/staff/staff-schema";
import type { BusinessPolicy, BusinessPolicyStatus, ReceivingAccount, UpiPaymentAccount } from "@/features/settings/policy-types";

type DraftState = "none" | "available" | "saved" | "error" | "storage-denied";

const subscribeToHydration = () => () => undefined;

function FieldError({ message, id }: Readonly<{ message?: string; id: string }>) {
  return message ? <div className="field-error" id={id} role="alert">{message}</div> : null;
}

function inputError(errors: FieldErrors<BookingFormValues>, name: keyof BookingFormValues): string | undefined {
  const error = errors[name];
  return error && "message" in error && typeof error.message === "string" ? error.message : undefined;
}

async function validPaymentProof(file: File) {
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) return false;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return (file.type === "image/png" && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value))
    || (file.type === "image/jpeg" && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    || (file.type === "image/webp" && bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP");
}

interface SessionFieldsProps {
  control: Control<BookingFormValues>;
  register: UseFormRegister<BookingFormValues>;
  index: number;
  fieldId: string;
  errors: FieldErrors<BookingFormValues>;
  open: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onDuplicateMenu: () => void;
  setValue: UseFormSetValue<BookingFormValues>;
}

function SessionFields({ control, register, index, fieldId, errors, open, onToggle, onRemove, onDuplicate, onDuplicateMenu, setValue }: SessionFieldsProps) {
  const name = `sessions.${index}` as const;
  const session = useWatch({ control, name });
  const menuName = `sessions.${index}.menuRows` as const;
  const menuFields = useFieldArray({ control, name: menuName });
  const sessionErrors = errors.sessions?.[index];

  return <article className="booking-session" data-session-id={fieldId}>
    <Accordion align="start">
      <AccordionItem
        title={`${index + 1}. ${session?.sessionName || "Meal session"}`}
        open={open}
        onHeadingClick={({ isOpen }) => { if (isOpen !== open) onToggle(); }}
      >
        <div className="session-fields">
          <TextInput id={`${fieldId}-session-name`} labelText="Session name" {...register(`${name}.sessionName`)} invalid={Boolean(sessionErrors?.sessionName)} invalidText={sessionErrors?.sessionName?.message} />
          <Select id={`${fieldId}-meal-type`} labelText="Meal type" {...register(`${name}.mealType`)}>
            <SelectItem value="breakfast" text="Breakfast" />
            <SelectItem value="lunch" text="Lunch" />
            <SelectItem value="dinner" text="Dinner" />
            <SelectItem value="tea" text="Tea / snacks" />
            <SelectItem value="other" text="Other" />
          </Select>
          <TextInput id={`${fieldId}-service-date`} type="date" labelText="Service date" {...register(`${name}.date`)} invalid={Boolean(sessionErrors?.date)} invalidText={sessionErrors?.date?.message} />
          <TextInput id={`${fieldId}-start-time`} type="time" labelText="Start time" {...register(`${name}.startTime`)} invalid={Boolean(sessionErrors?.startTime)} invalidText={sessionErrors?.startTime?.message} />
          <TextInput id={`${fieldId}-end-time`} type="time" labelText="End time" {...register(`${name}.endTime`)} invalid={Boolean(sessionErrors?.endTime)} invalidText={sessionErrors?.endTime?.message} />
          <TextInput id={`${fieldId}-expected-plates`} type="number" min={0} step={1} labelText="Expected plates" {...register(`${name}.expectedPlates`, { setValueAs: (value) => value === "" ? 0 : Number(value) })} invalid={Boolean(sessionErrors?.expectedPlates)} invalidText={sessionErrors?.expectedPlates?.message} />
          <TextInput id={`${fieldId}-billable-plates`} type="number" min={0} step={1} labelText="Billable plates" {...register(`${name}.billablePlates`, { setValueAs: (value) => value === "" ? 0 : Number(value) })} invalid={Boolean(sessionErrors?.billablePlates)} invalidText={sessionErrors?.billablePlates?.message} />
          <TextInput id={`${fieldId}-served-plates`} type="number" min={0} step={1} labelText="Served plates" {...register(`${name}.servedPlates`, { setValueAs: (value) => value === "" ? 0 : Number(value) })} invalid={Boolean(sessionErrors?.servedPlates)} invalidText={sessionErrors?.servedPlates?.message} />
          <Select id={`${fieldId}-pricing-mode`} labelText="Pricing mode" {...register(`${name}.pricingMode`)}>
            <SelectItem value="per_plate" text="Per plate" />
            <SelectItem value="fixed_fee" text="Fixed fee" />
          </Select>
          {session?.pricingMode === "per_plate" ? (
            <TextInput id={`${fieldId}-plate-rate`} labelText="Agreed plate rate (INR)" inputMode="decimal" {...register(`${name}.plateRate`)} invalid={Boolean(sessionErrors?.plateRate)} invalidText={sessionErrors?.plateRate?.message} />
          ) : (
            <TextInput id={`${fieldId}-fixed-fee`} labelText="Agreed fixed fee (INR)" inputMode="decimal" {...register(`${name}.fixedFee`)} invalid={Boolean(sessionErrors?.fixedFee)} invalidText={sessionErrors?.fixedFee?.message} />
          )}
        </div>
        <div className="menu-editor">
          <div className="menu-editor__heading"><h3>Menu items</h3></div>
          <Checkbox id={`${fieldId}-menu-pending`} labelText="Menu details pending" checked={Boolean(session?.menuPending)} onChange={(_event, { checked }) => setValue(`${name}.menuPending`, checked, { shouldDirty: true })} />
          <div className="menu-editor__heading"><h4>Menu entries</h4><Button type="button" kind="tertiary" size="sm" disabled={Boolean(session?.menuPending)} onClick={onDuplicateMenu}>Duplicate menu from another session</Button></div>
          {menuFields.fields.map((menuField, menuIndex) => (
            <div className="menu-editor__row" key={menuField.id}>
              <TextInput id={`${fieldId}-menu-${menuField.id}`} labelText={`Dish ${menuIndex + 1}`} {...register(`${menuName}.${menuIndex}.item`)} />
              <Select id={`${fieldId}-food-type-${menuField.id}`} labelText="Food type" {...register(`${menuName}.${menuIndex}.foodType`)}><SelectItem value="vegetarian" text="Vegetarian" /><SelectItem value="non_vegetarian" text="Non-vegetarian" /></Select>
              <Select id={`${fieldId}-menu-category-${menuField.id}`} labelText="Category" {...register(`${menuName}.${menuIndex}.category`)}>{["rice", "curries", "dal", "fry", "chutney", "sambar", "rasam", "breakfast", "starters", "sweets", "desserts", "beverages", "other"].map((category) => <SelectItem key={category} value={category} text={category.replaceAll("_", " ").replace(/^./, (first) => first.toUpperCase())} />)}</Select>
              <TextInput id={`${fieldId}-menu-notes-${menuField.id}`} labelText="Dish notes" {...register(`${menuName}.${menuIndex}.notes`)} />
              <div><Button type="button" kind="ghost" size="sm" disabled={menuIndex === 0} onClick={() => menuFields.move(menuIndex, menuIndex - 1)}>Move up</Button><Button type="button" kind="ghost" size="sm" disabled={menuIndex === menuFields.fields.length - 1} onClick={() => menuFields.move(menuIndex, menuIndex + 1)}>Move down</Button><Button type="button" kind="ghost" hasIconOnly renderIcon={TrashCan} iconDescription={`Remove menu item ${menuIndex + 1}`} onClick={() => menuFields.remove(menuIndex)} /></div>
            </div>
          ))}
          {!session?.menuPending ? <Button type="button" kind="tertiary" size="sm" renderIcon={Add} onClick={() => menuFields.append({ item: "", foodType: "vegetarian", category: "other", notes: "" })}>Add menu item</Button> : null}
          {sessionErrors?.menuRows?.message ? <FieldError id={`${fieldId}-menu-error`} message={sessionErrors.menuRows.message} /> : null}
        </div>
      </AccordionItem>
    </Accordion>
    <div className="booking-session__actions"><Button type="button" kind="tertiary" size="sm" renderIcon={Copy} onClick={onDuplicate}>Duplicate session</Button><Button type="button" kind="danger--tertiary" size="sm" renderIcon={TrashCan} onClick={onRemove}>Remove session</Button></div>
  </article>;
}

function toRestoredSession(session: SafeDraftSession): BookingSessionValues {
  return {
    ...createEmptySession(),
    sessionName: "Restored meal session",
    mealType: session.mealType,
    date: session.date,
    startTime: session.startTime,
    endTime: session.endTime,
    expectedPlates: session.expectedPlates,
    billablePlates: session.billablePlates,
  };
}

export function BookingForm({ identityKey, customerOptions = [], initialCustomerId = "", requestId, bookingId, revision, initialValues, initialStaffAssignments = [], staffAssignmentsLoadError = null, bookingType = "regular", phase4PostingReady = false, quotationIntent = false, policy, policyStatus, policyLoadError, accounts, upiAccounts, accountLoadError }: {
  identityKey: string;
  customerOptions?: BookingCustomerOption[];
  initialCustomerId?: string;
  requestId: string;
  bookingId?: string;
  revision?: number;
  initialValues?: BookingFormValues;
  initialStaffAssignments?: StaffAssignmentDraft[];
  staffAssignmentsLoadError?: string | null;
  bookingType?: "regular" | "outside_vanta";
  phase4PostingReady?: boolean;
  quotationIntent?: boolean;
  policy: BusinessPolicy | null;
  policyStatus: BusinessPolicyStatus | null;
  policyLoadError: string | null;
  accounts: ReceivingAccount[];
  upiAccounts: UpiPaymentAccount[];
  accountLoadError: string | null;
}) {
  const router = useRouter();
  const customerOnLoad = customerOptions.find((customer) => customer.id === initialCustomerId);
  const startingValues = initialValues ?? {
    ...createBookingDefaults(),
    bookingType,
    customerId: customerOnLoad?.id ?? "",
    customerName: customerOnLoad?.fullName ?? "",
    mobileNumber: customerOnLoad?.mobile ?? "",
    alternateMobile: customerOnLoad?.alternateMobile ?? "",
    customerAddress: customerOnLoad?.address ?? "",
  };
  const draftOptInKey = `sla-crm.safe-draft-opt-in.v1.${identityKey}`;
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const { register, control, handleSubmit, reset, getValues, setValue, clearErrors, formState: { errors, isDirty } } = useForm<BookingFormValues>({
    resolver: zodResolver(bookingFormSchema),
    defaultValues: startingValues,
    mode: "onSubmit",
  });
  const sessionArray = useFieldArray({ control, name: "sessions" });
  const watchedSessions = useWatch({ control, name: "sessions" });
  const selectedCustomerId = useWatch({ control, name: "customerId" });
  const watchedVehicleCharge = useWatch({ control, name: "vehicleCharges" });
  const watchedAdditionalCharges = useWatch({ control, name: "additionalCharges" });
  const watchedDiscount = useWatch({ control, name: "discount" });
  const watchedDiscountType = useWatch({ control, name: "discountType" });
  const noDiscount = !watchedDiscount || /^0+(?:\.0+)?$/.test(watchedDiscount);
  const watchedAdvance = useWatch({ control, name: "advanceAmount" });
  const watchedPaymentMethod = useWatch({ control, name: "paymentMethod" });
  const watchedUpiAccountId = useWatch({ control, name: "upiAccountId" });
  const watchedReceivingAccountId = useWatch({ control, name: "receivingAccountId" });
  const watchedPaymentProofPath = useWatch({ control, name: "paymentProofPath" });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pendingRemoval, setPendingRemoval] = useState<number | null>(null);
  const [draftEnabled, setDraftEnabled] = useState(false);
  const [draftState, setDraftState] = useState<DraftState>("none");
  const [draftChecked, setDraftChecked] = useState(false);
  const [saveResult, setSaveResult] = useState<BookingDraftResult | null>(null);
  const submissionInFlight = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [scheduleAck, setScheduleAck] = useState<{ ok: boolean; message: string } | null>(null);
  const [scheduleAckReason, setScheduleAckReason] = useState("");
  const [scheduleAckBusy, setScheduleAckBusy] = useState(false);
  const [staffAssignments, setStaffAssignments] = useState<StaffAssignmentDraft[]>(initialStaffAssignments);
  const [confirmResult, setConfirmResult] = useState<BookingFinancialResult | null>(null);
  const [clearConfirmationOpen, setClearConfirmationOpen] = useState(false);
  const [currentBookingId, setCurrentBookingId] = useState(bookingId);
  const [currentRevision, setCurrentRevision] = useState(revision);
  const [confirmationRequest, setConfirmationRequest] = useState({ id: crypto.randomUUID(), fingerprint: "" });
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [customerMatches, setCustomerMatches] = useState<BookingCustomerOption[]>(customerOptions);
  const [customerSearchBusy, setCustomerSearchBusy] = useState(false);
  const [customerSearchFailed, setCustomerSearchFailed] = useState(false);
  const [draftOptInSupported, setDraftOptInSupported] = useState(true);
  const [quickSetupKind, setQuickSetupKind] = useState<"cash" | "bank" | "upi" | null>(null);
  const [proofNotice, setProofNotice] = useState("");
  const accountOptions = accounts;
  const upiOptions = upiAccounts;
  const [bookingSaveRequest, setBookingSaveRequest] = useState({ id: requestId, fingerprint: "" });
  const sessionCounter = useRef(0);
  const customerSearchSequence = useRef(0);
  const stagedProofPath = useRef<string | null>(null);

  useEffect(() => {
    if (watchedPaymentMethod === "cash" || watchedPaymentMethod === "bank_transfer") {
      const kind = watchedPaymentMethod === "cash" ? "cash" : "bank";
      const matching = accountOptions.filter((account) => account.account_type === kind);
      if (!watchedReceivingAccountId) {
        const defaultAccount = matching.find((account) => account.is_default) ?? (matching.length === 1 ? matching[0] : undefined);
        if (defaultAccount) setValue("receivingAccountId", defaultAccount.id, { shouldDirty: false });
      }
    }
    if (watchedPaymentMethod === "upi") {
      const selected = upiOptions.find((account) => account.id === watchedUpiAccountId);
      const defaultUpi = upiOptions.find((account) => account.is_default);
      if (selected && watchedReceivingAccountId !== selected.bank_account_id) {
        setValue("receivingAccountId", selected.bank_account_id, { shouldDirty: false });
      } else if (!selected && !watchedUpiAccountId && defaultUpi) {
        setValue("upiAccountId", defaultUpi.id, { shouldDirty: false });
        setValue("receivingAccountId", defaultUpi.bank_account_id, { shouldDirty: false });
      }
    }
  }, [accountOptions, setValue, upiOptions, watchedPaymentMethod, watchedReceivingAccountId, watchedUpiAccountId]);

  const uploadPaymentProof = async (file?: File) => {
    if (!file) return;
    if (!await validPaymentProof(file)) {
      setProofNotice("Choose a PNG, JPEG or WebP image no larger than 5 MB.");
      return;
    }
    setProofNotice("Uploading payment screenshot privately…");
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("kind", "proofs");
      const response = await fetch("/api/payment-artifacts", { method: "POST", body });
      const result: unknown = await response.json();
      if (!response.ok || typeof result !== "object" || result === null || !("path" in result) || typeof result.path !== "string") {
        setProofNotice(typeof result === "object" && result !== null && "message" in result && typeof result.message === "string" ? result.message : "Screenshot upload failed. You can retry or continue without a screenshot.");
        return;
      }
      const path = result.path;
      const previous = stagedProofPath.current;
      stagedProofPath.current = path;
      setValue("paymentProofPath", path, { shouldDirty: true });
      if (previous) void createSupabaseBrowserClient().storage.from("payment-artifacts").remove([previous]);
      setProofNotice("Screenshot uploaded. It does not verify the payment by itself.");
    } catch {
      setProofNotice("Screenshot upload failed. You can retry or continue without a screenshot.");
    }
  };

  const discardStagedProof = async () => {
    const path = stagedProofPath.current;
    stagedProofPath.current = null;
    setValue("paymentProofPath", "", { shouldDirty: true });
    if (path) {
      try { await createSupabaseBrowserClient().storage.from("payment-artifacts").remove([path]); } catch { setProofNotice("Screenshot removal is pending private-storage cleanup."); }
    }
    setProofNotice("");
  };

  useEffect(() => {
    const query = customerSearchQuery.trim();
    if (!query) return;
    const sequence = ++customerSearchSequence.current;
    const timer = window.setTimeout(() => {
      setCustomerSearchBusy(true);
      void searchBookingCustomers(query).then((result) => {
        if (sequence !== customerSearchSequence.current) return;
        setCustomerMatches(result.customers);
        setCustomerSearchFailed(!result.ok);
      }).catch(() => {
        if (sequence === customerSearchSequence.current) setCustomerSearchFailed(true);
      }).finally(() => {
        if (sequence === customerSearchSequence.current) setCustomerSearchBusy(false);
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      if (sequence === customerSearchSequence.current) customerSearchSequence.current += 1;
    };
  }, [customerSearchQuery]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const optedIn = window.localStorage.getItem(draftOptInKey) === "yes";
        setDraftEnabled(optedIn);
        setDraftChecked(true);
      } catch {
        setDraftState("storage-denied");
        setDraftChecked(true);
      }
    });
    return () => { cancelled = true; };
  }, [draftOptInKey]);

  useEffect(() => {
    if (!draftEnabled || !draftChecked) return;
    let cancelled = false;
    readSafeDraft(identityKey)
      .then((record) => {
        if (!cancelled && record) setDraftState("available");
      })
      .catch(() => {
        if (!cancelled) setDraftState("storage-denied");
      })
      .finally(() => {
        if (!cancelled) setDraftChecked(true);
      });
    return () => { cancelled = true; };
  }, [draftEnabled, draftChecked, identityKey]);

  useEffect(() => {
    if (!draftEnabled || !draftChecked || draftState === "available" || !watchedSessions) return;
    const timer = window.setTimeout(() => {
      saveSafeDraft(identityKey, watchedSessions)
        .then(() => setDraftState("saved"))
        .catch(() => setDraftState("storage-denied"));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [draftEnabled, draftChecked, draftState, watchedSessions, identityKey]);

  const addSession = () => {
    const session = createEmptySession();
    sessionCounter.current += 1;
    session.sessionName = `Meal session ${sessionCounter.current + sessionArray.fields.length}`;
    sessionArray.append(session);
  };

  const duplicateSession = (index: number) => {
    const copy = structuredClone(getValues(`sessions.${index}`));
    copy.clientId = crypto.randomUUID();
    copy.sessionName = `${copy.sessionName} (copy)`;
    sessionCounter.current += 1;
    sessionArray.insert(index + 1, copy);
  };

  const duplicateMenu = (index: number) => {
    if (sessionArray.fields.length < 2) return;
    const sourceIndex = index === 0 ? 1 : index - 1;
    const source = getValues(`sessions.${sourceIndex}.menuRows`);
    setValue(`sessions.${index}.menuRows`, structuredClone(source), { shouldDirty: true });
    setValue(`sessions.${index}.menuPending`, false, { shouldDirty: true });
  };

  const chooseCustomer = (customerId: string) => {
    const customer = [...customerOptions, ...customerMatches].find((option) => option.id === customerId);
    setValue("customerId", customerId, { shouldDirty: true });
    setCustomerSearchQuery("");
    setCustomerMatches(customerOptions);
    setCustomerSearchBusy(false);
    setCustomerSearchFailed(false);
    if (customer) {
      setValue("customerName", customer.fullName, { shouldDirty: true });
      setValue("mobileNumber", customer.mobile, { shouldDirty: true });
      setValue("alternateMobile", customer.alternateMobile ?? "", { shouldDirty: true });
      setValue("customerAddress", customer.address, { shouldDirty: true });
    } else {
      setValue("customerName", "", { shouldDirty: true });
      setValue("mobileNumber", "", { shouldDirty: true });
      setValue("alternateMobile", "", { shouldDirty: true });
      setValue("customerAddress", "", { shouldDirty: true });
    }
  };

  const submitDraft = async () => {
    if (submissionInFlight.current) return;
    clearErrors();
    const values = getValues();
    const validDraft = bookingDraftSchema.safeParse(values);
    if (!validDraft.success) {
      setSaveResult({ ok: false, message: validDraft.error.issues[0]?.message ?? "Check draft details." });
      return;
    }
    setSaveResult(null);
    setScheduleAck(null);
    setConfirmResult(null);
    submissionInFlight.current = true;
    setSubmitting(true);
    const fingerprint = JSON.stringify({ values, bookingId: currentBookingId ?? null, revision: currentRevision ?? null });
    let requestKey = bookingSaveRequest.id;
    if (bookingSaveRequest.fingerprint !== fingerprint) {
      requestKey = bookingSaveRequest.fingerprint ? crypto.randomUUID() : requestId;
      setBookingSaveRequest({ id: requestKey, fingerprint });
    }
    const phase4Managed = bookingType === "outside_vanta" || initialStaffAssignments.length > 0 || staffAssignments.length > 0;
    const result: BookingDraftResult = await saveBookingDraft(validDraft.data, requestKey, currentBookingId && currentRevision ? { id: currentBookingId, revision: currentRevision } : undefined, staffAssignments, phase4Managed)
      .catch(() => ({ ok: false, message: "The booking draft could not be confirmed. Your entries are retained; check booking history before retrying." }))
      .finally(() => { submissionInFlight.current = false; setSubmitting(false); });
    setSaveResult(result);
    if (result.ok && result.bookingId && result.revision) {
      setCurrentBookingId(result.bookingId);
      setCurrentRevision(result.revision);
    }
  };

  const submitConfirmation = () => {
    if (submissionInFlight.current) return;
    void handleSubmit(async (values) => {
      if (submissionInFlight.current) return;
      submissionInFlight.current = true;
      setSubmitting(true);
      setConfirmResult(null);
      const fingerprint = JSON.stringify({ values, bookingId: currentBookingId ?? null, revision: currentRevision ?? null });
      let requestKey = confirmationRequest.id;
      if (confirmationRequest.fingerprint !== fingerprint) {
        requestKey = crypto.randomUUID();
        setConfirmationRequest({ id: requestKey, fingerprint });
      }
      const phase4Managed = bookingType === "outside_vanta" || initialStaffAssignments.length > 0 || staffAssignments.length > 0;
      const result: BookingFinancialResult = await confirmBooking(values, requestKey, currentBookingId && currentRevision ? { id: currentBookingId, revision: currentRevision } : undefined, staffAssignments, phase4Managed)
      .catch(() => ({ ok: false, message: "Booking confirmation could not be confirmed. Your entries are retained; check booking history before retrying." }))
      .finally(() => { submissionInFlight.current = false; setSubmitting(false); });
      setConfirmResult(result);
      if (result.bookingId && result.draftRevision) {
        setCurrentBookingId(result.bookingId);
        setCurrentRevision(result.draftRevision);
      }
      if (result.ok && result.bookingId) {
        if (!/^0+(?:\.0{1,2})?$/.test(values.advanceAmount)) stagedProofPath.current = null;
        else await discardStagedProof();
        router.push(`${bookingType === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${result.bookingId}?confirmed=1`);
      }
    })();
  };

  const restoreDraft = async () => {
    try {
      const record = await readSafeDraft(identityKey);
      if (!record) {
        setDraftState("none");
        return;
      }
      const safeSessions = record.sessions.map(toRestoredSession);
      const defaults = createBookingDefaults();
      reset({ ...defaults, bookingType, sessions: safeSessions }, { keepDefaultValues: true });
      setExpanded(Object.fromEntries(sessionArray.fields.map((field) => [field.id, true])));
      setDraftState("none");
    } catch {
      setDraftState("storage-denied");
    }
  };

  const discardDraft = async () => {
    try {
      await deleteSafeDraft(identityKey);
      setDraftState("none");
    } catch {
      setDraftState("storage-denied");
    }
  };

  const setOptIn = (enabled: boolean) => {
    setDraftEnabled(enabled);
    setDraftChecked(enabled);
    setDraftState("none");
    try {
      window.localStorage.setItem(draftOptInKey, enabled ? "yes" : "no");
      if (!enabled) void deleteSafeDraft(identityKey).catch(() => setDraftState("storage-denied"));
    } catch {
      setDraftEnabled(false);
      setDraftOptInSupported(false);
      setDraftState("storage-denied");
    }
  };

  const customerNameError = inputError(errors, "customerName");
  const mobileError = inputError(errors, "mobileNumber");
  const venueError = inputError(errors, "defaultVenue");
  const selectedCustomer = [...customerOptions, ...customerMatches].find((customer) => customer.id === selectedCustomerId);
  const visibleCustomerOptions = selectedCustomer && !customerMatches.some((customer) => customer.id === selectedCustomer.id)
    ? [selectedCustomer, ...customerMatches]
    : customerMatches;

  if (!hydrated) return <PageContainer className="booking-page"><div className="booking-page__column" aria-busy="true"><PageHeader title="New catering booking" current="New booking" description="Loading booking form" /><div className="booking-form-skeleton" /></div></PageContainer>;

  let bookingAmounts: ReturnType<typeof calculateBookingAmounts> | null = null;
  let balance = { outstanding: "0.00", credit: "0.00" };
  try {
    bookingAmounts = calculateBookingAmounts({
      sessions: (watchedSessions ?? []).map((session) => ({ id: session.clientId, pricingMode: session.pricingMode, billablePlates: session.billablePlates, plateRate: session.plateRate || "0", fixedFee: session.fixedFee || "0" })),
      vehicleCharge: watchedVehicleCharge || "0", additionalCharges: watchedAdditionalCharges || "0", discount: watchedDiscount || "0", discountType: watchedDiscountType,
    });
    balance = calculateCustomerBalance(bookingAmounts.grandTotal, watchedAdvance || "0.00");
  } catch { bookingAmounts = null; }
  const paidAmount = watchedAdvance && /^\d+(\.\d{1,2})?$/.test(watchedAdvance) ? watchedAdvance : "0.00";
  const hasAdvance = !/^0+(?:\.0{1,2})?$/.test(paidAmount);
  const paymentStatus = balance.credit !== "0.00" ? "Credit" : balance.outstanding === "0.00" && hasAdvance ? "Paid" : !hasAdvance ? "Unpaid" : "Partial";
  const availableAccounts = watchedPaymentMethod === "cash"
    ? accountOptions.filter((account) => account.account_type === "cash")
    : watchedPaymentMethod === "upi" || watchedPaymentMethod === "bank_transfer"
      ? accountOptions.filter((account) => account.account_type === "bank")
      : accountOptions;
  const policyVerified = policyStatus?.verification_status === "verified";
  return <PageContainer className="booking-page">
    <div className="booking-page__column">
      <PageHeader title={bookingType === "outside_vanta" ? (bookingId ? "Edit Outside Vanta event" : "New Outside Vanta event") : (bookingId ? "Edit booking draft" : quotationIntent ? "New quotation draft" : "New catering booking")} current={bookingType === "outside_vanta" ? "Outside Vanta" : (bookingId ? "Edit booking" : quotationIntent ? "New quotation" : "New booking")} description={bookingType === "outside_vanta" ? "Use the shared booking and meal-session workflow for Outside Vanta events." : "Create a customer-linked booking draft with independently scheduled meal sessions."} />
      {quotationIntent && !bookingId ? <InlineNotification kind="info" lowContrast hideCloseButton title="Quotation draft" subtitle="Save this booking draft, then generate the quotation PDF from its details." /> : null}
      {!policyVerified ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Booking confirmation needs a verified policy" subtitle={policyLoadError ?? `Policy status: ${policyStatus?.verification_status?.replaceAll("_", " ") ?? "unavailable"}. ${policyStatus?.missing_configuration.join("; ") ?? "Review Settings → Business Policies."}`} /> : null}
      {staffAssignmentsLoadError ? <InlineNotification kind="error" lowContrast hideCloseButton title="Staff assignments could not be loaded" subtitle={`${staffAssignmentsLoadError} Refresh this page before editing the booking so saved worker-day records are preserved.`} /> : null}
      {bookingType === "outside_vanta" && !phase4PostingReady ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Outside Vanta financial posting is locked" subtitle="Phase 3.14 hosted verification and the Phase 4 posting gate must pass before confirming an event or recording wages." /> : null}
      {!policyVerified ? <p className="policy-resolution-link"><Link href="/settings/business-policies">Review business policy status</Link></p> : null}
      <DraftRecoveryNotification state={draftState} onRestore={() => void restoreDraft()} onDiscard={() => void discardDraft()} />

      <form onSubmit={(event) => { event.preventDefault(); void submitDraft(); }} noValidate>
        <FormSection title="Customer">
          <div className="booking-fields">
            <Search id="booking-customer-search" labelText="Find an existing customer" placeholder="Name, mobile number or customer code" value={customerSearchQuery} onChange={(event) => {
              const value = event.currentTarget.value;
              setCustomerSearchQuery(value);
              if (!value.trim()) {
                setCustomerMatches(customerOptions);
                setCustomerSearchBusy(false);
                setCustomerSearchFailed(false);
              } else {
                setCustomerMatches([]);
                setCustomerSearchBusy(true);
                setCustomerSearchFailed(false);
              }
            }} />
            <Select id="booking-customer" labelText={customerSearchBusy ? "Existing customer (searching)" : "Existing customer"} value={selectedCustomerId ?? ""} onChange={(event) => chooseCustomer(event.currentTarget.value)}><SelectItem value="" text="Create a new customer" />{visibleCustomerOptions.map((customer) => <SelectItem key={customer.id} value={customer.id} text={`${customer.fullName} · ${customer.customerCode} · ${customer.mobile}`} />)}</Select>
            {customerSearchFailed ? <InlineNotification kind="error" lowContrast hideCloseButton title="Customer search unavailable" subtitle="The customer search could not be completed. Check the connection and try again." /> : null}
            <TextInput id="customer-name" labelText="Customer name" autoComplete="off" readOnly={Boolean(selectedCustomerId)} {...register("customerName")} invalid={Boolean(customerNameError)} invalidText={customerNameError} />
            <TextInput id="customer-mobile" labelText="Mobile number" type="tel" inputMode="tel" autoComplete="off" readOnly={Boolean(selectedCustomerId)} {...register("mobileNumber")} invalid={Boolean(mobileError)} invalidText={mobileError} />
            <TextInput id="customer-alternate-mobile" labelText="Alternate mobile number" type="tel" inputMode="tel" readOnly={Boolean(selectedCustomerId)} {...register("alternateMobile")} />
          </div>
          <TextArea id="customer-address" labelText="Customer address" rows={2} readOnly={Boolean(selectedCustomerId)} {...register("customerAddress")} />
        </FormSection>

        <FormSection title="Event details">
          <div className="booking-fields">
            <TextInput id="function-type" labelText="Function type" {...register("functionType")} />
            <TextInput id="default-venue" labelText="Event venue" autoComplete="off" {...register("defaultVenue")} invalid={Boolean(venueError)} invalidText={venueError} />
            {bookingType === "outside_vanta" ? <>
              <TextInput id="cooking-location" labelText="Cooking location" autoComplete="off" {...register("cookingLocation")} invalid={Boolean(errors.cookingLocation)} invalidText={errors.cookingLocation?.message} />
              <Select id="ingredients-supplied-by" labelText="Ingredients supplied by" {...register("ingredientsSuppliedBy")}>
                <SelectItem value="customer" text="Customer" /><SelectItem value="sla" text="SLA" /><SelectItem value="both" text="Both" />
              </Select>
              <TextArea id="special-instructions" labelText="Special instructions" rows={3} {...register("specialInstructions")} />
            </> : null}
            <TextInput id="location-url" labelText="Google Maps link (optional)" type="url" placeholder="https://maps.google.com/…" {...register("locationUrl")} invalid={Boolean(errors.locationUrl)} invalidText={errors.locationUrl?.message} />
          </div>
        </FormSection>

        <FormSection title="Meal sessions">
          {errors.sessions?.message ? <FieldError id="session-list-error" message={errors.sessions.message} /> : null}
          <div className="booking-session-list">
            {sessionArray.fields.map((field, index) => <SessionFields
              key={field.id}
              fieldId={field.id}
              index={index}
              control={control}
              register={register}
              errors={errors}
              open={expanded[field.id] ?? true}
              onToggle={() => setExpanded((previous) => ({ ...previous, [field.id]: !(previous[field.id] ?? true) }))}
              onRemove={() => setPendingRemoval(index)}
              onDuplicate={() => duplicateSession(index)}
              onDuplicateMenu={() => duplicateMenu(index)}
              setValue={setValue}
            />)}
          </div>
          <Button type="button" kind="tertiary" renderIcon={Add} onClick={addSession}>Add meal session</Button>
        </FormSection>

        {bookingType === "outside_vanta" ? <FormSection title="Staff and wages">
          <StaffAssignmentEditor sessions={(watchedSessions ?? []).map((session) => ({ id: session.clientId, name: session.sessionName, date: session.date }))} value={staffAssignments} onChange={setStaffAssignments} />
        </FormSection> : <Accordion className="booking-optional-staff"><AccordionItem title="Optional staff assignments">
          <StaffAssignmentEditor sessions={(watchedSessions ?? []).map((session) => ({ id: session.clientId, name: session.sessionName, date: session.date }))} value={staffAssignments} onChange={setStaffAssignments} />
        </AccordionItem></Accordion>}

        <FormSection title="Charges">
          <div className="booking-fields">
            <TextInput id="vehicle-charges" labelText="Vehicle charge (INR)" inputMode="decimal" {...register("vehicleCharges")} invalid={Boolean(errors.vehicleCharges)} invalidText={errors.vehicleCharges?.message} />
            <TextInput id="additional-charges" labelText="Additional charges (INR)" inputMode="decimal" {...register("additionalCharges")} invalid={Boolean(errors.additionalCharges)} invalidText={errors.additionalCharges?.message} />
            <Select id="booking-discount-type" labelText="Discount type" value={watchedDiscountType === "fixed" && noDiscount ? "none" : watchedDiscountType} onChange={(event) => {
              const value = event.currentTarget.value;
              if (value === "none") {
                setValue("discountType", "fixed", { shouldDirty: true });
                setValue("discount", "0.00", { shouldDirty: true, shouldValidate: true });
              } else if (value === "fixed" || value === "percentage") {
                setValue("discountType", value, { shouldDirty: true, shouldValidate: true });
              }
            }}>
              <SelectItem value="none" text="No discount" />
              <SelectItem value="fixed" text="Fixed amount" disabled={!policy?.fixed_discount_enabled} />
              <SelectItem value="percentage" text="Percentage" disabled={!policy?.percentage_discount_enabled} />
            </Select>
            <TextInput id="booking-discount" labelText={watchedDiscountType === "percentage" ? "Discount percentage" : "Discount amount (INR)"} inputMode="decimal" type="number" min={0} max={watchedDiscountType === "percentage" ? 100 : undefined} step={watchedDiscountType === "percentage" ? 0.01 : 0.01} {...register("discount")} invalid={Boolean(errors.discount)} invalidText={errors.discount?.message} />
          </div>
          <TextArea id="booking-notes" labelText="Notes" rows={3} {...register("notes")} invalid={Boolean(errors.notes)} invalidText={errors.notes?.message} />
        </FormSection>

        <div className="booking-payment-summary-grid">
          <PaymentForm>
            <div className="booking-fields">
              <TextInput id="advance-amount" labelText="Advance amount (INR)" inputMode="decimal" type="number" min={0} step={0.01} {...register("advanceAmount")} invalid={Boolean(errors.advanceAmount)} invalidText={errors.advanceAmount?.message} />
              <PaymentMethodSelector method={watchedPaymentMethod ?? ""} policy={policy} policyVerified={policyVerified} error={errors.paymentMethod?.message} onChange={(method) => {
                setValue("paymentMethod", method, { shouldDirty: true });
                const kind = method === "cash" ? "cash" : method === "upi" || method === "bank_transfer" ? "bank" : null;
                const matching = kind ? accountOptions.filter((account) => account.account_type === kind) : [];
                const defaultUpi = method === "upi" ? upiOptions.find((account) => account.is_default) : undefined;
                const defaultAccount = matching.find((account) => account.is_default) ?? (matching.length === 1 ? matching[0] : undefined);
                setValue("upiAccountId", defaultUpi?.id ?? "", { shouldDirty: true });
                setValue("receivingAccountId", defaultUpi?.bank_account_id ?? defaultAccount?.id ?? "", { shouldDirty: true });
              }} />
            </div>
            {watchedPaymentMethod === "cash" ? <CashPaymentFields accounts={accountOptions} accountId={watchedReceivingAccountId ?? ""} onAccountChange={(id) => setValue("receivingAccountId", id, { shouldDirty: true })} register={register} errors={errors} /> : null}
            {watchedPaymentMethod === "upi" ? <UpiPaymentFields accounts={accountOptions} upiAccounts={upiOptions} selectedUpiId={watchedUpiAccountId ?? ""} register={register} errors={errors} onSelect={(id) => {
              const selected = upiOptions.find((account) => account.id === id);
              setValue("upiAccountId", id, { shouldDirty: true });
              setValue("receivingAccountId", selected?.bank_account_id ?? "", { shouldDirty: true });
            }} proofPath={watchedPaymentProofPath ?? ""} proofNotice={proofNotice} onUpload={uploadPaymentProof} onRemove={() => void discardStagedProof()} /> : null}
            {watchedPaymentMethod === "bank_transfer" ? <BankTransferFields accounts={accountOptions} accountId={watchedReceivingAccountId ?? ""} onAccountChange={(id) => setValue("receivingAccountId", id, { shouldDirty: true })} register={register} errors={errors} proofPath={watchedPaymentProofPath ?? ""} proofNotice={proofNotice} onUpload={uploadPaymentProof} onRemove={() => void discardStagedProof()} /> : null}
            {accountLoadError ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Payment accounts unavailable" subtitle={accountLoadError} /> : null}
            {watchedPaymentMethod === "cash" && !availableAccounts.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="No cash account configured" subtitle="Add a Cash Account to receive this payment." /> : null}
            {watchedPaymentMethod === "bank_transfer" && !availableAccounts.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="No bank account configured" subtitle="Add a Bank Account to receive this payment." /> : null}
            {watchedPaymentMethod === "upi" && !upiOptions.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="No UPI account configured" subtitle={accountOptions.some((account) => account.account_type === "bank") ? "Add a UPI Account linked to an active bank account." : "Add a Bank Account before setting up a UPI ID."} /> : null}
            {watchedPaymentMethod === "cash" && !availableAccounts.length ? <Button type="button" kind="tertiary" onClick={() => setQuickSetupKind("cash")}>Add Cash Account</Button> : null}
            {watchedPaymentMethod === "bank_transfer" && !availableAccounts.length ? <Button type="button" kind="tertiary" onClick={() => setQuickSetupKind("bank")}>Add Bank Account</Button> : null}
            {watchedPaymentMethod === "upi" && !upiOptions.length ? <Button type="button" kind="tertiary" onClick={() => setQuickSetupKind(accountOptions.some((account) => account.account_type === "bank") ? "upi" : "bank")}>{accountOptions.some((account) => account.account_type === "bank") ? "Add UPI Account" : "Add Bank Account"}</Button> : null}
            <InlineNotification kind="info" lowContrast hideCloseButton title="Advance is optional" subtitle="Leave the amount at zero to confirm without recording a payment." />
          </PaymentForm>

          <PaymentSummary amounts={bookingAmounts} status={paymentStatus} received={paidAmount} outstanding={balance.outstanding} credit={balance.credit} discountLabel={watchedDiscountType === "percentage" ? `Discount (${watchedDiscount || "0"}%)` : "Discount"} taxMessage={policy ? "GST is not collected under the current business policy." : "Tax display is unavailable until a business policy is verified."} />
        </div>

        <Accordion className="booking-recovery-details"><AccordionItem title="Safe local recovery (optional)">
          <Checkbox
            id="draft-opt-in"
            labelText="Allow safe session details to be saved on this trusted device"
            checked={draftEnabled}
            disabled={!draftOptInSupported}
            onChange={(_event, { checked }) => setOptIn(checked)}
          />
          <p className="sensitive-warning">{isDirty ? "Unsaved contact and other sensitive fields remain only in this tab. " : ""}Names, mobile numbers, venues, notes, menus, prices, staff, payments and attachments are never included in a local draft. Re-enter those fields after recovery.</p>
        </AccordionItem></Accordion>

        {saveResult ? <><InlineNotification kind={saveResult.ok ? saveResult.conflicts?.length ? "warning" : "success" : "error"} lowContrast hideCloseButton title={saveResult.ok ? saveResult.conflicts?.length ? "Draft saved with schedule overlaps" : "Draft saved" : "Draft not saved"} subtitle={saveResult.message} />{saveResult.conflicts?.map((conflict) => <p key={conflict}>Overlap: {conflict}</p>)}{saveResult.ok && saveResult.conflicts?.length && currentBookingId ? <div className="schedule-acknowledgement">
          <p>Review the conflicting sessions. Acknowledgement applies only to this exact saved schedule; editing it requires a new review.</p>
          <TextInput id="schedule-ack-reason" labelText="Reason for accepting the overlap" value={scheduleAckReason} onChange={(event) => setScheduleAckReason(event.currentTarget.value)} maxLength={1000} />
          <Button type="button" kind="tertiary" disabled={scheduleAckBusy || submitting || scheduleAckReason.trim().length < 3} onClick={async () => {
            setScheduleAckBusy(true);
            try { setScheduleAck(await acknowledgeBookingScheduleConflicts(currentBookingId, scheduleAckReason)); }
            catch { setScheduleAck({ ok: false, message: "The acknowledgement could not be confirmed. Your reason is retained; review the schedule before retrying." }); }
            finally { setScheduleAckBusy(false); }
          }}>{scheduleAckBusy ? "Acknowledging…" : "Acknowledge current overlap"}</Button>
          {scheduleAck ? <InlineNotification kind={scheduleAck.ok ? "success" : "error"} lowContrast hideCloseButton title={scheduleAck.ok ? "Overlap acknowledged" : "Overlap not acknowledged"} subtitle={scheduleAck.message} /> : null}
        </div> : null}{saveResult.ok && saveResult.bookingId ? <p><Link href={`${bookingType === "outside_vanta" ? "/outside-vanta" : "/bookings"}/${saveResult.bookingId}`}>Open {saveResult.bookingCode}</Link></p> : null}</> : null}
        {confirmResult ? <InlineNotification kind={confirmResult.ok ? "success" : "error"} lowContrast hideCloseButton title={confirmResult.ok ? "Booking confirmed" : "Booking not confirmed"} subtitle={confirmResult.message} /> : null}
        <div className="booking-form__actions">
          <Button type="submit" disabled={submitting || Boolean(staffAssignmentsLoadError) || Boolean(saveResult?.ok && !isDirty)}>Save draft</Button>
          <Button kind="tertiary" type="button" disabled={submitting} onClick={() => setClearConfirmationOpen(true)}>Clear form</Button>
          <Button kind="secondary" type="button" disabled={submitting || Boolean(staffAssignmentsLoadError) || !policyVerified || (saveResult?.ok && Boolean(saveResult.conflicts?.length) && !scheduleAck?.ok) || (bookingType === "outside_vanta" && !phase4PostingReady) || (staffAssignments.length > 0 && !phase4PostingReady) || (hasAdvance && (!watchedPaymentMethod || !availableAccounts.length || (watchedPaymentMethod === "upi" && !watchedUpiAccountId)))} onClick={() => { void submitConfirmation(); }}>Confirm booking</Button>
        </div>
      </form>
      {quickSetupKind ? <BookingPaymentAccountDialog kind={quickSetupKind} accounts={accountOptions} upiAccounts={upiOptions} onClose={() => setQuickSetupKind(null)} onSaved={() => { setQuickSetupKind(null); router.refresh(); }} /> : null}
      <ConfirmationModal
        open={pendingRemoval !== null}
        heading="Remove this meal session?"
        body="The session fields will be removed from this unsaved prototype form. This action does not affect any stored booking."
        confirmLabel="Remove session"
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => {
          if (pendingRemoval !== null) sessionArray.remove(pendingRemoval);
          setPendingRemoval(null);
        }}
      />
      <ConfirmationModal
        open={clearConfirmationOpen}
        heading="Clear booking form?"
        body={currentBookingId ? "Unsaved fields will be cleared. The saved booking draft will remain in Bookings." : "Unsaved customer, pricing and payment fields will be cleared. No payment will be recorded."}
        confirmLabel="Clear form"
        onCancel={() => setClearConfirmationOpen(false)}
        onConfirm={() => {
          setClearConfirmationOpen(false);
          if (currentBookingId) router.push(bookingType === "outside_vanta" ? "/outside-vanta/new" : "/bookings/new");
          else { void discardStagedProof(); reset({ ...createBookingDefaults(), bookingType }); setStaffAssignments([]); setSaveResult(null); setConfirmResult(null); }
        }}
      />
    </div>
  </PageContainer>;
}

type PaymentMethod = BookingFormValues["paymentMethod"];

function PaymentForm({ children }: Readonly<{ children: ReactNode }>) {
  return <FormSection title="Payment">{children}</FormSection>;
}

function accountLabel(account: ReceivingAccount) {
  if (account.account_type === "bank") {
    const bank = account.bank_name ?? "Bank";
    const name = account.account_nickname || account.account_name;
    return `${bank} — ${name} — ${account.masked_account_number || "account number hidden"}`;
  }
  return account.account_nickname || account.account_name;
}

function PaymentMethodSelector({ method, policy, policyVerified, error, onChange }: {
  method: PaymentMethod;
  policy: BusinessPolicy | null;
  policyVerified: boolean;
  error?: string;
  onChange: (method: PaymentMethod) => void;
}) {
  return <div>
    <Select id="payment-method" labelText="Payment method" value={method} onChange={(event) => onChange(event.currentTarget.value as PaymentMethod)} invalid={Boolean(error)}>
      <SelectItem value="" text="Choose a method (optional at zero amount)" />
      <SelectItem value="cash" text="Cash" disabled={!policyVerified || !policy?.allowed_payment_methods.includes("cash")} />
      <SelectItem value="upi" text="UPI" disabled={!policyVerified || !policy?.allowed_payment_methods.includes("upi")} />
      <SelectItem value="bank_transfer" text="Bank transfer" disabled={!policyVerified || !policy?.allowed_payment_methods.includes("bank_transfer")} />
    </Select>
    <FieldError id="payment-method-error" message={error} />
  </div>;
}

function ReceivingAccountSelector({ accounts, value, onChange, error }: {
  accounts: ReceivingAccount[];
  value: string;
  onChange?: (accountId: string) => void;
  error?: string;
}) {
  return <div>
    <Select id="receiving-account" labelText="Receiving account" value={value} onChange={(event) => onChange?.(event.currentTarget.value)} invalid={Boolean(error)}>
      <SelectItem value="" text="Choose receiving account" />
      {accounts.map((account) => <SelectItem key={account.id} value={account.id} text={accountLabel(account)} />)}
    </Select>
    <FieldError id="receiving-account-error" message={error} />
  </div>;
}

function CashPaymentFields({ accounts, accountId, onAccountChange, register, errors }: {
  accounts: ReceivingAccount[];
  accountId: string;
  onAccountChange: (accountId: string) => void;
  register: UseFormRegister<BookingFormValues>;
  errors: FieldErrors<BookingFormValues>;
}) {
  return <div className="booking-fields">
    <ReceivingAccountSelector accounts={accounts.filter((account) => account.account_type === "cash")} value={accountId} onChange={onAccountChange} error={errors.receivingAccountId?.message} />
    <TextInput id="cash-payment-date" type="date" labelText="Payment date" {...register("paymentDate")} invalid={Boolean(errors.paymentDate)} invalidText={errors.paymentDate?.message} />
    <TextInput id="cash-payment-time" type="time" labelText="Payment time" {...register("paymentTime")} invalid={Boolean(errors.paymentTime)} invalidText={errors.paymentTime?.message} />
    <TextArea id="cash-payment-notes" labelText="Notes (optional)" rows={2} {...register("paymentNotes")} />
  </div>;
}

function UpiPaymentFields({ accounts, upiAccounts, selectedUpiId, register, errors, onSelect, proofPath, proofNotice, onUpload, onRemove }: {
  accounts: ReceivingAccount[];
  upiAccounts: UpiPaymentAccount[];
  selectedUpiId: string;
  register: UseFormRegister<BookingFormValues>;
  errors: FieldErrors<BookingFormValues>;
  onSelect: (id: string) => void;
  proofPath: string;
  proofNotice: string;
  onUpload: (file?: File) => Promise<void>;
  onRemove: () => void;
}) {
  const selected = upiAccounts.find((account) => account.id === selectedUpiId);
  const linkedBank = accounts.find((account) => account.id === selected?.bank_account_id);
  return <div className="booking-fields">
    <Select id="upi-payment-account" labelText="Receiving UPI ID" value={selectedUpiId} onChange={(event) => onSelect(event.currentTarget.value)} invalid={Boolean(errors.upiAccountId)}>
      <SelectItem value="" text="Choose receiving UPI ID" />
      {upiAccounts.map((account) => <SelectItem key={account.id} value={account.id} text={`${account.display_name} — ${account.upi_id} (${account.application.replaceAll("_", " ")})`} />)}
    </Select>
    <FieldError id="upi-account-error" message={errors.upiAccountId?.message} />
    <TextInput id="upi-linked-bank" labelText="Linked bank account" value={selected && linkedBank ? accountLabel(linkedBank) : "Choose a UPI ID"} readOnly />
    <TextInput id="upi-transaction-reference" labelText="Transaction ID / UTR" {...register("paymentReference")} invalid={Boolean(errors.paymentReference)} invalidText={errors.paymentReference?.message} />
    <TextInput id="upi-sender-name" labelText="Sender name (optional)" {...register("paymentSenderName")} invalid={Boolean(errors.paymentSenderName)} invalidText={errors.paymentSenderName?.message} />
    <TextInput id="upi-payment-date" type="date" labelText="Payment date" {...register("paymentDate")} invalid={Boolean(errors.paymentDate)} invalidText={errors.paymentDate?.message} />
    <TextInput id="upi-payment-time" type="time" labelText="Payment time" {...register("paymentTime")} invalid={Boolean(errors.paymentTime)} invalidText={errors.paymentTime?.message} />
    <PaymentProofUploader path={proofPath} notice={proofNotice} onUpload={onUpload} onRemove={onRemove} />
    <TextArea id="upi-payment-notes" labelText="Notes (optional)" rows={2} {...register("paymentNotes")} />
  </div>;
}

function BankTransferFields({ accounts, accountId, onAccountChange, register, errors, proofPath, proofNotice, onUpload, onRemove }: {
  accounts: ReceivingAccount[];
  accountId: string;
  onAccountChange: (accountId: string) => void;
  register: UseFormRegister<BookingFormValues>;
  errors: FieldErrors<BookingFormValues>;
  proofPath: string;
  proofNotice: string;
  onUpload: (file?: File) => Promise<void>;
  onRemove: () => void;
}) {
  const banks = accounts.filter((account) => account.account_type === "bank");
  const selectedBank = banks.find((account) => account.id === accountId);
  return <div className="booking-fields">
    <ReceivingAccountSelector accounts={banks} value={accountId} onChange={onAccountChange} error={errors.receivingAccountId?.message} />
    <TextInput id="bank-transfer-holder" labelText="Account holder" value={selectedBank?.account_holder_name ?? ""} readOnly />
    <TextInput id="bank-transfer-number" labelText="Account number" value={selectedBank?.masked_account_number ?? ""} readOnly />
    <Select id="bank-transfer-method" labelText="Transfer method" {...register("transferMethod")} invalid={Boolean(errors.transferMethod)} invalidText={errors.transferMethod?.message}>
      <SelectItem value="" text="Choose transfer method" /><SelectItem value="neft" text="NEFT" /><SelectItem value="rtgs" text="RTGS" />
      <SelectItem value="imps" text="IMPS" /><SelectItem value="internal_bank_transfer" text="Internal bank transfer" /><SelectItem value="other" text="Other" />
    </Select>
    <TextInput id="bank-transfer-reference" labelText="Reference number / UTR" {...register("paymentReference")} invalid={Boolean(errors.paymentReference)} invalidText={errors.paymentReference?.message} />
    <TextInput id="bank-transfer-sender-name" labelText="Sender name (optional)" {...register("paymentSenderName")} invalid={Boolean(errors.paymentSenderName)} invalidText={errors.paymentSenderName?.message} />
    <TextInput id="bank-transfer-date" type="date" labelText="Payment date" {...register("paymentDate")} invalid={Boolean(errors.paymentDate)} invalidText={errors.paymentDate?.message} />
    <TextInput id="bank-transfer-time" type="time" labelText="Payment time" {...register("paymentTime")} invalid={Boolean(errors.paymentTime)} invalidText={errors.paymentTime?.message} />
    <PaymentProofUploader path={proofPath} notice={proofNotice} onUpload={onUpload} onRemove={onRemove} />
    <TextArea id="bank-transfer-notes" labelText="Notes (optional)" rows={2} {...register("paymentNotes")} />
  </div>;
}

function PaymentProofUploader({ path, notice, onUpload, onRemove }: {
  path: string;
  notice: string;
  onUpload: (file?: File) => Promise<void>;
  onRemove: () => void;
}) {
  return <div className="payment-proof-uploader">
    <FileUploader accept={["image/png", "image/jpeg", "image/webp"]} buttonLabel="Choose payment screenshot" labelTitle="Payment screenshot (optional)" labelDescription="Private storage · PNG, JPEG or WebP · maximum 5 MB" filenameStatus="complete" maxFileSize={5 * 1024 * 1024} onAddFiles={(_event, content) => { void onUpload(content.addedFiles[0]); }} />
    {path ? <div><p>Screenshot attached privately.</p><Button type="button" kind="ghost" size="sm" onClick={onRemove}>Remove screenshot</Button></div> : null}
    {notice ? <p role="status">{notice}</p> : null}
    <p>A screenshot does not confirm the payment. The payment is posted only after an authorized user confirms.</p>
  </div>;
}

function PaymentSummary({ amounts, status, received, outstanding, credit, discountLabel, taxMessage }: {
  amounts: ReturnType<typeof calculateBookingAmounts> | null;
  status: string;
  received: string;
  outstanding: string;
  credit: string;
  discountLabel: string;
  taxMessage: string;
}) {
  return <aside className="booking-financial-summary" aria-label="Live booking financial summary">
    <div className="booking-financial-summary__heading"><h2>Payment summary</h2><Tag type={status === "Paid" ? "green" : status === "Credit" ? "purple" : status === "Partial" ? "blue" : "warm-gray"}>{status}</Tag></div>
    {amounts ? <dl>
      <div><dt>Food subtotal</dt><dd>{formatINR(amounts.foodSubtotal)}</dd></div>
      <div><dt>Vehicle charge</dt><dd>{formatINR(amounts.vehicleCharge)}</dd></div>
      <div><dt>Additional charges</dt><dd>{formatINR(amounts.additionalCharges)}</dd></div>
      <div><dt>{discountLabel}</dt><dd>−{formatINR(amounts.discount)}</dd></div>
      <div className="booking-financial-summary__total"><dt>Total amount</dt><dd>{formatINR(amounts.grandTotal)}</dd></div>
      <div><dt>Amount received</dt><dd>{formatINR(received)}</dd></div>
      {credit !== "0.00" ? <div><dt>Customer credit</dt><dd>{formatINR(credit)}</dd></div> : <div className="booking-financial-summary__balance"><dt>Balance due</dt><dd>{formatINR(outstanding)}</dd></div>}
    </dl> : <p>Enter valid session prices to calculate the booking amount.</p>}
    <p className="booking-financial-summary__tax">{taxMessage}</p>
  </aside>;
}

function BookingPaymentAccountDialog({ kind, accounts, upiAccounts, onClose, onSaved }: {
  kind: "cash" | "bank" | "upi";
  accounts: ReceivingAccount[];
  upiAccounts: UpiPaymentAccount[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [accountName, setAccountName] = useState("");
  const [nickname, setNickname] = useState("");
  const [holder, setHolder] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirmNumber, setConfirmNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [branch, setBranch] = useState("");
  const [accountKind, setAccountKind] = useState<"savings" | "current">("savings");
  const [upiId, setUpiId] = useState("");
  const [application, setApplication] = useState<UpiPaymentAccountInput["application"]>("other");
  const [mobile, setMobile] = useState("");
  const [linkedBankId, setLinkedBankId] = useState(accounts.find((account) => account.account_type === "bank")?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const defaultForType = kind === "cash" ? accounts.some((account) => account.account_type === "cash" && account.is_default)
    : kind === "bank" ? accounts.some((account) => account.account_type === "bank" && account.is_default)
      : upiAccounts.some((account) => account.is_default);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
    if (kind === "cash" || kind === "bank") {
      const input: PaymentAccountInput = kind === "cash"
        ? { accountType: "cash", accountId: "", accountName, nickname, notes: "", openingBalance: "", openingDate: "", isDefault: !defaultForType }
        : { accountType: "bank", accountId: "", accountName, nickname, notes: "", accountHolderName: holder, bankName, accountNumber, confirmAccountNumber: confirmNumber, ifscCode: ifsc.toUpperCase(), branchName: branch, accountKind, openingBalance: "", openingDate: "", isDefault: !defaultForType };
      const result = await savePaymentAccount(input, crypto.randomUUID());
      setBusy(false);
      if (!result.ok) { setError(result.message); return; }
      onSaved();
      return;
    }
    const input: UpiPaymentAccountInput = {
      id: "", upiId, accountHolderName: holder, application, registeredMobile: mobile,
      bankAccountId: linkedBankId, qrImagePath: "", displayName: nickname || upiId, isDefault: !defaultForType, active: true,
    };
    const result = await saveUpiPaymentAccount(input, crypto.randomUUID());
    setBusy(false);
    if (!result.ok) { setError(result.message); return; }
    onSaved();
    } catch { setError("Account setup could not be confirmed. Your entries are retained; refresh the account list before retrying."); }
    finally { setBusy(false); }
  };
  const bankAccounts = accounts.filter((account) => account.account_type === "bank");
  return <Modal open modalHeading={kind === "cash" ? "Add Cash Account" : kind === "bank" ? "Add Bank Account" : "Add UPI Account"} modalLabel="Receiving account setup" primaryButtonText={busy ? "Saving…" : "Save account"} primaryButtonDisabled={busy || (kind === "upi" && !bankAccounts.length)} secondaryButtonText="Cancel" onRequestClose={onClose} onRequestSubmit={() => void save()}>
    {error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Account not saved" subtitle={error} /> : null}
    {kind === "cash" ? <><TextInput id="quick-cash-name" labelText="Account name" value={accountName} onChange={(event) => setAccountName(event.currentTarget.value)} /><TextInput id="quick-cash-nickname" labelText="Account nickname (optional)" value={nickname} onChange={(event) => setNickname(event.currentTarget.value)} /></> : null}
    {kind === "bank" ? <>
      <TextInput id="quick-bank-account-name" labelText="Account name" value={accountName} onChange={(event) => setAccountName(event.currentTarget.value)} />
      <TextInput id="quick-bank-nickname" labelText="Account nickname (optional)" value={nickname} onChange={(event) => setNickname(event.currentTarget.value)} />
      <TextInput id="quick-bank-holder" labelText="Account holder name" value={holder} onChange={(event) => setHolder(event.currentTarget.value)} />
      <TextInput id="quick-bank-name" labelText="Bank name" value={bankName} onChange={(event) => setBankName(event.currentTarget.value)} />
      <TextInput id="quick-bank-number" labelText="Account number" inputMode="numeric" autoComplete="off" value={accountNumber} onChange={(event) => setAccountNumber(event.currentTarget.value.replace(/\s/g, ""))} />
      <TextInput id="quick-bank-number-confirm" labelText="Confirm account number" inputMode="numeric" autoComplete="off" value={confirmNumber} onChange={(event) => setConfirmNumber(event.currentTarget.value.replace(/\s/g, ""))} />
      <TextInput id="quick-bank-ifsc" labelText="IFSC code" value={ifsc} onChange={(event) => setIfsc(event.currentTarget.value.toUpperCase())} />
      <TextInput id="quick-bank-branch" labelText="Branch name (optional)" value={branch} onChange={(event) => setBranch(event.currentTarget.value)} />
      <Select id="quick-bank-kind" labelText="Account type" value={accountKind} onChange={(event) => setAccountKind(event.currentTarget.value as "savings" | "current")}><SelectItem value="savings" text="Savings" /><SelectItem value="current" text="Current" /></Select>
      <p>Opening balance can be added later from Payment Accounts. No balance is assumed here.</p>
    </> : null}
    {kind === "upi" ? <>
      {!bankAccounts.length ? <InlineNotification kind="warning" lowContrast hideCloseButton title="No bank account configured" subtitle="Add a Bank Account before setting up a UPI ID." /> : null}
      <TextInput id="quick-upi-display" labelText="Display name" value={nickname} onChange={(event) => setNickname(event.currentTarget.value)} />
      <TextInput id="quick-upi-id" labelText="UPI ID / VPA" value={upiId} onChange={(event) => setUpiId(event.currentTarget.value.trim().toLowerCase())} />
      <TextInput id="quick-upi-holder" labelText="Account holder name" value={holder} onChange={(event) => setHolder(event.currentTarget.value)} />
      <Select id="quick-upi-application" labelText="UPI application" value={application} onChange={(event) => setApplication(event.currentTarget.value as UpiPaymentAccountInput["application"])}><SelectItem value="phonepe" text="PhonePe" /><SelectItem value="google_pay" text="Google Pay" /><SelectItem value="paytm" text="Paytm" /><SelectItem value="bhim" text="BHIM" /><SelectItem value="other" text="Other" /></Select>
      <TextInput id="quick-upi-mobile" labelText="Registered mobile (optional)" type="tel" value={mobile} onChange={(event) => setMobile(event.currentTarget.value)} />
      <Select id="quick-upi-bank" labelText="Linked bank account" value={linkedBankId} onChange={(event) => setLinkedBankId(event.currentTarget.value)}><SelectItem value="" text="Choose bank account" />{bankAccounts.map((account) => <SelectItem key={account.id} value={account.id} text={accountLabel(account)} />)}</Select>
      <p>UPI receipts are recorded once against the linked bank account.</p>
    </> : null}
  </Modal>;
}
