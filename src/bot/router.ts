import { DateTime } from 'luxon';
import type {
  AppointmentChangeIntent,
  AppointmentIntent,
  BookingSlotOption,
  BotBusinessInfo,
  BotProductInfo,
  BotStaffInfo,
  CustomerAppointmentOption,
  FlowContext,
  FlowStep,
  RouteInput,
  RouteResult,
} from '../types/bot.js';
import {
  HINT_BACK_HERE,
  HINT_BACK_HOME,
  HINT_BACK_STEP,
  HINT_CANCEL_ONLY,
  HINT_CATALOG_CTA,
  HINT_PICK_DAY,
  HINT_PICK_DAY_BACK,
  HINT_PICK_NUMBER,
  HINT_PICK_NUMBER_BACK,
  HINT_PICK_SERVICE,
  bold,
  escapeWa,
  italic,
  lines,
  optionEmoji,
  title,
} from './format.js';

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

function occupiedMinutes(input: RouteInput, durationMinutes: number): number {
  return durationMinutes + (input.business.cleanupMinutes ?? 0);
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
  return lines(
    `¡Hola! 👋 Bienvenido a ${bold(business.name)}`,
    '¿En qué te podemos ayudar hoy? Responde con el número de tu opción:',
    '',
    `${optionEmoji(1)} Agendar cita 📅`,
    `${optionEmoji(2)} Ver catálogo y precios 📋`,
    `${optionEmoji(3)} Horario y ubicación 📍`,
    `${optionEmoji(4)} Hablar con una persona 💬`,
    `${optionEmoji(5)} Mis citas`,
    '',
    HINT_BACK_HERE,
  );
}

function buildCatalogText(products: BotProductInfo[]): string {
  if (products.length === 0) {
    return lines(
      'Por ahora no hay servicios disponibles.',
      '',
      HINT_BACK_HOME,
    );
  }

  const productBlocks = products.flatMap((product, index) => {
    const heading = `${optionEmoji(index + 1)} ${bold(product.name)} — $${product.price} ${product.currency} ${italic(`(${product.durationMinutes} min)`)}`;
    if (product.description !== null && product.description.length > 0) {
      return [heading, `↳ ${escapeWa(product.description)}`, ''];
    }
    return [heading, ''];
  });

  while (productBlocks.length > 0 && productBlocks[productBlocks.length - 1] === '') {
    productBlocks.pop();
  }

  return lines(
    bold('📋 Nuestros servicios:'),
    '',
    ...productBlocks,
    '',
    HINT_CATALOG_CTA,
  );
}

function buildFaqText(business: BotBusinessInfo): string {
  const hourLines =
    business.hours.length === 0
      ? ['Horario: consulta pendiente.']
      : [
          title('Horario'),
          ...[...business.hours]
            .sort((a, b) => a.weekday - b.weekday)
            .map((hour) => {
              const label = WEEKDAY_LABELS[hour.weekday] ?? `Día ${hour.weekday}`;
              const breakStartsAt = hour.breakStartsAt ?? null;
              const breakEndsAt = hour.breakEndsAt ?? null;
              if (breakStartsAt !== null && breakEndsAt !== null) {
                return `${label}: ${hour.opensAt} – ${breakStartsAt} y ${breakEndsAt} – ${hour.closesAt}`;
              }
              return `${label}: ${hour.opensAt} – ${hour.closesAt}`;
            }),
        ];

  for (const closure of business.closures ?? []) {
    const [, month, day] = closure.date.split('-');
    if (day === undefined || month === undefined) {
      continue;
    }
    const stamp = `${day}/${month}`;
    const name = closure.label?.trim() ?? '';
    hourLines.push(
      name.length > 0 ? `Cerrado: ${stamp} ${name}` : `Cerrado: ${stamp}`,
    );
  }

  const sections: string[] = [...hourLines];

  if (business.address.trim().length > 0) {
    sections.push('', `${title('Dirección')}\n${escapeWa(business.address)}`);
  }
  if (business.mapsUrl.trim().length > 0) {
    sections.push('', `${title('Mapa')}\n${business.mapsUrl}`);
  }

  sections.push(
    '',
    `${title('Métodos de pago')}\n${escapeWa(business.paymentMethods)}`,
    '',
    HINT_BACK_HOME,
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
    return lines(
      'Por ahora no hay servicios para agendar.',
      '',
      HINT_BACK_HOME,
    );
  }

  const productLines = products.map(
    (product, index) =>
      `${optionEmoji(index + 1)} ${bold(product.name)} (${product.durationMinutes} min)`,
  );

  return lines(
    title('Agendar cita — elige un servicio'),
    '',
    ...productLines,
    '',
    HINT_PICK_SERVICE,
  );
}

function buildStaffPrompt(staff: BotStaffInfo[]): string {
  const staffLines = staff.map(
    (person, index) => `${optionEmoji(index + 1)} ${bold(person.name)}`,
  );
  staffLines.push(`${optionEmoji(staff.length + 1)} Quien esté disponible`);

  return lines(
    title('Agendar cita — ¿con quién?'),
    '',
    ...staffLines,
    '',
    HINT_PICK_NUMBER,
  );
}

function buildDatePrompt(
  days: string[],
  timezone: string,
  productName: string,
  hint: string = HINT_PICK_DAY,
): string {
  if (days.length === 0) {
    return lines(
      `No hay días disponibles para ${bold(productName)} en los próximos 7 días.`,
      '',
      `Escribe ${optionEmoji(0)} o ${bold('menú')} para volver, o elige otro servicio escribiendo otro número.`,
    );
  }

  const dayLines = days.map(
    (day, index) => `${optionEmoji(index + 1)} ${formatDayLabel(day, timezone)}`,
  );

  return lines(
    `${bold(productName)} — elige un día`,
    '',
    ...dayLines,
    '',
    hint,
  );
}

function buildSlotPrompt(
  slots: BookingSlotOption[],
  productName: string,
  date: string,
  timezone: string,
  hint: string = HINT_PICK_NUMBER,
): string {
  if (slots.length === 0) {
    return lines(
      `No hay horarios libres el ${formatDayLabel(date, timezone)} para ${bold(productName)}.`,
      '',
      `Elige otro día o escribe ${optionEmoji(0)} / ${bold('menú')} para cancelar.`,
    );
  }

  const slotLines = slots.map(
    (slot, index) => `${optionEmoji(index + 1)} ${slot.label}`,
  );

  return lines(
    `${bold(productName)} — ${formatDayLabel(date, timezone)}`,
    'Elige un horario:',
    '',
    ...slotLines,
    '',
    hint,
  );
}

function buildConfirmPrompt(
  productName: string,
  startsAtUtc: string,
  timezone: string,
  withWhom: string,
  heading = 'Confirmar cita',
  hint: string = HINT_CANCEL_ONLY,
): string {
  const local = DateTime.fromISO(startsAtUtc, { zone: 'utc' }).setZone(timezone);
  const when = local.isValid
    ? `${formatDayLabel(local.toISODate()!, timezone)} a las ${local.toFormat('HH:mm')}`
    : startsAtUtc;

  return lines(
    title(heading),
    '',
    `Servicio: ${bold(productName)}`,
    `Con: ${bold(withWhom)}`,
    `Cuándo: ${when}`,
    '',
    `${optionEmoji(1)} Sí, confirmar`,
    `${optionEmoji(2)} No, elegir otra hora`,
    '',
    hint,
  );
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

function startBookingFromMenu(input: RouteInput): RouteResult {
  if (input.products.length === 0) {
    return stay(
      'MENU',
      clearBookingContext(input.context),
      lines(
        'Por ahora no hay servicios para agendar.',
        '',
        buildMenuText(input.business),
      ),
    );
  }

  if (input.staff.length === 0) {
    return stay(
      'MENU',
      clearBookingContext(input.context),
      lines(
        'Por ahora no hay quien atienda.',
        '',
        buildMenuText(input.business),
      ),
    );
  }

  return stay(
    'BOOK_SERVICE',
    clearBookingContext(input.context),
    buildServicePrompt(input.products),
  );
}

function handleMenu(input: RouteInput, normalized: string): RouteResult {
  if (normalized === '1' || normalized === 'agendar' || normalized === 'cita') {
    return startBookingFromMenu(input);
  }

  if (normalized === '2' || normalized === 'catalogo' || normalized === 'catalog') {
    return stay(
      'CATALOG',
      clearBookingContext(input.context),
      buildCatalogText(input.products),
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
    normalized === '5' ||
    normalized === 'citas' ||
    normalized === 'cancelar' ||
    normalized === 'reagendar'
  ) {
    return startMyAppointments(input);
  }

  if (
    normalized === '4' ||
    normalized === 'humano' ||
    normalized === 'persona' ||
    normalized === 'asesor'
  ) {
    return {
      reply: lines(
        '¡Listo! Te estoy comunicando con una persona de nuestro equipo. 🙌',
        italic('En un momento te atienden por este mismo chat.'),
      ),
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
    lines('No reconocí esa opción.', '', buildMenuText(input.business)),
  );
}

function handleCatalog(input: RouteInput, normalized: string): RouteResult {
  if (isMenuCommand(normalized)) {
    return goMenu(input.business, input.context);
  }

  if (normalized === '1' || normalized === 'agendar' || normalized === 'cita') {
    return startBookingFromMenu(input);
  }

  return stay('CATALOG', input.context, buildCatalogText(input.products));
}

function handleBookService(input: RouteInput, normalized: string): RouteResult {
  const index = parseChoiceIndex(normalized, input.products.length);
  if (index === null) {
    return stay(
      'BOOK_SERVICE',
      input.context,
      lines('No reconocí esa opción.', '', buildServicePrompt(input.products)),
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
      lines(
        'Por ahora no hay quien atienda.',
        '',
        buildMenuText(input.business),
      ),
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
      lines(
        `No hay días disponibles para ${bold(product.name)} en los próximos 7 días.`,
        '',
        buildServicePrompt(input.products),
      ),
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
      lines('No reconocí esa opción.', '', buildStaffPrompt(input.staff)),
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
      lines(
        `No hay días disponibles para ${bold(productName)} con esa opción.`,
        '',
        buildStaffPrompt(input.staff),
      ),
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
      lines(
        `No hay días disponibles para ${bold(productName)}.`,
        '',
        buildServicePrompt(input.products),
      ),
    );
  }

  const index = parseChoiceIndex(normalized, days.length);
  if (index === null) {
    return stay(
      'BOOK_DATE',
      { ...input.context, offeredDays: days },
      lines(
        'No reconocí esa opción.',
        '',
        buildDatePrompt(days, input.business.timezone, productName),
      ),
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
      lines(
        `No hay horarios libres el ${formatDayLabel(selectedDate, input.business.timezone)}.`,
        '',
        buildDatePrompt(days, input.business.timezone, productName),
      ),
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
      lines(
        `No hay horarios libres el ${formatDayLabel(selectedDate, input.business.timezone)}.`,
        '',
        buildDatePrompt(days, input.business.timezone, productName),
      ),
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
      lines(
        'No reconocí esa opción.',
        '',
        buildSlotPrompt(
          slots,
          productName,
          selectedDate,
          input.business.timezone,
        ),
      ),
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
      lines(
        'No reconocí esa opción.',
        '',
        buildConfirmPrompt(
          productName,
          startsAt,
          input.business.timezone,
          confirmWithWhom(input),
        ),
      ),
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
    .plus({ minutes: occupiedMinutes(input, durationMinutes) })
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
    ? lines(
        `¡Listo! Tu cita de ${bold(productName)} quedó agendada para ${when}.`,
        'Te atendemos con quien esté libre.',
      )
    : `¡Listo! Tu cita de ${bold(productName)} con ${bold(staffName ?? 'el equipo')} quedó agendada para ${when}.`;

  return {
    reply: lines(booked, '', buildMenuText(input.business)),
    step: 'MENU',
    context: clearBookingContext(input.context),
    appointment,
  };
}

function upcomingOf(input: RouteInput): CustomerAppointmentOption[] {
  return input.upcomingAppointments ?? [];
}

function appointmentWhen(startsAtUtc: string, timezone: string): string {
  const local = DateTime.fromISO(startsAtUtc, { zone: 'utc' }).setZone(timezone);
  if (!local.isValid) {
    return startsAtUtc;
  }
  const date = local.toISODate();
  const day = date !== null ? formatDayLabel(date, timezone) : startsAtUtc;
  return `${day} a las ${local.toFormat('HH:mm')}`;
}

function withWhomForAppointment(appointment: CustomerAppointmentOption): string {
  if (appointment.assignAnyStaff) {
    return 'quien esté libre';
  }
  return appointment.staffName;
}

function contextForAppointment(
  appointment: CustomerAppointmentOption,
  offeredIds: string[],
): FlowContext {
  const next: FlowContext = {
    appointmentId: appointment.id,
    offeredAppointmentIds: offeredIds,
    productServiceId: appointment.productServiceId,
    productName: appointment.productName,
    durationMinutes: appointment.durationMinutes,
  };
  if (appointment.assignAnyStaff) {
    next.assignAnyStaff = true;
  } else {
    next.staffId = appointment.staffId;
    next.staffName = appointment.staffName;
  }
  return next;
}

function findUpcoming(
  input: RouteInput,
  appointmentId: string | undefined,
): CustomerAppointmentOption | undefined {
  if (appointmentId === undefined) {
    return undefined;
  }
  return upcomingOf(input).find((item) => item.id === appointmentId);
}

function listedAppointments(input: RouteInput): CustomerAppointmentOption[] {
  const upcoming = upcomingOf(input);
  const offered = input.context.offeredAppointmentIds;
  if (offered === undefined) {
    return upcoming;
  }
  return offered
    .map((id) => upcoming.find((item) => item.id === id))
    .filter((item): item is CustomerAppointmentOption => item !== undefined);
}

function buildAppointmentList(
  items: CustomerAppointmentOption[],
  timezone: string,
): string {
  const blocks = items.flatMap((item, index) => [
    `${optionEmoji(index + 1)} ${bold(item.productName)} con ${bold(withWhomForAppointment(item))}`,
    appointmentWhen(item.startsAt, timezone),
    '',
  ]);

  return lines(title('Tus citas'), '', ...blocks, HINT_BACK_STEP);
}

function buildActionPrompt(
  input: RouteInput,
  appointment: CustomerAppointmentOption,
): string {
  return lines(
    title('Tu cita'),
    '',
    `Servicio: ${bold(appointment.productName)}`,
    `Con: ${bold(withWhomForAppointment(appointment))}`,
    `Cuándo: ${appointmentWhen(appointment.startsAt, input.business.timezone)}`,
    '',
    `${optionEmoji(1)} Cancelar cita`,
    `${optionEmoji(2)} Cambiar hora`,
    '',
    HINT_BACK_STEP,
  );
}

function buildCancelConfirm(
  input: RouteInput,
  appointment: CustomerAppointmentOption,
): string {
  return lines(
    `¿Cancelar tu cita de ${bold(appointment.productName)} con ${bold(withWhomForAppointment(appointment))}, ${appointmentWhen(appointment.startsAt, input.business.timezone)}?`,
    'El horario queda libre.',
    '',
    `${optionEmoji(1)} Sí, cancelar`,
    `${optionEmoji(2)} No, dejarla`,
    '',
    HINT_BACK_STEP,
  );
}

function appointmentNotActive(input: RouteInput): RouteResult {
  return stay(
    'MENU',
    clearBookingContext(input.context),
    lines('Esa cita ya no está vigente.', '', buildMenuText(input.business)),
  );
}

function noUpcoming(input: RouteInput): RouteResult {
  return stay(
    'MENU',
    clearBookingContext(input.context),
    lines('No tienes citas próximas.', '', buildMenuText(input.business)),
  );
}

function startMyAppointments(input: RouteInput): RouteResult {
  const items = upcomingOf(input);
  if (items.length === 0) {
    return noUpcoming(input);
  }
  if (items.length === 1) {
    const appointment = items[0]!;
    return stay(
      'APPOINTMENT_ACTION',
      contextForAppointment(appointment, [appointment.id]),
      buildActionPrompt(input, appointment),
    );
  }
  return stay(
    'MY_APPOINTMENTS',
    { offeredAppointmentIds: items.map((item) => item.id) },
    buildAppointmentList(items, input.business.timezone),
  );
}

function beginReschedule(
  input: RouteInput,
  appointment: CustomerAppointmentOption,
): RouteResult {
  const offeredIds = input.context.offeredAppointmentIds ?? [appointment.id];
  const context = contextForAppointment(appointment, offeredIds);

  if (!appointment.assignAnyStaff && !appointment.staffIsActive) {
    return stay(
      'APPOINTMENT_ACTION',
      context,
      lines(
        `${bold(appointment.staffName)} ya no está disponible para cambiar el horario.`,
        'Puedes cancelar la cita o volver al menú.',
        '',
        buildActionPrompt(input, appointment),
      ),
    );
  }

  const days = input.booking?.availableDays ?? [];
  context.offeredDays = days;
  if (days.length === 0) {
    return stay(
      'APPOINTMENT_ACTION',
      context,
      lines(
        `No hay horarios libres para ${bold(appointment.productName)} en los próximos 7 días.`,
        'Puedes cancelar la cita o volver al menú.',
        '',
        buildActionPrompt(input, appointment),
      ),
    );
  }

  return stay(
    'RESCHEDULE_DATE',
    context,
    buildDatePrompt(
      days,
      input.business.timezone,
      appointment.productName,
      HINT_PICK_DAY_BACK,
    ),
  );
}

function handleMyAppointments(input: RouteInput, normalized: string): RouteResult {
  const items = listedAppointments(input);
  if (items.length === 0) {
    return noUpcoming(input);
  }

  const index = parseChoiceIndex(normalized, items.length);
  if (index === null) {
    return stay(
      'MY_APPOINTMENTS',
      { offeredAppointmentIds: items.map((item) => item.id) },
      lines(
        'No reconocí esa opción.',
        '',
        buildAppointmentList(items, input.business.timezone),
      ),
    );
  }

  const appointment = items[index]!;
  return stay(
    'APPOINTMENT_ACTION',
    contextForAppointment(
      appointment,
      items.map((item) => item.id),
    ),
    buildActionPrompt(input, appointment),
  );
}

function handleAppointmentAction(input: RouteInput, normalized: string): RouteResult {
  const appointment = findUpcoming(input, input.context.appointmentId);
  if (appointment === undefined) {
    return appointmentNotActive(input);
  }

  if (normalized === '1' || normalized === 'cancelar') {
    return stay('CANCEL_CONFIRM', input.context, buildCancelConfirm(input, appointment));
  }

  if (
    normalized === '2' ||
    normalized === 'cambiar' ||
    normalized === 'reagendar' ||
    normalized === 'hora'
  ) {
    return beginReschedule(input, appointment);
  }

  return stay(
    'APPOINTMENT_ACTION',
    input.context,
    lines('No reconocí esa opción.', '', buildActionPrompt(input, appointment)),
  );
}

function reminderPrompt(input: RouteInput, appointment: CustomerAppointmentOption): string {
  const when = appointmentWhen(appointment.startsAt, input.business.timezone);
  return lines(
    `Tu cita de ${bold(appointment.productName)} es ${when}.`,
    '',
    `${optionEmoji(1)} Confirmar`,
    `${optionEmoji(2)} Reagendar`,
    '',
    HINT_PICK_NUMBER_BACK,
  );
}

function handleAppointmentReminder(input: RouteInput, normalized: string): RouteResult {
  const appointment = findUpcoming(input, input.context.appointmentId);
  if (appointment === undefined) {
    return appointmentNotActive(input);
  }

  if (normalized === '1' || normalized === 'confirmar') {
    const when = appointmentWhen(appointment.startsAt, input.business.timezone);
    return {
      reply: lines(
        `Listo, tu cita de ${bold(appointment.productName)} del ${when} quedó confirmada.`,
        '',
        buildMenuText(input.business),
      ),
      step: 'MENU',
      context: clearBookingContext(input.context),
      appointmentChange: { type: 'confirm', appointmentId: appointment.id },
    };
  }

  if (normalized === '2' || normalized === 'reagendar' || normalized === 'cambiar') {
    return beginReschedule(input, appointment);
  }

  return stay(
    'APPOINTMENT_REMINDER',
    input.context,
    lines('No reconocí esa opción.', '', reminderPrompt(input, appointment)),
  );
}

function handleCancelConfirm(input: RouteInput, normalized: string): RouteResult {
  const appointment = findUpcoming(input, input.context.appointmentId);
  if (appointment === undefined) {
    return appointmentNotActive(input);
  }

  if (isNegative(normalized)) {
    return stay(
      'APPOINTMENT_ACTION',
      input.context,
      buildActionPrompt(input, appointment),
    );
  }

  if (!isAffirmative(normalized)) {
    return stay(
      'CANCEL_CONFIRM',
      input.context,
      lines('No reconocí esa opción.', '', buildCancelConfirm(input, appointment)),
    );
  }

  const when = appointmentWhen(appointment.startsAt, input.business.timezone);
  return {
    reply: lines(
      `Listo, cancelé tu cita de ${bold(appointment.productName)} del ${when}. El horario quedó libre.`,
      '',
      buildMenuText(input.business),
    ),
    step: 'MENU',
    context: clearBookingContext(input.context),
    appointmentChange: { type: 'cancel', appointmentId: appointment.id },
  };
}

function handleRescheduleDate(input: RouteInput, normalized: string): RouteResult {
  const appointment = findUpcoming(input, input.context.appointmentId);
  if (appointment === undefined) {
    return appointmentNotActive(input);
  }

  const productName = appointment.productName;
  const days = availableDays(input);
  if (days.length === 0) {
    return beginReschedule(input, appointment);
  }

  const index = parseChoiceIndex(normalized, days.length);
  if (index === null) {
    return stay(
      'RESCHEDULE_DATE',
      { ...input.context, offeredDays: days },
      lines(
        'No reconocí esa opción.',
        '',
        buildDatePrompt(days, input.business.timezone, productName, HINT_PICK_DAY_BACK),
      ),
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
      'RESCHEDULE_DATE',
      nextContext,
      lines(
        `No hay horarios libres el ${formatDayLabel(selectedDate, input.business.timezone)}.`,
        '',
        buildDatePrompt(days, input.business.timezone, productName, HINT_PICK_DAY_BACK),
      ),
    );
  }

  return stay(
    'RESCHEDULE_SLOT',
    nextContext,
    buildSlotPrompt(
      slots,
      productName,
      selectedDate,
      input.business.timezone,
      HINT_PICK_NUMBER_BACK,
    ),
  );
}

function handleRescheduleSlot(input: RouteInput, normalized: string): RouteResult {
  const appointment = findUpcoming(input, input.context.appointmentId);
  if (appointment === undefined) {
    return appointmentNotActive(input);
  }

  const productName = appointment.productName;
  const selectedDate = input.context.selectedDate;
  const slots = availableSlots(input);
  const days = availableDays(input);

  if (selectedDate === undefined) {
    return beginReschedule(input, appointment);
  }

  if (slots.length === 0) {
    return stay(
      'RESCHEDULE_DATE',
      { ...input.context, offeredDays: days },
      lines(
        `No hay horarios libres el ${formatDayLabel(selectedDate, input.business.timezone)}.`,
        '',
        buildDatePrompt(days, input.business.timezone, productName, HINT_PICK_DAY_BACK),
      ),
    );
  }

  const index = parseChoiceIndex(normalized, slots.length);
  if (index === null) {
    return stay(
      'RESCHEDULE_SLOT',
      {
        ...input.context,
        offeredSlots: slots.map((slot) => slot.startsAtUtc),
      },
      lines(
        'No reconocí esa opción.',
        '',
        buildSlotPrompt(
          slots,
          productName,
          selectedDate,
          input.business.timezone,
          HINT_PICK_NUMBER_BACK,
        ),
      ),
    );
  }

  const slot = slots[index]!;
  return stay(
    'RESCHEDULE_CONFIRM',
    {
      ...input.context,
      selectedSlotStartsAt: slot.startsAtUtc,
      offeredSlots: slots.map((item) => item.startsAtUtc),
    },
    buildConfirmPrompt(
      productName,
      slot.startsAtUtc,
      input.business.timezone,
      withWhomForAppointment(appointment),
      'Confirmar cambio',
      HINT_BACK_STEP,
    ),
  );
}

function handleRescheduleConfirm(input: RouteInput, normalized: string): RouteResult {
  const appointment = findUpcoming(input, input.context.appointmentId);
  if (appointment === undefined) {
    return appointmentNotActive(input);
  }

  const productName = appointment.productName;
  const startsAt = input.context.selectedSlotStartsAt;
  const durationMinutes = input.context.durationMinutes ?? appointment.durationMinutes;
  const selectedDate = input.context.selectedDate;

  if (startsAt === undefined || selectedDate === undefined) {
    return beginReschedule(input, appointment);
  }

  if (isNegative(normalized)) {
    const slots = availableSlots(input);
    return stay(
      'RESCHEDULE_SLOT',
      input.context,
      buildSlotPrompt(
        slots,
        productName,
        selectedDate,
        input.business.timezone,
        HINT_PICK_NUMBER_BACK,
      ),
    );
  }

  if (!isAffirmative(normalized)) {
    return stay(
      'RESCHEDULE_CONFIRM',
      input.context,
      lines(
        'No reconocí esa opción.',
        '',
        buildConfirmPrompt(
          productName,
          startsAt,
          input.business.timezone,
          withWhomForAppointment(appointment),
          'Confirmar cambio',
          HINT_BACK_STEP,
        ),
      ),
    );
  }

  const when = appointmentWhen(startsAt, input.business.timezone);
  if (startsAt === appointment.startsAt) {
    const same = appointment.assignAnyStaff
      ? `Tu cita de ${bold(productName)} sigue para ${when}.`
      : `Tu cita de ${bold(productName)} con ${bold(appointment.staffName)} sigue para ${when}.`;
    return {
      reply: lines(same, '', buildMenuText(input.business)),
      step: 'MENU',
      context: clearBookingContext(input.context),
    };
  }

  const endsAt = DateTime.fromISO(startsAt, { zone: 'utc' })
    .plus({ minutes: occupiedMinutes(input, durationMinutes) })
    .toUTC()
    .toISO();
  if (endsAt === null) {
    return beginReschedule(input, appointment);
  }

  const appointmentChange: AppointmentChangeIntent = appointment.assignAnyStaff
    ? {
        type: 'reschedule',
        appointmentId: appointment.id,
        startsAt,
        endsAt,
        assignAnyStaff: true,
      }
    : {
        type: 'reschedule',
        appointmentId: appointment.id,
        startsAt,
        endsAt,
        staffId: appointment.staffId,
      };

  const moved = appointment.assignAnyStaff
    ? `¡Listo! Tu cita de ${bold(productName)} quedó para ${when}.`
    : `¡Listo! Tu cita de ${bold(productName)} con ${bold(appointment.staffName)} quedó para ${when}.`;

  return {
    reply: lines(moved, '', buildMenuText(input.business)),
    step: 'MENU',
    context: clearBookingContext(input.context),
    appointmentChange,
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
    case 'MY_APPOINTMENTS':
      return handleMyAppointments({ ...input, context }, normalized);
    case 'APPOINTMENT_ACTION':
      return handleAppointmentAction({ ...input, context }, normalized);
    case 'CANCEL_CONFIRM':
      return handleCancelConfirm({ ...input, context }, normalized);
    case 'RESCHEDULE_DATE':
      return handleRescheduleDate({ ...input, context }, normalized);
    case 'RESCHEDULE_SLOT':
      return handleRescheduleSlot({ ...input, context }, normalized);
    case 'RESCHEDULE_CONFIRM':
      return handleRescheduleConfirm({ ...input, context }, normalized);
    case 'APPOINTMENT_REMINDER':
      return handleAppointmentReminder({ ...input, context }, normalized);
    default: {
      const _exhaustive: never = input.step;
      return _exhaustive;
    }
  }
}
