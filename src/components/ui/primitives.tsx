import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '../../lib/utils.ts';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
  {
    variants: {
      variant: {
        primary:
          'bg-amber-500 text-[#120d04] hover:bg-amber-400 active:bg-amber-600 shadow-sm',
        secondary:
          'bg-[#192c30] text-[#f3efe6] border border-[#f3efe6]/14 hover:bg-[#223b40]',
        ghost:
          'bg-transparent text-[#d5dcd9] hover:bg-[#f3efe6]/10 hover:text-[#f3efe6]',
        destructive:
          'bg-red-600/90 text-white hover:bg-red-500 active:bg-red-700',
        outline:
          'bg-[#0c171a]/88 text-[#f3efe6] border border-[#f3efe6]/18 hover:border-amber-400/60 hover:bg-[#142529]',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-10 px-4 text-sm',
        lg: 'h-12 px-6 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = 'Button';

export const Panel = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'rounded-xl bg-[#0b1619]/92 border border-[#f3efe6]/14 text-[#f3efe6] shadow-2xl',
      className,
    )}
    {...props}
  />
));
Panel.displayName = 'Panel';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-10 w-full rounded-lg bg-[#122226] border border-[#f3efe6]/16 px-3.5 text-sm text-[#f3efe6] placeholder:text-[#8ea1a5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export function SliderField({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.05,
  displayValue,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  displayValue?: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#c6d3d6] font-medium">{label}</span>
        <span className="font-mono-num text-amber-300">
          {displayValue ?? `${Math.round(value * 100)}%`}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-full accent-amber-500 bg-[#1a2f34] cursor-pointer"
      />
    </div>
  );
}
