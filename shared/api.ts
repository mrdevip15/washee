/** Bentuk jawaban API. */
import type { Contents, Lang, PayMethod, Role, Speed, Stage, StaffRole, Timezone } from './domain';
import type { PricedLine, PricedService } from './pricing';

export interface StatusDto {
  needsSetup: boolean;
  demo: boolean;
  shopName: string | null;
}

export interface MeDto {
  id: string;
  name: string;
  username: string;
  jobTitle: string;
  role: Role;
  tourSeen: boolean;
}

export interface BranchDto {
  id: string;
  name: string;
  address: string;
  phone: string;
  timezone: Timezone;
}

export type ServiceDto = PricedService & { position: number };

export interface BootDto {
  me: MeDto;
  shop: { name: string; noteLang: Lang; demo: boolean; configRev: number };
  branches: BranchDto[];
  services: ServiceDto[];
}

export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
}

export interface PaymentDto {
  id: string;
  method: PayMethod;
  amount: number;
  at: string;
  by: string;
}

/** Isi cucian sebelum dan sesudah, hanya kunci yang berubah. */
export type ContentsDiff = { [K in keyof Contents]?: [before: Contents[K], after: Contents[K]] };

export type OrderEventDto = { id: string; at: string; by: string } & (
  | { kind: 'created'; data: { pieces: number } }
  | { kind: 'details_edited'; data: { total: [number, number] } }
  | { kind: 'contents_edited'; data: ContentsDiff }
  | { kind: 'stage_changed'; data: { from: Stage; to: Stage } }
  | { kind: 'paid'; data: { method: PayMethod; amount: number } }
  | { kind: 'cancelled'; data: { reason: string } }
);

export interface OrderDto {
  id: string;
  tagNo: number;
  customerId: string;
  speed: Speed;
  stage: Stage;
  lines: PricedLine[];
  contents: Contents;
  total: number;
  paid: number;
  note: string;
  receivedAt: string;
  dueAt: string;
  stageAt: string;
  cancelledAt: string | null;
  cancelReason: string;
  payments: PaymentDto[];
  events: OrderEventDto[];
  version: number;
}

export interface ChangesDto {
  rev: number;
  configRev: number;
  /** Jam server, supaya "terlambat" tidak bergantung pada jam HP yang meleset. */
  now: string;
  /** Total piutang cabang, termasuk pesanan lama yang tidak ikut dikirim. Null = tidak ada perubahan sejak `since`. */
  unpaid: number | null;
  orders: OrderDto[];
  customers: CustomerDto[];
}

/** Jawaban untuk satu pesanan, beserta pelanggannya. */
export interface OrderResultDto {
  order: OrderDto;
  customer: CustomerDto;
}

export interface StaffDto {
  id: string;
  name: string;
  jobTitle: string;
  username: string;
  role: StaffRole;
  active: boolean;
}
