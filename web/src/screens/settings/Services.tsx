import Add from '@mui/icons-material/Add';
import { Box, Button } from '@mui/material';
import { useRef, useState } from 'react';
import type { BootDto, ServiceDto } from '../../../../shared/api';
import { localName } from '../../../../shared/i18n';
import { newId } from '../../lib/id';
import { useSession } from '../../state/app';
import { useLanguage } from '../../state/language';
import { useToast } from '../../state/toast';
import { Dock, Row, Tip } from '../../ui/common';
import { serviceIcon } from '../../ui/serviceIcon';
import { NEW_SERVICE, ServiceDialog, type ServiceValues } from '../../ui/ServiceDialog';
import { SettingsPage } from './Page';

const valuesOf = ({ id: _, position: __, ...values }: ServiceDto): ServiceValues => values;

export function ServicesSettings() {
  const { boot, f, call, setBoot } = useSession();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const [open, setOpen] = useState<ServiceDto | 'new' | null>(null);
  const draftId = useRef('');
  const services = [...boot.services].sort((a, b) => Number(b.active) - Number(a.active) || a.position - b.position);

  const save = async (values: ServiceValues) => {
    if (open === 'new') {
      const { active: _, ...fields } = values;
      setBoot(await call<BootDto>('POST', '/settings/services', { id: draftId.current, ...fields }));
    } else {
      setBoot(await call<BootDto>('PUT', `/settings/services/${open!.id}`, values));
    }
    notify(t.service.saved);
  };

  return (
    <SettingsPage list title={t.service.listTitle} hint={t.service.listHint}>
      <Box className="cards">
        {services.map((s) => (
          <Row
            key={s.id}
            onClick={() => setOpen(s)}
            icon={serviceIcon(s)}
            tint={s.active ? undefined : 'plain'}
            title={localName(s, lang)}
            sub={[t.hours(s.hoursRegular), s.priceExpress === null ? t.service.noExpress : t.service.expressLine(f.money(s.priceExpress), t.hours(s.hoursExpress!)), ...(s.active ? [] : [t.service.inactive])].join(' · ')}
            value={t.service.per(f.money(s.priceRegular), t.units[s.unit])}
          />
        ))}
      </Box>
      <Dock>
        <Tip title={t.service.addTip}>
          <Button
            fullWidth
            variant="contained"
            size="large"
            startIcon={<Add />}
            onClick={() => {
              draftId.current = newId();
              setOpen('new');
            }}
          >
            {t.service.addTitle}
          </Button>
        </Tip>
      </Dock>
      {open && (
        <ServiceDialog
          title={open === 'new' ? t.service.addTitle : t.service.editTitle}
          initial={open === 'new' ? NEW_SERVICE : valuesOf(open)}
          withActive={open !== 'new'}
          onSave={save}
          onClose={() => setOpen(null)}
        />
      )}
    </SettingsPage>
  );
}
