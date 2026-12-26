-- Driver Prisma untuk PostgreSQL menulis jam UTC tanpa zona, lalu membacanya lagi dengan membuang zona. Di PostgreSQL
-- yang zona waktunya bukan UTC (misalnya Asia/Makassar), semua jam versi pertama tersimpan bergeser: terbaca benar oleh
-- aplikasi, tetapi salah untuk laporan harian, pg_dump, dan alat lain. Sekarang aplikasi selalu memakai sesi UTC
-- (server/db.ts), dan jam yang terlanjur tersimpan dibetulkan di sini. Di server yang sudah UTC tidak ada yang berubah.
DO $$
DECLARE
  zone text := current_setting('TimeZone');
  t record;
BEGIN
  FOR t IN
    SELECT table_name, string_agg(format('%1$I = (%1$I AT TIME ZONE %2$L) AT TIME ZONE ''UTC''', column_name, zone), ', ') AS changes
    FROM information_schema.columns
    WHERE table_schema = current_schema() AND data_type = 'timestamp with time zone' AND table_name <> '_prisma_migrations'
    GROUP BY table_name
  LOOP
    EXECUTE format('UPDATE %I SET %s', t.table_name, t.changes);
  END LOOP;
END $$;
