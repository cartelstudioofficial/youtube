type Listener<T> = (payload: T) => void;

export class SimpleBus<T> {
  private listeners = new Set<Listener<T>>();
  subscribe(fn: Listener<T>): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  publish(payload: T): void {
    for (const fn of this.listeners) {
      try {
        fn(payload);
      } catch {
        /* listener failures must not break publishers */
      }
    }
  }
}

export interface CatalogueEvent {
  action: 'published' | 'unpublished' | 'updated' | 'rejected';
  slug?: string;
  gameId?: string;
  at?: string;
}

export const catalogueEvents = new SimpleBus<CatalogueEvent>();
export const userEvents = new SimpleBus<{ userId: string; payload: unknown }>();
