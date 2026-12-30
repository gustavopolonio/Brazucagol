import type { FormEvent } from "react";

import { AdminField } from "@/components/admin/AdminField";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MAX_ADMIN_SEARCH_LENGTH } from "@/lib/admin-chat-api";

export function AdminSearchForm({
  hint,
  isDisabled,
  isSubmitDisabled = false,
  label,
  onChange,
  onSubmit,
  value,
}: Readonly<{
  hint?: string;
  isDisabled: boolean;
  isSubmitDisabled?: boolean;
  label: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  value: string;
}>) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form noValidate onSubmit={handleSubmit}>
      <AdminField hint={hint} label={label}>
        {(inputProps) => (
          <div className="flex gap-2">
            <Input
              {...inputProps}
              autoComplete="off"
              className={`${inputProps.className} min-w-0 flex-1`}
              disabled={isDisabled}
              maxLength={MAX_ADMIN_SEARCH_LENGTH}
              onChange={(event) => onChange(event.target.value)}
              type="search"
              value={value}
            />
            <Button
              className="shrink-0 rounded-full px-5 py-2.5 text-sm font-black"
              disabled={isDisabled || isSubmitDisabled}
              type="submit"
              variant="primary"
            >
              Buscar
            </Button>
          </div>
        )}
      </AdminField>
    </form>
  );
}
