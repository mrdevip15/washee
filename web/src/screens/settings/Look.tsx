import Check from '@mui/icons-material/Check';
import RadioButtonChecked from '@mui/icons-material/RadioButtonChecked';
import RadioButtonUnchecked from '@mui/icons-material/RadioButtonUnchecked';
import { Alert, Box, Button, Switch, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useId, useRef, useState } from 'react';
import type { BootDto } from '../../../../shared/api';
import { PAID_STICKERS, stagesFor, type PaidSticker as Kind } from '../../../../shared/domain';
import type { DisplayInput } from '../../../../shared/schemas';
import { errorText } from '../../lib/api';
import { useLeaveGuard } from '../../lib/router';
import { useSubmit } from '../../lib/submit';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Block, Dock, LeaveDialog, Tip } from '../../ui/common';
import { useDisplay } from '../../ui/display';
import { PaidSticker } from '../../ui/PaidSticker';
import { Steps } from '../../ui/Steps';
import { SettingsPage, useAfterSave } from './Page';

/** Menyimpan satu pilihan tampilan; yang lain tidak ikut terkirim, jadi dua Owner tidak saling menimpa. */
function useSaveDisplay() {
  const { call, setBoot } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const save = (change: DisplayInput) =>
    submit(async () => {
      setBoot(await call<BootDto>('PUT', '/settings/display', change));
      notify(t.settings.saved);
    });
  return { busy, failure, save };
}

function SaveDock({ busy, failure, onSave }: { busy: boolean; failure: unknown; onSave: () => void }) {
  const t = useT();
  return (
    <>
      {failure !== null && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {errorText(t, failure)}
        </Alert>
      )}
      <Dock>
        <Tip title={t.common.saveTip}>
          <Button fullWidth variant="contained" size="large" startIcon={<Check />} loading={busy} onClick={onSave}>
            {t.common.save}
          </Button>
        </Tip>
      </Dock>
    </>
  );
}

/** Kartu pesanan contoh, supaya hasil pilihannya langsung terlihat. */
function SampleTag({ tags, sticker, stamped }: { tags: boolean; sticker: Kind; stamped?: boolean }) {
  const { f } = useSession();
  const t = useT();
  const late = t.tag.lateFor(t.tag.days(1));
  const price = <span className="tag-price">{f.money(25_000)}</span>;
  return (
    <div className="tag-wrap is-paid">
      <div className="tag">
        <span className={tags ? 'tag-stub' : 'tag-stub stub-late'}>
          <span className="tag-head">{tags ? t.tag.head : t.tag.stub.late}</span>
          <span className="tag-no">{tags ? '0142' : t.tag.days(1)}</span>
        </span>
        <span className="tag-body">
          <span className="tag-name">{t.look.sampleName}</span>
          {tags && <span className="tag-work">{t.look.sampleWork}</span>}
          {tags ? (
            <span className="tag-foot">
              <span className="tag-due due-late">{late}</span>
              {price}
            </span>
          ) : (
            <span className="tag-foot tag-foot-plain">
              <span className="tag-work">{t.look.sampleWork}</span>
              {price}
            </span>
          )}
        </span>
        <PaidSticker key={sticker} kind={sticker} stamped={stamped} />
      </div>
    </div>
  );
}

/** Stiker yang menempel di pesanan lunas, satu pilihan untuk seluruh toko. */
export function StickerSettings() {
  const { tags, sticker: saved } = useDisplay();
  const t = useT();
  const { busy, failure, save } = useSaveDisplay();
  const done = useAfterSave();
  const [sticker, setSticker] = useState(saved);
  const [touched, setTouched] = useState(false);
  const guard = useLeaveGuard(sticker !== saved);
  const list = useRef<HTMLDivElement>(null);
  const pick = (next: Kind, focus = false) => {
    setSticker(next);
    setTouched(true);
    if (focus) list.current?.querySelector<HTMLElement>(`[data-kind="${next}"]`)?.focus();
  };
  return (
    <SettingsPage title={t.look.sticker} hint={t.look.stickerHint} onBack={() => guard.leaveTo('/settings')}>
      <Box
        ref={list}
        className="rows"
        role="radiogroup"
        aria-label={t.look.sticker}
        onKeyDown={(e) => {
          const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          pick(PAID_STICKERS[(PAID_STICKERS.indexOf(sticker) + step + PAID_STICKERS.length) % PAID_STICKERS.length], true);
        }}
      >
        {PAID_STICKERS.map((kind) => (
          <button key={kind} type="button" className="pick" role="radio" data-kind={kind} aria-checked={sticker === kind} tabIndex={sticker === kind ? 0 : -1} onClick={() => pick(kind)}>
            {sticker === kind ? <RadioButtonChecked /> : <RadioButtonUnchecked />}
            <span className="row-text">
              <span className="row-title">{t.look.stickers[kind]}</span>
              <span className="row-sub">{t.look.stickerNotes[kind]}</span>
            </span>
            <span className="pick-art">
              <PaidSticker kind={kind} className="pick-img" />
            </span>
          </button>
        ))}
      </Box>
      <Block title={t.look.sample}>
        <SampleTag tags={tags} sticker={sticker} stamped={touched} />
      </Block>
      <SaveDock
        busy={busy}
        failure={failure}
        onSave={() =>
          void save({ paidSticker: sticker }).then((ok) => {
            if (!ok) return;
            guard.release();
            done();
          })
        }
      />
      <LeaveDialog guard={guard} />
    </SettingsPage>
  );
}

/** Tiga atau enam tahap, dengan contoh garisnya. */
export function StageSettings() {
  const { detail: saved } = useDisplay();
  const t = useT();
  const { busy, failure, save } = useSaveDisplay();
  const done = useAfterSave();
  const [detail, setDetail] = useState(saved);
  const guard = useLeaveGuard(detail !== saved);
  const steps = stagesFor(detail).map((stage) => ({ stage, name: !detail && stage === 'received' ? t.flow.stageIn : t.stages[stage] }));
  return (
    <SettingsPage title={t.look.stages} onBack={() => guard.leaveTo('/settings')}>
      <ToggleButtonGroup exclusive fullWidth aria-label={t.look.stages} value={detail} onChange={(_, next: boolean | null) => next !== null && setDetail(next)}>
        <ToggleButton value={false}>{t.look.simple}</ToggleButton>
        <ToggleButton value={true}>{t.look.detail}</ToggleButton>
      </ToggleButtonGroup>
      <Typography color="textSecondary" sx={{ mt: 1.5, mb: 1.5, fontSize: '0.8125rem' }} aria-live="polite">
        {`${steps.map((s) => s.name).join(', ')}.`}
      </Typography>
      <Steps key={String(detail)} steps={steps} now={steps.length - 2} label={t.look.sample} />
      <SaveDock
        busy={busy}
        failure={failure}
        onSave={() =>
          void save({ detailStages: detail }).then((ok) => {
            if (!ok) return;
            guard.release();
            done();
          })
        }
      />
      <LeaveDialog guard={guard} />
    </SettingsPage>
  );
}

/** Sakelar nomor tag; langsung tersimpan, dan contohnya ikut berubah. */
export function TagSettings() {
  const { tags: saved, sticker } = useDisplay();
  const t = useT();
  const id = useId();
  const { busy, failure, save } = useSaveDisplay();
  // Selama menunggu server, sakelar sudah di posisi barunya; gagal mengembalikannya.
  const [want, setWant] = useState<boolean | null>(null);
  const tags = want ?? saved;
  return (
    <SettingsPage title={t.look.tags}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 2, pr: 1, bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: '16px' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography id={id} component="label" htmlFor={`${id}-switch`} sx={{ display: 'block', fontWeight: 700 }}>
            {t.look.useTags}
          </Typography>
          <Typography id={`${id}-hint`} color="textSecondary" sx={{ fontSize: '0.8125rem', lineHeight: 1.4 }}>
            {t.look.useTagsHint}
          </Typography>
        </Box>
        <Switch
          checked={tags}
          disabled={busy}
          onChange={(_, on) => {
            setWant(on);
            void save({ tagNumbers: on }).then(() => setWant(null));
          }}
          slotProps={{ input: { id: `${id}-switch`, 'aria-describedby': `${id}-hint` } }}
        />
      </Box>
      {failure !== null && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {errorText(t, failure)}
        </Alert>
      )}
      <Block title={t.look.inList}>
        <SampleTag tags={tags} sticker={sticker} />
      </Block>
      {!tags && (
        <Typography color="textSecondary" sx={{ mt: 2, fontSize: '0.8125rem' }}>
          {t.look.tagsOffNote}
        </Typography>
      )}
    </SettingsPage>
  );
}
