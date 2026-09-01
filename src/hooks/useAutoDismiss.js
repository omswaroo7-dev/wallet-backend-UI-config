import { useEffect, useRef, useState } from 'react';

export const TRANSIENT_DISMISS_EVENT = 'wallet:dismiss-transient-ui';

export function dismissTransientUi(reason = 'manual') {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TRANSIENT_DISMISS_EVENT, { detail: { reason } }));
}

export function useAnimatedPresence(open, duration = 280) {
  const [present, setPresent] = useState(Boolean(open));
  const [phase, setPhase] = useState(open ? 'open' : 'closed');
  const frameRef = useRef(0);
  const timerRef = useRef(0);

  useEffect(() => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    const effectiveDuration = reduceMotion ? 0 : Math.max(0, Number(duration) || 0);
    window.clearTimeout(timerRef.current);
    window.cancelAnimationFrame(frameRef.current);

    if (open) {
      setPresent(true);
      if (reduceMotion) {
        setPhase('open');
        return undefined;
      }
      setPhase('opening');
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = window.requestAnimationFrame(() => setPhase('open'));
      });
      return () => {
        window.cancelAnimationFrame(frameRef.current);
      };
    }

    if (!present) {
      setPhase('closed');
      return undefined;
    }

    setPhase('closing');
    timerRef.current = window.setTimeout(() => {
      setPresent(false);
      setPhase('closed');
    }, effectiveDuration);

    return () => {
      window.clearTimeout(timerRef.current);
    };
  }, [open, duration, present]);

  useEffect(() => () => {
    window.clearTimeout(timerRef.current);
    window.cancelAnimationFrame(frameRef.current);
  }, []);

  return { present, phase };
}

export function useTransientDismiss({
  open,
  onDismiss,
  containerRef,
  closeOnOutside = true,
  closeOnEscape = true,
  closeOnWindowBlur = false,
}) {
  useEffect(() => {
    if (!open) return undefined;

    const dismiss = () => onDismiss?.();
    const onGlobalDismiss = () => dismiss();
    const onKeyDown = (event) => {
      if (!closeOnEscape || event.key !== 'Escape') return;
      event.preventDefault();
      dismiss();
    };
    const onPointerDown = (event) => {
      if (!closeOnOutside) return;
      const node = containerRef?.current;
      if (!node || node.contains(event.target)) return;
      dismiss();
    };
    const onBlur = () => {
      if (closeOnWindowBlur) dismiss();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && closeOnWindowBlur) dismiss();
    };

    window.addEventListener(TRANSIENT_DISMISS_EVENT, onGlobalDismiss);
    document.addEventListener('keydown', onKeyDown, true);
    if (closeOnOutside) document.addEventListener('pointerdown', onPointerDown, true);
    if (closeOnWindowBlur) {
      window.addEventListener('blur', onBlur);
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      window.removeEventListener(TRANSIENT_DISMISS_EVENT, onGlobalDismiss);
      document.removeEventListener('keydown', onKeyDown, true);
      if (closeOnOutside) document.removeEventListener('pointerdown', onPointerDown, true);
      if (closeOnWindowBlur) {
        window.removeEventListener('blur', onBlur);
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [open, onDismiss, containerRef, closeOnOutside, closeOnEscape, closeOnWindowBlur]);
}
