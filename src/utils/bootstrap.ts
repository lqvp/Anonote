import bcrypt from 'bcryptjs';
import { AppDataSource } from '../data-source';
import { User } from '../entities/User';

const MAX_USERNAME_LENGTH = 10;

export async function ensureAdminAccount(): Promise<void> {
  const userRepo = AppDataSource.getRepository(User);
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;

  const adminExists = await userRepo.exist({ where: { isAdmin: true } });

  if (username && password) {
    if (username.length > MAX_USERNAME_LENGTH) {
      console.warn(
        '⚠ ADMIN_USERNAME must be at most 10 characters. Update the environment variable before restarting.',
      );
      return;
    }

    const existing = await userRepo.findOne({ where: { username } });
    if (existing) {
      console.info('Admin user defined in ENV already exists. Skipping creation.');
      return;
    }

    const hash = await bcrypt.hash(password, 12);
    const admin = userRepo.create({
      username,
      passwordHash: hash,
      isAdmin: true,
    });
    await userRepo.save(admin);
    console.info('Admin account provisioned from environment variables.');
    return;
  }

  if (!adminExists) {
    console.warn(
      '⚠ No admin account exists. Please set ADMIN_USERNAME and ADMIN_PASSWORD to bootstrap an admin user.',
    );
  } else {
    console.info('Admin account already present.');
  }
}
