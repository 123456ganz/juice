'use client';

import type { ReactNode } from 'react';
import {
  CheckCircle2,
  Info,
  AlertTriangle,
  AlertCircle,
  ExternalLink,
  X,
} from 'lucide-react';
import type { UserNotice } from '@/lib/friendlyErrors';
import { DEPLOYED } from '@/lib/bscOnChain';

interface NoticeBannerProps {
  notice: UserNotice;
  onDismiss?: () => void;
  action?: ReactNode;
  compact?: boolean;
}

const TONE_STYLES = {
  success: {
    wrap: 'border-emerald-400/35 bg-emerald-500/[0.08] text-emerald-100',
    title: 'text-emerald-300',
    hint: 'text-emerald-200/80',
    Icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  info: {
    wrap: 'border-[#F5C400]/35 bg-[#F0B90B]/[0.08] text-zinc-100',
    title: 'text-[#FFE14D]',
    hint: 'text-zinc-300/85',
    Icon: Info,
    iconColor: 'text-[#F5C400]',
  },
  warning: {
    wrap: 'border-amber-400/35 bg-amber-500/[0.08] text-amber-50',
    title: 'text-[#FFE14D]',
    hint: 'text-amber-100/80',
    Icon: AlertTriangle,
    iconColor: 'text-[#F5C400]',
  },
  error: {
    wrap: 'border-rose-400/35 bg-rose-500/[0.09] text-rose-100',
    title: 'text-rose-200',
    hint: 'text-rose-200/80',
    Icon: AlertCircle,
    iconColor: 'text-rose-400',
  },
} as const;

export function NoticeBanner({ notice, onDismiss, action, compact = false }: NoticeBannerProps) {
  const style = TONE_STYLES[notice.tone];
  const Icon = style.Icon;

  return (
    <div
      role={notice.tone === 'error' || notice.tone === 'warning' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-xl border backdrop-blur-md ${
        compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'
      } ${style.wrap}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} />
        <div className="min-w-0 flex-1 space-y-0.5 break-words">
          <div className={`text-xs font-semibold tracking-wide ${style.title}`}>
            {notice.title}
          </div>
          <div className="text-xs leading-relaxed text-zinc-200">{notice.message}</div>
          {notice.hint && (
            <div className={`pt-0.5 text-[11px] leading-relaxed ${style.hint}`}>
              Next step: {notice.hint}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {notice.txHash && (
          <a
            href={`${DEPLOYED.explorerBaseUrl}/tx/${notice.txHash}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 font-mono-num text-[11px] font-medium text-white transition hover:border-[#F5C400]/60 hover:text-[#FFE14D]"
          >
            BSCScan <ExternalLink className="h-3 w-3" />
          </a>
        )}
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="rounded-lg p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
