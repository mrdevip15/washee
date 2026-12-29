import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import ChevronRight from '@mui/icons-material/ChevronRight';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import ConfirmationNumberOutlined from '@mui/icons-material/ConfirmationNumberOutlined';
import DevicesOutlined from '@mui/icons-material/DevicesOutlined';
import ExpandMore from '@mui/icons-material/ExpandMore';
import InstallMobileOutlined from '@mui/icons-material/InstallMobileOutlined';
import Language from '@mui/icons-material/Language';
import LocalOfferOutlined from '@mui/icons-material/LocalOfferOutlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import PetsOutlined from '@mui/icons-material/PetsOutlined';
import QrCode2 from '@mui/icons-material/QrCode2';
import Redeem from '@mui/icons-material/Redeem';
import SlideshowOutlined from '@mui/icons-material/SlideshowOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import Tune from '@mui/icons-material/Tune';
import ViewKanbanOutlined from '@mui/icons-material/ViewKanbanOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { WaStatusDto } from '../../../../shared/api';
import { useLand } from '../../lib/layout';
import { useRemote } from '../../lib/remote';
import { rememberWa, useLastWa } from '../../lib/wa-status';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { Tip } from '../../ui/common';
import { LandHead } from '../../ui/LandHead';
import { Panel } from './Page';

interface Item {
  key: string;
  label: string;
  hint: string;
  icon: ReactNode;
  href?: string;
  /** Aksi tanpa halaman sendiri. */
  run?: () => void;
  /** Titik kecil di kanan: beres, atau butuh dilihat. Keadaannya juga dibacakan. */
  mark?: { ok: boolean; text: string };
}
interface Group {
  key: string;
  title: string;
  hint: string;
  icon: ReactNode;
  items: Item[];
}

/** Semua tujuan Pengaturan, dikelompokkan. Yang bukan hak perannya tidak ada di daftar ini. */
function useGroups(land: boolean, onTour: () => void): Group[] {
  const { boot, isOwner, ops } = useSession();
  const t = useT();
  const gateway = isOwner && boot.shop.waGateway;
  const { data } = useRemote<WaStatusDto>(land && gateway && !boot.me.demoPin ? '/whatsapp' : null);
  const by = boot.me.id;
  useEffect(() => {
    if (data) rememberWa(by, data);
  }, [by, data]);
  const wa = useLastWa(by)?.state;
  const page = (key: string, label: string, hint: string, icon: ReactNode, more?: Partial<Item>): Item => ({ key, label, hint, icon, href: `#/settings/${key}`, ...more });
  return [
    ...(isOwner
      ? [
          {
            key: 'shop-group',
            title: t.settings.groups.shop,
            hint: t.settings.groups.shopHint,
            icon: <StorefrontOutlined />,
            items: [
              page('shop', t.settings.shop, t.settings.shopHint, <StorefrontOutlined />),
              page('qris', t.qris.title, t.qris.hint, <QrCode2 />),
              ...(gateway
                ? [
                    page('whatsapp', t.whatsapp.title, t.whatsapp.does, <WhatsApp />, {
                      mark: wa === 'connected' ? { ok: true, text: t.whatsapp.connected } : wa === 'lost' ? { ok: false, text: t.whatsapp.lostTitle } : wa === 'down' ? { ok: false, text: t.whatsapp.downTitle } : undefined,
                    }),
                  ]
                : []),
            ],
          },
          {
            key: 'work-group',
            title: t.settings.groups.work,
            hint: t.settings.groups.workHint,
            icon: <Tune />,
            items: [
              page('services', t.settings.services, t.service.listHint, <LocalOfferOutlined />),
              page('stages', t.look.stages, t.settings.groups.stagesHint, <ViewKanbanOutlined />),
              page('tags', t.look.tags, t.settings.groups.tagsHint, <ConfirmationNumberOutlined />),
              page('sticker', t.look.sticker, t.look.stickerHint, <PetsOutlined />),
              page('deals', t.settings.deals, t.settings.addDealTip, <Redeem />),
              page('rules', t.rules.title, t.rules.hint, <LocalShippingOutlined />),
            ],
          },
        ]
      : []),
    {
      key: 'access-group',
      title: t.settings.groups.access,
      hint: isOwner ? t.settings.groups.accessHint : t.settings.groups.accessHintStaff,
      icon: <BadgeOutlined />,
      items: [
        ...(isOwner ? [page('staff', t.settings.staff, t.staff.listHint, <BadgeOutlined />)] : []),
        page('language', t.common.language, t.common.chooseLanguage, <Language />),
        page('pin', boot.me.demoPin ? t.guide.pinRow : t.settings.changePin, t.settings.groups.pinHint, <PasswordOutlined />, boot.me.demoPin ? { mark: { ok: false, text: t.guide.pinRowHint } } : undefined),
      ],
    },
    {
      key: 'device-group',
      title: t.settings.groups.device,
      hint: t.settings.groups.deviceHint,
      icon: <DevicesOutlined />,
      items: [
        page('sync', t.sync.title, ops.length ? t.sync.menuPending(ops.length) : t.sync.menuDone, <CloudSyncOutlined />, { href: '#/sync', ...(ops.length ? { mark: { ok: false, text: t.sync.menuPending(ops.length) } } : {}) }),
        page('install', t.install.action, t.install.why, <InstallMobileOutlined />),
        { key: 'tour', label: t.settings.replayTour, hint: t.settings.replayTourTip, icon: <SlideshowOutlined />, run: onTour },
      ],
    },
  ];
}

/** Kategori yang dibuka satu per satu. Kategori dari halaman yang sedang tampil terbuka sendiri. */
function Categories({ groups, at }: { groups: Group[]; at: string }) {
  const t = useT();
  const id = useId();
  const home = groups.find((g) => g.items.some((i) => i.key === at))?.key ?? null;
  const [open, setOpen] = useState(home);
  useEffect(() => setOpen(home), [home, at]);
  return (
    <nav className="cats" aria-label={t.settings.groups.label}>
      {groups.map((group) => {
        const on = open === group.key;
        return (
          <section key={group.key}>
            <button type="button" className="cat" aria-expanded={on} aria-controls={`${id}-${group.key}`} onClick={() => setOpen(on ? null : group.key)}>
              {group.icon}
              <span>
                <b>{group.title}</b>
                {group.hint}
              </span>
              <ExpandMore />
            </button>
            <div id={`${id}-${group.key}`} hidden={!on}>
              {group.items.map((item) => {
                const inside = (
                  <>
                    {item.icon}
                    <span>{item.label}</span>
                    {item.mark && (
                      <i className={item.mark.ok ? 'cat-dot' : 'cat-dot bad'}>
                        <span className="unseen">{item.mark.text}</span>
                      </i>
                    )}
                    {item.href && <ChevronRight />}
                  </>
                );
                return item.run ? (
                  <Tip key={item.key} title={item.hint}>
                    <button type="button" className="cat-item" onClick={item.run}>
                      {inside}
                    </button>
                  </Tip>
                ) : (
                  <a key={item.key} className="cat-item" href={item.href} aria-current={item.key === at ? 'page' : undefined}>
                    {inside}
                  </a>
                );
              })}
            </div>
          </section>
        );
      })}
    </nav>
  );
}

/**
 * Pengaturan di tablet mendatar: kategori di kiri, rincian di kanan. Di lebar lain pembungkusnya kosong; susunannya
 * tetap sama supaya isian yang belum disimpan tidak hilang saat layarnya diputar.
 */
export function SettingsSplit({ at, onTour, children }: { at: string; onTour: () => void; children: ReactNode }) {
  const { boot, isOwner } = useSession();
  const t = useT();
  const land = useLand();
  const groups = useGroups(land, onTour);
  const items = groups.flatMap((g) => g.items);
  // Alamat yang tidak dikenal membuka Profil toko, sama seperti di lebar lain.
  const item = items.find((i) => i.key === at) ?? (at && isOwner ? items[0] : undefined);
  return (
    <>
      {land && <LandHead title={t.settings.title} sub={t.settings.asRole(boot.me.name, boot.me.jobTitle || t.roles[boot.me.role])} />}
      <div className={land ? 'split' : undefined}>
        {land && <Categories groups={groups} at={item?.key ?? ''} />}
        <div key={at} className={land ? 'split-panel' : undefined}>
          <Panel value={land && item ? { icon: item.icon, hint: item.hint } : null}>{children}</Panel>
        </div>
      </div>
    </>
  );
}
