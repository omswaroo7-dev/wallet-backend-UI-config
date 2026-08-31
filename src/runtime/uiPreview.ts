let active = false;

export function isUiPreviewActive(): boolean {
  return import.meta.env.DEV && active;
}

export function setUiPreviewActive(next: boolean): void {
  active = import.meta.env.DEV && Boolean(next);
}
