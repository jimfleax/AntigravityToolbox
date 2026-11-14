import * as React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../../lib/utils.js';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors select-none',
  {
    variants: {
      variant: {
        default: 'bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc]',
        secondary: 'bg-[#f1f3f4] text-slate-700 border border-[#dadce0]',
        outline: 'border border-[#dadce0] text-slate-600 bg-white',
        success: 'bg-[#e6f4ea] text-[#137333] border border-[#ceead6]',
        warning: 'bg-[#fef7e0] text-[#b06000] border border-[#feefc3]',
        destructive: 'bg-[#fce8e6] text-[#c5221f] border border-[#fad2cf]',
        purple: 'bg-[#f3e8fd] text-[#8430ce] border border-[#e9d5ff]'
      }
    },
    defaultVariants: {
      variant: 'default'
    }
  }
);

export function Badge({ className, variant, ...props }) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
