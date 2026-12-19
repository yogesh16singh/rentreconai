"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function PendingButton({
  label,
  pendingLabel,
  variant = "default",
  name,
  value,
}: {
  label: string;
  pendingLabel: string;
  variant?: "default" | "moss" | "ghost" | "danger";
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name={name} value={value} variant={variant} disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}
