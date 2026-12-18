import { randomUUID } from 'node:crypto';

export type NewPlayer = {
  email: string;
  password: string;
  dateOfBirth: string;
  welcomeBonus: boolean;
};

export const DAY = 24 * 60 * 60 * 1000;
export const HOUR = 60 * 60 * 1000;
export const MINUTE = 60 * 1000;

/** A unique address per call, so parallel tests never share a player. */
export function uniqueEmail(tag = 'player'): string {
  return `${tag}.${randomUUID().slice(0, 8)}@example.test`;
}

export function buildPlayer(overrides: Partial<NewPlayer> = {}): NewPlayer {
  return {
    email: uniqueEmail(),
    password: 'Str0ngPassw0rd',
    dateOfBirth: '1990-05-14',
    welcomeBonus: false,
    ...overrides,
  };
}

/** Date of birth (YYYY-MM-DD) of someone whose `years`th birthday falls on `day` (UTC). */
export function birthdayYearsBefore(day: Date, years: number): string {
  const birth = new Date(Date.UTC(day.getUTCFullYear() - years, day.getUTCMonth(), day.getUTCDate()));
  return birth.toISOString().slice(0, 10);
}

export const later = (start: Date, ms: number): Date => new Date(start.getTime() + ms);

/** "12.34" -> 1234, for arithmetic on amounts without floating-point drift. */
export const cents = (amount: string): number => Math.round(Number(amount) * 100);
