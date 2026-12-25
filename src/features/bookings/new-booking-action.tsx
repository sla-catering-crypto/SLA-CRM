"use client";

import Link from "next/link";
import { Button } from "@carbon/react";
import { Add } from "@carbon/icons-react";

export function NewBookingAction() {
  return <Button as={Link} href="/bookings/new" renderIcon={Add}>New booking</Button>;
}
