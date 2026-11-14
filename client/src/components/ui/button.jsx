import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '../../lib/utils.js';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/40 disabled:pointer-events-none disabled:opacity-50 select-none cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-[#1a73e8] text-white shadow-xs hover:bg-[#1557b0] active:scale-[0.98]',
        secondary: 'bg-[#f1f3f4] text-slate-700 hover:bg-[#e8eaed] border border-[#dadce0] active:scale-[0.98]',
        outline: 'border border-[#dadce0] bg-white text-slate-700 hover:bg-[#f8f9fa] hover:text-slate-900',
        ghost: 'text-slate-600 hover:bg-[#f1f3f4] hover:text-slate-900',
        destructive: 'bg-[#d93025] text-white hover:bg-[#b3261e] shadow-xs active:scale-[0.98]',
        link: 'text-[#1a73e8] underline-offset-4 hover:underline'
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-md px-3 text-xs',
        lg: 'h-11 rounded-lg px-6 text-base',
        icon: 'h-9 w-9 p-0'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
);

export const Button = React.forwardRef(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, className }))}
      ref={ref}
      {...props}
    />
  );
});
Button.displayName = 'Button';
