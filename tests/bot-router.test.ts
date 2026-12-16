import { describe, expect, it } from 'vitest';
import { routeMessage } from '../src/bot/router.js';
import type { RouteInput } from '../src/types/bot.js';

const baseInput: RouteInput = {
  botActive: true,
  handoffStatus: 'BOT_HANDLING',
  step: 'MENU',
  context: {},
  text: 'hola',
  business: {
    name: 'Barbería Demo',
    timezone: 'America/Mexico_City',
    welcomeMessage: '¡Hola! Bienvenido a Barbería Demo.',
    bookingConfirmationNote: '',
    address: 'Av. Insurgentes Sur 1234, CDMX',
    mapsUrl: 'https://maps.google.com/?q=demo',
    paymentMethods: 'Efectivo y transferencia',
    hours: [
      { weekday: 1, opensAt: '10:00', closesAt: '19:00' },
      { weekday: 5, opensAt: '10:00', closesAt: '20:00' },
    ],
  },
  staff: [{ id: 'staff-demo', name: 'Dueño Demo' }],
  products: [
    {
      id: 'svc-corte',
      name: 'Corte clásico',
      description: 'Con lavado',
      price: '250.00',
      currency: 'MXN',
      durationMinutes: 30,
    },
    {
      id: 'svc-barba',
      name: 'Barba',
      description: null,
      price: '180.00',
      currency: 'MXN',
      durationMinutes: 20,
    },
  ],
};

const bookingFixture = {
  availableDays: ['2025-03-10', '2025-03-11'],
  availableSlots: [
    { startsAtUtc: '2025-03-10T16:00:00.000Z', label: '10:00' },
    { startsAtUtc: '2025-03-10T16:30:00.000Z', label: '10:30' },
  ],
};

describe('routeMessage', () => {
  it('returns null when the bot is inactive', () => {
    const result = routeMessage({ ...baseInput, botActive: false, text: '1' });
    expect(result.reply).toBeNull();
    expect(result.step).toBe('MENU');
  });

  it('returns null during HUMAN_HANDLING', () => {
    const result = routeMessage({
      ...baseInput,
      handoffStatus: 'HUMAN_HANDLING',
      text: '1',
    });
    expect(result.reply).toBeNull();
  });

  it('shows the menu on greeting', () => {
    const result = routeMessage({ ...baseInput, text: 'hola' });
    expect(result.step).toBe('MENU');
    expect(result.reply).toContain('¡Hola! Bienvenido a Barbería Demo.');
    expect(result.reply).toContain('Por ahora responde solo con un número.');
    expect(result.reply).toContain('1️⃣ Agendar cita');
    expect(result.reply).toContain('2️⃣ Ver catálogo y precios');
    expect(result.reply).toContain('4️⃣ Hablar con una persona');
    expect(result.reply).not.toContain('No reconocí esa opción');
  });

  it('shows the menu for common greetings with punctuation or emoji', () => {
    const greetings = ['Hola!', '¡Hola!', 'Hola 👋', 'Buenos días', 'buenas tardes'];
    for (const text of greetings) {
      const result = routeMessage({ ...baseInput, text });
      expect(result.step).toBe('MENU');
      expect(result.reply).toContain('1️⃣ Agendar cita');
      expect(result.reply).not.toContain('No reconocí esa opción');
    }
  });

  it('starts booking with option 1', () => {
    const result = routeMessage({ ...baseInput, text: '1' });
    expect(result.step).toBe('BOOK_SERVICE');
    expect(result.reply).toContain('elige un servicio');
    expect(result.reply).toContain('Corte clásico');
    expect(result.context).toEqual({});
  });

  it('starts booking when option 1 has trailing punctuation', () => {
    const result = routeMessage({ ...baseInput, text: '1)' });
    expect(result.step).toBe('BOOK_SERVICE');
    expect(result.reply).toContain('Corte clásico');
  });

  it('opens the catalog with option 2', () => {
    const result = routeMessage({ ...baseInput, text: '2' });
    expect(result.step).toBe('CATALOG');
    expect(result.reply).toContain('Escribe el número del que quieras ver el detalle');
    expect(result.reply).toContain('1️⃣ Corte clásico — 30 min — $250');
    expect(result.reply).toContain('2️⃣ Barba — 20 min — $180');
    expect(result.reply).not.toContain('Con lavado');
  });

  it('returns FAQ with hours, address, maps and payments', () => {
    const result = routeMessage({ ...baseInput, text: '3' });
    expect(result.step).toBe('MENU');
    expect(result.reply).toContain('Lun 10:00–19:00');
    expect(result.reply).toContain('Vie 10:00–20:00');
    expect(result.reply).toContain('Av. Insurgentes Sur 1234, CDMX');
    expect(result.reply).toContain('https://maps.google.com/?q=demo');
    expect(result.reply).toContain('Pagos: Efectivo y transferencia');
  });

  it('shows a split schedule when the day has a meal break', () => {
    const result = routeMessage({
      ...baseInput,
      text: '3',
      business: {
        ...baseInput.business,
        hours: [
          {
            weekday: 1,
            opensAt: '10:00',
            closesAt: '19:00',
            breakStartsAt: '14:00',
            breakEndsAt: '16:00',
          },
        ],
      },
    });
    expect(result.reply).toContain('Lun 10:00–19:00 (comida 14:00–16:00)');
  });

  it('lists a closed date in the FAQ', () => {
    const result = routeMessage({
      ...baseInput,
      text: '3',
      business: {
        ...baseInput.business,
        closures: [{ date: '2026-12-25', label: 'Navidad' }],
      },
    });
    expect(result.reply).toContain('Cierres: 25/12 Navidad');
  });

  it('hands off to a human with option 4', () => {
    const result = routeMessage({ ...baseInput, text: '4' });
    expect(result.reply).toContain('comunicando con una persona');
    expect(result.reply).toContain('_En un momento te atienden por este mismo chat._');
    expect(result.handoffStatus).toBe('HUMAN_HANDLING');
  });

  it('returns to MENU with 0 from CATALOG', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'CATALOG',
      text: '0',
    });
    expect(result.step).toBe('MENU');
    expect(result.reply).toContain('1️⃣ Agendar cita');
  });

  it('opens the service card from the catalog', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'CATALOG',
      text: '1',
    });
    expect(result.step).toBe('CATALOG_DETAIL');
    expect(result.reply).toContain('*Corte clásico*');
    expect(result.reply).toContain('Con lavado');
    expect(result.reply).toContain('¿Lo reservamos?');
    expect(result.reply).toContain('1️⃣ Reservar *Corte clásico*');
    expect(result.context.productServiceId).toBe('svc-corte');
  });

  it('shows a fallback when the service has no description', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'CATALOG',
      text: '2',
    });
    expect(result.step).toBe('CATALOG_DETAIL');
    expect(result.reply).toContain('no tiene más detalle');
  });

  it('books the service shown on the card', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'CATALOG_DETAIL',
      context: {
        productServiceId: 'svc-barba',
        productName: 'Barba',
        durationMinutes: 20,
      },
      text: '1',
      booking: {
        availableDays: bookingFixture.availableDays,
        availableSlots: [],
      },
    });
    expect(result.step).toBe('BOOK_DATE');
    expect(result.context.productServiceId).toBe('svc-barba');
    expect(result.reply).toContain('Barba');
    expect(result.reply).toContain('elige un día');
    expect(result.context.productServiceId).toBe('svc-barba');
  });

  it('keeps the catalog service when several people can attend', () => {
    const result = routeMessage({
      ...baseInput,
      staff: [
        { id: 'staff-a', name: 'Luis' },
        { id: 'staff-b', name: 'Ana' },
      ],
      step: 'CATALOG_DETAIL',
      context: {
        productServiceId: 'svc-corte',
        productName: 'Corte clásico',
        durationMinutes: 30,
      },
      text: '1',
    });
    expect(result.step).toBe('BOOK_STAFF');
    expect(result.context.productServiceId).toBe('svc-corte');
    expect(result.reply).toContain('Reservar *Corte clásico* — ¿con quién?');
    expect(result.reply).toContain('1️⃣ *Luis*');
    expect(result.reply).not.toContain('elige un servicio');
  });

  it('returns to the catalog list from the service card', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'CATALOG_DETAIL',
      context: { productServiceId: 'svc-corte', productName: 'Corte clásico' },
      text: '2',
    });
    expect(result.step).toBe('CATALOG');
    expect(result.context).toEqual({});
    expect(result.reply).toContain('1️⃣ Corte clásico — 30 min — $250');
  });

  it('explains numeric mode without repeating the menu', () => {
    const result = routeMessage({ ...baseInput, text: 'xyz' });
    expect(result.step).toBe('MENU');
    expect(result.reply).toContain('solo uso los números del menú');
    expect(result.reply).not.toContain('1️⃣ Agendar cita');
  });

  it('does not treat a greeting mixed with another request as a greeting', () => {
    const result = routeMessage({ ...baseInput, text: 'hola quiero una cita' });
    expect(result.step).toBe('MENU');
    expect(result.reply).toContain('solo uso los números del menú');
    expect(result.reply).not.toContain('1️⃣ Agendar cita');
  });

  it('stays on the date step when the customer greets mid-booking', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'BOOK_DATE',
      text: 'hola',
      context: {
        productName: 'Corte clásico',
        offeredDays: bookingFixture.availableDays,
      },
      booking: {
        availableDays: bookingFixture.availableDays,
        availableSlots: [],
      },
    });
    expect(result.step).toBe('BOOK_DATE');
    expect(result.reply).toContain('del 1 al 2');
  });

  it('happy path: service → day → slot → confirm', () => {
    const service = routeMessage({
      ...baseInput,
      step: 'BOOK_SERVICE',
      text: '1',
      booking: {
        availableDays: bookingFixture.availableDays,
        availableSlots: [],
      },
    });
    expect(service.step).toBe('BOOK_DATE');
    expect(service.context.productServiceId).toBe('svc-corte');
    expect(service.context.offeredDays).toEqual(bookingFixture.availableDays);
    expect(service.reply).toContain('elige un día');

    const day = routeMessage({
      ...baseInput,
      step: 'BOOK_DATE',
      context: service.context,
      text: '1',
      booking: bookingFixture,
    });
    expect(day.step).toBe('BOOK_SLOT');
    expect(day.context.selectedDate).toBe('2025-03-10');
    expect(day.reply).toContain('10:00');
    expect(day.reply).toContain('10:30');

    const slot = routeMessage({
      ...baseInput,
      step: 'BOOK_SLOT',
      context: day.context,
      text: '1',
      booking: bookingFixture,
    });
    expect(slot.step).toBe('BOOK_CONFIRM');
    expect(slot.context.selectedSlotStartsAt).toBe(
      '2025-03-10T16:00:00.000Z',
    );
    expect(slot.reply).toContain('Confirmar cita');
    expect(slot.reply).toContain('Corte clásico');

    const confirm = routeMessage({
      ...baseInput,
      step: 'BOOK_CONFIRM',
      context: slot.context,
      text: '1',
      booking: bookingFixture,
    });
    expect(confirm.step).toBe('MENU');
    expect(confirm.appointment).toEqual({
      productServiceId: 'svc-corte',
      startsAt: '2025-03-10T16:00:00.000Z',
      endsAt: '2025-03-10T16:30:00.000Z',
      staffId: 'staff-demo',
    });
    expect(confirm.reply).toContain('quedó agendada');
    expect(confirm.reply).toContain('Dueño Demo');
    expect(confirm.reply).toContain('si quieres ver las opciones');
    expect(confirm.reply).not.toContain('1️⃣ Agendar cita');
    expect(confirm.context).toEqual({});
  });

  it('appends the business note after booking and skips the menu', () => {
    const result = routeMessage({
      ...baseInput,
      business: {
        ...baseInput.business,
        bookingConfirmationNote: 'Llega 10 min antes.',
      },
      step: 'BOOK_CONFIRM',
      context: {
        productServiceId: 'svc-corte',
        productName: 'Corte clásico',
        durationMinutes: 30,
        staffId: 'staff-demo',
        staffName: 'Dueño Demo',
        selectedSlotStartsAt: '2025-03-10T16:00:00.000Z',
      },
      text: '1',
    });
    expect(result.reply).toContain('Llega 10 min antes.');
    expect(result.reply).toContain('Cuándo:');
    expect(result.reply).not.toContain('1️⃣ Agendar cita');
  });

  it('numbers a long slot list and splits morning from afternoon', () => {
    const labels = [
      '10:00',
      '10:30',
      '11:00',
      '11:30',
      '12:00',
      '12:30',
      '13:00',
      '13:30',
      '14:00',
      '14:30',
      '15:00',
      '15:30',
    ];
    const result = routeMessage({
      ...baseInput,
      step: 'BOOK_DATE',
      text: '1',
      context: {
        productName: 'Corte clásico',
        offeredDays: ['2025-03-10'],
      },
      booking: {
        availableDays: ['2025-03-10'],
        availableSlots: labels.map((label) => ({
          startsAtUtc: `2025-03-10T${label}:00.000Z`,
          label,
        })),
      },
    });
    expect(result.step).toBe('BOOK_SLOT');
    expect(result.reply).toContain('Mañana');
    expect(result.reply).toContain('Tarde');
    expect(result.reply).toContain('1️⃣ 10:00');
    expect(result.reply).toContain('10. 14:30');
    expect(result.reply).not.toContain('1️⃣0️⃣');
  });

  it('stores cleanup on the booking and keeps the service duration in the menu', () => {
    const services = routeMessage({
      ...baseInput,
      business: { ...baseInput.business, cleanupMinutes: 10 },
      text: '1',
    });
    expect(services.reply).toContain('(30 min)');
    expect(services.reply).not.toContain('40 min');

    const booked = routeMessage({
      ...baseInput,
      business: { ...baseInput.business, cleanupMinutes: 10 },
      step: 'BOOK_CONFIRM',
      context: {
        productServiceId: 'svc-corte',
        productName: 'Corte clásico',
        durationMinutes: 30,
        staffId: 'staff-demo',
        staffName: 'Dueño Demo',
        selectedDate: '2025-03-10',
        selectedSlotStartsAt: '2025-03-10T16:00:00.000Z',
      },
      text: 'si',
    });
    expect(booked.appointment?.endsAt).toBe('2025-03-10T16:40:00.000Z');
  });

  it('returns to BOOK_SLOT when confirmation is declined', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'BOOK_CONFIRM',
      context: {
        productServiceId: 'svc-corte',
        productName: 'Corte clásico',
        durationMinutes: 30,
        selectedDate: '2025-03-10',
        selectedSlotStartsAt: '2025-03-10T16:00:00.000Z',
        offeredSlots: bookingFixture.availableSlots.map((s) => s.startsAtUtc),
      },
      text: 'no',
      booking: bookingFixture,
    });

    expect(result.step).toBe('BOOK_SLOT');
    expect(result.appointment).toBeUndefined();
    expect(result.context.selectedSlotStartsAt).toBeUndefined();
    expect(result.reply).toContain('10:00');
  });

  it('stays on BOOK_SERVICE when there are no available days', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'BOOK_SERVICE',
      text: '1',
      booking: { availableDays: [], availableSlots: [] },
    });

    expect(result.step).toBe('BOOK_SERVICE');
    expect(result.reply).toContain('No hay días disponibles');
    expect(result.reply).toContain('Corte clásico');
  });

  it('clears booking context when returning to menu with 0', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'BOOK_DATE',
      context: {
        productServiceId: 'svc-corte',
        productName: 'Corte clásico',
        durationMinutes: 30,
        offeredDays: bookingFixture.availableDays,
      },
      text: '0',
      booking: bookingFixture,
    });

    expect(result.step).toBe('MENU');
    expect(result.context).toEqual({});
  });

  it('asks who will attend when more than one person is active', () => {
    const staff = [
      { id: 'staff-a', name: 'Luis' },
      { id: 'staff-b', name: 'Ana' },
    ];
    const service = routeMessage({
      ...baseInput,
      staff,
      step: 'BOOK_SERVICE',
      text: '1',
      booking: { availableDays: [], availableSlots: [] },
    });

    expect(service.step).toBe('BOOK_STAFF');
    expect(service.context.staffId).toBeUndefined();
    expect(service.reply).toContain('Luis');
    expect(service.reply).toContain('Ana');
    expect(service.reply).toContain('Quien esté disponible');

    const anyone = routeMessage({
      ...baseInput,
      staff,
      step: 'BOOK_STAFF',
      context: service.context,
      text: '3',
      booking: {
        availableDays: bookingFixture.availableDays,
        availableSlots: [],
      },
    });

    expect(anyone.step).toBe('BOOK_DATE');
    expect(anyone.context.assignAnyStaff).toBe(true);
    expect(anyone.context.staffId).toBeUndefined();

    const chosen = routeMessage({
      ...baseInput,
      staff,
      step: 'BOOK_STAFF',
      context: service.context,
      text: '2',
      booking: {
        availableDays: bookingFixture.availableDays,
        availableSlots: [],
      },
    });

    expect(chosen.step).toBe('BOOK_DATE');
    expect(chosen.context.staffId).toBe('staff-b');
    expect(chosen.context.staffName).toBe('Ana');
    expect(chosen.context.assignAnyStaff).toBeUndefined();
  });

  it('stays on the menu when nobody can attend', () => {
    const result = routeMessage({
      ...baseInput,
      staff: [],
      text: '1',
    });

    expect(result.step).toBe('MENU');
    expect(result.reply).toContain('no hay quien atienda');
  });

  it('names whoever is free when the customer does not choose a person', () => {
    const result = routeMessage({
      ...baseInput,
      staff: [
        { id: 'staff-a', name: 'Luis' },
        { id: 'staff-b', name: 'Ana' },
      ],
      step: 'BOOK_CONFIRM',
      context: {
        productServiceId: 'svc-corte',
        productName: 'Corte clásico',
        durationMinutes: 30,
        assignAnyStaff: true,
        selectedDate: '2025-03-10',
        selectedSlotStartsAt: '2025-03-10T16:00:00.000Z',
      },
      text: '1',
    });

    expect(result.step).toBe('MENU');
    expect(result.appointment).toEqual({
      productServiceId: 'svc-corte',
      startsAt: '2025-03-10T16:00:00.000Z',
      endsAt: '2025-03-10T16:30:00.000Z',
      assignAnyStaff: true,
    });
    expect(result.reply).toContain('quien esté libre');
  });
});

const corteAppointment = {
  id: 'appt-corte',
  productServiceId: 'svc-corte',
  productName: 'Corte clásico',
  durationMinutes: 30,
  staffId: 'staff-demo',
  staffName: 'Dueño Demo',
  staffIsActive: true,
  assignAnyStaff: false,
  startsAt: '2025-03-10T16:00:00.000Z',
  endsAt: '2025-03-10T16:30:00.000Z',
};

const barbaAppointment = {
  id: 'appt-barba',
  productServiceId: 'svc-barba',
  productName: 'Barba',
  durationMinutes: 20,
  staffId: 'staff-demo',
  staffName: 'Dueño Demo',
  staffIsActive: true,
  assignAnyStaff: false,
  startsAt: '2025-03-11T18:00:00.000Z',
  endsAt: '2025-03-11T18:20:00.000Z',
};

describe('routeMessage mis citas', () => {
  it('offers Mis citas from the menu and says so when there are none', () => {
    const menu = routeMessage({ ...baseInput, text: 'hola' });
    expect(menu.reply).toContain('5️⃣ Mis citas');

    const empty = routeMessage({ ...baseInput, text: '5', upcomingAppointments: [] });
    expect(empty.step).toBe('MENU');
    expect(empty.reply).toContain('No tienes citas próximas');
    expect(empty.appointmentChange).toBeUndefined();
  });

  it('opens the only upcoming appointment directly', () => {
    const result = routeMessage({
      ...baseInput,
      text: 'citas',
      upcomingAppointments: [corteAppointment],
    });
    expect(result.step).toBe('APPOINTMENT_ACTION');
    expect(result.reply).toContain('Cancelar cita');
    expect(result.reply).toContain('Cambiar hora');
    expect(result.reply).toContain('Corte clásico');
    expect(result.reply).toContain('Lunes 10/03 a las 10:00');
    expect(result.context.appointmentId).toBe('appt-corte');
  });

  it('lists several appointments and opens the chosen one', () => {
    const list = routeMessage({
      ...baseInput,
      text: '5',
      upcomingAppointments: [corteAppointment, barbaAppointment],
    });
    expect(list.step).toBe('MY_APPOINTMENTS');
    expect(list.reply).toContain('1️⃣');
    expect(list.reply).toContain('2️⃣');
    expect(list.reply).toContain('Barba');

    const chosen = routeMessage({
      ...baseInput,
      step: 'MY_APPOINTMENTS',
      context: list.context,
      text: '2',
      upcomingAppointments: [corteAppointment, barbaAppointment],
    });
    expect(chosen.step).toBe('APPOINTMENT_ACTION');
    expect(chosen.context.appointmentId).toBe('appt-barba');
    expect(chosen.reply).toContain('Barba');
  });

  it('asks before cancelling and returns to the appointment when declined', () => {
    const declined = routeMessage({
      ...baseInput,
      step: 'CANCEL_CONFIRM',
      context: { appointmentId: 'appt-corte', offeredAppointmentIds: ['appt-corte'] },
      text: '2',
      upcomingAppointments: [corteAppointment],
    });
    expect(declined.step).toBe('APPOINTMENT_ACTION');
    expect(declined.appointmentChange).toBeUndefined();
    expect(declined.reply).toContain('Cambiar hora');
  });

  it('cancels when the customer confirms', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'CANCEL_CONFIRM',
      context: { appointmentId: 'appt-corte', offeredAppointmentIds: ['appt-corte'] },
      text: '1',
      upcomingAppointments: [corteAppointment],
    });
    expect(result.step).toBe('MENU');
    expect(result.appointmentChange).toEqual({
      type: 'cancel',
      appointmentId: 'appt-corte',
    });
    expect(result.reply).toContain('cancelé tu cita');
    expect(result.reply).toContain('horario quedó libre');
  });

  it('does not cancel the appointment when the customer goes back to the menu', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'CANCEL_CONFIRM',
      context: { appointmentId: 'appt-corte', offeredAppointmentIds: ['appt-corte'] },
      text: '0',
      upcomingAppointments: [corteAppointment],
    });
    expect(result.step).toBe('MENU');
    expect(result.appointmentChange).toBeUndefined();
    expect(result.reply).toContain('5️⃣ Mis citas');
  });

  it('reschedules to a new slot and keeps the same person', () => {
    const actionContext = {
      appointmentId: 'appt-corte',
      offeredAppointmentIds: ['appt-corte'],
      productServiceId: 'svc-corte',
      productName: 'Corte clásico',
      durationMinutes: 30,
      staffId: 'staff-demo',
      staffName: 'Dueño Demo',
    };
    const day = routeMessage({
      ...baseInput,
      step: 'APPOINTMENT_ACTION',
      context: actionContext,
      text: '2',
      upcomingAppointments: [corteAppointment],
      booking: bookingFixture,
    });
    expect(day.step).toBe('RESCHEDULE_DATE');
    expect(day.reply).toContain('para volver');
    expect(day.reply).not.toContain('para cancelar');

    const slot = routeMessage({
      ...baseInput,
      step: 'RESCHEDULE_DATE',
      context: day.context,
      text: '1',
      upcomingAppointments: [corteAppointment],
      booking: bookingFixture,
    });
    expect(slot.step).toBe('RESCHEDULE_SLOT');

    const confirm = routeMessage({
      ...baseInput,
      step: 'RESCHEDULE_SLOT',
      context: slot.context,
      text: '2',
      upcomingAppointments: [corteAppointment],
      booking: bookingFixture,
    });
    expect(confirm.step).toBe('RESCHEDULE_CONFIRM');
    expect(confirm.reply).toContain('Confirmar cambio');

    const done = routeMessage({
      ...baseInput,
      step: 'RESCHEDULE_CONFIRM',
      context: confirm.context,
      text: 'si',
      upcomingAppointments: [corteAppointment],
      booking: bookingFixture,
    });
    expect(done.step).toBe('MENU');
    expect(done.appointmentChange).toEqual({
      type: 'reschedule',
      appointmentId: 'appt-corte',
      startsAt: '2025-03-10T16:30:00.000Z',
      endsAt: '2025-03-10T17:00:00.000Z',
      staffId: 'staff-demo',
    });
    expect(done.reply).toContain('quedó para');
    expect(done.reply).toContain('Dueño Demo');
  });

  it('confirms the appointment from the reminder', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'APPOINTMENT_REMINDER',
      context: {
        appointmentId: 'appt-corte',
        offeredAppointmentIds: ['appt-corte'],
      },
      text: '1',
      upcomingAppointments: [corteAppointment],
    });
    expect(result.step).toBe('MENU');
    expect(result.appointmentChange).toEqual({
      type: 'confirm',
      appointmentId: 'appt-corte',
    });
    expect(result.reply).toContain('quedó confirmada');
  });

  it('opens reschedule from the reminder', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'APPOINTMENT_REMINDER',
      context: {
        appointmentId: 'appt-corte',
        offeredAppointmentIds: ['appt-corte'],
        productServiceId: 'svc-corte',
        productName: 'Corte clásico',
        durationMinutes: 30,
        staffId: 'staff-demo',
        staffName: 'Dueño Demo',
      },
      text: '2',
      upcomingAppointments: [corteAppointment],
      booking: bookingFixture,
    });
    expect(result.step).toBe('RESCHEDULE_DATE');
    expect(result.reply).not.toContain('No reconocí esa opción');
  });

  it('does not write when the customer picks the same time', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'RESCHEDULE_CONFIRM',
      context: {
        appointmentId: 'appt-corte',
        offeredAppointmentIds: ['appt-corte'],
        productServiceId: 'svc-corte',
        productName: 'Corte clásico',
        durationMinutes: 30,
        staffId: 'staff-demo',
        staffName: 'Dueño Demo',
        selectedDate: '2025-03-10',
        selectedSlotStartsAt: '2025-03-10T16:00:00.000Z',
      },
      text: '1',
      upcomingAppointments: [corteAppointment],
    });
    expect(result.step).toBe('MENU');
    expect(result.appointmentChange).toBeUndefined();
    expect(result.reply).toContain('sigue para');
  });

  it('does not offer new times when the person is inactive', () => {
    const result = routeMessage({
      ...baseInput,
      step: 'APPOINTMENT_ACTION',
      context: {
        appointmentId: 'appt-corte',
        offeredAppointmentIds: ['appt-corte'],
        productName: 'Corte clásico',
        staffId: 'staff-demo',
        staffName: 'Dueño Demo',
        durationMinutes: 30,
      },
      text: '2',
      upcomingAppointments: [{ ...corteAppointment, staffIsActive: false }],
      booking: bookingFixture,
    });
    expect(result.step).toBe('APPOINTMENT_ACTION');
    expect(result.appointmentChange).toBeUndefined();
    expect(result.reply).toContain('ya no está disponible');
    expect(result.reply).toContain('Cancelar cita');
  });
});
