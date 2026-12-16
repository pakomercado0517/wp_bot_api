export type FlowStep =
  | 'MENU'
  | 'CATALOG'
  | 'BOOK_SERVICE'
  | 'BOOK_STAFF'
  | 'BOOK_DATE'
  | 'BOOK_SLOT'
  | 'BOOK_CONFIRM'
  | 'MY_APPOINTMENTS'
  | 'APPOINTMENT_ACTION'
  | 'CANCEL_CONFIRM'
  | 'RESCHEDULE_DATE'
  | 'RESCHEDULE_SLOT'
  | 'RESCHEDULE_CONFIRM'
  | 'APPOINTMENT_REMINDER'
  | 'CATALOG_DETAIL';

export type HandoffStatus = 'BOT_HANDLING' | 'HUMAN_HANDLING' | 'RESOLVED';

export type FlowContext = {
  productServiceId?: string;
  productName?: string;
  durationMinutes?: number;
  staffId?: string;
  staffName?: string;
  assignAnyStaff?: boolean;
  selectedDate?: string;
  selectedSlotStartsAt?: string;
  offeredDays?: string[];
  offeredSlots?: string[];
  appointmentId?: string;
  offeredAppointmentIds?: string[];
};

export type CustomerAppointmentOption = {
  id: string;
  productServiceId: string;
  productName: string;
  durationMinutes: number;
  staffId: string;
  staffName: string;
  staffIsActive: boolean;
  assignAnyStaff: boolean;
  startsAt: string;
  endsAt: string;
};

export type AppointmentChangeIntent =
  | { type: 'cancel'; appointmentId: string }
  | { type: 'confirm'; appointmentId: string }
  | {
      type: 'reschedule';
      appointmentId: string;
      startsAt: string;
      endsAt: string;
      staffId?: string;
      assignAnyStaff?: boolean;
    };

export type BotBusinessInfo = {
  name: string;
  timezone: string;
  welcomeMessage: string;
  bookingConfirmationNote: string;
  address: string;
  mapsUrl: string;
  paymentMethods: string;
  cleanupMinutes?: number;
  hours: Array<{
    weekday: number;
    opensAt: string;
    closesAt: string;
    breakStartsAt?: string | null;
    breakEndsAt?: string | null;
  }>;
  closures?: Array<{ date: string; label: string | null }>;
};

export type BotProductInfo = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  currency: string;
  durationMinutes: number;
};

export type BotStaffInfo = {
  id: string;
  name: string;
};

export type BookingSlotOption = {
  startsAtUtc: string;
  label: string;
};

export type BookingOptions = {
  availableDays: string[];
  availableSlots: BookingSlotOption[];
};

export type AppointmentIntent = {
  productServiceId: string;
  startsAt: string;
  endsAt: string;
  staffId?: string;
  assignAnyStaff?: boolean;
};

export type RouteInput = {
  botActive: boolean;
  handoffStatus: HandoffStatus;
  step: FlowStep;
  context: FlowContext;
  text: string;
  business: BotBusinessInfo;
  products: BotProductInfo[];
  staff: BotStaffInfo[];
  booking?: BookingOptions;
  upcomingAppointments?: CustomerAppointmentOption[];
};

export type RouteResult = {
  reply: string | null;
  step: FlowStep;
  context: FlowContext;
  handoffStatus?: HandoffStatus;
  appointment?: AppointmentIntent;
  appointmentChange?: AppointmentChangeIntent;
};
