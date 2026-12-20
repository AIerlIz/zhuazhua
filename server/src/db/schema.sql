-- 爪爪宠物店管理系统 · SQLite 数据库结构
-- 约定：金额一律为整数“分”；日期时间为 Asia/Shanghai 本地墙钟字符串
--   DATE: YYYY-MM-DD ; DATETIME: YYYY-MM-DD HH:mm 或 YYYY-MM-DD HH:mm:ss
-- 所有 CREATE 均幂等（IF NOT EXISTS），便于重复启动与恢复。

-- ============ 员工与系统 ============
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','frontdesk','groomer')),
  phone TEXT,
  commission_bp INTEGER,
  is_groomer INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'web',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT,
  ip TEXT,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_type TEXT NOT NULL,
  actor_id INTEGER,
  actor_name TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id INTEGER,
  detail TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS backup_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  kind TEXT NOT NULL,
  r2_status TEXT,
  r2_key TEXT,
  r2_error TEXT,
  media_file_name TEXT,
  media_size_bytes INTEGER NOT NULL DEFAULT 0,
  r2_media_key TEXT,
  r2_media_status TEXT,
  r2_media_error TEXT,
  created_at TEXT NOT NULL
);

-- ============ 客户与宠物 ============
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  wechat TEXT,
  notes TEXT,
  points_balance INTEGER NOT NULL DEFAULT 0,
  app_enabled INTEGER NOT NULL DEFAULT 0,
  app_password_hash TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  app_last_login_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  merged_into_id INTEGER,
  merged_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_sessions (
  token_hash TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT,
  ip TEXT,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS pets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  name TEXT NOT NULL,
  species TEXT NOT NULL DEFAULT 'dog',
  breed TEXT,
  gender TEXT,
  birthday TEXT,
  weight_kg REAL,
  color TEXT,
  neutered INTEGER,
  notes TEXT,
  photo_path TEXT,
  default_groomer_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pets_customer ON pets(customer_id);

CREATE TABLE IF NOT EXISTS vaccine_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'vaccine',
  name TEXT NOT NULL,
  record_date TEXT NOT NULL,
  next_due_date TEXT,
  notes TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vaccine_pet ON vaccine_records(pet_id);

CREATE TABLE IF NOT EXISTS customer_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  ref_type TEXT,
  ref_id INTEGER,
  dedupe_key TEXT UNIQUE,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_customer ON customer_notifications(customer_id, created_at);

-- 客户地址簿（上门取送 / 上门寄养 / 商品送货上门共用）
CREATE TABLE IF NOT EXISTS customer_addresses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  contact_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  address TEXT NOT NULL,
  note TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_addresses_customer ON customer_addresses(customer_id);

-- ============ 会员 ============
CREATE TABLE IF NOT EXISTS member_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  duration_months INTEGER,
  level INTEGER NOT NULL DEFAULT 1,
  weekday_discount_bp INTEGER NOT NULL DEFAULT 10000,
  holiday_discount_bp INTEGER NOT NULL DEFAULT 10000,
  opening_discount_type TEXT NOT NULL DEFAULT 'none' CHECK(opening_discount_type IN ('none','rate','amount')),
  opening_discount_value INTEGER NOT NULL DEFAULT 0,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_no TEXT UNIQUE,
  pet_id INTEGER NOT NULL REFERENCES pets(id),
  plan_id INTEGER NOT NULL REFERENCES member_plans(id),
  plan_name TEXT NOT NULL,
  plan_level INTEGER NOT NULL DEFAULT 1,
  weekday_discount_bp INTEGER NOT NULL,
  holiday_discount_bp INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  start_at TEXT NOT NULL,
  expires_at TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','upgraded','disabled')),
  upgraded_from_id INTEGER,
  note TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memberships_pet ON memberships(pet_id);

CREATE TABLE IF NOT EXISTS member_card_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  pet_id INTEGER NOT NULL REFERENCES pets(id),
  order_type TEXT NOT NULL CHECK(order_type IN ('new','renewal','upgrade')),
  plan_id INTEGER NOT NULL REFERENCES member_plans(id),
  plan_name TEXT NOT NULL,
  plan_price_cents INTEGER NOT NULL DEFAULT 0,
  plan_duration_months INTEGER,
  plan_level INTEGER NOT NULL DEFAULT 1,
  weekday_discount_bp INTEGER NOT NULL DEFAULT 10000,
  holiday_discount_bp INTEGER NOT NULL DEFAULT 10000,
  original_price_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  payable_cents INTEGER NOT NULL,
  from_plan_id INTEGER,
  from_plan_name TEXT,
  from_membership_id INTEGER,
  same_tier_count_before INTEGER,
  opening_discount_applied INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment','paid','cancelled','expired')),
  payment_method TEXT,
  source TEXT NOT NULL DEFAULT 'store' CHECK(source IN ('store','pwa')),
  membership_id INTEGER,
  expire_at TEXT,
  note TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  cancelled_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_mco_status ON member_card_orders(status);
CREATE INDEX IF NOT EXISTS idx_mco_customer ON member_card_orders(customer_id);

-- ============ 积分与兑换 ============
CREATE TABLE IF NOT EXISTS points_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  type TEXT NOT NULL,
  ref_type TEXT,
  ref_id INTEGER,
  note TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_points_customer ON points_ledger(customer_id, created_at);

CREATE TABLE IF NOT EXISTS rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'gift' CHECK(type IN ('gift','product','service')),
  points_cost INTEGER NOT NULL,
  stock INTEGER,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  reward_id INTEGER REFERENCES rewards(id),
  reward_name TEXT NOT NULL,
  reward_type TEXT NOT NULL,
  points_cost INTEGER NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  code TEXT UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('pending','completed','cancelled','expired')),
  source TEXT NOT NULL CHECK(source IN ('pwa','pos','store')),
  order_id INTEGER,
  order_item_id INTEGER,
  expires_at TEXT,
  redeemed_at TEXT,
  redeemed_by INTEGER,
  cancelled_at TEXT,
  created_by INTEGER,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_redemptions_customer ON redemptions(customer_id);
CREATE INDEX IF NOT EXISTS idx_redemptions_status ON redemptions(status);

-- ============ 服务、预约 ============
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT,
  description TEXT,
  discount_eligible INTEGER NOT NULL DEFAULT 1,
  commission_bp INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS service_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  species TEXT NOT NULL DEFAULT 'any',
  weight_min_kg REAL,
  weight_max_kg REAL,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  builtin INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  pet_id INTEGER NOT NULL REFERENCES pets(id),
  groomer_id INTEGER REFERENCES users(id),
  start_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  estimated_price_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'booked' CHECK(status IN ('pending','booked','arrived','in_service','completed','cancelled','no_show')),
  source TEXT NOT NULL DEFAULT 'store' CHECK(source IN ('store','phone','pwa')),
  notes TEXT,
  cancel_reason TEXT,
  cancelled_by TEXT,
  converted_order_id INTEGER,
  completed_at TEXT,
  errand_staff_id INTEGER,
  pickup_required INTEGER NOT NULL DEFAULT 0,
  pickup_at TEXT,
  pickup_address_id INTEGER,
  pickup_address_text TEXT,
  pickup_status TEXT NOT NULL DEFAULT 'none',
  pickup_done_at TEXT,
  pickup_fee_cents INTEGER NOT NULL DEFAULT 0,
  dropoff_required INTEGER NOT NULL DEFAULT 0,
  dropoff_at TEXT,
  dropoff_address_id INTEGER,
  dropoff_address_text TEXT,
  dropoff_status TEXT NOT NULL DEFAULT 'none',
  dropoff_done_at TEXT,
  dropoff_fee_cents INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appt_start ON appointments(start_at);
CREATE INDEX IF NOT EXISTS idx_appt_groomer ON appointments(groomer_id, start_at);

CREATE TABLE IF NOT EXISTS appointment_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL,
  variant_id INTEGER NOT NULL,
  service_name TEXT NOT NULL,
  variant_name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  duration_minutes INTEGER NOT NULL,
  discount_eligible INTEGER NOT NULL DEFAULT 1,
  commission_bp INTEGER NOT NULL DEFAULT 0
);

-- ============ 收银 ============
CREATE TABLE IF NOT EXISTS parked_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT,
  payload TEXT NOT NULL,
  created_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL DEFAULT 'paid' CHECK(status IN ('paid','refunded')),
  source TEXT NOT NULL DEFAULT 'pos' CHECK(source IN ('pos','appointment','boarding')),
  appointment_id INTEGER,
  boarding_id INTEGER,
  member_discount_total_cents INTEGER NOT NULL DEFAULT 0,
  subtotal_cents INTEGER NOT NULL,
  manual_discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  points_earned INTEGER NOT NULL DEFAULT 0,
  day_type TEXT,
  remark TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  refunded_at TEXT,
  refunded_by INTEGER,
  refund_reason TEXT,
  goods_order_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  pet_id INTEGER,
  item_type TEXT NOT NULL CHECK(item_type IN ('service','product','reward','boarding','fee')),
  ref_id INTEGER,
  product_id INTEGER,
  sku_id INTEGER,
  name TEXT NOT NULL,
  spec TEXT,
  qty INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  discount_eligible INTEGER NOT NULL DEFAULT 0,
  member_bp_applied INTEGER NOT NULL DEFAULT 10000,
  member_discount_cents INTEGER NOT NULL DEFAULT 0,
  line_after_member_cents INTEGER NOT NULL DEFAULT 0,
  order_discount_alloc_cents INTEGER NOT NULL DEFAULT 0,
  net_amount_cents INTEGER NOT NULL DEFAULT 0,
  points_cost INTEGER NOT NULL DEFAULT 0,
  commission_user_id INTEGER,
  commission_bp INTEGER NOT NULL DEFAULT 0,
  commission_cents INTEGER NOT NULL DEFAULT 0,
  meta_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

-- ============ 商品与库存（多 SKU） ============
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT,
  description TEXT,
  discount_eligible INTEGER NOT NULL DEFAULT 1,
  commission_bp INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_skus (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  spec TEXT NOT NULL DEFAULT '标准',
  barcode TEXT,
  unit TEXT NOT NULL DEFAULT '件',
  price_cents INTEGER NOT NULL,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  expiry_remind_days INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_skus_product ON product_skus(product_id);
CREATE INDEX IF NOT EXISTS idx_skus_barcode ON product_skus(barcode);

CREATE TABLE IF NOT EXISTS product_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku_id INTEGER NOT NULL REFERENCES product_skus(id),
  qty_initial INTEGER NOT NULL,
  qty_remaining INTEGER NOT NULL,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  expiry_date TEXT,
  note TEXT,
  received_at TEXT NOT NULL,
  created_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_batches_sku ON product_batches(sku_id);

CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku_id INTEGER NOT NULL REFERENCES product_skus(id),
  type TEXT NOT NULL,
  qty_delta INTEGER NOT NULL,
  batch_id INTEGER,
  unit_cost_cents INTEGER,
  ref_type TEXT,
  ref_id INTEGER,
  note TEXT,
  operator_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moves_sku ON stock_moves(sku_id, created_at);

CREATE TABLE IF NOT EXISTS order_item_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  batch_id INTEGER NOT NULL REFERENCES product_batches(id),
  qty INTEGER NOT NULL,
  cost_cents INTEGER NOT NULL
);

-- ============ 寄养 ============
CREATE TABLE IF NOT EXISTS room_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  daily_price_cents INTEGER NOT NULL,
  discount_eligible INTEGER NOT NULL DEFAULT 1,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  room_type_id INTEGER NOT NULL REFERENCES room_types(id),
  disabled INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS boardings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  boarding_no TEXT NOT NULL UNIQUE,
  boarding_type TEXT NOT NULL DEFAULT 'store' CHECK(boarding_type IN ('store','home')),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  pet_id INTEGER NOT NULL REFERENCES pets(id),
  cage_id INTEGER REFERENCES cages(id),
  room_type_id INTEGER REFERENCES room_types(id),
  room_type_name TEXT NOT NULL DEFAULT '',
  daily_rate_cents INTEGER NOT NULL,
  discount_eligible INTEGER NOT NULL DEFAULT 1,
  checkin_date TEXT NOT NULL,
  expected_checkout_date TEXT NOT NULL,
  visit_time TEXT,
  address_id INTEGER,
  address_text TEXT,
  errand_staff_id INTEGER,
  pickup_required INTEGER NOT NULL DEFAULT 0,
  pickup_at TEXT,
  pickup_address_id INTEGER,
  pickup_address_text TEXT,
  pickup_status TEXT NOT NULL DEFAULT 'none',
  pickup_done_at TEXT,
  pickup_fee_cents INTEGER NOT NULL DEFAULT 0,
  dropoff_required INTEGER NOT NULL DEFAULT 0,
  dropoff_at TEXT,
  dropoff_address_id INTEGER,
  dropoff_address_text TEXT,
  dropoff_status TEXT NOT NULL DEFAULT 'none',
  dropoff_done_at TEXT,
  dropoff_fee_cents INTEGER NOT NULL DEFAULT 0,
  actual_checkin_at TEXT,
  actual_checkout_at TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('pending','confirmed','in_house','in_service','completed','checked_out','cancelled')),
  source TEXT NOT NULL DEFAULT 'store' CHECK(source IN ('store','pwa')),
  belongings TEXT,
  notes TEXT,
  deposit_cents INTEGER NOT NULL DEFAULT 0,
  deposit_method TEXT,
  deposit_received_at TEXT,
  deposit_used_cents INTEGER NOT NULL DEFAULT 0,
  deposit_refunded_cents INTEGER NOT NULL DEFAULT 0,
  deposit_refund_method TEXT,
  deposit_refunded_at TEXT,
  order_id INTEGER,
  cancelled_reason TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_boardings_status ON boardings(status);
CREATE INDEX IF NOT EXISTS idx_boardings_cage ON boardings(cage_id);
CREATE INDEX IF NOT EXISTS idx_boardings_type ON boardings(boarding_type);

CREATE TABLE IF NOT EXISTS boarding_care_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  boarding_id INTEGER NOT NULL REFERENCES boardings(id) ON DELETE CASCADE,
  logged_at TEXT NOT NULL,
  food TEXT,
  water TEXT,
  walk TEXT,
  poop TEXT,
  mood TEXT,
  notes TEXT,
  visible_to_customer INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_care_logs_boarding ON boarding_care_logs(boarding_id, logged_at);

CREATE TABLE IF NOT EXISTS boarding_care_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_id INTEGER NOT NULL REFERENCES boarding_care_logs(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 护理记录视频：数量不限（受单次上传 200MB 总大小限制），服务器不转码
CREATE TABLE IF NOT EXISTS boarding_care_videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_id INTEGER NOT NULL REFERENCES boarding_care_logs(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_care_videos_log ON boarding_care_videos(log_id);

-- ============ 洗护记录（按预约 / 订单服务行，每次服务一条） ============
CREATE TABLE IF NOT EXISTS grooming_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  pet_id INTEGER NOT NULL REFERENCES pets(id),
  appointment_id INTEGER,
  order_id INTEGER,
  order_item_id INTEGER,
  coat_skin TEXT,
  style TEXT,
  advice_feedback TEXT,
  notes TEXT,
  visible_to_customer INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER,
  updated_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_grooming_appt ON grooming_records(appointment_id) WHERE appointment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_grooming_order_item ON grooming_records(order_item_id) WHERE order_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_grooming_customer ON grooming_records(customer_id);
CREATE INDEX IF NOT EXISTS idx_grooming_order ON grooming_records(order_id);

CREATE TABLE IF NOT EXISTS grooming_record_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id INTEGER NOT NULL REFERENCES grooming_records(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_grooming_photos_record ON grooming_record_photos(record_id);

CREATE TABLE IF NOT EXISTS grooming_record_videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id INTEGER NOT NULL REFERENCES grooming_records(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_grooming_videos_record ON grooming_record_videos(record_id);

-- ============ 节假日日历与特殊营业时间 ============
CREATE TABLE IF NOT EXISTS calendar_overrides (
  date TEXT PRIMARY KEY,
  day_type TEXT NOT NULL CHECK(day_type IN ('holiday','workday')),
  name TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','ics')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS special_hours (
  date TEXT PRIMARY KEY,
  closed INTEGER NOT NULL DEFAULT 0,
  open_time TEXT,
  close_time TEXT,
  note TEXT,
  updated_at TEXT NOT NULL
);

-- ============ 线上商品订单（需求 16） ============
CREATE TABLE IF NOT EXISTS goods_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  pet_id INTEGER,
  delivery_type TEXT NOT NULL DEFAULT 'pickup' CHECK(delivery_type IN ('delivery','pickup')),
  address_id INTEGER,
  address_text TEXT,
  delivery_at TEXT,
  errand_staff_id INTEGER,
  delivery_status TEXT NOT NULL DEFAULT 'none',
  delivery_done_at TEXT,
  items_total_cents INTEGER NOT NULL DEFAULT 0,
  member_discount_cents INTEGER NOT NULL DEFAULT 0,
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  delivery_fee_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  points_earned INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment','paid','cancelled')),
  source TEXT NOT NULL DEFAULT 'pwa' CHECK(source IN ('pwa','store')),
  payment_method TEXT,
  order_id INTEGER,
  note TEXT,
  cancelled_reason TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  cancelled_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_goods_orders_status ON goods_orders(status);
CREATE INDEX IF NOT EXISTS idx_goods_orders_customer ON goods_orders(customer_id);

CREATE TABLE IF NOT EXISTS goods_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  goods_order_id INTEGER NOT NULL REFERENCES goods_orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL,
  sku_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  spec TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '件',
  qty INTEGER NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  discount_eligible INTEGER NOT NULL DEFAULT 1,
  member_bp_applied INTEGER NOT NULL DEFAULT 0,
  member_discount_cents INTEGER NOT NULL DEFAULT 0,
  line_after_member_cents INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_goods_order_items_go ON goods_order_items(goods_order_id);
