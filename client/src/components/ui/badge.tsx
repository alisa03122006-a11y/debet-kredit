import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold leading-5 whitespace-nowrap',
  {
    variants: {
      variant: {
        brand: 'bg-brand/10 text-brand',
        success: 'bg-success/12 text-success',
        warning: 'bg-warning/12 text-warning',
        error: 'bg-error/10 text-error',
        muted: 'bg-bg text-muted border border-border',
        debit: 'bg-debit/10 text-debit',
        credit: 'bg-credit/10 text-credit',
      },
    },
    defaultVariants: { variant: 'brand' },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
