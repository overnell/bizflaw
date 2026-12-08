import { useEffect, useRef } from 'react';

/**
 * Custom editorial cursor for fine-pointer devices only:
 * 12px dot at rest -> 72px circle with concise action label over interactive targets,
 * plus subtle magnetic pull on buttons within 40px.
 * Disabled completely on touch devices and prefers-reduced-motion.
 */
export function CustomCursor() {
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const circleRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reducedMotion) return;

    const cursorEl = cursorRef.current;
    const circleEl = circleRef.current;
    const labelEl = labelRef.current;
    if (!cursorEl || !circleEl || !labelEl) return;

    let visible = false;
    let pointerX = -100;
    let pointerY = -100;
    let curX = -100;
    let curY = -100;
    let rafId = 0;
    let magnetizedEl: HTMLElement | null = null;

    const resetMagnet = () => {
      if (magnetizedEl) {
        magnetizedEl.style.transform = '';
        magnetizedEl = null;
      }
    };

    const resolveLabel = (target: HTMLElement | null): string => {
      if (!target) return '';
      const explicit = target.getAttribute('data-cursor');
      if (explicit) return explicit;
      const text = (target.textContent ?? '').trim().toLowerCase();
      if (text.includes('shortlisted') || text === 'saved') return 'Saved';
      if (text.includes('shortlist') || text === 'save') return 'Save';
      if (text.includes('copied')) return 'Copied';
      if (text.includes('copy')) return 'Copy';
      if (text.includes('close')) return 'Close';
      if (text.includes('filter')) return 'Filter';
      if (text.includes('export')) return 'Export';
      if (text.includes('topic')) return 'Topic';
      return 'Open';
    };

    const updateCursorVisuals = (targetEl: Element | null) => {
      const interactive = targetEl?.closest<HTMLElement>(
        'button:not(:disabled), a[href]',
      ) ?? null;

      const onBlueStory = Boolean(targetEl?.closest('[data-story-section]'));
      if (onBlueStory) {
        circleEl.style.backgroundColor = '#FFFFFF';
        circleEl.style.color = '#1F3BFF';
      } else {
        circleEl.style.backgroundColor = '#000000';
        circleEl.style.color = '#FFFFFF';
      }

      if (interactive) {
        circleEl.style.transform = 'scale(1)';
        labelEl.textContent = resolveLabel(interactive);
        labelEl.style.opacity = '1';
      } else {
        circleEl.style.transform = 'scale(0.1667)';
        labelEl.textContent = '';
        labelEl.style.opacity = '0';
      }
    };

    const updateMagnet = (x: number, y: number) => {
      const buttons = document.querySelectorAll<HTMLElement>(
        'button:not(:disabled):not([data-no-magnet])',
      );
      let nearest: HTMLElement | null = null;
      let nearestDist = 40;
      let targetDx = 0;
      let targetDy = 0;

      for (let i = 0; i < buttons.length; i++) {
        const btn = buttons[i];
        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.width > 280 || rect.height > 96) continue;
        if (rect.bottom < -40 || rect.top > window.innerHeight + 40) continue;

        const clampedX = Math.max(rect.left, Math.min(x, rect.right));
        const clampedY = Math.max(rect.top, Math.min(y, rect.bottom));
        const edgeDist = Math.hypot(x - clampedX, y - clampedY);

        if (edgeDist <= 40 && edgeDist < nearestDist) {
          nearestDist = edgeDist;
          nearest = btn;
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const strength = (1 - edgeDist / 40) * 6;
          const distCenter = Math.max(1, Math.hypot(x - cx, y - cy));
          targetDx = ((x - cx) / distCenter) * strength;
          targetDy = ((y - cy) / distCenter) * strength;
        }
      }

      if (magnetizedEl && magnetizedEl !== nearest) {
        magnetizedEl.style.transform = '';
      }

      if (nearest) {
        nearest.style.transform = `translate3d(${targetDx.toFixed(1)}px, ${targetDy.toFixed(1)}px, 0)`;
        magnetizedEl = nearest;
      } else {
        magnetizedEl = null;
      }
    };

    const tick = () => {
      rafId = 0;
      curX += (pointerX - curX) * 0.35;
      curY += (pointerY - curY) * 0.35;
      cursorEl.style.transform = `translate3d(${curX - 36}px, ${curY - 36}px, 0)`;
      if (Math.hypot(pointerX - curX, pointerY - curY) > 0.3 && visible) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || document.hidden) return;
      pointerX = e.clientX;
      pointerY = e.clientY;
      if (!visible) {
        visible = true;
        curX = pointerX;
        curY = pointerY;
        cursorEl.style.opacity = '1';
      }
      const el = document.elementFromPoint(pointerX, pointerY);
      updateCursorVisuals(el);
      updateMagnet(pointerX, pointerY);
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerLeave = () => {
      visible = false;
      cursorEl.style.opacity = '0';
      resetMagnet();
    };

    const onScroll = () => {
      resetMagnet();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
      resetMagnet();
    };
  }, []);

  return (
    <div
      ref={cursorRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-50 hidden h-[72px] w-[72px] opacity-0 transition-opacity duration-150 lg:block"
      style={{ willChange: 'transform' }}
    >
      <div
        ref={circleRef}
        className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#000000] text-[#FFFFFF] transition-transform duration-150 ease-out"
        style={{ transform: 'scale(0.1667)' }}
      >
        <span
          ref={labelRef}
          className="text-xs font-medium tracking-[-0.01em] opacity-0 transition-opacity duration-150"
        />
      </div>
    </div>
  );
}
