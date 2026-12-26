import { BookingForm } from "@/features/bookings/booking-form";
import { requireOwner } from "@/lib/auth/owner";

export default async function NewBookingPage() {
  const { user } = await requireOwner();
  return <BookingForm identityKey={user.id} />;
}
