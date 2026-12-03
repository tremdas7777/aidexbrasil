/** Existing installations remain enabled until explicitly switched off. */
export function isMetaEnabled(value: string | null | undefined): boolean {
  return value !== "false";
}