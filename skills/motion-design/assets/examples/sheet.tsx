// The sheet of sheet.html for React, with Motion 12 or newer (npm i motion). Checked with Motion 15 and React 19, December 2026.
//
//   <Sheet open={open} close={() => setOpen(false)} title="Times today">…</Sheet>
//
// The CSS is that of sheet.html, with .shade, .sheet and .grip in place of the ids and without visibility: hidden, because a sheet
// that has left is not in the page at all.
//
// One number, the distance of the sheet from its open place, moves the sheet and its shade. It keeps its speed when it is sent
// somewhere else, so the sheet can be caught, thrown and called back at any moment. It is a real dialog: Escape, the focus and
// screen readers work, and the page can be used while the sheet is still leaving. With reduced motion it fades in its place.
import { animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';

const COME = { type: 'spring', visualDuration: 0.35, bounce: 0 } as const;
const LEAVE = { type: 'spring', visualDuration: 0.28, bounce: 0 } as const;
const AWAY = 5000; // below every screen, as long as its height is not known

export function Sheet({ open, close, title, children }: { open: boolean; close: () => void; title: string; children: ReactNode }) {
  const calm = useReducedMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const height = useRef(1);
  const press = useRef({ moved: false, beside: false });
  const y = useMotionValue(AWAY);
  const seen = useMotionValue(calm ? 0 : 1);
  const shade = useTransform(() => seen.get() * 0.45 * Math.min(1, Math.max(0, 1 - y.get() / height.current)));
  const drag = useDragControls();
  const [there, setThere] = useState(open); // until it has left
  if (open && !there) setThere(true);

  useEffect(() => {
    const el = dialog.current;
    if (!el || !there) return;
    if (open && !el.open) {
      el.showModal();
      height.current = el.offsetHeight;
      if (calm) y.jump(0); else if (y.get() > height.current) y.jump(height.current);
    }
    if (!open) el.close(); // the page behind it can be used from now on
    const onComplete = () => { if (!open) { y.jump(AWAY); setThere(false); } };
    const way = calm ? animate(seen, open ? 1 : 0, { duration: 0.15, onComplete }) : animate(y, open ? 0 : height.current, { ...(open ? COME : LEAVE), onComplete });
    return () => way.stop();
  }, [open, there, calm, y, seen]);

  const down = ({ clientX, clientY, currentTarget }: PointerEvent) => {
    const box = currentTarget.getBoundingClientRect();
    press.current = { moved: false, beside: clientY < box.top || clientX < box.left || clientX > box.right };
  };
  if (!there) return null;
  return (
    <>
      <motion.div className="shade" style={{ opacity: shade }} />
      <motion.dialog
        ref={dialog} className="sheet" aria-label={title} style={{ y, opacity: seen }} onClose={close}
        onPointerDownCapture={down} onClick={({ target }) => { if (press.current.beside && target === dialog.current) close(); }}
        drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0 }} dragElastic={{ top: 0.3 }}
        onDragStart={() => { press.current.moved = true; }}
        onDragEnd={(_, { velocity }) => { if (y.get() + velocity.y * 0.1 > height.current / 2) close(); else animate(y, 0, calm ? { duration: 0 } : COME); }}
      >
        <button className="grip" aria-label="Close" onPointerDown={(event) => drag.start(event)} onClick={() => { if (!press.current.moved) close(); }} />
        {children}
      </motion.dialog>
    </>
  );
}
