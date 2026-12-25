/** Orang yang pernah masuk di perangkat ini, supaya login berikutnya cukup pilih nama + PIN. Tidak menyimpan PIN. */
import type { MeDto } from '../../../shared/api';
import { STAFF_ROLES, type Role } from '../../../shared/domain';
import { device } from './storage';

export interface KnownAccount {
  username: string;
  name: string;
  jobTitle: string;
  role: Role;
}

const isAccount = (x: unknown): x is KnownAccount => {
  const a = x as KnownAccount | null;
  return typeof a?.username === 'string' && typeof a.name === 'string' && typeof a.jobTitle === 'string' && (STAFF_ROLES as readonly string[]).includes(a.role);
};

export const knownAccounts = (): KnownAccount[] => {
  const saved = device.get('accounts');
  return Array.isArray(saved) ? saved.filter(isAccount).slice(0, 8) : [];
};
export const forgetAccount = (username: string) => device.set('accounts', knownAccounts().filter((a) => a.username !== username));
export const rememberAccount = ({ username, name, jobTitle, role }: MeDto) =>
  device.set('accounts', [{ username, name, jobTitle, role }, ...knownAccounts().filter((a) => a.username !== username)].slice(0, 8));
