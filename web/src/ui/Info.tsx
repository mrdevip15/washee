import InfoOutlined from '@mui/icons-material/InfoOutlined';
import { ClickAwayListener, IconButton, Tooltip } from '@mui/material';
import { useState, type ReactNode } from 'react';
import { useT } from '../state/language';

/** Ikon (i): penjelasannya muncul saat diketuk, difokus, atau disentuh kursor, dan hilang saat mengetuk di luar. */
export function Info({ label, children }: { label: string; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Tooltip open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} title={children} describeChild placement="top" enterTouchDelay={0} leaveTouchDelay={8000}>
        <IconButton aria-label={t.money.about(label)} onClick={() => setOpen(true)} sx={{ my: '-14px', ml: '-8px', color: 'inherit' }}>
          <InfoOutlined sx={{ fontSize: '1.1rem' }} />
        </IconButton>
      </Tooltip>
    </ClickAwayListener>
  );
}
