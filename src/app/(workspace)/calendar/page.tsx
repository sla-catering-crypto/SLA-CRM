import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { requireOwner } from "@/lib/auth/owner";
import { calendarRange, indiaDateKey, isValidBusinessDateKey } from "@/features/calendar/model";
import { getCalendarEvents } from "@/features/calendar/queries";
import { CalendarWorkspace } from "@/features/calendar/workspace";

type CalendarSearchParams = Promise<{ date?: string; view?: string }>;

export default async function CalendarPage({ searchParams }: { searchParams: CalendarSearchParams }) {
  const parameters = await searchParams;
  const date = isValidBusinessDateKey(parameters.date) ? parameters.date : indiaDateKey(new Date());
  const view = parameters.view === "week" || parameters.view === "day" || parameters.view === "agenda" ? parameters.view : "month";
  const range = calendarRange(date, view);
  const { supabase } = await requireOwner();
  const result = await getCalendarEvents(supabase, range);
  return <PageContainer className="calendar-page"><div className="calendar-page__column">
    <PageHeader title="Calendar" current="Calendar" description="Meal sessions and Outside Vanta assignments in India business time." />
    {result.error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Calendar data is unavailable" subtitle="Check hosted migration and owner RLS status, then refresh." /> : null}
    <CalendarWorkspace events={result.events} initialDate={date} initialView={view} loadError={result.error} />
  </div></PageContainer>;
}
