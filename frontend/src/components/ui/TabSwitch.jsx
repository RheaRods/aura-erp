import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

/*
 * One dark card holding every option, with the chosen one showing as a light
 * hole cut into it -- the same idea as the sidebar, where the chosen item is
 * a light tab opening out of the dark panel.
 *
 * The hole is a single light element behind the labels. When the choice
 * changes it is told the chosen button's position and width and CSS slides it
 * there, so the hole appears to travel along the card rather than blinking
 * from one option to the next. Everything else stays part of the dark card.
 *
 * It is remeasured when the card resizes, so it still lines up after the
 * window changes or the font finishes loading, and on a narrow screen the
 * card scrolls sideways to bring the chosen option into view.
 *
 * Nothing travels for a viewer who has asked their system for less motion:
 * the hole is still in the right place, it just arrives without moving.
 */
/*
 * Two looks, same behaviour.
 *
 * "dark" is the big card: the chosen option is a light hole cut into it, the
 * way the sidebar marks the open page. "light" is the smaller box used where
 * a tab row sits among other content and should not shout -- a white box with
 * the chosen option in a purple pill, matching the filter rows in Procurement.
 */
const TONES = {
  dark: {
    box: 'bg-ink-900',
    marker: 'bg-page',
    on: 'text-ink-900 font-bold',
    off: 'text-ink-300 font-medium hover:text-white',
    badgeOn: 'bg-iris-600 text-white',
    badgeOff: 'bg-white/10 text-ink-300',
    iconOn: 'bg-gradient-to-br from-iris-500 to-iris-600 text-white',
  },
  light: {
    box: 'rise bg-white',
    marker: 'bg-gradient-to-r from-iris-600 to-iris-500 shadow-[0_3px_12px_rgba(85,70,224,0.35)]',
    on: 'text-white font-bold',
    off: 'text-ink-600 font-medium hover:text-ink-900',
    badgeOn: 'bg-white text-iris-700',
    badgeOff: 'bg-ink-100 text-ink-600',
    iconOn: 'bg-white/20 text-white',
  },
};

export function TabSwitch({ tabs, value, onChange, label, tone = 'dark', className = '' }) {
  const bar = useRef(null);
  const settled = useRef(false);
  const [hole, setHole] = useState(null);

  const measure = useCallback(() => {
    const el = bar.current?.querySelector('[aria-selected="true"]');
    if (!el) return setHole(null);
    setHole({ left: el.offsetLeft, width: el.offsetWidth });
  }, []);

  useLayoutEffect(() => {
    measure();

    // On a narrow screen the card scrolls sideways, so bring the chosen
    // option into view -- but not on the first paint, where scrolling the
    // page to an option the viewer has not touched would be a jolt.
    if (settled.current) {
      const chosen = bar.current?.querySelector('[aria-selected="true"]');
      chosen?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
    settled.current = true;

    const el = bar.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, value, tabs.length]);

  // Left and right arrows move between options, as a tab row should.
  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.value === value);
    if (i < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      onChange(next.value);
    }
  };

  const skin = TONES[tone] || TONES.dark;

  // The sidebar's chosen tab glides on this same curve.
  const GLIDE =
    'motion-safe:transition-[transform,width] motion-safe:duration-[320ms] ' +
    'motion-safe:ease-[cubic-bezier(0.3,0.9,0.3,1)]';

  return (
    <div
      ref={bar}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`no-scrollbar relative flex w-fit gap-1 max-w-full overflow-x-auto rounded-[22px] p-1.5 ${skin.box} ${className}`}
    >
      {hole && (
        <span
          aria-hidden="true"
          className={`absolute left-0 top-1.5 bottom-1.5 rounded-[18px] ${skin.marker} ${GLIDE}`}
          style={{ transform: `translateX(${hole.left}px)`, width: `${hole.width}px` }}
        />
      )}

      {tabs.map((t) => {
        const on = t.value === value;
        const Icon = t.icon;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={`relative z-10 flex shrink-0 items-center gap-2 px-3.5 py-2 rounded-[18px] text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris-400 transition-colors duration-200 ${
              // The chosen one reads as the hole: dark ink on the light cut-out.
              // The rest stay part of the dark card. Same weights as the sidebar.
              on ? skin.on : skin.off
            }`}
          >
            {Icon && (
              <span
                className={`grid place-items-center h-6 shrink-0 overflow-hidden rounded-[8px] motion-safe:transition-[opacity,width] motion-safe:duration-[320ms] ${
                  on
                    ? `opacity-100 w-6 ${skin.iconOn}`
                    : 'opacity-0 w-0'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
              </span>
            )}
            {t.label}
            {t.count != null && (
              <span
                className={`min-w-[1.35rem] px-1 rounded-full text-xs leading-5 text-center tabular-nums transition-colors duration-200 ${
                  on ? skin.badgeOn : skin.badgeOff
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
