import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../src/config/env.js";
import { PrismaClient } from "../src/generated/prisma/client.js";

const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/** Credenciales demo documentadas en .env.example (solo desarrollo local). */
const DEMO_OWNER_EMAIL = "demo@barberia.test";
const DEMO_OWNER_PASSWORD = "Demo1234!";

async function main(): Promise<void> {
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID;
  const business = await prisma.business.upsert({
    where: { evolutionInstanceName: "barberia-demo" },
    update: phoneNumberId ? { whatsappPhoneNumberId: phoneNumberId } : {},
    create: {
      name: "Barbería Demo",
      timezone: "America/Mexico_City",
      evolutionInstanceName: "barberia-demo",
      ...(phoneNumberId ? { whatsappPhoneNumberId: phoneNumberId } : {}),
      isBotActive: true,
      welcomeMessage:
        "¡Hola! Bienvenido a Barbería Demo. Escribe el número de la opción que necesitas.",
      address: "Av. Insurgentes Sur 1234, Col. Del Valle, CDMX",
      mapsUrl: "https://maps.google.com/?q=Av.+Insurgentes+Sur+1234+CDMX",
      paymentMethods: "Efectivo, transferencia SPEI y tarjeta en tienda.",
      handoffTimeoutMinutes: 120,
      hours: {
        create: [
          {
            weekday: 1,
            opensAt: "10:00",
            closesAt: "19:00",
            breakStartsAt: "14:00",
            breakEndsAt: "16:00",
          },
          {
            weekday: 2,
            opensAt: "10:00",
            closesAt: "19:00",
            breakStartsAt: "14:00",
            breakEndsAt: "16:00",
          },
          {
            weekday: 3,
            opensAt: "10:00",
            closesAt: "19:00",
            breakStartsAt: "14:00",
            breakEndsAt: "16:00",
          },
          {
            weekday: 4,
            opensAt: "10:00",
            closesAt: "19:00",
            breakStartsAt: "14:00",
            breakEndsAt: "16:00",
          },
          {
            weekday: 5,
            opensAt: "10:00",
            closesAt: "20:00",
            breakStartsAt: "14:00",
            breakEndsAt: "16:00",
          },
          { weekday: 6, opensAt: "09:00", closesAt: "14:00" },
        ],
      },
      productServices: {
        create: [
          {
            name: "Corte clásico",
            description: "Corte de cabello con lavado incluido.",
            price: 250,
            currency: "MXN",
            durationMinutes: 30,
            isAvailable: true,
            sortOrder: 1,
          },
          {
            name: "Corte + barba",
            description: "Corte de cabello y arreglo de barba.",
            price: 380,
            currency: "MXN",
            durationMinutes: 45,
            isAvailable: true,
            sortOrder: 2,
          },
          {
            name: "Arreglo de barba",
            description: "Perfilado y afeitado de barba.",
            price: 180,
            currency: "MXN",
            durationMinutes: 20,
            isAvailable: true,
            sortOrder: 3,
          },
          {
            name: "Tinte",
            description: "Aplicación de color. Solo con cita previa.",
            price: 450,
            currency: "MXN",
            durationMinutes: 60,
            isAvailable: true,
            sortOrder: 4,
          },
        ],
      },
    },
  });

  const passwordHash = await bcrypt.hash(DEMO_OWNER_PASSWORD, 12);

  const owner = await prisma.user.upsert({
    where: { email: DEMO_OWNER_EMAIL },
    update: {
      businessId: business.id,
      passwordHash,
      name: "Dueño Demo",
      role: "OWNER",
    },
    create: {
      businessId: business.id,
      email: DEMO_OWNER_EMAIL,
      passwordHash,
      name: "Dueño Demo",
      role: "OWNER",
    },
    select: {
      id: true,
      email: true,
      role: true,
    },
  });

  const staffCount = await prisma.staff.count({
    where: { businessId: business.id },
  });

  if (staffCount === 0) {
    await prisma.staff.create({
      data: {
        businessId: business.id,
        name: "Dueño Demo",
        isActive: true,
        sortOrder: 0,
      },
    });
  }

  console.log(`Seed OK: business ${business.id} (${business.name})`);
  console.log(`Seed OK: owner ${owner.id} (${owner.email}, ${owner.role})`);
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
