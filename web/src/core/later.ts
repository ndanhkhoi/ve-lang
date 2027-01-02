let open: () => void;
/** Settles once the garden is up and everything that could wait has been downloaded. Things far from the garden gate are only built then. */
export const later = new Promise<void>((done) => { open = done; });
export const openLater = (): void => open();
