import { DateTime } from 'luxon';
import type {
  AppointmentIntent,
  BookingSlotOption,
  BotBusinessInfo,
  BotProductInfo,
  BotStaffInfo,
  FlowContext,
  FlowStep,
  RouteInput,
  RouteResult,
} from '../types/bot.js';

const EMPTY_CONTEXT: FlowContext = {};

const WEEKDAY_LABELS = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

const GREETINGS = new Set([
  'hola',
  'buenas',
  'buenas tardes',
  'buenas noches',
  'buen dia',
  'buenos dias',
  'que tal',
  'hey',
  'hi',
  'hello',
]);

function normalizeText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMenuCommand(normalized: string): boolean {
  return normalized === '0' || normalized === 'menu';
}

function isGreeting(normalized: string): boolean {
  return GREETINGS.has(normalized);
}

function isAffirmative(normalized: string): boolean {
  return normalized === '1' || normalized === 'si' || normalized === 's';
}

function isNegative(normalized: string): boolean {
  return normalized === '2' || normalized === 'no' || normalized === 'n';
}

function parseChoiceIndex(normalized: string, max: number): number | null {
  if (!/^\d+$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  if (value < 1 || value > max) {
    return null;
  }
  return value - 1;
}

function clearBookingContext(_context: FlowContext): FlowContext {
  return {};
}

function bookingProductContext(context: FlowContext): FlowContext {
  const next: FlowContext = {};
  if (context.productServiceId !== undefined) {
    next.productServiceId = context.productServiceId;
  }
  if (context.productName !== undefined) {
    next.productName = context.productName;
  }
  if (context.durationMinutes !== undefined) {
    next.durationMinutes = context.durationMinutes;
  }
  if (context.staffId !== undefined) {
    next.staffId = context.staffId;
  }
  if (context.staffName !== undefined) {
    next.staffName = context.staffName;
  }
  if (context.assignAnyStaff === true) {
    next.assignAnyStaff = true;
  }
  return next;
}

function confirmWithWhom(input: RouteInput): string {
  if (input.context.assignAnyStaff === true) {
    return 'quien esté libre';
  }
  if (input.context.staffName !== undefined) {
    return input.context.staffName;
  }
  if (input.staff.length === 1) {
    return input.staff[0]!.name;
  }
  return 'el equipo';
}

function buildMenuText(business: BotBusinessInfo): string {
  return [
    business.welcomeMessage,
    '',
    `*${business.name}* — Elige una opción:`,
    '1. Ver catálogo',
    '2. Agendar cita',
    '3. Horario y ubicación',
    '4. Hablar con una persona',
    '',
    'Escribe *0* o *menú* para volver aquí.',
  ].join('\n');
}

function buildCatalogText(products: BotProductInfo[]): string {
  if (products.length === 0) {
    return [
      'Por ahora no hay servicios disponibles.',
      '',
      'Escribe *0* o *menú* para volver al inicio.',
    ].join('\n');
  }

  const lines = products.map((product, index) => {
    const desc =
      product.description !== null && product.description.length > 0
        ? `\n   ${product.description}`
        : '';
    return `${index + 1}. *${product.name}* — $${product.price} ${product.currency} (${product.durationMinutes} min)${desc}`;
  });

  return [
    '*Catálogo*',
    '',
    ...lines,
    '',
    'Escribe *0* o *menú* para volver al inicio.',
  ].join('\n');
}

function buildFaqText(business: BotBusinessInfo): string {
  const hourLines =
    business.hours.length === 0
      ? ['Horario: consulta pendiente.']
      : [
          '*Horario*',
          ...[...business.hours]
            .sort((a, b) => a.weekday - b.weekday)
            .map((hour) => {
              const label = WEEKDAY_LABELS[hour.weekday] ?? `Día ${hour.weekday}`;
              return `${label}: ${hour.opensAt} – ${hour.closesAt}`;
            }),
        ];

  const sections: string[] = [...hourLines];

  if (business.address.trim().length > 0) {
    sections.push('', `*Dirección*\n${business.address}`);
  }
  if (business.mapsUrl.trim().length > 0) {
    sections.push('', `*Mapa*\n${business.mapsUrl}`);
  }

  sections.push(
    '',
    `*Métodos de pago*\n${business.paymentMethods}`,
    '',
    'Escribe *0* o *menú* para volver al inicio.',
  );

  return sections.join('\n');
}

function formatDayLabel(date: string, timezone: string): string {
  const dt = DateTime.fromISO(date, { zone: timezone });
  if (!dt.isValid) {
    return date;
  }
  const weekday = WEEKDAY_LABELS[dt.weekday === 7 ? 0 : dt.weekday] ?? date;
  return `${weekday} ${dt.toFormat('dd/MM')}`;
}

function buildServicePrompt(products: BotProductInfo[]): string {
  if (products.length === 0) {
    return [
      'Por ahora no hay servicios para agendar.',
      '',
      'Escribe *0* o *menú* para volver al inicio.',
    ].join('\n');
  }

  const lines = products.map(
    (product, index) =>
      `${index + 1}. *${product.name}* (${product.durationMinutes} min)`,
  );

  return [
    '*Agendar cita — elige un servicio*',
    '',
    ...lines,
    '',
    'Escribe el número del servicio. *0* o *menú* para cancelar.',
  ].join('\n');
}

function buildStaffPrompt(staff: BotStaffInfo[]): string {
  const lines = staff.map(
    (person, index) => `${index + 1}. *${person.name}*`,
  );
  lines.push(`${staff.length + 1}. Quien esté disponible`);

  return [
    '*Agendar cita — ¿con quién?*',
    '',
    ...lines,
    '',
    'Escribe el número. *0* o *menú* para cancelar.',
  ].join('\n');
}

function buildDatePrompt(
  days: string[],
  timezone: string,
  productName: string,
): string {
  if (days.length === 0) {
    return [
      `No hay días disponibles para *${productName}* en los próximos 7 días.`,
      '',
      'Escribe *0* o *menú* para volver, o elige otro servicio escribiendo otro número.',
    ].join('\n');
  }

  const lines = days.map(
    (day, index) => `${index + 1}. ${formatDayLabel(day, timezone)}`,
  );

  return [
    `*${productName}* — elige un día`,
    '',
    ...lines,
    '',
    'Escribe el número del día. *0* o *menú* para cancelar.',
  ].join('\n');
}

function buildSlotPrompt(
  slots: BookingSlotOption[],
  productName: string,
  date: string,
  timezone: string,
): string {
  if (slots.length === 0) {
    return [
      `No hay horarios libres el ${formatDayLabel(date, timezone)} para *${productName}*.`,
      '',
      'Elige otro día o escribe *0* / *menú* para cancelar.',
    ].join('\n');
  }

  const lines = slots.map((slot, index) => `${index + 1}. ${slot.label}`);

  return [
    `*${productName}* — ${formatDayLabel(date, timezone)}`,
    'Elige un horario:',
    '',
    ...lines,
    '',
    'Escribe el número. *0* o *menú* para cancelar.',
  ].join('\n');
}

function buildConfirmPrompt(
  productName: string,
  startsAtUtc: string,
  timezone: string,
  withWhom: string,
): string {
  const local = DateTime.fromISO(startsAtUtc, { zone: 'utc' }).setZone(timezone);
  const when = local.isValid
    ? `${formatDayLabel(local.toISODate()!, timezone)} a las ${local.toFormat('HH:mm')}`
    : startsAtUtc;

  return [
    '*Confirmar cita*',
    '',
    `Servicio: *${productName}*`,
    `Con: *${withWhom}*`,
    `Cuándo: ${when}`,
    '',
    '1. Sí, confirmar',
    '2. No, elegir otra hora',
    '',
    '*0* o *menú* para cancelar.',
  ].join('\n');
}

function stay(
  step: FlowStep,
  context: FlowContext,
  reply: string,
): RouteResult {
  return { reply, step, context };
}

function goMenu(business: BotBusinessInfo, context?: FlowContext): RouteResult {
  return stay('MENU', clearBookingContext(context ?? EMPTY_CONTEXT), buildMenuText(business));
}

function availableDays(input: RouteInput): string[] {
  return input.booking?.availableDays ?? input.context.offeredDays ?? [];
}

function availableSlots(input: RouteInput): BookingSlotOption[] {
  if (input.booking?.availableSlots !== undefined) {
    return input.booking.availableSlots;
  }
  const offered = input.context.offeredSlots ?? [];
  return offered.map((startsAtUtc) => {
    const local = DateTime.fromISO(startsAtUtc, { zone: 'utc' }).setZone(
      input.business.timezone,
    );
    return {
      startsAtUtc,
      label: local.isValid ? local.toFormat('HH:mm') : startsAtUtc,
    };
  });
}

function handleMenu(input: RouteInput, normalized: string): RouteResult {
  if (normalized === '1' || normalized === 'catalogo' || normalized === 'catalog') {
    return stay('CATALOG', clearBookingContext(input.context), buildCatalogText(input.products));
  }

  if (normalized === '2' || normalized === 'agendar' || normalized === 'cita') {
    if (input.products.length === 0) {
      return stay(
        'MENU',
        clearBookingContext(input.context),
        [
          'Por ahora no hay servicios para agendar.',
          '',
          buildMenuText(input.business),
        ].join('\n'),
      );
    }

    if (input.staff.length === 0) {
      return stay(
        'MENU',
        clearBookingContext(input.context),
        [
          'Por ahora no hay quien atienda.',
          '',
          buildMenuText(input.business),
        ].join('\n'),
      );
    }

    return stay(
      'BOOK_SERVICE',
      clearBookingContext(input.context),
      buildServicePrompt(input.products),
    );
  }

  if (
    normalized === '3' ||
    normalized === 'horario' ||
    normalized === 'ubicacion' ||
    normalized === 'info' ||
    normalized === 'faq'
  ) {
    return stay('MENU', input.context, buildFaqText(input.business));
  }

  if (
    normalized === '4' ||
    normalized === 'humano' ||
    normalized === 'persona' ||
    normalized === 'asesor'
  ) {
    return {
      reply:
        'Te estoy pasando con una persona de nuestro equipo. En un momento te atienden. Mientras tanto el bot queda en silencio.',
      step: input.step,
      context: input.context,
      handoffStatus: 'HUMAN_HANDLING',
    };
  }

  if (normalized.length === 0 || isMenuCommand(normalized) || isGreeting(normalized)) {
    return goMenu(input.business, input.context);
  }

  return stay(
    'MENU',
    input.context,
    ['No reconocí esa opción.', '', buildMenuText(input.business)].join('\n'),
  );
}

function handleCatalog(input: RouteInput, normalized: string): RouteResult {
  if (isMenuCommand(normalized)) {
    return goMenu(input.business, input.context);
  }

  return stay('CATALOG', input.context, buildCatalogText(input.products));
}

function handleBookService(input: RouteInput, normalized: string): RouteResult {
  const index = parseChoiceIndex(normalized, input.products.length);
  if (index === null) {
    return stay(
      'BOOK_SERVICE',
      input.context,
      ['No reconocí esa opción.', '', buildServicePrompt(input.products)].join(
        '\n',
      ),
    );
  }

  const product = input.products[index]!;
  const productContext: FlowContext = {
    productServiceId: product.id,
    productName: product.name,
    durationMinutes: product.durationMinutes,
  };

  if (input.staff.length === 0) {
    return stay(
      'MENU',
      clearBookingContext(input.context),
      [
        'Por ahora no hay quien atienda.',
        '',
        buildMenuText(input.business),
      ].join('\n'),
    );
  }

  if (input.staff.length > 1) {
    return stay('BOOK_STAFF', productContext, buildStaffPrompt(input.staff));
  }

  const person = input.staff[0]!;
  const days = availableDays(input);
  const nextContext: FlowContext = {
    ...productContext,
    staffId: person.id,
    staffName: person.name,
    offeredDays: days,
  };

  if (days.length === 0) {
    return stay(
      'BOOK_SERVICE',
      nextContext,
      [
        `No hay días disponibles para *${product.name}* en los próximos 7 días.`,
        '',
        buildServicePrompt(input.products),
      ].join('\n'),
    );
  }

  return stay(
    'BOOK_DATE',
    nextContext,
    buildDatePrompt(days, input.business.timezone, product.name),
  );
}

function handleBookStaff(input: RouteInput, normalized: string): RouteResult {
  const productName = input.context.productName ?? 'servicio';
  const choiceCount = input.staff.length + 1;
  const index = parseChoiceIndex(normalized, choiceCount);

  if (index === null) {
    return stay(
      'BOOK_STAFF',
      input.context,
      ['No reconocí esa opción.', '', buildStaffPrompt(input.staff)].join('\n'),
    );
  }

  const isAny = index === input.staff.length;
  const person = isAny ? undefined : input.staff[index];
  const days = availableDays(input);
  const nextContext: FlowContext = {
    ...bookingProductContext(input.context),
    offeredDays: days,
  };

  if (isAny) {
    nextContext.assignAnyStaff = true;
    delete nextContext.staffId;
    delete nextContext.staffName;
  } else if (person !== undefined) {
    nextContext.staffId = person.id;
    nextContext.staffName = person.name;
    delete nextContext.assignAnyStaff;
  }

  if (days.length === 0) {
    return stay(
      'BOOK_STAFF',
      nextContext,
      [
        `No hay días disponibles para *${productName}* con esa opción.`,
        '',
        buildStaffPrompt(input.staff),
      ].join('\n'),
    );
  }

  return stay(
    'BOOK_DATE',
    nextContext,
    buildDatePrompt(days, input.business.timezone, productName),
  );
}

function handleBookDate(input: RouteInput, normalized: string): RouteResult {
  const productName = input.context.productName ?? 'servicio';
  const days = availableDays(input);

  if (days.length === 0) {
    return stay(
      'BOOK_SERVICE',
      bookingProductContext(input.context),
      [
        `No hay días disponibles para *${productName}*.`,
        '',
        buildServicePrompt(input.products),
      ].join('\n'),
    );
  }

  const index = parseChoiceIndex(normalized, days.length);
  if (index === null) {
    return stay(
      'BOOK_DATE',
      { ...input.context, offeredDays: days },
      [
        'No reconocí esa opción.',
        '',
        buildDatePrompt(days, input.business.timezone, productName),
      ].join('\n'),
    );
  }

  const selectedDate = days[index]!;
  const slots = availableSlots(input);
  const nextContext: FlowContext = {
    ...input.context,
    selectedDate,
    offeredDays: days,
    offeredSlots: slots.map((slot) => slot.startsAtUtc),
  };

  if (slots.length === 0) {
    return stay(
      'BOOK_DATE',
      nextContext,
      [
        `No hay horarios libres el ${formatDayLabel(selectedDate, input.business.timezone)}.`,
        '',
        buildDatePrompt(days, input.business.timezone, productName),
      ].join('\n'),
    );
  }

  return stay(
    'BOOK_SLOT',
    nextContext,
    buildSlotPrompt(
      slots,
      productName,
      selectedDate,
      input.business.timezone,
    ),
  );
}

function handleBookSlot(input: RouteInput, normalized: string): RouteResult {
  const productName = input.context.productName ?? 'servicio';
  const selectedDate = input.context.selectedDate;
  const slots = availableSlots(input);

  if (selectedDate === undefined) {
    return stay(
      'BOOK_SERVICE',
      clearBookingContext(input.context),
      buildServicePrompt(input.products),
    );
  }

  if (slots.length === 0) {
    const days = availableDays(input);
    return stay(
      'BOOK_DATE',
      { ...bookingProductContext(input.context), offeredDays: days },
      [
        `No hay horarios libres el ${formatDayLabel(selectedDate, input.business.timezone)}.`,
        '',
        buildDatePrompt(days, input.business.timezone, productName),
      ].join('\n'),
    );
  }

  const index = parseChoiceIndex(normalized, slots.length);
  if (index === null) {
    return stay(
      'BOOK_SLOT',
      {
        ...input.context,
        offeredSlots: slots.map((slot) => slot.startsAtUtc),
      },
      [
        'No reconocí esa opción.',
        '',
        buildSlotPrompt(
          slots,
          productName,
          selectedDate,
          input.business.timezone,
        ),
      ].join('\n'),
    );
  }

  const slot = slots[index]!;
  const nextContext: FlowContext = {
    ...input.context,
    selectedSlotStartsAt: slot.startsAtUtc,
    offeredSlots: slots.map((item) => item.startsAtUtc),
  };

  return stay(
    'BOOK_CONFIRM',
    nextContext,
    buildConfirmPrompt(
      productName,
      slot.startsAtUtc,
      input.business.timezone,
      confirmWithWhom(input),
    ),
  );
}

function handleBookConfirm(input: RouteInput, normalized: string): RouteResult {
  const productName = input.context.productName ?? 'servicio';
  const productServiceId = input.context.productServiceId;
  const startsAt = input.context.selectedSlotStartsAt;
  const durationMinutes = input.context.durationMinutes;

  if (
    productServiceId === undefined ||
    startsAt === undefined ||
    durationMinutes === undefined
  ) {
    return stay(
      'BOOK_SERVICE',
      clearBookingContext(input.context),
      buildServicePrompt(input.products),
    );
  }

  if (isNegative(normalized)) {
    const slots = availableSlots(input);
    const selectedDate = input.context.selectedDate ?? '';
    const nextContext: FlowContext = {
      ...bookingProductContext(input.context),
      offeredSlots: slots.map((slot) => slot.startsAtUtc),
    };
    if (input.context.selectedDate !== undefined) {
      nextContext.selectedDate = input.context.selectedDate;
    }
    if (input.context.offeredDays !== undefined) {
      nextContext.offeredDays = input.context.offeredDays;
    }
    return stay(
      'BOOK_SLOT',
      nextContext,
      buildSlotPrompt(
        slots,
        productName,
        selectedDate,
        input.business.timezone,
      ),
    );
  }

  if (!isAffirmative(normalized)) {
    return stay(
      'BOOK_CONFIRM',
      input.context,
      [
        'No reconocí esa opción.',
        '',
        buildConfirmPrompt(
          productName,
          startsAt,
          input.business.timezone,
          confirmWithWhom(input),
        ),
      ].join('\n'),
    );
  }

  const assignAnyStaff = input.context.assignAnyStaff === true;
  let staffId = input.context.staffId;
  let staffName = input.context.staffName;
  if (!assignAnyStaff && staffId === undefined && input.staff.length === 1) {
    staffId = input.staff[0]!.id;
    staffName = input.staff[0]!.name;
  }

  if (!assignAnyStaff && staffId === undefined) {
    return stay(
      input.staff.length > 1 ? 'BOOK_STAFF' : 'BOOK_SERVICE',
      bookingProductContext(input.context),
      input.staff.length > 1
        ? buildStaffPrompt(input.staff)
        : buildServicePrompt(input.products),
    );
  }

  const endsAt = DateTime.fromISO(startsAt, { zone: 'utc' })
    .plus({ minutes: durationMinutes })
    .toUTC()
    .toISO()!;

  const local = DateTime.fromISO(startsAt, { zone: 'utc' }).setZone(
    input.business.timezone,
  );
  const when = local.isValid
    ? `${formatDayLabel(local.toISODate()!, input.business.timezone)} a las ${local.toFormat('HH:mm')}`
    : startsAt;

  const appointment: AppointmentIntent = {
    productServiceId,
    startsAt,
    endsAt,
  };
  if (assignAnyStaff) {
    appointment.assignAnyStaff = true;
  } else if (staffId !== undefined) {
    appointment.staffId = staffId;
  }

  const booked = assignAnyStaff
    ? `¡Listo! Tu cita de *${productName}* quedó agendada para ${when}.\nTe atendemos con quien esté libre.`
    : `¡Listo! Tu cita de *${productName}* con *${staffName ?? 'el equipo'}* quedó agendada para ${when}.`;

  return {
    reply: [booked, '', buildMenuText(input.business)].join('\n'),
    step: 'MENU',
    context: clearBookingContext(input.context),
    appointment,
  };
}

export function routeMessage(input: RouteInput): RouteResult {
  if (
    !input.botActive ||
    input.handoffStatus === 'HUMAN_HANDLING' ||
    input.handoffStatus === 'RESOLVED'
  ) {
    return {
      reply: null,
      step: input.step,
      context: input.context,
    };
  }

  const normalized = normalizeText(input.text);
  const context = input.context ?? EMPTY_CONTEXT;

  if (isMenuCommand(normalized) && input.step !== 'MENU') {
    return goMenu(input.business, context);
  }

  switch (input.step) {
    case 'MENU':
      return handleMenu({ ...input, context }, normalized);
    case 'CATALOG':
      return handleCatalog({ ...input, context }, normalized);
    case 'BOOK_SERVICE':
      return handleBookService({ ...input, context }, normalized);
    case 'BOOK_STAFF':
      return handleBookStaff({ ...input, context }, normalized);
    case 'BOOK_DATE':
      return handleBookDate({ ...input, context }, normalized);
    case 'BOOK_SLOT':
      return handleBookSlot({ ...input, context }, normalized);
    case 'BOOK_CONFIRM':
      return handleBookConfirm({ ...input, context }, normalized);
    default: {
      const _exhaustive: never = input.step;
      return _exhaustive;
    }
  }
}
