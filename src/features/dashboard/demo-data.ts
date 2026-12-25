export const demoSummary = [
  { label: "Monthly revenue", value: "245000.00", detail: "Completed service sessions" },
  { label: "Payments received", value: "190000.00", detail: "Cash received in this demo month" },
  { label: "Outstanding payments", value: "55000.00", detail: "Demonstration balance" },
  { label: "Monthly expenses", value: "66500.00", detail: "Illustrative expense total" },
  { label: "Upcoming events", value: "8", detail: "Demonstration count" },
  { label: "Pending staff salaries", value: "12500.00", detail: "Demonstration amount" },
] as const;

export const demoEvents = [
  { id: "event-1", event: "Lakshmi function · breakfast", when: "09:00 AM", venue: "Demo venue, Vijayawada", status: "Scheduled" },
  { id: "event-2", event: "Family gathering · lunch", when: "12:30 PM", venue: "Demo venue, Guntur", status: "In progress" },
  { id: "event-3", event: "Wedding reception · dinner", when: "07:00 PM", venue: "Demo venue, Tenali", status: "Scheduled" },
] as const;

export const demoUpcoming = [
  { id: "upcoming-1", event: "Wedding · breakfast and lunch", date: "2026-12-28", count: "2 meal sessions" },
  { id: "upcoming-2", event: "Outside Vanta · dinner", date: "2026-12-30", count: "1 meal session" },
] as const;

export const demoPayments = [
  { id: "payment-1", customer: "Synthetic demonstration customer with an intentionally long family name", event: "Wedding · two days", amount: "123456789012.34", due: "2026-12-27" },
  { id: "payment-2", customer: "Demo customer B", event: "Family function", amount: "12000.00", due: "2026-12-29" },
] as const;

export const demoExpenses = [
  { id: "expense-1", shop: "Demo vegetables shop", date: "2026-12-25", amount: "4800.00", status: "Unallocated" },
  { id: "expense-2", shop: "Demo provisions shop", date: "2026-12-24", amount: "7250.00", status: "Recorded" },
] as const;
