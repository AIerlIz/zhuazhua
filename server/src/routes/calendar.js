import { validationError } from '../lib/errors.js';
import { int } from '../lib/validate.js';
import { listCalendarMonth, setOverride, deleteOverride, syncIcs, listSpecialHours, setSpecialHours, deleteSpecialHours } from '../services/calendar.js';
import { getAvailability } from '../services/appointments.js';
import { ROLES } from './roles.js';

const owner = { auth: 'staff', roles: ROLES.owner };
const staff = { auth: 'staff' };

export default function registerCalendar(router) {
  router.get('/api/calendar', (ctx, req) => {
    const now = ctx.today();
    const year = Number(req.query.year || now.slice(0, 4));
    const month = Number(req.query.month || now.slice(5, 7));
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
      throw validationError('年月参数不正确');
    }
    return listCalendarMonth(ctx, year, month);
  }, staff);

  router.post('/api/calendar/overrides', (ctx, req) => setOverride(ctx, req, req.body || {}), owner);
  router.delete('/api/calendar/overrides/:date', (ctx, req) => deleteOverride(ctx, req, req.params.date), owner);
  router.post('/api/calendar/ics/sync', async (ctx, req) => syncIcs(ctx, req, { url: (req.body || {}).url }), owner);

  router.get('/api/special-hours', (ctx, req) => listSpecialHours(ctx, { from: req.query.from || undefined, to: req.query.to || undefined }), staff);
  router.post('/api/special-hours', (ctx, req) => setSpecialHours(ctx, req, req.body || {}), owner);
  router.delete('/api/special-hours/:date', (ctx, req) => deleteSpecialHours(ctx, req, req.params.date), owner);

  router.get('/api/availability', (ctx, req) => getAvailability(ctx, req.query || {}, { forCustomer: false }), staff);
}
