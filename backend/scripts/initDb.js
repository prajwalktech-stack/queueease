const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/db');

async function seedStaffUser(client, { fullName, email, password, role, serviceCode }) {
  const passwordHash = await bcrypt.hash(password, 12);
  let serviceId = null;

  if (serviceCode) {
    const svc = await client.query('SELECT id FROM services WHERE code = $1', [serviceCode]);
    if (svc.rowCount > 0) serviceId = svc.rows[0].id;
  }

  await client.query(
    `INSERT INTO staff_users (full_name, email, password_hash, role, service_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO NOTHING`,
    [fullName, email.toLowerCase(), passwordHash, role, serviceId]
  );
}

async function main() {
  const schemaPath = path.resolve(__dirname, '../../database/schema.sql');
  const seedPath = path.resolve(__dirname, '../../database/seed.sql');

  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  const seedSql = fs.readFileSync(seedPath, 'utf8');

  const client = await pool.connect();
  try {
    console.log('Applying database schema...');
    await client.query(schemaSql);

    console.log('Seeding services and sample tokens...');
    await client.query(seedSql);

    const adminEmail = process.env.ADMIN_EMAIL || 'admin@queueease.local';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';
    const staffEmail = process.env.STAFF_EMAIL || 'staff@queueease.local';
    const staffPassword = process.env.STAFF_PASSWORD || 'Staff@123';

    console.log('Seeding staff accounts with bcrypt-hashed passwords...');
    await seedStaffUser(client, {
      fullName: 'Queue Admin',
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
      serviceCode: 'GEN'
    });

    await seedStaffUser(client, {
      fullName: 'Front Desk Staff',
      email: staffEmail,
      password: staffPassword,
      role: 'staff',
      serviceCode: 'REG'
    });

    console.log('Database initialization complete.');
    console.log(`Admin login: ${adminEmail} / ${adminPassword}`);
    console.log(`Staff login: ${staffEmail} / ${staffPassword}`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Database initialization failed:', err);
  process.exit(1);
});
