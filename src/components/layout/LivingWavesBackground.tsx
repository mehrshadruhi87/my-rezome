import React from "react";

export function LivingWavesBackground() {
  return (
    <div
      data-testid="living-waves-underlay"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[var(--bg-base,var(--site-bg))] transition-colors duration-300"
      style={{
        backgroundColor: "var(--bg-base, var(--site-bg))",
        backgroundImage: `
          radial-gradient(64% 52% at 14% 20%, rgb(var(--accent-rgb) / 0.14), transparent 72%),
          radial-gradient(58% 48% at 86% 68%, rgb(var(--accent-secondary-rgb) / 0.12), transparent 74%),
          radial-gradient(50% 44% at 50% 94%, rgb(var(--accent-rgb) / 0.08), transparent 72%),
          linear-gradient(180deg, var(--bg-base, var(--site-bg)) 0%, var(--bg-surface, var(--site-bg)) 52%, var(--bg-base, var(--site-bg)) 100%)
        `,
      }}
    />
  );
}
