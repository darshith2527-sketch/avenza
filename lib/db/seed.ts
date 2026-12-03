/**
 * CLI: `npm run db:seed`. Safe to run repeatedly, including between demo takes.
 */
import { sql } from './client';
import { seedDatabase } from './seedData';

async function main() {
  console.log('Seeding SeatSure…');
  const counts = await seedDatabase(sql);
  console.log(`  hall:  1`);
  console.log(`  seats: ${counts.seats} (${counts.blocked} blocked, ${counts.accessible} accessible)`);
  console.log(`  shows: ${counts.shows}`);
  await sql.end();
  console.log('Done.');
}

main().catch(async (err) => {
  console.error('Seed failed:', err);
  await sql.end();
  process.exit(1);
});
