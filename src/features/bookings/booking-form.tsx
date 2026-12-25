"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFieldArray, useForm, useWatch, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Accordion,
  AccordionItem,
  Button,
  Checkbox,
  InlineNotification,
  Select,
  SelectItem,
  TextArea,
  TextInput,
} from "@carbon/react";
import { Add, TrashCan } from "@carbon/icons-react";
import { ConfirmationModal } from "@/components/confirmation-modal";
import { DraftRecoveryNotification } from "@/components/draft-recovery-notification";
import { FormSection, PageContainer, PageHeader } from "@/components/page-layout";
import { deleteSafeDraft, readSafeDraft, saveSafeDraft } from "@/features/drafts/indexed-db";
import { PHASE_ONE_DEMO_IDENTITY, type SafeDraftSession } from "@/features/drafts/safe-draft";
import { bookingFormSchema, createBookingDefaults, createEmptySession, type BookingFormValues, type BookingSessionValues } from "./booking-schema";

type DraftState = "none" | "available" | "saved" | "error" | "storage-denied";

const draftOptInKey = "sla-crm.safe-draft-opt-in.v1";
const demoDraftsAvailable = process.env.NODE_ENV === "development";
const subscribeToHydration = () => () => undefined;

function FieldError({ message, id }: Readonly<{ message?: string; id: string }>) {
  return message ? <div className="field-error" id={id} role="alert">{message}</div> : null;
}

function inputError(errors: FieldErrors<BookingFormValues>, name: keyof BookingFormValues): string | undefined {
  const error = errors[name];
  return error && "message" in error && typeof error.message === "string" ? error.message : undefined;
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
}

function SessionFields({ control, register, index, fieldId, errors, open, onToggle, onRemove }: SessionFieldsProps) {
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
          <TextInput id={`${fieldId}-expected-plates`} type="number" min={0} step={1} labelText="Expected plates" {...register(`${name}.expectedPlates`, { valueAsNumber: true })} invalid={Boolean(sessionErrors?.expectedPlates)} invalidText={sessionErrors?.expectedPlates?.message} />
          <TextInput id={`${fieldId}-billable-plates`} type="number" min={0} step={1} labelText="Billable plates" {...register(`${name}.billablePlates`, { valueAsNumber: true })} invalid={Boolean(sessionErrors?.billablePlates)} invalidText={sessionErrors?.billablePlates?.message} />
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
          <div className="menu-editor__heading"><h3>Menu items</h3><Button kind="tertiary" size="sm" renderIcon={Add} onClick={() => menuFields.append({ item: "" })}>Add menu item</Button></div>
          {menuFields.fields.map((menuField, menuIndex) => (
            <div className="menu-editor__row" key={menuField.id}>
              <TextInput id={`${fieldId}-menu-${menuField.id}`} labelText={`Menu item ${menuIndex + 1}`} {...register(`${menuName}.${menuIndex}.item`)} />
              <Button type="button" kind="ghost" hasIconOnly renderIcon={TrashCan} iconDescription={`Remove menu item ${menuIndex + 1}`} onClick={() => menuFields.remove(menuIndex)} />
            </div>
          ))}
          {sessionErrors?.menuRows?.root?.message ? <FieldError id={`${fieldId}-menu-error`} message={sessionErrors.menuRows.root.message} /> : null}
        </div>
      </AccordionItem>
    </Accordion>
    <div className="booking-session__actions"><Button type="button" kind="danger--tertiary" size="sm" renderIcon={TrashCan} onClick={onRemove}>Remove session</Button></div>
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

export function BookingForm() {
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const { register, control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<BookingFormValues>({
    resolver: zodResolver(bookingFormSchema),
    defaultValues: createBookingDefaults(),
    mode: "onSubmit",
  });
  const sessionArray = useFieldArray({ control, name: "sessions" });
  const watchedSessions = useWatch({ control, name: "sessions" });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pendingRemoval, setPendingRemoval] = useState<number | null>(null);
  const [draftEnabled, setDraftEnabled] = useState(false);
  const [draftState, setDraftState] = useState<DraftState>("none");
  const [draftChecked, setDraftChecked] = useState(!demoDraftsAvailable);
  const [prototypeValidated, setPrototypeValidated] = useState(false);
  const [draftOptInSupported, setDraftOptInSupported] = useState(demoDraftsAvailable);
  const sessionCounter = useRef(0);

  useEffect(() => {
    if (!demoDraftsAvailable) return;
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
  }, []);

  useEffect(() => {
    if (!draftEnabled || !draftChecked || !demoDraftsAvailable) return;
    let cancelled = false;
    readSafeDraft(PHASE_ONE_DEMO_IDENTITY)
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
  }, [draftEnabled, draftChecked]);

  useEffect(() => {
    if (!draftEnabled || !draftChecked || draftState === "available" || !demoDraftsAvailable || !watchedSessions) return;
    const timer = window.setTimeout(() => {
      saveSafeDraft(PHASE_ONE_DEMO_IDENTITY, watchedSessions)
        .then(() => setDraftState("saved"))
        .catch(() => setDraftState("storage-denied"));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [draftEnabled, draftChecked, draftState, watchedSessions]);

  const addSession = () => {
    const session = createEmptySession();
    sessionCounter.current += 1;
    session.sessionName = `Meal session ${sessionCounter.current + sessionArray.fields.length}`;
    sessionArray.append(session);
  };

  const restoreDraft = async () => {
    try {
      const record = await readSafeDraft(PHASE_ONE_DEMO_IDENTITY);
      if (!record) {
        setDraftState("none");
        return;
      }
      const safeSessions = record.sessions.map(toRestoredSession);
      const defaults = createBookingDefaults();
      reset({ ...defaults, sessions: safeSessions }, { keepDefaultValues: true });
      setExpanded(Object.fromEntries(sessionArray.fields.map((field) => [field.id, true])));
      setDraftState("none");
    } catch {
      setDraftState("storage-denied");
    }
  };

  const discardDraft = async () => {
    try {
      await deleteSafeDraft(PHASE_ONE_DEMO_IDENTITY);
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
      if (!enabled) void deleteSafeDraft(PHASE_ONE_DEMO_IDENTITY).catch(() => setDraftState("storage-denied"));
    } catch {
      setDraftEnabled(false);
      setDraftOptInSupported(false);
      setDraftState("storage-denied");
    }
  };

  const submitPrototype = handleSubmit(() => setPrototypeValidated(true));
  const customerNameError = inputError(errors, "customerName");
  const mobileError = inputError(errors, "mobileNumber");
  const venueError = inputError(errors, "defaultVenue");

  if (!hydrated) return <PageContainer className="booking-page"><div className="booking-page__column" aria-busy="true"><PageHeader title="New catering booking" current="New booking" description="Loading booking form" /><div className="booking-form-skeleton" /></div></PageContainer>;

  return <PageContainer className="booking-page">
    <div className="booking-page__column">
      <PageHeader title="New catering booking" current="New booking" description="UI prototype for one booking with independently scheduled meal sessions. No booking is stored or sent." />
      <InlineNotification kind="info" lowContrast hideCloseButton title="Demonstration form only" subtitle="Use synthetic details. Validation is for the interface prototype; no customer record, quote or financial posting is created." />
      <DraftRecoveryNotification state={draftState} onRestore={() => void restoreDraft()} onDiscard={() => void discardDraft()} />

      <form onSubmit={(event) => { event.preventDefault(); setPrototypeValidated(false); void submitPrototype(event); }} noValidate>
        <FormSection title="Booking details" description="These booking-level details are not copied into any meal session.">
          <div className="booking-fields">
            <TextInput id="customer-name" labelText="Customer name" autoComplete="off" {...register("customerName")} invalid={Boolean(customerNameError)} invalidText={customerNameError} />
            <TextInput id="customer-mobile" labelText="Mobile number" type="tel" inputMode="tel" autoComplete="off" {...register("mobileNumber")} invalid={Boolean(mobileError)} invalidText={mobileError} />
            <TextInput id="default-venue" labelText="Default venue" autoComplete="off" {...register("defaultVenue")} invalid={Boolean(venueError)} invalidText={venueError} />
            <TextInput id="vehicle-charges" labelText="Shared vehicle charges (INR)" inputMode="decimal" {...register("vehicleCharges")} invalid={Boolean(errors.vehicleCharges)} invalidText={errors.vehicleCharges?.message} />
            <TextInput id="booking-discount" labelText="Shared discount (INR)" inputMode="decimal" {...register("discount")} invalid={Boolean(errors.discount)} invalidText={errors.discount?.message} />
          </div>
          <TextArea id="booking-notes" labelText="Notes" rows={3} {...register("notes")} invalid={Boolean(errors.notes)} invalidText={errors.notes?.message} />
        </FormSection>

        <FormSection title="Meal sessions" description="Each session owns its date, time, meal, counts, pricing mode and menu.">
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
            />)}
          </div>
          <Button type="button" kind="tertiary" renderIcon={Add} onClick={addSession}>Add meal session</Button>
        </FormSection>

        <FormSection title="Safe local recovery" description="Recovery is opt-in and limited to the synthetic development identity on this device.">
          <Checkbox
            id="draft-opt-in"
            labelText="Allow safe session details to be saved on this trusted demo device"
            checked={draftEnabled}
            disabled={!draftOptInSupported}
            onChange={(_event, { checked }) => setOptIn(checked)}
          />
          <p className="sensitive-warning">{isDirty ? "Unsaved contact and other sensitive fields remain only in this tab. " : ""}Names, mobile numbers, venues, notes, menus, prices, staff, payments and attachments are never included in a local draft. Re-enter those fields after recovery.</p>
          {!demoDraftsAvailable ? <InlineNotification kind="info" lowContrast hideCloseButton title="Production draft restore is disabled" subtitle="Authenticated identity isolation is not available until Phase 2." /> : null}
        </FormSection>

        {prototypeValidated ? <InlineNotification kind="success" lowContrast hideCloseButton title="Prototype fields passed validation" subtitle="No booking was saved. This screen has no database or financial write connection." /> : null}
        <div className="booking-form__actions">
          <Button type="submit">Validate prototype (no save)</Button>
          <Button kind="tertiary" type="button" onClick={() => { reset(createBookingDefaults()); setPrototypeValidated(false); }}>Clear form</Button>
        </div>
      </form>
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
    </div>
  </PageContainer>;
}
