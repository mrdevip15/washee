import Add from '@mui/icons-material/Add';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import { useRef, useState } from 'react';
import type { BootDto, ServiceDto } from '../../../../shared/api';
import { localName } from '../../../../shared/i18n';
import { newId } from '../../lib/id';
import { useSession } from '../../state/app';
import { useLanguage } from '../../state/language';
import { useToast } from '../../state/toast';
import { IconAction, Tip } from '../../ui/common';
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
    <SettingsPage title={t.service.listTitle} hint={t.service.listHint}>
      <Stack spacing={1}>
        {services.map((s) => (
          <Box key={s.id} className="menu-row" sx={{ opacity: s.active ? 1 : 0.75 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 800 }}>{localName(s, lang)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {t.service.price(f.money(s.priceRegular), t.units[s.unit], t.hours(s.hoursRegular))}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {s.priceExpress === null ? t.service.noExpress : `${t.speeds.express} ${f.money(s.priceExpress)} · ${t.hours(s.hoursExpress!)}`}
              </Typography>
              {!s.active && <Chip size="small" label={t.service.inactive} sx={{ mt: 0.5 }} />}
            </Box>
            <IconAction label={t.service.edit(localName(s, lang))} onClick={() => setOpen(s)}>
              <EditOutlined />
            </IconAction>
          </Box>
        ))}
      </Stack>
      <Tip title={t.service.addTitle}>
        <Button
          variant="contained"
          size="large"
          startIcon={<Add />}
          onClick={() => {
            draftId.current = newId();
            setOpen('new');
          }}
          sx={{ mt: 2, minHeight: 56 }}
        >
          {t.service.addTitle}
        </Button>
      </Tip>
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
