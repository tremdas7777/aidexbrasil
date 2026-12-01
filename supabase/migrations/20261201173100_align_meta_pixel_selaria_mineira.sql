-- Keep the server-side Conversions API default aligned with the active Selaria Mineira Pixel.
UPDATE public.private_settings
SET value = '4494537674167854', updated_at = now()
WHERE key = 'meta_pixel_id'
  AND value IN ('2456602311535795', '1761447591521250');
