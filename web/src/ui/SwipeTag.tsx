import { useRef, useState, type PointerEvent } from 'react';
import { buzz } from '../lib/motion';
import type { OrderView } from '../offline/project';
import { AdvanceButton, stageIcon, useAdvance } from './AdvanceButton';
import { ClaimTag } from './ClaimTag';
import { useStages } from './stages';

/** Sejauh ini kartunya harus digeser supaya dianggap sengaja. */
const FAR = 96;

/** Kartu di Lacak: geser ke kanan memindahkan tahap, ketuk membuka pesanannya. */
export function SwipeTag({ order }: { order: OrderView }) {
  const stages = useStages();
  const { next, busy, asks, advance, dialog } = useAdvance(order);
  const from = useRef<{ id: number; x: number; y: number } | null>(null);
  const moved = useRef(false);
  const [dx, setDx] = useState<number | null>(null);

  if (!next) return <ClaimTag order={order} since />;

  const down = (e: PointerEvent) => {
    moved.current = false;
    from.current = e.button === 0 && !busy ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  };
  const drag = (e: PointerEvent<HTMLElement>) => {
    const start = from.current;
    if (!start || start.id !== e.pointerId) return;
    const across = e.clientX - start.x;
    if (!moved.current) {
      if (Math.abs(across) < 10 && Math.abs(e.clientY - start.y) < 10) return;
      // Gerak naik-turun tetap milik gulir halaman.
      if (Math.abs(across) < Math.abs(e.clientY - start.y)) return void (from.current = null);
      moved.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDx(Math.max(0, across));
  };
  const drop = () => {
    const done = moved.current && from.current !== null && (dx ?? 0) >= FAR;
    from.current = null;
    setDx(null);
    if (!done) return;
    if (!asks) buzz();
    advance();
  };
  return (
    <div className={dx === null ? 'swipe' : 'swipe swiping'}>
      <span className="swipe-under" aria-hidden>
        {stageIcon[next]}
        {stages.names[next]}
      </span>
      <div
        className="swipe-top"
        style={dx === null ? undefined : { transform: `translateX(${dx}px)` }}
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={drop}
        onPointerCancel={() => {
          from.current = null;
          setDx(null);
        }}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => {
          // Lepas jari sesudah menggeser bukan ketukan.
          if (!moved.current) return;
          moved.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <ClaimTag order={order} since />
      </div>
      {/* Jalan yang sama untuk keyboard dan pembaca layar. */}
      <div className="on-focus">
        <AdvanceButton board order={order} variant="outlined" fullWidth />
      </div>
      {dialog}
    </div>
  );
}
