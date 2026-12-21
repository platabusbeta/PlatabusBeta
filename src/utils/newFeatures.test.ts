import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDirectTripShareUrl,
  buildWhatsAppTripMessage,
  parseDirectTripParams,
} from './accessibility';
import {
  CITIZEN_REPORT_CATEGORY_LIST,
  REPORT_EXPIRATION_MS,
  createCitizenReport,
  formatReportAge,
  formatReportClock,
  isReportExpired,
  voteCitizenReport,
} from './citizenReports';
import {
  computeTripSchedule,
  formatMinutesToHHMM,
  getRouteServiceStatus,
  parseTimeToMinutes,
} from './schedule';
import { PLATABUS_NETWORK } from '../data/platabusNetwork';
import { planTrip } from './routing';

describe('schedule helpers', () => {
  it('parses valid HH:MM times and rejects invalid values', () => {
    assert.equal(parseTimeToMinutes('06:00'), 360);
    assert.equal(parseTimeToMinutes('22:15'), 1335);
    assert.equal(parseTimeToMinutes('0:05'), 5);
    assert.equal(parseTimeToMinutes('24:00'), null);
    assert.equal(parseTimeToMinutes('12:60'), null);
    assert.equal(parseTimeToMinutes('abc'), null);
  });

  it('formats minutes modulo 24h cleanly', () => {
    assert.equal(formatMinutesToHHMM(360), '06:00');
    assert.equal(formatMinutesToHHMM(1440), '00:00');
    assert.equal(formatMinutesToHHMM(-15), '23:45');
  });

  it('determines route service status accurately against device minutes', () => {
    assert.equal(getRouteServiceStatus('06:00', '22:00', 360).inService, true);
    assert.equal(getRouteServiceStatus('06:00', '22:00', 1320).inService, true);
    assert.equal(getRouteServiceStatus('06:00', '22:00', 359).inService, false);
    assert.equal(getRouteServiceStatus('06:00', '22:00', 1321).inService, false);
    assert.equal(getRouteServiceStatus('06:00', '22:00', 600).statusLabel, 'En servicio');
    assert.equal(getRouteServiceStatus('06:00', '22:00', 120).statusLabel, 'Fuera de horario');
  });

  it('computes depart_at, arrive_by, and out-of-service warnings', () => {
    const plan = planTrip(0, 10, 'balanced');
    assert.ok(plan, 'expected a valid sample trip plan');

    const depart = computeTripSchedule(plan, 'depart_at', '08:30', {});
    assert.equal(depart.departureLabel, '08:30');
    assert.equal(depart.arrivalMinutes - depart.departureMinutes, Math.round(plan.totalEstimatedMin));
    assert.equal(depart.isOutOfService, false);

    const arrive = computeTripSchedule(plan, 'arrive_by', '10:00', {});
    assert.equal(arrive.arrivalLabel, '10:00');
    assert.equal(arrive.arrivalMinutes - arrive.departureMinutes, Math.round(plan.totalEstimatedMin));

    const early = computeTripSchedule(plan, 'depart_at', '03:00', {});
    assert.equal(early.isOutOfService, true);
    assert.ok(early.outOfServiceRoutes.length >= 1);
    assert.equal(early.outOfServiceRoutes[0].reason, 'antes');

    const late = computeTripSchedule(plan, 'depart_at', '23:55', {});
    assert.equal(late.isOutOfService, true);
    assert.ok(late.dayShiftNotice !== null);
    assert.equal(late.outOfServiceRoutes[0].reason, 'despues');

    const prevDay = computeTripSchedule(plan, 'arrive_by', '00:01', {});
    assert.ok(prevDay.dayShiftNotice !== null);
  });
});

describe('citizenReports helpers', () => {
  it('exposes the 5 required Waze-style categories', () => {
    const ids = CITIZEN_REPORT_CATEGORY_LIST.map((c) => c.id);
    assert.deepEqual(ids, ['desvio', 'parada_llena', 'retraso', 'accidente', 'obra']);
  });

  it('creates, switches votes without double-counting, and expires properly', () => {
    const baseTime = new Date('2026-12-20T12:00:00.000Z');
    const created = createCitizenReport({
      category: 'retraso',
      routeCode: 'T1',
      note: '  Tráfico lento en bulevar  ',
      lat: 22.7681234,
      lng: -102.5731234,
      now: baseTime,
    });

    assert.equal(created.activeVotes, 1);
    assert.equal(created.resolvedVotes, 0);
    assert.equal(created.userVote, 'active');
    assert.equal(created.note, 'Tráfico lento en bulevar');
    assert.equal(isReportExpired(created, baseTime.getTime() + 5 * 60_000), false);
    assert.equal(isReportExpired(created, baseTime.getTime() + REPORT_EXPIRATION_MS + 1), true);

    // Repeating same vote should not double-count
    let list = voteCitizenReport([created], created.id, 'active');
    assert.equal(list[0].activeVotes, 1);
    assert.equal(list[0].resolvedVotes, 0);

    // Switching vote moves count from active to resolved
    list = voteCitizenReport(list, created.id, 'resolved');
    assert.equal(list[0].activeVotes, 0);
    assert.equal(list[0].resolvedVotes, 1);
    assert.equal(list[0].userVote, 'resolved');

    // Community consensus marks report visually expired
    const communityResolved = { ...list[0], activeVotes: 0, resolvedVotes: 2 };
    assert.equal(isReportExpired(communityResolved, baseTime.getTime() + 60_000), true);

    assert.match(formatReportClock(created.createdAt), /^\d{2}:\d{2}$/);
    assert.equal(formatReportAge(created.createdAt, baseTime.getTime() + 30_000), 'Justo ahora');
    assert.equal(formatReportAge(created.createdAt, baseTime.getTime() + 5 * 60_000), 'Hace 5 min');
  });
});

describe('direct trip share links and WhatsApp message', () => {
  it('round-trips origin, dest, preference, and schedule parameters', () => {
    const shareUrl = buildDirectTripShareUrl(
      'https://platabus.local/',
      'P01',
      'P10',
      'least_walking',
      'arrive_by',
      '09:15'
    );
    const parsedUrl = new URL(shareUrl);
    const parsed = parseDirectTripParams(parsedUrl.search);

    assert.deepEqual(parsed, {
      originCode: 'P01',
      destCode: 'P10',
      preference: 'least_walking',
      scheduleMode: 'arrive_by',
      scheduleTime: '09:15',
    });

    const plan = planTrip(0, 10, 'balanced');
    assert.ok(plan);
    const msg = buildWhatsAppTripMessage(plan, PLATABUS_NETWORK.stops, {}, {
      departureLabel: '08:40',
      arrivalLabel: '09:15',
      shareUrl,
    });
    assert.match(msg, /Salida: 08:40 · Llegada: 09:15/);
    assert.match(msg, /Ver ruta en el mapa:/);
    assert.match(msg, /origen=P01/);
  });
});
