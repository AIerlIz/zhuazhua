import registerAuth from './auth.js';
import registerStaff from './staff.js';
import registerCustomers from './customers.js';
import registerCatalog from './catalog.js';
import registerMemberships from './memberships.js';
import registerCalendar from './calendar.js';
import registerAppointments from './appointments.js';
import registerOrders from './orders.js';
import registerBoardings from './boardings.js';
import registerGoodsOrders from './goods.js';
import registerErrands from './errands.js';
import registerGrooming from './grooming.js';
import registerRedemptions from './redemptions.js';
import registerReports from './reports.js';
import registerPwa from './pwa.js';

export function registerRoutes(router) {
  registerAuth(router);
  registerStaff(router);
  registerCustomers(router);
  registerCatalog(router);
  registerMemberships(router);
  registerCalendar(router);
  registerAppointments(router);
  registerOrders(router);
  registerBoardings(router);
  registerGoodsOrders(router);
  registerErrands(router);
  registerGrooming(router);
  registerRedemptions(router);
  registerReports(router);
  registerPwa(router);
}
