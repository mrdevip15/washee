import Add from '@mui/icons-material/Add';
import Inventory2 from '@mui/icons-material/Inventory2';
import LocalOffer from '@mui/icons-material/LocalOffer';
import { Button } from '@mui/material';
import { useState } from 'react';
import type { PlanDto, PromoRowDto } from '../../../../shared/api';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { Dock, Row, Sheet, Tip } from '../../ui/common';
import { SettingsPage } from './Page';
import { PlanList } from './Plans';
import { PromoList } from './Promos';

/** Paket kuota dan promo di satu halaman, dengan satu tombol tambah. */
export function DealSettings() {
  const { boot } = useSession();
  const t = useT();
  const [plan, setPlan] = useState<PlanDto | 'new' | null>(null);
  const [promo, setPromo] = useState<PromoRowDto | 'new' | null>(null);
  const [asking, setAsking] = useState(false);
  const hasKilos = boot.services.some((s) => s.unit === 'kg' && s.active);
  return (
    <SettingsPage list title={t.settings.deals}>
      <PlanList open={plan} onOpen={setPlan} />
      <PromoList open={promo} onOpen={setPromo} />
      <Dock>
        <Tip title={t.settings.addDealTip}>
          <Button fullWidth variant="contained" size="large" startIcon={<Add />} onClick={() => setAsking(true)}>
            {t.common.add}
          </Button>
        </Tip>
      </Dock>
      {asking && (
        <Sheet title={t.settings.addDeal} onClose={() => setAsking(false)}>
          <div className="rows">
            <Row
              icon={<Inventory2 />}
              title={t.plan.title}
              sub={hasKilos ? t.plan.hint : t.plan.needsKilo}
              onClick={
                hasKilos
                  ? () => {
                      setAsking(false);
                      setPlan('new');
                    }
                  : undefined
              }
            />
            <Row
              icon={<LocalOffer />}
              title={t.promo.title}
              sub={t.promo.hint}
              onClick={() => {
                setAsking(false);
                setPromo('new');
              }}
            />
          </div>
        </Sheet>
      )}
    </SettingsPage>
  );
}
