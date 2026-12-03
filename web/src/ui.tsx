import { Bot, Check, LoaderCircle, Radio, TriangleAlert, User } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { t } from "./i18n.ts";

export type BadgeKind = "live" | "connecting" | "offline" | "agent" | "you" | "done";

const BADGE_ICON = { live: Radio, connecting: LoaderCircle, offline: TriangleAlert, agent: Bot, you: User, done: Check } as const;
const BADGE_LABEL: Record<BadgeKind, string> = { live: t.live, connecting: t.connecting, offline: t.offline, agent: t.agent, you: t.you, done: t.done };

export function Badge({ kind, label }: { kind: BadgeKind; label?: string }) {
  const Icon = BADGE_ICON[kind];
  return (
    <span className={`badge badge-${kind}`}>
      <Icon size={12} strokeWidth={2} className={kind === "connecting" ? "spin" : undefined} />
      {label ?? BADGE_LABEL[kind]}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "ghost" | "secondary" | "primary"; label: string };

export function IconButton({ variant = "ghost", label, className, children, ...rest }: IconButtonProps) {
  return (
    <button type="button" aria-label={label} title={label} className={`icon-button icon-button-${variant} ${className ?? ""}`} {...rest}>
      {children}
    </button>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "md" | "sm" };

export function Button({ variant = "secondary", size = "md", className, children, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`button button-${variant} button-${size} ${className ?? ""}`} {...rest}>
      {children}
    </button>
  );
}

/** The Cutloom mark: three staggered bars, like clips on a timeline. */
export function BrandMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden className="brand-mark">
      <rect width="20" height="20" rx="5" fill="var(--accent-default)" />
      <rect x="4" y="5" width="7" height="3" rx="1.5" fill="#fff" />
      <rect x="9" y="9" width="7" height="3" rx="1.5" fill="#fff" fillOpacity=".7" />
      <rect x="5" y="13" width="9" height="3" rx="1.5" fill="#fff" fillOpacity=".45" />
    </svg>
  );
}
