import type { CarStatus, Statistiques } from '../types';

export type CarStatusStatKey = Extract<
  keyof Statistiques,
  | 'VoituresEnCirculation'
  | 'VoituresVersStation'
  | 'VoituresEnAttente'
  | 'VoituresEnCharge'
  | 'VoituresImmobilisees'
  | 'VoituresArrivees'
>;

export interface CarStatusMeta {
  status: CarStatus;
  label: string;
  colorVar: string;
  statKey: CarStatusStatKey;
}

export const CAR_STATUS_ITEMS: readonly CarStatusMeta[] = [
  {
    status: 'moving',
    label: 'En circulation',
    colorVar: 'var(--color-status-moving)',
    statKey: 'VoituresEnCirculation',
  },
  {
    status: 'to_station',
    label: 'Vers une station',
    colorVar: 'var(--color-status-to-station)',
    statKey: 'VoituresVersStation',
  },
  {
    status: 'queued',
    label: 'En attente',
    colorVar: 'var(--color-status-queued)',
    statKey: 'VoituresEnAttente',
  },
  {
    status: 'charging',
    label: 'En charge',
    colorVar: 'var(--color-status-charging)',
    statKey: 'VoituresEnCharge',
  },
  {
    status: 'stranded',
    label: 'Immobilisés',
    colorVar: 'var(--color-status-stranded)',
    statKey: 'VoituresImmobilisees',
  },
  {
    status: 'arrived',
    label: 'Arrivés',
    colorVar: 'var(--color-status-arrived)',
    statKey: 'VoituresArrivees',
  },
] as const;
