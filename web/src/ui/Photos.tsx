import DeleteOutline from '@mui/icons-material/DeleteOutlined';
import ImageOutlined from '@mui/icons-material/ImageOutlined';
import PhotoCameraOutlined from '@mui/icons-material/PhotoCameraOutlined';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import type { OrderResultDto } from '../../../shared/api';
import { PHOTO_LIMIT } from '../../../shared/photo';
import { newId } from '../lib/id';
import { shrinkPhoto, type ReadyPhoto } from '../lib/image';
import { saveCopies } from '../offline/mirror';
import type { NewOp } from '../offline/outbox';
import type { OrderView, PhotoView } from '../offline/project';
import { deviceDb, useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, IconAction, Sheet, Tip } from './common';

const urlOf = (data: ArrayBuffer) => URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }));

/** Alamat gambar: dari perangkat selama belum terkirim, sesudahnya dari server lewat sesi yang sedang masuk. */
function usePhotoUrl(orderId: string, photo: PhotoView): string | null {
  const { branch } = useSession();
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    if (!photo.local) return;
    let url: string | null = null;
    let active = true;
    void deviceDb.blobs.get(photo.id).then((blob) => {
      if (!active || !blob) return;
      url = urlOf(blob.data);
      setLocal(url);
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo.id, photo.local]);
  return photo.local ? local : `/api/branches/${branch.id}/orders/${orderId}/photos/${photo.id}`;
}

function Photo({ orderId, photo, label, large }: { orderId: string; photo: PhotoView; label: string; large?: boolean }) {
  const t = useT();
  const url = usePhotoUrl(orderId, photo);
  const { online } = useSession();
  const [broken, setBroken] = useState(false);
  // Foto tidak disimpan di perangkat setelah terkirim, jadi perlu sambungan untuk melihatnya.
  useEffect(() => setBroken(false), [online, url]);
  if (broken)
    return (
      <Box sx={{ width: '100%', height: '100%', minHeight: large ? 200 : 0, display: 'grid', placeItems: 'center', p: 0.5, textAlign: 'center' }}>
        <Typography variant="caption">{large ? t.photos.needsServer : t.photos.unavailable}</Typography>
      </Box>
    );
  return url && <img src={url} alt={label} width={photo.width} height={photo.height} loading="lazy" onError={() => setBroken(true)} style={large ? { width: '100%', height: 'auto', borderRadius: 10 } : { width: '100%', height: '100%', objectFit: 'cover' }} />;
}

/** Tombol kamera dan galeri. Hasilnya sudah dikecilkan. */
function AddPhotos({ room, onAdd }: { room: number; onAdd: (photos: ReadyPhoto[]) => void | Promise<void> }) {
  const t = useT();
  const { notify, notifyError } = useToast();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    // Dikosongkan supaya foto yang sama bisa dipilih lagi.
    input.value = '';
    if (!files.length) return;
    setBusy(true);
    try {
      const ready: ReadyPhoto[] = [];
      for (const file of files.slice(0, room)) ready.push(await shrinkPhoto(file));
      await onAdd(ready);
      if (files.length > room) notify(t.photos.limit(PHOTO_LIMIT), 'warning');
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };
  if (room <= 0) return <Typography variant="body2" color="text.secondary">{t.photos.limit(PHOTO_LIMIT)}</Typography>;
  return (
    <Stack direction="row" useFlexGap spacing={1}>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-hidden tabIndex={-1} data-testid="camera" onChange={(e) => void pick(e.currentTarget)} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden aria-hidden tabIndex={-1} data-testid="gallery" onChange={(e) => void pick(e.currentTarget)} />
      <Tip title={t.photos.takeTip}>
        <Button variant="outlined" startIcon={<PhotoCameraOutlined />} loading={busy} loadingPosition="start" onClick={() => camera.current?.click()} sx={{ flex: 1 }}>
          {t.photos.take}
        </Button>
      </Tip>
      <IconAction label={t.photos.pick} disabled={busy} onClick={() => gallery.current?.click()} sx={{ border: 1, borderColor: 'divider' }}>
        <ImageOutlined />
      </IconAction>
    </Stack>
  );
}

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))', gap: 1, mb: 1 } as const;
const frame = { position: 'relative', aspectRatio: '1', border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden', bgcolor: 'background.default' } as const;

export interface DraftPhoto extends ReadyPhoto {
  id: string;
  url: string;
}
export const photoOp = (orderId: string, { id, data, width, height }: ReadyPhoto & { id?: string }): NewOp => ({ orderId, id, op: { kind: 'photo', body: { width, height } }, data });

/** Foto untuk pesanan yang belum disimpan. */
export function PhotoDrafts({ value, onChange }: { value: DraftPhoto[]; onChange: (photos: DraftPhoto[]) => void }) {
  const t = useT();
  return (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {t.photos.hint}
      </Typography>
      {value.length > 0 && (
        <Box sx={grid}>
          {value.map((p, i) => (
            <Box key={p.id} sx={frame}>
              <img src={p.url} alt={t.photos.nth(i + 1)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              <IconAction
                label={t.photos.removeNth(i + 1)}
                onClick={() => {
                  URL.revokeObjectURL(p.url);
                  onChange(value.filter((x) => x.id !== p.id));
                }}
                sx={{ position: 'absolute', right: 0, bottom: 0, bgcolor: 'background.paper', '&:hover': { bgcolor: 'background.paper' } }}
              >
                <DeleteOutline />
              </IconAction>
            </Box>
          ))}
        </Box>
      )}
      <AddPhotos room={PHOTO_LIMIT - value.length} onAdd={(photos) => onChange([...value, ...photos.map((p) => ({ ...p, id: newId(), url: urlOf(p.data) }))])} />
    </>
  );
}

/** Foto pesanan yang sudah ada: lihat, tambah, dan hapus. */
export function OrderPhotos({ order }: { order: OrderView }) {
  const { save, call, branch, f, now, online } = useSession();
  const t = useT();
  const { notify, notifyError } = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const index = order.photos.findIndex((p) => p.id === open);
  const shown = order.photos[index];

  const add = async (photos: ReadyPhoto[]) => {
    const { queued } = await save(...photos.map((p) => photoOp(order.id, p)));
    notify(queued ? t.sync.savedHere : t.photos.saved);
  };
  const remove = async () => {
    try {
      const { order: fresh, customer } = await call<OrderResultDto>('POST', `/branches/${branch.id}/orders/${order.id}/photos/${open}/remove`, { eventId: newId() });
      await saveCopies(deviceDb, { orders: [fresh], customers: [customer] });
      setOpen(null);
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <>
      {order.photos.length > 0 && (
        <Box sx={grid}>
          {order.photos.map((p, i) => (
            <Tip key={p.id} title={t.photos.openTip}>
              <Box component="button" type="button" className="photo-button" onClick={() => setOpen(p.id)} sx={{ ...frame, p: 0, cursor: 'pointer', font: 'inherit' }}>
                <Photo orderId={order.id} photo={p} label={t.photos.nth(i + 1)} />
              </Box>
            </Tip>
          ))}
        </Box>
      )}
      {order.cancelledAt === null ? <AddPhotos room={PHOTO_LIMIT - order.photos.length} onAdd={add} /> : !order.photos.length && <Typography color="text.secondary">{t.photos.none}</Typography>}

      {shown && (
        <Sheet
          title={t.photos.nth(index + 1)}
          onClose={() => setOpen(null)}
          footer={
            shown.local || !online ? (
              <Typography variant="body2" color="text.secondary">
                {t.photos.removeLater}
              </Typography>
            ) : (
              <Tip title={t.photos.removeTip}>
                <Button color="error" startIcon={<DeleteOutline />} onClick={() => setRemoving(true)}>
                  {t.photos.remove}
                </Button>
              </Tip>
            )
          }
        >
          <Photo large orderId={order.id} photo={shown} label={t.photos.nth(index + 1)} />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {shown.by} · {f.when(shown.at, now)}
          </Typography>
        </Sheet>
      )}
      <ConfirmDialog open={removing} title={t.photos.removeTitle} confirmLabel={t.photos.remove} onClose={() => setRemoving(false)} onConfirm={() => void remove()}>
        {t.photos.removeBody}
      </ConfirmDialog>
    </>
  );
}
