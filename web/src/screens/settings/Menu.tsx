import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import ConfirmationNumber from '@mui/icons-material/ConfirmationNumber';
import Language from '@mui/icons-material/Language';
import LocalOffer from '@mui/icons-material/LocalOffer';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import Logout from '@mui/icons-material/Logout';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import Pets from '@mui/icons-material/Pets';
import QrCode2 from '@mui/icons-material/QrCode2';
import Redeem from '@mui/icons-material/Redeem';
import SlideshowOutlined from '@mui/icons-material/SlideshowOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import ViewKanban from '@mui/icons-material/ViewKanban';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Box, Button, useMediaQuery } from '@mui/material';
import { useState } from 'react';
import type { WaStatusDto } from '../../../../shared/api';
import { dayOf } from '../../../../shared/days';
import { LANG_NAMES } from '../../../../shared/i18n';
import { localPhone } from '../../../../shared/phone';
import { qrisMerchant } from '../../../../shared/qris';
import { useRemote } from '../../lib/remote';
import { go } from '../../lib/router';
import { useSession } from '../../state/app';
import { useLanguage, useT } from '../../state/language';
import { Block, LanguagePicker, PageHead, Row, Sheet, Tip } from '../../ui/common';
import { useDisplay } from '../../ui/display';
import { InstallCard } from '../../ui/InstallCard';
import { OwnPin } from '../../ui/PinFirst';

/** Baris WhatsApp toko; keadaannya ditanyakan ke server karena bisa putus kapan saja. */
function WhatsAppRow() {
  const t = useT();
  const { data } = useRemote<WaStatusDto>('/whatsapp');
  const state = data?.state;
  const sub = state === 'connected' ? [t.whatsapp.connected, ...(data?.phone ? [localPhone(data.phone)] : [])].join(' · ') : state === 'lost' ? t.whatsapp.lostTitle : state === 'down' ? t.whatsapp.downTitle : state ? t.whatsapp.notConnected : t.guide.whatsappHint;
  return <Row tip={t.guide.whatsappHint} href="#/settings/whatsapp" icon={<WhatsApp />} tint={state === 'connected' ? 'green' : state === 'lost' ? 'red' : undefined} title={t.whatsapp.title} sub={sub} />;
}

/** Pengaturan, dibuka dari foto profil di Hari Ini atau dari menu samping. */
export function SettingsMenu({ onTour, onLogout }: { onTour: () => void; onLogout: () => void }) {
  const { boot, branch, now, isOwner, ops } = useSession();
  const { t, lang, setLang } = useLanguage();
  const { detail, tags, sticker } = useDisplay();
  const side = useMediaQuery('(min-width:700px)');
  const [open, setOpen] = useState<'pin' | 'language' | null>(null);
  const today = dayOf(now, branch.timezone);
  const deals = boot.plans.filter((p) => p.active).length + boot.promos.filter((p) => p.startsOn <= today && (!p.endsOn || p.endsOn >= today)).length;

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <PageHead title={boot.me.name} sub={t.settings.asRole(boot.me.jobTitle || t.roles[boot.me.role], boot.shop.name)} onBack={side ? undefined : () => go('/')} />
      <Box className="cards">
        {isOwner && (
          <>
            {boot.me.demoPin && <Row tip={t.guide.pinTip} onClick={() => setOpen('pin')} icon={<PasswordOutlined />} tint="amber" title={t.guide.pinRow} sub={t.guide.pinRowHint} />}
            <Row href="#/settings/shop" icon={<StorefrontOutlined />} title={t.settings.shop} sub={t.settings.shopHint} />
            <Row tip={t.guide.qrisHint} href="#/settings/qris" icon={<QrCode2 />} title={t.qris.title} sub={qrisMerchant(boot.shop.qrisStatic)?.name ?? t.qris.notSet} />
            {boot.shop.waGateway && <WhatsAppRow />}
            <Row href="#/settings/services" icon={<LocalOffer />} title={t.settings.services} sub={t.settings.servicesHint(boot.services.filter((s) => s.active).length)} />
            <Row href="#/settings/stages" icon={<ViewKanban />} title={t.look.stages} sub={detail ? t.look.detail : t.look.simple} />
            <Row href="#/settings/tags" icon={<ConfirmationNumber />} title={t.look.tags} sub={tags ? t.look.on : t.look.off} />
            <Row href="#/settings/sticker" icon={<Pets />} title={t.look.sticker} sub={t.look.stickers[sticker]} />
            <Row href="#/settings/staff" icon={<BadgeOutlined />} title={t.settings.staff} sub={t.settings.staffHint(boot.people.length)} />
            <Row href="#/settings/deals" icon={<Redeem />} title={t.settings.deals} sub={t.settings.dealsHint(deals)} />
            <Row href="#/settings/rules" icon={<LocalShippingOutlined />} title={t.rules.title} sub={t.rules.menuHint} />
          </>
        )}
        <Row onClick={() => setOpen('language')} icon={<Language />} title={t.common.language} sub={LANG_NAMES[lang]} />
        <Row href="#/sync" icon={<CloudSyncOutlined />} title={t.sync.title} sub={ops.length ? t.sync.menuPending(ops.length) : t.sync.menuDone} />
        <Row onClick={() => setOpen('pin')} icon={<PasswordOutlined />} title={t.settings.changePin} sub={t.settings.changePinTip} />
        <Row onClick={onTour} icon={<SlideshowOutlined />} title={t.settings.replayTour} sub={t.settings.replayTourTip} />
      </Box>
      <Box sx={{ maxWidth: 560 }}>
        <Box sx={{ mt: 2.5 }}>
          <Tip title={t.settings.logoutTip}>
            <Button fullWidth variant="outlined" size="large" startIcon={<Logout />} onClick={onLogout}>
              {t.settings.logout}
            </Button>
          </Tip>
        </Box>
        <Block title={t.install.title}>
          <InstallCard />
        </Block>
      </Box>
      {open === 'language' && (
        <Sheet title={t.common.chooseLanguage} onClose={() => setOpen(null)}>
          <LanguagePicker value={lang} onChange={setLang} label={t.settings.appLanguage} />
        </Sheet>
      )}
      {open === 'pin' && <OwnPin onClose={() => setOpen(null)} />}
    </Box>
  );
}
