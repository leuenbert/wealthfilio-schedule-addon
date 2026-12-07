import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
  Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@wealthfolio/ui';
import { type ReactElement, useId } from 'react';
import { useT } from '../i18n';

interface ChoiceProps<T extends string> {
  label: string;
  value: T | '';
  options: { value: T; label: string }[];
  placeholder?: string;
  onChange: (value: T) => void;
}

export function Choice<T extends string>({ label, value, options, placeholder, onChange }: ChoiceProps<T>) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select<string>
        items={options}
        value={value || null}
        onValueChange={(next) => next && onChange(next as T)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

interface FieldProps {
  label: string;
  type?: 'text' | 'number' | 'date' | 'time';
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}

export function Field({ label, type = 'text', value, placeholder, onChange }: FieldProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        {...(type === 'number' ? { min: 0, step: 'any', inputMode: 'decimal' as const } : {})}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

interface ConfirmProps {
  trigger: ReactElement;
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
}

export function Confirm({ trigger, title, description, action, onConfirm }: ConfirmProps) {
  const { t } = useT();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={trigger} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
