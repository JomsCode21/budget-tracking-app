import { DtrIncentive } from '../types';

type Holiday = {
  name: string;
  type: 'regular' | 'special';
};

export type DtrIncentiveResolution = {
  incentive: DtrIncentive;
  multiplier: number;
  label: string;
  needsManualSelection: boolean;
};

// National holiday data comes from Proclamations 1006 (2026) and 1427 (2027).
const HOLIDAYS: Record<string, Holiday> = {
  '2026-01-01': { name: "New Year's Day", type: 'regular' },
  '2026-02-17': { name: 'Chinese New Year', type: 'special' },
  '2026-04-02': { name: 'Maundy Thursday', type: 'regular' },
  '2026-04-03': { name: 'Good Friday', type: 'regular' },
  '2026-04-04': { name: 'Black Saturday', type: 'special' },
  '2026-04-09': { name: 'Araw ng Kagitingan', type: 'regular' },
  '2026-05-01': { name: 'Labor Day', type: 'regular' },
  '2026-06-12': { name: 'Independence Day', type: 'regular' },
  '2026-08-21': { name: 'Ninoy Aquino Day', type: 'special' },
  '2026-08-31': { name: 'National Heroes Day', type: 'regular' },
  '2026-11-01': { name: "All Saints' Day", type: 'special' },
  '2026-11-02': { name: "All Souls' Day", type: 'special' },
  '2026-11-30': { name: 'Bonifacio Day', type: 'regular' },
  '2026-12-08': { name: 'Feast of the Immaculate Conception', type: 'special' },
  '2026-12-24': { name: 'Christmas Eve', type: 'special' },
  '2026-12-25': { name: 'Christmas Day', type: 'regular' },
  '2026-12-30': { name: 'Rizal Day', type: 'regular' },
  '2026-12-31': { name: 'Last Day of the Year', type: 'special' },
  '2027-01-01': { name: "New Year's Day", type: 'regular' },
  '2027-02-06': { name: 'Chinese New Year', type: 'special' },
  '2027-03-25': { name: 'Maundy Thursday', type: 'regular' },
  '2027-03-26': { name: 'Good Friday', type: 'regular' },
  '2027-03-27': { name: 'Black Saturday', type: 'special' },
  '2027-04-09': { name: 'Araw ng Kagitingan', type: 'regular' },
  '2027-05-01': { name: 'Labor Day', type: 'regular' },
  '2027-06-12': { name: 'Independence Day', type: 'regular' },
  '2027-08-21': { name: 'Ninoy Aquino Day', type: 'special' },
  '2027-08-30': { name: 'National Heroes Day', type: 'regular' },
  '2027-11-01': { name: "All Saints' Day", type: 'special' },
  '2027-11-02': { name: "All Souls' Day", type: 'special' },
  '2027-11-30': { name: 'Bonifacio Day', type: 'regular' },
  '2027-12-08': { name: 'Feast of the Immaculate Conception', type: 'special' },
  '2027-12-24': { name: 'Christmas Eve', type: 'special' },
  '2027-12-25': { name: 'Christmas Day', type: 'regular' },
  '2027-12-30': { name: 'Rizal Day', type: 'regular' },
  '2027-12-31': { name: 'Last Day of the Year', type: 'special' },
};

const CALENDAR_YEARS = new Set(['2026', '2027']);
export const DTR_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

function incentiveDetails(incentive: DtrIncentive): { multiplier: number; label: string } {
  switch (incentive) {
    case 'premium_30':
      return { multiplier: 1.3, label: '+30%' };
    case 'double':
      return { multiplier: 2, label: 'Double pay' };
    default:
      return { multiplier: 1, label: 'No incentive' };
  }
}

export function resolveDtrIncentive(
  workDate: string,
  override: DtrIncentive | null,
  restDay = 0,
): DtrIncentiveResolution {
  const year = workDate.slice(0, 4);
  const holiday = HOLIDAYS[workDate] ?? null;
  const [dateYear, month, day] = workDate.split('-').map(Number);
  const weekday = new Date(Date.UTC(dateYear, month - 1, day)).getUTCDay();
  const isRestDay = weekday === restDay;
  const restDayName = DTR_WEEKDAYS[restDay] ?? DTR_WEEKDAYS[0];

  if (override !== null) {
    const details = incentiveDetails(override);
    return {
      incentive: override,
      multiplier: details.multiplier,
      label: `Manual: ${details.label}`,
      needsManualSelection: false,
    };
  }

  if (!CALENDAR_YEARS.has(year)) {
    const details = incentiveDetails(isRestDay ? 'premium_30' : 'none');
    return {
      incentive: isRestDay ? 'premium_30' : 'none',
      multiplier: details.multiplier,
      label: `Holiday calendar unavailable for ${year}; review manually`,
      needsManualSelection: true,
    };
  }

  if (isRestDay && holiday?.type === 'regular') {
    return {
      incentive: 'none',
      multiplier: 1,
      label: `${holiday.name} + ${restDayName} rest day; select incentive`,
      needsManualSelection: true,
    };
  }

  const incentive = holiday?.type === 'regular'
    ? 'double'
    : holiday?.type === 'special' || isRestDay
      ? 'premium_30'
      : 'none';
  const details = incentiveDetails(incentive);
  const reason = holiday
    ? `${holiday.name}: ${details.label}`
    : isRestDay
      ? `${restDayName} rest day: ${details.label}`
      : `Automatic: ${details.label}`;

  return {
    incentive,
    multiplier: details.multiplier,
    label: reason,
    needsManualSelection: false,
  };
}
