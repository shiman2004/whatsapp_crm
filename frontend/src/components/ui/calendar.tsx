import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DayPicker } from 'react-day-picker';
import { format, isValid, parse } from 'date-fns';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import 'react-day-picker/style.css';

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

export function Calendar({ className = '', ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays
      className={`p-3 text-slate-900 ${className}`}
      classNames={{
        months: 'flex flex-col space-y-2',
        month: 'space-y-3',
        month_caption: 'flex justify-center pt-1 relative items-center gap-1',
        caption_label: 'text-sm font-semibold text-slate-900 hidden',
        dropdowns: 'flex items-center gap-1.5',
        dropdown:
          'rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-teal-600 focus:outline-none',
        nav: 'flex items-center gap-1',
        button_previous:
          'inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100',
        button_next:
          'inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100',
        month_grid: 'w-full border-collapse',
        weekdays: 'flex',
        weekday: 'w-9 text-center text-[11px] font-semibold text-slate-500 py-1',
        week: 'flex w-full mt-1',
        day: 'h-9 w-9 text-center text-xs p-0 relative rounded-lg hover:bg-teal-50 hover:text-teal-700 transition-colors',
        day_button: 'h-9 w-9 inline-flex items-center justify-center rounded-lg font-medium',
        selected: 'bg-teal-600 text-white hover:bg-teal-700 hover:text-white rounded-lg',
        today: 'border border-teal-500 text-teal-700 font-semibold',
        outside: 'text-slate-300 opacity-60',
        disabled: 'text-slate-300 opacity-40 cursor-not-allowed hover:bg-transparent',
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === 'left' ? (
            <ChevronLeft className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          ),
      }}
      {...props}
    />
  );
}

interface ShadcnDatePickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  className?: string;
  disableFuture?: boolean;
}

export const ShadcnDatePicker: React.FC<ShadcnDatePickerProps> = ({
  value,
  onChange,
  placeholder = 'Select date',
  className = '',
  disableFuture = false,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const parsedDate = value ? parse(value, 'yyyy-MM-dd', new Date()) : undefined;
  const selectedDate = parsedDate && isValid(parsedDate) ? parsedDate : undefined;

  useLayoutEffect(() => {
    if (!open || !containerRef.current) return;
    const updatePos = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const popoverHeight = 340;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openAbove = spaceBelow < popoverHeight && rect.top > popoverHeight;
      setCoords({
        top: openAbove ? Math.max(8, rect.top - popoverHeight - 6) : rect.bottom + 6,
        left: Math.min(Math.max(8, rect.left), window.innerWidth - 310),
      });
    };
    updatePos();
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-2 text-left ${className}`}
      >
        <span className={`whitespace-nowrap truncate ${selectedDate ? 'text-slate-900' : 'text-slate-400'}`}>
          {selectedDate ? format(selectedDate, 'MMM d, yyyy') : placeholder}
        </span>
        <CalendarIcon className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ position: 'fixed', top: coords.top, left: coords.left, zIndex: 9999 }}
            className="rounded-2xl border border-slate-200 bg-white shadow-2xl ring-1 ring-slate-900/10"
          >
            <Calendar
              mode="single"
              selected={selectedDate}
              defaultMonth={selectedDate || new Date(1995, 0, 1)}
              captionLayout="dropdown"
              startMonth={new Date(1920, 0)}
              endMonth={new Date()}
              disabled={disableFuture ? { after: new Date() } : undefined}
              onSelect={(day) => {
                if (day) {
                  onChange(format(day, 'yyyy-MM-dd'));
                  setOpen(false);
                }
              }}
            />
          </div>,
          document.body
        )}
    </div>
  );
};
