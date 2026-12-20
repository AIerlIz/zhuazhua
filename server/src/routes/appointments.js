import { int } from '../lib/validate.js';
import { forbidden } from '../lib/errors.js';
import {
  getAppointmentDetail,
  createAppointment,
  updateAppointmentStatus,
  rescheduleAppointment,
  listAppointments,
  listGroomerDayAppointments,
  resolveDefaultGroomer,
} from '../services/appointments.js';
import { staffPerformance } from '../services/performance.js';
import { ROLES } from './roles.js';

const front = { auth: 'staff', roles: ROLES.front };
const staff = { auth: 'staff' };
const idOf = (req) => int(req.params.id, { name: '预约', required: true, min: 1 });

function staffDetail(ctx, req, id) {
  const a = getAppointmentDetail(ctx, id);
  if (req.staff.role === 'groomer' && a.groomer_id !== req.staff.id && a.errand_staff_id !== req.staff.id) throw forbidden('只能查看自己名下的预约');
  return a;
}

export default function registerAppointments(router) {
  // ---- 门店后台 ----
  router.get('/api/appointments', (ctx, req) => listAppointments(ctx, req.query || {}, { staff: req.staff }), staff);
  router.post('/api/appointments', (ctx, req) => createAppointment(ctx, req, req.body || {}, { source: (req.body || {}).source === 'phone' ? 'phone' : 'store' }), front);
  router.get('/api/appointments/:id', (ctx, req) => staffDetail(ctx, req, idOf(req)), staff);
  router.post('/api/appointments/:id/status', (ctx, req) => updateAppointmentStatus(ctx, req, idOf(req), req.body || {}), staff);
  router.post('/api/appointments/:id/reschedule', (ctx, req) => rescheduleAppointment(ctx, req, idOf(req), req.body || {}), front);
  // 预约默认美容师（宠物默认优先，其次全局默认；无可用默认时为 null）
  router.get('/api/booking-defaults', (ctx, req) => {
    let petId = null;
    if (req.query.pet_id !== undefined && req.query.pet_id !== '') petId = int(req.query.pet_id, { name: '宠物', required: true, min: 1 });
    return { pet_id: petId, default_groomer_id: resolveDefaultGroomer(ctx, petId) };
  }, staff);

  // ---- 员工安卓 App（美容师） ----
  router.get('/api/app/appointments', (ctx, req) => {
    let staffId = req.staff.id;
    if (req.query.groomer_id && (req.staff.role === 'owner' || req.staff.role === 'frontdesk')) {
      staffId = int(req.query.groomer_id, { name: '美容师', min: 1 });
    }
    return { date: req.query.date || ctx.today(), items: listGroomerDayAppointments(ctx, staffId, req.query.date) };
  }, staff);
  router.get('/api/app/appointments/:id', (ctx, req) => staffDetail(ctx, req, idOf(req)), staff);
  router.post('/api/app/appointments/:id/status', (ctx, req) => updateAppointmentStatus(ctx, req, idOf(req), req.body || {}), staff);
  router.get('/api/app/me/performance', (ctx, req) => staffPerformance(ctx, req.staff.id, req.query.month), staff);
}
